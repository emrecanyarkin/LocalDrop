'use strict';

// LocalDrop - UDP keşif servisi
//
// Ne yapar?
//  - Seçilen ağ arayüzünün broadcast adresine 2 saniyede bir HELLO gönderir.
//  - Diğer bilgisayarlardan gelen HELLO'ları dinler ve bir eş listesi tutar.
//  - 6 saniye boyunca sesi duyulmayan eşi listeden çıkarır.
//  - Kapanırken GOODBYE gönderir; GOODBYE alan eş hemen listeden çıkarılır.
//
// Olaylar (events):
//  'peer-joined'   (peer)    Yeni eş bulundu
//  'peer-left'     (peer, reason)  Eş ayrıldı ('goodbye' veya 'timeout')
//  'peers-changed' (peers)   Liste değişti (PEER_LIST için kullanılabilir)
//  'error'         (err)

const dgram = require('dgram');
const { EventEmitter } = require('events');
const {
  DISCOVERY_PORT,
  selectInterface,
  sameSubnet,
  buildDiscoveryMessage,
  parseDiscoveryMessage,
} = require('./discovery-utils');

// Saat değişikliklerinden etkilenmeyen (monotonic) zaman, milisaniye
function monotonicMs() {
  return Number(process.hrtime.bigint() / 1000000n);
}

class Discovery extends EventEmitter {
  constructor(options = {}) {
    super();
    this.deviceId = options.deviceId;
    this.displayName = options.displayName;
    this.port = options.port ?? DISCOVERY_PORT;
    this.helloIntervalMs = options.helloIntervalMs ?? 2000;
    this.timeoutMs = options.timeoutMs ?? 6000;
    this.checkIntervalMs = options.checkIntervalMs ?? 1000;
    this.interfaceName = options.interfaceName; // örn. 'en0'; boşsa otomatik
    this._interfaces = options.interfaces; // testler için

    this.iface = null;
    this.socket = null;
    this.peers = new Map(); // deviceId -> { deviceId, displayName, ip, lastSeenMs, _seenMono }
    this._helloTimer = null;
    this._checkTimer = null;
  }

  // Servisi başlatır. Hazır olunca resolve olur.
  start() {
    this.iface = selectInterface(this.interfaceName, this._interfaces);
    // Mesajı baştan bir kez oluşturmayı dene: deviceId/displayName hatalıysa hemen hata ver.
    buildDiscoveryMessage('HELLO', this.deviceId, this.displayName);

    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.socket = socket;

      socket.on('message', (buf, rinfo) => this._onMessage(buf, rinfo));
      socket.on('error', (err) => {
        if (!this._started) reject(err);
        else this.emit('error', err);
      });

      // 0.0.0.0'a bağlanıyoruz; aksi halde bazı sistemlerde broadcast alınmaz.
      socket.bind(this.port, () => {
        socket.setBroadcast(true);
        this._started = true;
        this._sendHello();
        this._helloTimer = setInterval(() => this._sendHello(), this.helloIntervalMs);
        this._checkTimer = setInterval(() => this._checkTimeouts(), this.checkIntervalMs);
        resolve(this.iface);
      });
    });
  }

  // GOODBYE gönderip servisi kapatır.
  async stop() {
    if (!this.socket) return;
    clearInterval(this._helloTimer);
    clearInterval(this._checkTimer);
    try {
      await this._send(buildDiscoveryMessage('GOODBYE', this.deviceId, this.displayName));
    } catch (err) {
      // Kapanırken gönderilemezse diğerleri zaman aşımıyla zaten çıkarır.
    }
    await new Promise((resolve) => this.socket.close(resolve));
    this.socket = null;
    this._started = false;
  }

  // Güncel eş listesi (PEER_LIST payload biçiminde)
  getPeers() {
    return [...this.peers.values()].map(({ deviceId, displayName, ip, lastSeenMs }) => ({
      deviceId,
      displayName,
      ip,
      lastSeenMs,
    }));
  }

  _send(buf) {
    return new Promise((resolve, reject) => {
      this.socket.send(buf, this.port, this.iface.broadcast, (err) => (err ? reject(err) : resolve()));
    });
  }

  _sendHello() {
    this._send(buildDiscoveryMessage('HELLO', this.deviceId, this.displayName)).catch((err) =>
      this.emit('error', err),
    );
  }

  _onMessage(buf, rinfo) {
    const msg = parseDiscoveryMessage(buf, rinfo);
    if (!msg) return; // Geçersiz veya LocalDrop'a ait olmayan paket: yok say
    if (msg.deviceId === this.deviceId) return; // Kendi yayınımız geri geldi
    // Yalnızca seçilen arayüzün alt ağından gelenleri kabul et
    if (!sameSubnet(msg.ip, this.iface.address, this.iface.netmask)) return;

    if (msg.type === 'GOODBYE') {
      this._removePeer(msg.deviceId, 'goodbye');
      return;
    }

    const existing = this.peers.get(msg.deviceId);
    const peer = {
      deviceId: msg.deviceId,
      displayName: msg.displayName,
      ip: msg.ip,
      lastSeenMs: Date.now(), // PEER_LIST için epoch ms
      _seenMono: monotonicMs(), // zaman aşımı hesabı için
    };
    this.peers.set(msg.deviceId, peer);

    if (!existing) {
      this.emit('peer-joined', this._public(peer));
      this.emit('peers-changed', this.getPeers());
    } else if (existing.ip !== peer.ip || existing.displayName !== peer.displayName) {
      this.emit('peers-changed', this.getPeers());
    }
  }

  _checkTimeouts() {
    const now = monotonicMs();
    for (const peer of [...this.peers.values()]) {
      if (now - peer._seenMono > this.timeoutMs) this._removePeer(peer.deviceId, 'timeout');
    }
  }

  _removePeer(deviceId, reason) {
    const peer = this.peers.get(deviceId);
    if (!peer) return;
    this.peers.delete(deviceId);
    this.emit('peer-left', this._public(peer), reason);
    this.emit('peers-changed', this.getPeers());
  }

  _public({ deviceId, displayName, ip, lastSeenMs }) {
    return { deviceId, displayName, ip, lastSeenMs };
  }
}

module.exports = { Discovery };
