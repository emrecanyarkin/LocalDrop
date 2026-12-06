'use strict';

// Çalıştırmak için (proje klasöründe):  node --test "helper/test/*.test.js"

const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { EventEmitter } = require('events');

const WS = require('ws');
const { HelperServer } = require('../src/bridge-server');
const { SignalClient } = require('../src/signal-client');
const { makeMessage } = require('../src/messages');

const OWN = crypto.randomUUID();
const OTHER = crypto.randomUUID();

// ---- küçük yardımcılar ----

function waitFor(emitter, event, predicate = () => true, ms = 3000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      emitter.off(event, on);
      reject(new Error(`'${event}' beklenirken zaman aşımı`));
    }, ms);
    function on(...args) {
      if (!predicate(...args)) return;
      clearTimeout(t);
      emitter.off(event, on);
      resolve(args);
    }
    emitter.on(event, on);
  });
}

// Gelen mesajları biriktirir; nextMsg(type) ile istenen türü bekler.
function collector(ws) {
  const queue = [];
  const em = new EventEmitter();
  ws.on('message', (data) => {
    queue.push(JSON.parse(data.toString()));
    em.emit('msg');
  });
  return async function nextMsg(type, ms = 3000) {
    const end = Date.now() + ms;
    for (;;) {
      const i = queue.findIndex((m) => m.type === type);
      if (i >= 0) return queue.splice(i, 1)[0];
      const left = end - Date.now();
      if (left <= 0) throw new Error(`${type} gelmedi`);
      await waitFor(em, 'msg', () => true, left).catch(() => {});
    }
  };
}

function get(port, pathName, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: pathName, headers, agent: false }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function startHelper({ signalSendResult = true, mounts } = {}) {
  const discovery = new EventEmitter();
  discovery.peers = [];
  discovery.getPeers = () => discovery.peers;

  const signal = new EventEmitter();
  signal.sent = [];
  signal.send = (msg) => {
    signal.sent.push(msg);
    return signalSendResult;
  };

  const server = new HelperServer({ port: 0, ownDeviceId: OWN, discovery, signal, helloTimeoutMs: 1000, ...(mounts ? { mounts } : {}) });
  const port = await server.start();
  return { server, port, discovery, signal };
}

function openBridge(port, origin = `http://127.0.0.1:${port}`) {
  return new Promise((resolve, reject) => {
    const ws = new WS(`ws://127.0.0.1:${port}/bridge`, { origin });
    ws.once('open', () => resolve(ws));
    ws.once('unexpected-response', (req, res) => {
      reject(new Error(`HTTP ${res.statusCode}`));
      req.destroy();
    });
    ws.once('error', reject);
  });
}

async function getToken(port) {
  const r = await get(port, '/tab-token', { Host: `127.0.0.1:${port}` });
  assert.strictEqual(r.status, 200);
  return JSON.parse(r.body).tabToken;
}

function hello(tabToken) {
  return JSON.stringify({ v: 1, type: 'LOCAL_HELLO', messageId: crypto.randomUUID(), deviceId: null, transferId: null, payload: { tabToken } });
}

async function readyBridge(port) {
  const token = await getToken(port);
  const ws = await openBridge(port);
  const next = collector(ws);
  ws.send(hello(token));
  const ready = await next('LOCAL_READY');
  const list = await next('PEER_LIST');
  return { ws, next, ready, list };
}

// ---- HTTP sunucusu ----

test('yabancı Host başlığı reddedilir (DNS rebinding koruması)', async () => {
  const { server, port } = await startHelper();
  assert.strictEqual((await get(port, '/', { Host: 'evil.example:8787' })).status, 403);
  assert.strictEqual((await get(port, '/', { Host: `127.0.0.1:${port}` })).status, 200);
  await server.stop();
});

