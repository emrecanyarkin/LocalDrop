'use strict';

// LocalDrop - Sinyalleşme sunucusu (S) istemcisi
//
// Yardımcı servis, tarayıcı adına S'ye WSS ile bağlanır:
//   1) Bağlanır, REGISTER gönderir (deviceId + deviceToken).
//   2) REGISTERED gelince hazırdır; S'den gelen diğer mesajları 'message' olayıyla verir.
//   3) Bağlantı koparsa artan aralıklarla yeniden bağlanır.
//
// Sertifika: S'nin sertifikası, ekibin yerel kök sertifikası (rootCA.pem) ile
// doğrulanır. rejectUnauthorized=false KULLANILMAZ.
//
// Olaylar: 'registered' (payload), 'message' (msg), 'disconnected' (reason), 'error' (err)

const fs = require('fs');
const { EventEmitter } = require('events');
const WebSocket = require('ws');
const { makeMessage, parseEnvelope } = require('./messages');

function isSecureUrl(url) {
  try {
    return new URL(url).protocol === 'wss:';
  } catch {
    return false;
  }
}

class SignalClient extends EventEmitter {
  constructor({ url, caFile, ca, deviceId, deviceToken, displayName, registerTimeoutMs = 10000 }) {
    super();
    // deviceToken şifresiz gitmesin diye S bağlantısında YALNIZCA wss:// kabul edilir.
    // (Yerel /bridge ws:// kalabilir; o yalnızca 127.0.0.1 üzerinde.)
    if (!isSecureUrl(url)) {
      throw new Error(`S adresi wss:// ile başlamalı (verilen: ${url})`);
    }
    this.url = url;
    this.ca = ca ?? (caFile ? fs.readFileSync(caFile) : undefined);
    this.deviceId = deviceId;
    this.deviceToken = deviceToken;
    this.displayName = displayName;
    this.registerTimeoutMs = registerTimeoutMs;

    this.ws = null;
    this.registered = false;
    this.sessionId = null;
    this._stopped = false;
    this._retryMs = 1000;
    this._retryTimer = null;
  }

  start() {
    this._stopped = false;
    this._connect();
  }

  stop() {
    this._stopped = true;
    clearTimeout(this._retryTimer);
    if (this.ws) {
      if (this.ws.readyState === WebSocket.CONNECTING) this.ws.terminate();
      else this.ws.close(1000, 'helper kapanıyor');
    }
  }

  // S'ye mesaj gönderir. Kayıtlı değilse false döner.
  send(msg) {
    if (!this.ws || !this.registered || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  _connect() {
    if (this._stopped) return;

    // ca: yalnızca ekibin rootCA.pem'ine güvenilir. Sertifika doğrulaması açık kalır.
    // S'nin 10 sn'lik WebSocket ping'lerine ws paketi otomatik pong verir.
    const ws = new WebSocket(this.url, {
      ca: this.ca,
      handshakeTimeout: 10000,
      maxPayload: 256 * 1024,
    });
    this.ws = ws;
    this.registered = false;
    let timer = null;

    ws.on('open', () => {
      timer = setTimeout(() => {
        if (!this.registered) {
          this.emit('error', new Error('REGISTERED zamanında gelmedi'));
          ws.close(1000, 'kayıt zaman aşımı');
        }
      }, this.registerTimeoutMs);

      // deviceToken yalnızca bu mesajda S'ye gider; asla log'a yazılmaz.
      ws.send(
        JSON.stringify(
          makeMessage('REGISTER', this.deviceId, {
            displayName: this.displayName,
            deviceToken: this.deviceToken,
          }),
        ),
      );
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      this._onMessage(data.toString('utf8'));
    });

    // Bağlantı kurulamazsa da önce 'error', sonra 'close' gelir.
    ws.on('error', (err) => this.emit('error', err));

    ws.on('close', (code, reasonBuf) => {
      clearTimeout(timer);
      const reason = reasonBuf.toString() || `kod ${code}`;
      const wasRegistered = this.registered;
      this.registered = false;
      if (this.ws === ws) this.ws = null;
      if (wasRegistered) this.emit('disconnected', reason);
      this._scheduleRetry(reason);
    });
  }

  _onMessage(text) {
    const r = parseEnvelope(text);
    if (!r.ok) {
      this.emit('error', new Error(`S'den geçersiz mesaj: ${r.reason}`));
      return;
    }
    const msg = r.msg;

    if (msg.type === 'REGISTERED') {
      const p = msg.payload;
      if (p.registeredDeviceId !== this.deviceId) {
        this.emit('error', new Error('REGISTERED başka bir deviceId için geldi'));
        this.ws.close(1000, 'kimlik uyuşmazlığı');
        return;
      }
      this.registered = true;
      this.sessionId = p.sessionId;
      this._retryMs = 1000;
      this.emit('registered', p);
      return;
    }

    if (!this.registered) {
      // Kayıt öncesi gelen hata (ör. UNAUTHORIZED) bilgilendirme amaçlı iletilir.
      if (msg.type === 'ERROR') this.emit('error', new Error(`S hatası: ${msg.payload.code} ${msg.payload.reason || ''}`));
      return;
    }
    this.emit('message', msg);
  }

  _scheduleRetry(reason) {
    if (this._stopped) return;
    clearTimeout(this._retryTimer);
    const wait = this._retryMs;
    this._retryMs = Math.min(this._retryMs * 2, 10000);
    this._retryTimer = setTimeout(() => this._connect(), wait);
    this.emit('retry', { waitMs: wait, reason });
  }
}

module.exports = { SignalClient, isSecureUrl };
