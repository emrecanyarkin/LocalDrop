'use strict';

// LocalDrop - Küçük WebSocket (RFC 6455) uygulaması
//
// Neden kendimiz yazdık? Node.js'te hazır WebSocket SUNUCUSU yok. Dış paket
// (ör. "ws") eklemek kök bağımlılık düzenini değiştirir; bu Emrecan'ın
// koordinasyonundadır. Ekip "ws" paketine karar verirse bu dosya kolayca
// değiştirilebilir: dışarıya açılan arayüz küçük (send / close / olaylar).
//
// Desteklenen: metin mesajları, parçalı (fragmented) mesajlar, ping/pong, close.
// Sunucu tarafı:  acceptUpgrade(req, socket, head)
// İstemci tarafı: connectClient(url, { ca })   (ws:// ve wss://)

const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { EventEmitter } = require('events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_MAX_MESSAGE = 256 * 1024; // SDP sınırı 128 KiB; pay bırakıldı

const OP = { CONT: 0x0, TEXT: 0x1, BINARY: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xa };

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

class WsConnection extends EventEmitter {
  // isClient: true ise giden çerçeveler maskelenir, gelenler maskesiz olmalı.
  constructor(socket, { isClient, maxMessage = DEFAULT_MAX_MESSAGE, head } = {}) {
    super();
    this.socket = socket;
    this.isClient = isClient;
    this.maxMessage = maxMessage;
    this.readyState = 'open';
    this._buf = Buffer.alloc(0);
    this._fragments = null; // { opcode, chunks, size }
    this._closeSent = false;

    socket.setNoDelay(true);
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('error', (err) => this.emit('error', err));
    socket.on('close', () => {
      const wasOpen = this.readyState !== 'closed';
      this.readyState = 'closed';
      if (wasOpen) this.emit('close', this._closeCode ?? 1006, this._closeReason ?? '');
    });
    if (head && head.length) setImmediate(() => this._onData(head));
  }

  send(text) {
    if (this.readyState !== 'open') return false;
    this._writeFrame(OP.TEXT, Buffer.from(String(text), 'utf8'));
    return true;
  }

  ping(data = Buffer.alloc(0)) {
    if (this.readyState === 'open') this._writeFrame(OP.PING, data);
  }

  close(code = 1000, reason = '') {
    if (this.readyState === 'closed') return;
    if (!this._closeSent) {
      const r = Buffer.from(String(reason).slice(0, 100), 'utf8');
      const payload = Buffer.alloc(2 + r.length);
      payload.writeUInt16BE(code, 0);
      r.copy(payload, 2);
      this._writeFrame(OP.CLOSE, payload);
      this._closeSent = true;
    }
    this.readyState = 'closing';
    this._closeCode = this._closeCode ?? code;
    this._closeReason = this._closeReason ?? reason;
    // Karşı taraf kapatmazsa 2 sn sonra soketi biz kapatırız.
    setTimeout(() => this.socket.destroy(), 2000).unref();
    this.socket.end();
  }

  _writeFrame(opcode, payload) {
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    header[0] = 0x80 | opcode; // FIN + opcode

    if (this.isClient) {
      header[1] |= 0x80;
      const mask = crypto.randomBytes(4);
      const masked = Buffer.alloc(len);
      for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i & 3];
      this.socket.write(Buffer.concat([header, mask, masked]));
    } else {
      this.socket.write(Buffer.concat([header, payload]));
    }
  }

  _fail(code, reason) {
    this.emit('error', new Error(`WebSocket protokol hatası: ${reason}`));
    this.close(code, reason);
    this.socket.destroy();
  }

  _onData(chunk) {
    this._buf = this._buf.length ? Buffer.concat([this._buf, chunk]) : chunk;

    while (this._buf.length >= 2 && this.readyState !== 'closed') {
      const b0 = this._buf[0];
      const b1 = this._buf[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (rsv) return this._fail(1002, 'RSV bitleri desteklenmiyor');
      if (masked === this.isClient) {
        return this._fail(1002, this.isClient ? 'sunucu çerçevesi maskeli' : 'istemci çerçevesi maskesiz');
      }

      if (len === 126) {
        if (this._buf.length < 4) return;
        len = this._buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this._buf.length < 10) return;
        const big = this._buf.readBigUInt64BE(2);
        if (big > BigInt(this.maxMessage)) return this._fail(1009, 'mesaj çok büyük');
        len = Number(big);
        offset = 10;
      }
      if (len > this.maxMessage) return this._fail(1009, 'mesaj çok büyük');

      const maskLen = masked ? 4 : 0;
      if (this._buf.length < offset + maskLen + len) return; // çerçeve henüz tamamlanmadı

      let payload = this._buf.subarray(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = this._buf.subarray(offset, offset + 4);
        const out = Buffer.alloc(len);
        for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
        payload = out;
      } else {
        payload = Buffer.from(payload);
      }
      this._buf = this._buf.subarray(offset + maskLen + len);

      this._handleFrame(fin, opcode, payload);
    }
  }

  _handleFrame(fin, opcode, payload) {
    // Kontrol çerçeveleri
    if (opcode >= 0x8) {
      if (!fin || payload.length > 125) return this._fail(1002, 'geçersiz kontrol çerçevesi');
      if (opcode === OP.PING) {
        this._writeFrame(OP.PONG, payload);
        this.emit('ping', payload);
      } else if (opcode === OP.PONG) {
        this.emit('pong', payload);
      } else if (opcode === OP.CLOSE) {
        this._closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        this._closeReason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
        this.close(this._closeCode === 1005 ? 1000 : this._closeCode);
      } else {
        return this._fail(1002, 'bilinmeyen kontrol çerçevesi');
      }
      return;
    }

    // Veri çerçeveleri
    if (opcode === OP.CONT) {
      if (!this._fragments) return this._fail(1002, 'beklenmeyen devam çerçevesi');
      this._fragments.chunks.push(payload);
      this._fragments.size += payload.length;
    } else if (opcode === OP.TEXT || opcode === OP.BINARY) {
      if (this._fragments) return this._fail(1002, 'parçalı mesaj tamamlanmadı');
      this._fragments = { opcode, chunks: [payload], size: payload.length };
    } else {
      return this._fail(1002, 'bilinmeyen opcode');
    }

    if (this._fragments.size > this.maxMessage) return this._fail(1009, 'mesaj çok büyük');
    if (!fin) return;

    const { opcode: op, chunks } = this._fragments;
    this._fragments = null;
    const data = Buffer.concat(chunks);
    if (op === OP.BINARY) return this._fail(1003, 'ikili mesaj beklenmiyor');
    this.emit('message', data.toString('utf8'));
  }
}