test('tab-token: başka siteden istek reddedilir, token önbelleğe alınmaz', async () => {
  const { server, port } = await startHelper();
  const bad = await get(port, '/tab-token', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'cross-site' });
  assert.strictEqual(bad.status, 403);
  const ok = await get(port, '/tab-token', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.headers['cache-control'], 'no-store');
  assert.match(JSON.parse(ok.body).tabToken, /^[0-9a-f]{64}$/);
  await server.stop();
});

test('statik dosyada klasör dışına çıkılamaz', async () => {
  const { server, port } = await startHelper();
  for (const p of ['/..%2fsrc%2fmain.js', '/%2e%2e%2fsrc%2fmain.js', '/../src/main.js']) {
    const r = await get(port, p, { Host: `127.0.0.1:${port}` });
    assert.ok(r.status === 403 || r.status === 404, `${p} -> ${r.status}`);
  }
  const r = await get(port, '/..%2fsrc%2fmain.js', { Host: `127.0.0.1:${port}` });
  assert.strictEqual(r.status, 403);
  await server.stop();
});

// ---- /bridge ----

test('bridge: izinsiz Origin reddedilir', async () => {
  const { server, port } = await startHelper();
  await assert.rejects(openBridge(port, 'http://evil.example'), /403/);
  await server.stop();
});

test('bridge: geçerli token ile LOCAL_READY ve PEER_LIST gelir', async () => {
  const { server, port, discovery } = await startHelper();
  discovery.peers = [{ deviceId: OTHER, displayName: 'Ela', ip: '192.168.1.5', lastSeenMs: Date.now() }];
  const { ws, ready, list } = await readyBridge(port);
  assert.strictEqual(ready.payload.ownDeviceId, OWN);
  assert.strictEqual(ready.v, 1);
  assert.deepStrictEqual(list.payload.peers.map((p) => p.displayName), ['Ela']);
  ws.close();
  await server.stop();
});

test('bridge: yanlış veya tekrar kullanılan token ile bağlantı kapanır', async () => {
  const { server, port } = await startHelper();

  const ws1 = await openBridge(port);
  ws1.send(hello('a'.repeat(64)));
  const [code1] = await waitFor(ws1, 'close');
  assert.strictEqual(code1, 1008);

  const token = await getToken(port);
  const ok = await openBridge(port);
  const next = collector(ok);
  ok.send(hello(token));
  await next('LOCAL_READY');

  const ws2 = await openBridge(port);
  ws2.send(hello(token)); // aynı token ikinci kez
  const [code2] = await waitFor(ws2, 'close');
  assert.strictEqual(code2, 1008);

  ok.close();
  await server.stop();
});

test('bridge: LOCAL_HELLO gelmezse zaman aşımıyla kapanır', async () => {
  const { server, port } = await startHelper();
  const ws = await openBridge(port);
  const [code] = await waitFor(ws, 'close', () => true, 3000);
  assert.strictEqual(code, 1008);
  await server.stop();
});

test('bridge: eş listesi değişince yeni PEER_LIST gönderilir', async () => {
  const { server, port, discovery } = await startHelper();
  const { ws, next } = await readyBridge(port);
  const peers = [{ deviceId: OTHER, displayName: 'Yaren', ip: '192.168.1.7', lastSeenMs: Date.now() }];
  discovery.emit('peers-changed', peers);
  const list = await next('PEER_LIST');
  assert.deepStrictEqual(list.payload.peers, peers);
  ws.close();
  await server.stop();
});

test('bridge: sayfa mesajları S\'ye iletilir, S mesajları sayfaya gelir', async () => {
  const { server, port, signal } = await startHelper();
  const { ws, next } = await readyBridge(port);

  const offer = makeMessage('FILE_OFFER', OWN, { toDeviceId: OTHER, fileName: 'a.txt', size: 1, mime: 'text/plain', chunkSize: 32768, totalChunks: 1, sha256: 'a'.repeat(64) }, crypto.randomUUID());
  ws.send(JSON.stringify(offer));
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(signal.sent.length, 1);
  assert.strictEqual(signal.sent[0].messageId, offer.messageId);

  const accept = makeMessage('ACCEPT', OTHER, {}, offer.transferId);
  signal.emit('message', accept);
  const got = await next('ACCEPT');
  assert.strictEqual(got.messageId, accept.messageId);

  ws.close();
  await server.stop();
});

