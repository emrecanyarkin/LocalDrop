'use strict';

// Çalıştırmak için (proje klasöründe):  node --test "helper/test/*.test.js"

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const u = require('../src/discovery-utils');
const { Discovery } = require('../src/discovery');

const ID_A = crypto.randomUUID();
const ID_B = crypto.randomUUID();
const RINFO = { address: '192.168.1.42', port: 45890 };

test('broadcast adresi doğru hesaplanır', () => {
  assert.strictEqual(u.computeBroadcast('192.168.1.23', '255.255.255.0'), '192.168.1.255');
  assert.strictEqual(u.computeBroadcast('10.0.5.7', '255.255.0.0'), '10.0.255.255');
  assert.strictEqual(u.computeBroadcast('172.16.3.9', '255.255.252.0'), '172.16.3.255');
});

test('alt ağ karşılaştırması', () => {
  assert.ok(u.sameSubnet('192.168.1.5', '192.168.1.200', '255.255.255.0'));
  assert.ok(!u.sameSubnet('192.168.2.5', '192.168.1.200', '255.255.255.0'));
});

test('arayüz seçimi loopback içermez ve isimle seçilebilir', () => {
  const fake = {
    lo0: [{ family: 'IPv4', address: '127.0.0.1', netmask: '255.0.0.0', internal: true }],
    en0: [{ family: 'IPv4', address: '192.168.1.23', netmask: '255.255.255.0', internal: false }],
    en1: [{ family: 'IPv4', address: '10.0.0.4', netmask: '255.255.255.0', internal: false }],
  };
  assert.strictEqual(u.selectInterface(undefined, fake).name, 'en0');
  assert.strictEqual(u.selectInterface('en1', fake).broadcast, '10.0.0.255');
  assert.throws(() => u.selectInterface('yok', fake), /bulunamadı/);
  assert.throws(() => u.selectInterface(undefined, { lo0: fake.lo0 }), /bulunamadı/);
});

test('HELLO oluşturulur ve geri çözülür; IP kaynak adresten alınır', () => {
  const buf = u.buildDiscoveryMessage('HELLO', ID_A, 'Zeynep Mac');
  const msg = JSON.parse(buf.toString());
  assert.strictEqual(msg.v, 1);
  assert.strictEqual(msg.transferId, null);
  assert.deepStrictEqual(msg.payload, { app: 'LocalDrop', displayName: 'Zeynep Mac', signallingId: ID_A });
  assert.ok(buf.length <= 1024);

  const parsed = u.parseDiscoveryMessage(buf, RINFO);
  assert.deepStrictEqual(parsed, { type: 'HELLO', deviceId: ID_A, displayName: 'Zeynep Mac', ip: '192.168.1.42' });
});

test('geçersiz mesajlar reddedilir', () => {
  const good = JSON.parse(u.buildDiscoveryMessage('HELLO', ID_A, 'X').toString());
  const enc = (o) => Buffer.from(JSON.stringify(o));
  const variant = (fn) => {
    const m = structuredClone(good);
    fn(m);
    return enc(m);
  };

  assert.strictEqual(u.parseDiscoveryMessage(Buffer.from('bozuk json'), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.v = 2)), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.type = 'FILE_OFFER')), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.payload.app = 'Baska')), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.payload.signallingId = ID_B)), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.payload.displayName = '')), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.payload.displayName = 'a'.repeat(65))), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.deviceId = 'uuid-degil')), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(variant((m) => (m.transferId = ID_B)), RINFO), null);
  assert.strictEqual(u.parseDiscoveryMessage(Buffer.alloc(1025, 32), RINFO), null);
});

test('hatalı deviceId/displayName ile mesaj oluşturulmaz', () => {
  assert.throws(() => u.buildDiscoveryMessage('HELLO', 'abc', 'X'));
  assert.throws(() => u.buildDiscoveryMessage('HELLO', ID_A, ''));
  assert.throws(() => u.buildDiscoveryMessage('PING', ID_A, 'X'));
});

// Ağ olmadan Discovery mantığını test etmek için mesajı doğrudan veriyoruz.
function fakeDiscovery(opts = {}) {
  const d = new Discovery({ deviceId: ID_A, displayName: 'Ben', timeoutMs: 50, ...opts });
  d.iface = { name: 'en0', address: '192.168.1.10', netmask: '255.255.255.0', broadcast: '192.168.1.255' };
  return d;
}

test('eş eklenir, kendi mesajı ve başka alt ağ yok sayılır', () => {
  const d = fakeDiscovery();
  const joined = [];
  d.on('peer-joined', (p) => joined.push(p));

  d._onMessage(u.buildDiscoveryMessage('HELLO', ID_A, 'Ben'), { address: '192.168.1.10' });
  d._onMessage(u.buildDiscoveryMessage('HELLO', ID_B, 'Diğer'), { address: '10.9.9.9' });
  assert.strictEqual(d.getPeers().length, 0);

  d._onMessage(u.buildDiscoveryMessage('HELLO', ID_B, 'Diğer'), { address: '192.168.1.42' });
  d._onMessage(u.buildDiscoveryMessage('HELLO', ID_B, 'Diğer'), { address: '192.168.1.42' });
  assert.strictEqual(joined.length, 1);
  const [peer] = d.getPeers();
  assert.strictEqual(peer.ip, '192.168.1.42');
  assert.strictEqual(typeof peer.lastSeenMs, 'number');
});

test('GOODBYE ile eş hemen çıkar', () => {
  const d = fakeDiscovery();
  const left = [];
  d.on('peer-left', (p, reason) => left.push(reason));
  d._onMessage(u.buildDiscoveryMessage('HELLO', ID_B, 'Diğer'), { address: '192.168.1.42' });
  d._onMessage(u.buildDiscoveryMessage('GOODBYE', ID_B, 'Diğer'), { address: '192.168.1.42' });
  assert.deepStrictEqual(left, ['goodbye']);
  assert.strictEqual(d.getPeers().length, 0);
});

test('zaman aşımında eş çıkar', async () => {
  const d = fakeDiscovery({ timeoutMs: 30 });
  const left = [];
  d.on('peer-left', (p, reason) => left.push(reason));
  d._onMessage(u.buildDiscoveryMessage('HELLO', ID_B, 'Diğer'), { address: '192.168.1.42' });
  d._checkTimeouts();
  assert.strictEqual(d.getPeers().length, 1);
  await new Promise((r) => setTimeout(r, 60));
  d._checkTimeouts();
  assert.deepStrictEqual(left, ['timeout']);
});

test('otomatik arayüz seçimi sanal arayüzleri atlar (Windows/VirtualBox/Hyper-V)', () => {
  const ipv4 = (address) => [{ family: 'IPv4', address, netmask: '255.255.255.0', internal: false }];
  const win = {
    'vEthernet (WSL)': ipv4('172.28.16.1'),
    'VirtualBox Host-Only Network': ipv4('192.168.56.1'),
    'Wi-Fi': ipv4('172.20.10.4'),
  };
  assert.strictEqual(u.selectInterface(undefined, win).name, 'Wi-Fi');
  const mac = { utun3: ipv4('10.8.0.2'), bridge100: ipv4('192.168.64.1'), en0: ipv4('172.20.10.3') };
  assert.strictEqual(u.selectInterface(undefined, mac).name, 'en0');
});