// HTTP sunucusunun 'upgrade' olayında çağrılır. Başarılıysa WsConnection döner.
function acceptUpgrade(req, socket, head, options = {}) {
  const key = req.headers['sec-websocket-key'];
  const upgrade = String(req.headers.upgrade || '').toLowerCase();
  if (upgrade !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || !key) {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`,
  );
  return new WsConnection(socket, { ...options, isClient: false, head });
}

// ws:// veya wss:// adresine bağlanır. wss için `ca` verilirse yalnızca o
// kök sertifikaya güvenilir. Sertifika doğrulaması ASLA kapatılmaz.
function connectClient(url, { ca, timeoutMs = 10000, maxMessage, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const secure = u.protocol === 'wss:';
    if (!secure && u.protocol !== 'ws:') return reject(new Error(`Desteklenmeyen adres: ${url}`));

    const key = crypto.randomBytes(16).toString('base64');
    const lib = secure ? https : http;
    const req = lib.request({
      hostname: u.hostname,
      port: u.port || (secure ? 443 : 80),
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': key,
        ...headers,
      },
      ...(secure && ca ? { ca } : {}),
      timeout: timeoutMs,
    });

    req.on('upgrade', (res, socket, head) => {
      if (res.headers['sec-websocket-accept'] !== acceptKey(key)) {
        socket.destroy();
        return reject(new Error('Sunucu WebSocket el sıkışması hatalı'));
      }
      socket.setTimeout(0);
      resolve(new WsConnection(socket, { isClient: true, head, maxMessage }));
    });
    req.on('response', (res) => {
      res.resume();
      reject(new Error(`Sunucu WebSocket'e geçmedi (HTTP ${res.statusCode})`));
    });
    req.on('timeout', () => req.destroy(new Error('Bağlantı zaman aşımına uğradı')));
    req.on('error', reject);
    req.end();
  });
}

module.exports = { WsConnection, acceptUpgrade, connectClient, acceptKey };