test('bridge: başka deviceId, izinsiz tür ve bozuk JSON hata döndürür', async () => {
  const { server, port, signal } = await startHelper();
  const { ws, next } = await readyBridge(port);

  ws.send(JSON.stringify(makeMessage('ICE', OTHER, { toDeviceId: OTHER, candidate: null })));
  assert.strictEqual((await next('ERROR')).payload.code, 'UNAUTHORIZED');

  ws.send(JSON.stringify(makeMessage('REGISTER', OWN, {})));
  assert.strictEqual((await next('ERROR')).payload.code, 'INVALID_FRAME');

  ws.send('{bozuk');
  assert.strictEqual((await next('ERROR')).payload.code, 'INVALID_FRAME');

  ws.send(JSON.stringify({ ...makeMessage('ICE', OWN, {}), v: 2 }));
  assert.strictEqual((await next('ERROR')).payload.code, 'UNSUPPORTED_VERSION');

  assert.strictEqual(signal.sent.length, 0);
  ws.close();
  await server.stop();
});

test('bridge: S bağlı değilse SIGNAL_UNAVAILABLE hatası döner', async () => {
  const { server, port } = await startHelper({ signalSendResult: false });
  const { ws, next } = await readyBridge(port);
  ws.send(JSON.stringify(makeMessage('CANCEL', OWN, { code: 'USER', reason: 'iptal' }, crypto.randomUUID())));
  assert.strictEqual((await next('ERROR')).payload.code, 'SIGNAL_UNAVAILABLE');
  ws.close();
  await server.stop();
});

// ---- WSS istemcisi (sahte S ile) ----

