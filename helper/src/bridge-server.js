'use strict';

// LocalDrop - Yerel yardımcı sunucu ve /bridge köprüsü
//
//  http://127.0.0.1:8787/            Arayüz dosyaları (yalnızca bu bilgisayar)
//  http://127.0.0.1:8787/tab-token   Kısa ömürlü, tek kullanımlık tabToken
//  ws://127.0.0.1:8787/bridge        Tarayıcı <-> yardımcı köprüsü
//
// Köprü akışı:
//  1) Sayfa /tab-token'dan token alır, /bridge'e bağlanır.
//  2) Yardımcı Origin başlığını kontrol eder (yalnızca izinli adresler).
//  3) Sayfa ilk mesaj olarak LOCAL_HELLO { tabToken } gönderir.
//  4) Token geçerliyse yardımcı LOCAL_READY { ownDeviceId } ve PEER_LIST gönderir.
//  5) Sonrasında sayfanın FILE_OFFER/ACCEPT/REJECT/SDP/ICE/CANCEL/ERROR mesajları
//     S'ye iletilir; S'den gelen mesajlar sayfaya iletilir. Eş listesi değiştikçe
//     yeni PEER_LIST gönderilir (liste UDP keşfinden gelir, S'den DEĞİL).
//
// tabToken'ın üretilme/iletilme biçimi ekipçe henüz kararlaştırılmadı
// (AI_CONTEXT açık nokta 4). Buradaki yöntem bir ÖNERİDİR.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { TAB_TO_SIGNAL, CONTROL_MAX_BYTES, makeMessage, makeError, parseEnvelope } = require('./messages');
const { isUuid } = require('./discovery-utils');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

// Repo kök klasörü (helper/src/../..)
const REPO_ROOT = path.join(__dirname, '..', '..');

// Diğer modüllerin tarayıcı kodları da AYNI kökenden (127.0.0.1:8787) sunulur;
// böylece Ela'nın arayüzü ve Yaren/Selinay'ın tarayıcı kodu /bridge'e bağlanabilir.
//   http://127.0.0.1:8787/ui/...       -> ui/
//   http://127.0.0.1:8787/shared/...   -> shared/
//   http://127.0.0.1:8787/sender/...   -> sender/
//   http://127.0.0.1:8787/receiver/... -> receiver/
const DEFAULT_MOUNTS = {
  '/ui/': path.join(REPO_ROOT, 'ui'),
  '/shared/': path.join(REPO_ROOT, 'shared'),
  '/sender/': path.join(REPO_ROOT, 'sender'),
  '/receiver/': path.join(REPO_ROOT, 'receiver'),
};

class HelperServer {
  constructor({
    port = 8787,
    host = '127.0.0.1',
    ownDeviceId,
    discovery, // getPeers() ve 'peers-changed' olayı olan nesne
    signal, // send(msg) ve 'message' olayı olan nesne (SignalClient)
    staticDir = path.join(__dirname, '..', 'public'),
    mounts = DEFAULT_MOUNTS,
    tokenTtlMs = 60000,
    helloTimeoutMs = 5000,
  }) {
    this.port = port;
    this.host = host;
    this.ownDeviceId = ownDeviceId;
    this.discovery = discovery;
    this.signal = signal;
    this.staticDir = path.resolve(staticDir);
    this.mounts = Object.entries(mounts).map(([prefix, dir]) => [prefix, path.resolve(dir)]);
    this.tokenTtlMs = tokenTtlMs;
    this.helloTimeoutMs = helloTimeoutMs;

    // noServer: bağlantıyı kendi HTTP sunucumuzda Host/Origin kontrolünden SONRA kabul ediyoruz.
    // maxPayload: SDP sınırı 128 KiB; daha büyük mesajlar bağlantıyı kapatır.
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
    this.tokens = new Map(); // token -> son geçerlilik zamanı (ms)
    this.tabs = new Set(); // LOCAL_READY almış bağlantılar
    this.server = null;

    this._onPeers = (peers) => this._broadcast(this._peerList(peers));
    this._onSignal = (msg) => this._broadcast(msg);
  }

  get allowedHosts() {
    return new Set([`127.0.0.1:${this.port}`, `localhost:${this.port}`]);
  }

  get allowedOrigins() {
    return new Set([`http://127.0.0.1:${this.port}`, `http://localhost:${this.port}`]);
  }