function makeCerts() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-cert-'));
  const run = (args) => execFileSync('openssl', args, { cwd: dir, stdio: 'ignore' });
  const ext = path.join(dir, 'ext.cnf');
  fs.writeFileSync(ext, 'subjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\n');
  run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '1', '-subj', '/CN=LocalDrop Test CA']);
  run(['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 's.key', '-out', 's.csr', '-subj', '/CN=127.0.0.1']);
  run(['x509', '-req', '-in', 's.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 's.pem', '-days', '1', '-extfile', ext]);
  run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'other.key', '-out', 'other.pem', '-days', '1', '-subj', '/CN=Baska CA']);
  const read = (f) => fs.readFileSync(path.join(dir, f));
  return { ca: read('ca.pem'), key: read('s.key'), cert: read('s.pem'), otherCa: read('other.pem') };
}

let certs = null;
try {
  certs = makeCerts();
} catch {
  certs = null; // openssl yoksa WSS testleri atlanır
}

const TOKEN = 'b'.repeat(64);

// Basit sahte S: REGISTER'ı kontrol eder, REGISTERED döner; diğer mesajları geri yollar.
async function startFakeS() {
  const server = https.createServer({ key: certs.key, cert: certs.cert });
  const wss = new WS.WebSocketServer({ server });
  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      const text = data.toString();
      const m = JSON.parse(text);
      if (m.type === 'REGISTER') {
        if (m.payload.deviceToken !== TOKEN) {
          ws.send(JSON.stringify(makeMessage('ERROR', crypto.randomUUID(), { code: 'UNAUTHORIZED', reason: 'token' })));
          return ws.close(1008, 'yetkisiz');
        }
        ws.send(JSON.stringify(makeMessage('REGISTERED', crypto.randomUUID(), { registeredDeviceId: m.deviceId, sessionId: crypto.randomUUID(), heartbeatMs: 10000 })));
      } else {
        ws.send(text);
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `wss://127.0.0.1:${server.address().port}/signal` };
}

test('S istemcisi: WSS + rootCA ile kaydolur ve mesaj alışverişi yapar', { skip: !certs && 'openssl yok' }, async () => {
  const { server, url } = await startFakeS();
  const c = new SignalClient({ url, ca: certs.ca, deviceId: OWN, deviceToken: TOKEN, displayName: 'Zeynep' });
  c.on('error', () => {});
  const registered = waitFor(c, 'registered');
  c.start();
  const [p] = await registered;
  assert.strictEqual(p.registeredDeviceId, OWN);

  const msg = makeMessage('SDP_OFFER', OWN, { toDeviceId: OTHER, sdp: 'v=0' }, crypto.randomUUID());
  const back = waitFor(c, 'message');
  assert.ok(c.send(msg));
  const [got] = await back;
  assert.strictEqual(got.messageId, msg.messageId);

  c.stop();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

test('S istemcisi: güvenilmeyen sertifikaya bağlanmaz', { skip: !certs && 'openssl yok' }, async () => {
  const { server, url } = await startFakeS();
  const c = new SignalClient({ url, ca: certs.otherCa, deviceId: OWN, deviceToken: TOKEN, displayName: 'Zeynep' });
  const err = waitFor(c, 'error');
  c.start();
  const [e] = await err;
  assert.match(e.message, /certificate|self.signed|issuer/i);
  assert.strictEqual(c.registered, false);
  c.stop();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

test('S istemcisi: yanlış token ile kayıt olmaz', { skip: !certs && 'openssl yok' }, async () => {
  const { server, url } = await startFakeS();
  const c = new SignalClient({ url, ca: certs.ca, deviceId: OWN, deviceToken: 'c'.repeat(64), displayName: 'Zeynep' });
  const err = waitFor(c, 'error', (e) => /UNAUTHORIZED/.test(e.message));
  c.start();
  await err;
  assert.strictEqual(c.registered, false);
  c.stop();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});


// ---- Emrecan'ın incelemesinden gelen düzeltmeler ----

test('S istemcisi: yalnızca wss:// kabul edilir (token şifresiz gitmez)', () => {
  const base = { ca: undefined, deviceId: OWN, deviceToken: TOKEN, displayName: 'Zeynep' };
  for (const url of ['ws://192.168.1.10:8443/signal', 'http://192.168.1.10:8443/signal', 'bozuk-adres', '']) {
    assert.throws(() => new SignalClient({ ...base, url }), /wss:\/\//, url);
  }
  assert.doesNotThrow(() => new SignalClient({ ...base, url: 'wss://192.168.1.10:8443/signal' }));
});

test('yapılandırma: ws:// sinyalleşme adresi reddedilir', () => {
  const { loadConfig } = require('../src/main');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-cfg-'));
  const file = path.join(dir, 'c.json');
  fs.writeFileSync(file, JSON.stringify({
    deviceId: OWN, displayName: 'Zeynep', signallingUrl: 'ws://192.168.1.10:8443/signal',
    deviceToken: TOKEN, caFile: 'rootCA.pem',
  }));
  assert.throws(() => loadConfig(file), /wss:\/\//);
});

test('bridge: LOCAL_HELLO ortak alanları eksik/hatalıysa bağlantı kapanır', async () => {
  const { server, port } = await startHelper();
  const base = (token) => ({ v: 1, type: 'LOCAL_HELLO', messageId: crypto.randomUUID(), deviceId: null, transferId: null, payload: { tabToken: token } });
  const bad = [
    (m) => delete m.messageId,
    (m) => (m.messageId = 'uuid-degil'),
    (m) => delete m.transferId,
    (m) => (m.transferId = crypto.randomUUID()),
    (m) => (m.deviceId = OTHER), // başka cihazın kimliği
    (m) => (m.v = 2),
    (m) => (m.payload = []),
    (m) => (m.payload.tabToken = 'kisa'),
  ];
  for (const change of bad) {
    const m = base(await getToken(port));
    change(m);
    const ws = await openBridge(port);
    ws.send(JSON.stringify(m));
    const [code] = await waitFor(ws, 'close');
    assert.strictEqual(code, 1008, change.toString());
  }

  // deviceId null veya bu cihazın kendi deviceId'si ise kabul edilir
  for (const deviceId of [null, OWN]) {
    const m = { ...base(await getToken(port)), deviceId };
    const ws = await openBridge(port);
    const next = collector(ws);
    ws.send(JSON.stringify(m));
    await next('LOCAL_READY');
    ws.close();
  }
  await server.stop();
});

test('S istemcisi: S\'nin WebSocket ping\'ine pong verir (Emrecan\'ın heartbeat yöntemi)', { skip: !certs && 'openssl yok' }, async () => {
  const server = https.createServer({ key: certs.key, cert: certs.cert });
  const wss = new WS.WebSocketServer({ server });
  const gotPong = new Promise((resolve) => {
    wss.on('connection', (ws) => {
      ws.on('pong', () => resolve(true));
      ws.on('message', (data) => {
        const m = JSON.parse(data.toString());
        if (m.type === 'REGISTER') {
          ws.send(JSON.stringify(makeMessage('REGISTERED', crypto.randomUUID(), { registeredDeviceId: m.deviceId, sessionId: crypto.randomUUID(), heartbeatMs: 10000 })));
          ws.ping();
        }
      });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const c = new SignalClient({ url: `wss://127.0.0.1:${server.address().port}/signal`, ca: certs.ca, deviceId: OWN, deviceToken: TOKEN, displayName: 'Zeynep' });
  c.on('error', () => {});
  c.start();
  assert.strictEqual(await gotPong, true);
  c.stop();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

test('bridge: ikili (binary) mesaj kabul edilmez', async () => {
  const { server, port } = await startHelper();
  const ws = await openBridge(port);
  ws.send(Buffer.from([1, 2, 3]));
  const [code] = await waitFor(ws, 'close');
  assert.strictEqual(code, 1003);
  await server.stop();
});

test('statik: ui/, shared/ gibi klasörler aynı kökenden sunulur; gizli dosyalar sunulmaz', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-mount-'));
  const ui = path.join(root, 'ui');
  const shared = path.join(root, 'shared');
  fs.mkdirSync(ui);
  fs.mkdirSync(shared);
  fs.mkdirSync(path.join(shared, 'node_modules'));
  fs.writeFileSync(path.join(ui, 'index.html'), '<h1>Ela UI</h1>');
  fs.writeFileSync(path.join(ui, '.env'), 'GIZLI=1');
  fs.writeFileSync(path.join(shared, 'protocol.mjs'), 'export const v = 1;');
  fs.writeFileSync(path.join(shared, 'node_modules', 'x.js'), 'x');
  fs.writeFileSync(path.join(root, 'gizli.json'), '{}');

  const { server, port } = await startHelper({ mounts: { '/ui/': ui, '/shared/': shared } });
  const H = { Host: `127.0.0.1:${port}` };

  const page = await get(port, '/ui/', H);
  assert.strictEqual(page.status, 200);
  assert.match(page.body, /Ela UI/);

  const mod = await get(port, '/shared/protocol.mjs', H);
  assert.strictEqual(mod.status, 200);
  assert.match(mod.headers['content-type'], /javascript/);

  const redirect = await get(port, '/ui', H);
  assert.strictEqual(redirect.status, 302);
  assert.strictEqual(redirect.headers.location, '/ui/');

  assert.strictEqual((await get(port, '/ui/.env', H)).status, 403);
  assert.strictEqual((await get(port, '/shared/node_modules/x.js', H)).status, 403);
  assert.strictEqual((await get(port, '/ui/..%2fgizli.json', H)).status, 403);
  assert.strictEqual((await get(port, '/', H)).status, 200); // helper test sayfası hâlâ kökte
  await server.stop();
});