  start() {
    this.server = http.createServer((req, res) => this._onRequest(req, res));
    this.server.on('upgrade', (req, socket, head) => this._onUpgrade(req, socket, head));
    this.discovery?.on('peers-changed', this._onPeers);
    this.signal?.on('message', this._onSignal);

    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, this.host, () => {
        this.port = this.server.address().port; // port 0 verildiyse gerçek port
        resolve(this.port);
      });
    });
  }

  stop() {
    this.discovery?.off('peers-changed', this._onPeers);
    this.signal?.off('message', this._onSignal);
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
    return new Promise((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }

  // ---- HTTP ----

  _onRequest(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    // DNS rebinding koruması: yalnızca 127.0.0.1 / localhost adıyla gelen istekler
    if (!this.allowedHosts.has(req.headers.host)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/tab-token') return this._serveToken(req, res);
    return this._serveStatic(url.pathname, req, res);
  }

  _serveToken(req, res) {
    // Tarayıcı Sec-Fetch-Site gönderiyorsa yalnızca aynı kökenden isteğe izin ver.
    // CORS başlığı eklenmez; başka sitelerdeki sayfalar yanıtı okuyamaz.
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin') {
      res.writeHead(403).end('Forbidden');
      return;
    }
    this._cleanTokens();
    const token = crypto.randomBytes(32).toString('hex');
    this.tokens.set(token, Date.now() + this.tokenTtlMs);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ tabToken: token }));
  }

  _serveStatic(pathname, req, res) {
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }

    // Gizli dosyalar (.env, .git ...) ve node_modules asla sunulmaz
    if (rel.split('/').some((seg) => seg.startsWith('.') || seg === 'node_modules')) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    // "/ui" gibi sonda / olmayan klasör adresini "/ui/"ye yönlendir
    const bare = this.mounts.find(([prefix]) => rel === prefix.slice(0, -1));
    if (bare) {
      res.writeHead(302, { Location: bare[0] }).end();
      return;
    }

    // Hangi klasörden sunulacak? (/ui/, /sender/ ... yoksa helper/public)
    let baseDir = this.staticDir;
    const mount = this.mounts.find(([prefix]) => rel.startsWith(prefix));
    if (mount) {
      baseDir = mount[1];
      rel = '/' + rel.slice(mount[0].length);
    }

    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(baseDir, '.' + rel);
    // Klasör dışına çıkmayı (../) engelle
    if (file !== baseDir && !file.startsWith(baseDir + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Bulunamadı');
        return;
      }
      res.writeHead(200, {
        'Content-Type': CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  }

  _cleanTokens() {
    const now = Date.now();
    for (const [t, exp] of this.tokens) if (exp < now) this.tokens.delete(t);
  }

  // Token tek kullanımlıktır: geçerliyse silinir ve true döner.
  _useToken(token) {
    if (typeof token !== 'string') return false;
    const exp = this.tokens.get(token);
    if (!exp) return false;
    this.tokens.delete(token);
    return exp >= Date.now();
  }

  // ---- /bridge ----

  _onUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://x');
    const reject = (status) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    };

    if (url.pathname !== '/bridge') return reject('404 Not Found');
    if (!this.allowedHosts.has(req.headers.host)) return reject('403 Forbidden');
    if (!this.allowedOrigins.has(req.headers.origin)) return reject('403 Forbidden');

    this.wss.handleUpgrade(req, socket, head, (ws) => this._onBridge(ws));
  }

  _onBridge(ws) {
    let ready = false;
    const helloTimer = setTimeout(() => {
      if (!ready) ws.close(1008, 'LOCAL_HELLO gelmedi');
    }, this.helloTimeoutMs);

    ws.on('error', () => {});
    ws.on('close', () => {
      clearTimeout(helloTimer);
      this.tabs.delete(ws);
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        ws.close(1003, 'yalnızca metin mesajı');
        return;
      }
      const text = data.toString('utf8');
      if (!ready) {
        if (!this._checkHello(text)) {
          ws.close(1008, 'geçersiz LOCAL_HELLO');
          return;
        }
        ready = true;
        clearTimeout(helloTimer);
        this.tabs.add(ws);
        ws.send(JSON.stringify(makeMessage('LOCAL_READY', this.ownDeviceId, { ownDeviceId: this.ownDeviceId })));
        ws.send(JSON.stringify(this._peerList(this.discovery ? this.discovery.getPeers() : [])));
        return;
      }
      this._fromTab(ws, text);
    });
  }

  // LOCAL_HELLO'yu kontrol eder. Ortak zarf alanlarının hepsi kontrol edilir:
  //   v=1, type, messageId (UUID), transferId=null, payload nesne, tabToken 64 hex.
  // deviceId: Sayfa kendi deviceId'sini LOCAL_READY'den önce bilmediği için
  // yalnızca bu mesajda null kabul edilir (bilerek konmuş başlangıç istisnası,
  // ekip sözleşmesinde netleştirilmeli). null değilse bu cihazın deviceId'si olmalı.
  _checkHello(text) {
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > CONTROL_MAX_BYTES) return false;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return false;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
    if (msg.v !== 1 || msg.type !== 'LOCAL_HELLO') return false;
    if (!isUuid(msg.messageId)) return false;
    if (msg.transferId !== null) return false;
    if (msg.deviceId !== null && msg.deviceId !== this.ownDeviceId) return false;
    const p = msg.payload;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
    if (typeof p.tabToken !== 'string' || !/^[0-9a-f]{64}$/.test(p.tabToken)) return false;
    return this._useToken(p.tabToken);
  }

  _fromTab(ws, text) {
    const r = parseEnvelope(text);
    if (!r.ok) {
      ws.send(JSON.stringify(makeError(this.ownDeviceId, r.code, r.reason)));
      return;
    }
    const msg = r.msg;
    if (!TAB_TO_SIGNAL.has(msg.type)) {
      ws.send(JSON.stringify(makeError(this.ownDeviceId, 'INVALID_FRAME', `bu kanalda izin verilmeyen tür: ${msg.type}`, msg.transferId)));
      return;
    }
    if (msg.deviceId !== this.ownDeviceId) {
      ws.send(JSON.stringify(makeError(this.ownDeviceId, 'UNAUTHORIZED', 'deviceId bu cihaza ait değil', msg.transferId)));
      return;
    }
    if (!this.signal || !this.signal.send(msg)) {
      // Hata kodu adı öneridir; ortak protokolde netleştirilmeli.
      ws.send(JSON.stringify(makeError(this.ownDeviceId, 'SIGNAL_UNAVAILABLE', 'sinyalleşme sunucusuna bağlı değil', msg.transferId)));
    }
  }

  _peerList(peers) {
    return makeMessage('PEER_LIST', this.ownDeviceId, { peers });
  }

  _broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const ws of this.tabs) if (ws.readyState === ws.OPEN) ws.send(text);
  }
}

module.exports = { HelperServer };
