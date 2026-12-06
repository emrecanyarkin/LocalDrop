import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { setupLocal } from '../scripts/setup-local.js';
import { createSignalingServer } from '../src/server.js';
import { envelope, parseControl } from '../src/protocol.js';

let dir, config, tls, ca;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'localdrop-signaling-'));
  const path = join(dir, 'certs');
  config = await setupLocal({ directory: path, openssl: process.env.OPENSSL_BIN ?? 'openssl' });
  tls = { key: await readFile(join(path, 'server.key')), cert: await readFile(join(path, 'server.pem')) };
  ca = await readFile(join(path, 'rootCA.pem'));
});
after(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

async function fixture(t, extra = {}) {
  const logs = [];
  const server = createSignalingServer({ ...config, tls, port: 0, log: e => logs.push(e), ...extra });
  const address = await server.start();
  const clients = [];
  t.after(async () => { for (const c of clients) c.ws.terminate(); await server.stop(); });
  async function connect(device = null, options = {}) {
    const ws = new WebSocket(`wss://127.0.0.1:${address.port}${options.path ?? '/signal'}`, { ca, ...options });
    const queue = [], waiters = [];
    let error;
    ws.on('error', e => { error = e; });
    ws.on('message', data => {
      const m = JSON.parse(data.toString());
      const waiter = waiters.shift(); if (waiter) waiter(m); else queue.push(m);
    });
    const client = {
      ws,
      send: m => ws.send(JSON.stringify(m)),
      next: () => queue.length ? Promise.resolve(queue.shift()) : new Promise((res, rej) => {
        const timer = setTimeout(() => { const i=waiters.indexOf(done); if(i>=0) waiters.splice(i,1); rej(error ?? new Error('Mesaj zaman aşımı')); }, 2000);
        const done = m => { clearTimeout(timer); res(m); }; waiters.push(done);
      }),
      close: () => new Promise(res => { if(ws.readyState === WebSocket.CLOSED) return res(); ws.once('close',res); ws.close(); }),
    };
    clients.push(client);
    await new Promise((res, rej) => { ws.once('open',res); ws.once('error',rej); });
    if (device) {
      client.send(envelope(device.deviceId,'REGISTER',null,{displayName:device.displayName,deviceToken:device.deviceToken}));
      client.registered = await client.next();
    }
    return client;
  }
  return { server, connect, logs, address };
}
function offer(a,b,id=randomUUID()) {
  return envelope(a.deviceId,'FILE_OFFER',id,{toDeviceId:b.deviceId,fileName:'a.txt',size:1,mime:'text/plain',chunkSize:32768,totalChunks:1,sha256:'0'.repeat(64)});
}
async function accepted(f) {
  const [a,b] = config.devices;
  const A=await f.connect(a), B=await f.connect(b), m=offer(a,b);
  A.send(m); assert.equal((await B.next()).type,'FILE_OFFER');
  B.send(envelope(b.deviceId,'ACCEPT',m.transferId)); assert.equal((await A.next()).type,'ACCEPT');
  return {A,B,a,b,id:m.transferId};
}

test('WSS: REGISTER, teklif, boş ACCEPT, SDP/ICE ve iptal doğru eşe gider',async t=>{
  const f=await fixture(t), {A,B,a,b,id}=await accepted(f);
  assert.equal(A.registered.type,'REGISTERED');
  assert.equal(A.registered.payload.heartbeatMs,10000);
  A.send(envelope(a.deviceId,'SDP_OFFER',id,{toDeviceId:b.deviceId,sdp:'v=0\r\n'}));
  assert.equal((await B.next()).type,'SDP_OFFER');
  B.send(envelope(b.deviceId,'SDP_ANSWER',id,{toDeviceId:a.deviceId,sdp:'v=0\r\n'}));
  assert.equal((await A.next()).type,'SDP_ANSWER');
  A.send(envelope(a.deviceId,'ICE',id,{toDeviceId:b.deviceId,candidate:null}));
  assert.equal((await B.next()).type,'ICE');
  A.send(envelope(a.deviceId,'CANCEL',id,{code:'USER_CANCEL',reason:'İptal'}));
  assert.equal((await B.next()).type,'CANCEL');
  assert.equal(f.server.snapshot().transfers,0);
  const text=JSON.stringify(f.logs);
  for(const d of config.devices) assert.ok(!text.includes(d.deviceToken));
  assert.ok(!text.includes('a.txt')); assert.ok(!text.includes('v=0'));
});
test('yanlış token UNAUTHORIZED; kayıtsız cihaz yönlendiremez',async t=>{
  const f=await fixture(t), [a,b]=config.devices;
  const bad=await f.connect({...a,deviceToken:'0'.repeat(64)});
  assert.equal(bad.registered.payload.code,'UNAUTHORIZED');
  const c=await f.connect();c.send(offer(a,b));
  assert.equal((await c.next()).payload.code,'UNAUTHORIZED');
});
test('kayıtlı cihaz başka deviceId kullanamaz; çevrimdışı hedef raporlanır',async t=>{
  const f=await fixture(t), [a,b]=config.devices, A=await f.connect(a);
  A.send(offer(b,a));assert.equal((await A.next()).payload.code,'UNAUTHORIZED');
  A.send(offer(a,b));assert.equal((await A.next()).payload.code,'PEER_OFFLINE');
});
test('onay öncesi SDP reddedilir; REJECT kontrol kaydını temizler',async t=>{
  const f=await fixture(t), [a,b]=config.devices, A=await f.connect(a), B=await f.connect(b), m=offer(a,b);
  A.send(m);await B.next();
  A.send(envelope(a.deviceId,'SDP_OFFER',m.transferId,{toDeviceId:b.deviceId,sdp:'v=0'}));
  assert.equal((await A.next()).payload.code,'INVALID_STATE');
  B.send(envelope(b.deviceId,'REJECT',m.transferId,{reason:'Hayır'}));
  assert.equal((await A.next()).type,'REJECT'); assert.equal(f.server.snapshot().transfers,0);
});
test('üçüncü cihaz aktarımı iptal edemez; yanlış hedefe ICE yönlendirilemez',async t=>{
  const f=await fixture(t), {A,a,id}=await accepted(f), c=config.devices[2], C=await f.connect(c);
  C.send(envelope(c.deviceId,'CANCEL',id,{code:'X',reason:'X'}));assert.equal((await C.next()).payload.code,'UNAUTHORIZED');
  A.send(envelope(a.deviceId,'ICE',id,{toDeviceId:c.deviceId,candidate:null}));assert.equal((await A.next()).payload.code,'UNAUTHORIZED');
});
test('eski socket kapanışı yeni doğrulanmış oturumu silemez',async t=>{
  const f=await fixture(t), [a,b]=config.devices, old=await f.connect(a), B=await f.connect(b);
  const oldClosed=new Promise(res=>old.ws.once('close',res));
  const fresh=await f.connect(a);await oldClosed;
  assert.equal(f.server.snapshot().sessions,2);
  const m=offer(b,a);B.send(m);assert.equal((await fresh.next()).type,'FILE_OFFER');
});
test('alıcının ayrılması göndericiye bildirilir ve transfer kaydı silinir',async t=>{
  const f=await fixture(t), {A,B}=await accepted(f);
  await B.close();assert.equal((await A.next()).payload.code,'PEER_OFFLINE');
  assert.equal(f.server.snapshot().transfers,0);
});
test('sahte saat ile 30 sn heartbeat zaman aşımı ve kayıt süresi temizliği',async t=>{
  let time=1000;
  const f=await fixture(t,{now:()=>time}), A=await f.connect(config.devices[0]);
  const closed=new Promise(res=>A.ws.once('close',res));time+=30000;f.server.sweep();await closed;
  assert.equal(f.server.snapshot().sessions,0);
  const guest=await f.connect();const guestClosed=new Promise(res=>guest.ws.once('close',res));
  time+=10000;f.server.sweep();await guestClosed;
});
test('ping/pong yanıtı oturumu canlı tutar',async t=>{
  let time=1000;
  const f=await fixture(t,{now:()=>time}), A=await f.connect(config.devices[0]);
  const pingSeen=new Promise(res=>A.ws.once('ping',res));time+=20000;f.server.sweep();await pingSeen;
  // Aynı bağlantıda ping'den sonra gelen REGISTER hata yanıtı, pong'un işlenmesi için bariyer olur.
  A.send(envelope(config.devices[0].deviceId,'REGISTER',null,{displayName:'A',deviceToken:config.devices[0].deviceToken}));
  await A.next(); time+=20000;f.server.sweep();
  assert.equal(f.server.snapshot().sessions,1);
});
test('kontrol kayıtları TTL ile süpürülür',async t=>{
  let time=1000;
  const f=await fixture(t,{now:()=>time,transferTtlMs:5}); await accepted(f);
  time+=6;f.server.sweep();assert.equal(f.server.snapshot().transfers,0);
});
test('ikili dosya, ACK ve bozuk JSON S tarafından reddedilir',async t=>{
  const f=await fixture(t), A=await f.connect(config.devices[0]);
  A.ws.send(Buffer.from([1,2,3]));assert.equal((await A.next()).payload.code,'INVALID_FRAME');
  A.ws.send('{oops');assert.equal((await A.next()).payload.code,'INVALID_FRAME');
  A.send(envelope(config.devices[0].deviceId,'ACK',randomUUID(),{nextIndex:1}));assert.equal((await A.next()).payload.code,'INVALID_FRAME');
});
test('JSON/alan/sürüm/boyut sınırları; S dosya içeriği alanı kabul etmez',()=>{
  const [a,b]=config.devices;
  const check=m=>parseControl(Buffer.from(JSON.stringify(m)));
  let m=offer(a,b);m.v=2;assert.throws(()=>check(m),{code:'UNSUPPORTED_VERSION'});
  m=offer(a,b);m.payload.size=0;assert.throws(()=>check(m),{code:'INVALID_FRAME'});
  m=offer(a,b);m.payload.size=104857601;assert.throws(()=>check(m),{code:'INVALID_FRAME'});
  m=offer(a,b);m.payload.fileName='../secret';assert.throws(()=>check(m),{code:'INVALID_FRAME'});
  m=offer(a,b);m.payload.fileData='ABC';assert.throws(()=>check(m),{code:'INVALID_FRAME'});
  m=offer(a,b);m.payload.totalChunks=99;assert.throws(()=>check(m),{code:'INVALID_FRAME'});
  m=envelope(a.deviceId,'SDP_OFFER',randomUUID(),{toDeviceId:b.deviceId,sdp:'a'.repeat(128*1024)});
  assert.throws(()=>check(m),{code:'INVALID_FRAME'});
});
test('TLS güveni ve IP SAN denetlenir; CA olmadan sertifika kabul edilmez',async t=>{
  const f=await fixture(t);
  await assert.rejects(f.connect(null,{ca:undefined}));
  await assert.rejects(f.connect(null,{servername:'wrong.localdrop.test'}),{code:'ERR_TLS_CERT_ALTNAME_INVALID'});
});
test('yanlış WebSocket yolu 404 döndürür',async t=>{
  const f=await fixture(t);await assert.rejects(f.connect(null,{path:'/wrong'}),/404/);
});
test('16 KiB kontrol sınırı SDP dışına uygulanır; eksik/ek alan reddedilir',()=>{
  const [a,b]=config.devices;
  const check=m=>parseControl(Buffer.from(JSON.stringify(m)));
  const big=offer(a,b);big.payload.mime='a'.repeat(17000);
  assert.throws(()=>check(big),{code:'INVALID_FRAME'});
  const missing=offer(a,b);delete missing.messageId;assert.throws(()=>check(missing),{code:'INVALID_FRAME'});
  const extra=offer(a,b);extra.data='gizli dosya';assert.throws(()=>check(extra),{code:'INVALID_FRAME'});
});
test('transfer kapasitesi ve mesaj hız sınırı kaynak tüketimini sınırlar',async t=>{
  const f=await fixture(t,{maxTransfers:1}), [a,b]=config.devices;
  const A=await f.connect(a),B=await f.connect(b);
  A.send(offer(a,b));await B.next();
  A.send(offer(a,b));assert.equal((await A.next()).payload.code,'SERVER_BUSY');
  // İlk kayıt + iki teklif sayıldı. 197 kayıtsız tür, pencere sayısını 200'e getirir.
  for(let i=0;i<197;i++) A.ws.send('{}');
  for(let i=0;i<197;i++) assert.equal((await A.next()).payload.code,'INVALID_FRAME');
  A.ws.send('{}');assert.equal((await A.next()).payload.code,'RATE_LIMITED');
});


// Ela ile eşleştirilen aktarım dışı CANCEL/ERROR davranışı.
test('CANCEL/ERROR null veya UUID kabul eder; alan ve sınır denetimleri korunur', () => {
  const a = config.devices[0];
  const check = m => parseControl(Buffer.from(JSON.stringify(m)));
  for (const type of ['CANCEL', 'ERROR']) {
    for (const id of [null, randomUUID()]) {
      const good = envelope(a.deviceId, type, id, { code: 'X'.repeat(64), reason: '' });
      assert.equal(check(good).transferId, id);
      good.payload.reason = 'x'.repeat(256); assert.doesNotThrow(() => check(good));
      for (const payload of [
        {code:'', reason:''}, {code:'x'.repeat(65),reason:''},
        {code:'X',reason:'x'.repeat(257)}, {code:'X'},
        {code:'X',reason:'',toDeviceId:a.deviceId},
      ]) assert.throws(() => check(envelope(a.deviceId, type, id, payload)), {code:'INVALID_FRAME'});
    }
    for (const id of ['', 0, {}, 'not-a-uuid']) {
      assert.throws(() => check(envelope(a.deviceId,type,id,{code:'X',reason:''})),{code:'INVALID_FRAME'});
    }
  }
  const m = offer(a,config.devices[1]);m.transferId=null;
  assert.throws(() => check(m),{code:'INVALID_FRAME'});
});

for (const type of ['CANCEL','ERROR']) {
  test(`${type} null: karşıya iletilmez, yanıt döngüsü oluşmaz ve açık aktarım korunur`,async t=>{
    const f=await fixture(t),{A,B,a,b,id}=await accepted(f);
    const incoming=[]; A.ws.on('message',raw=>incoming.push(JSON.parse(raw)));
    A.send(envelope(a.deviceId,type,null,{code:'NOTICE',reason:a.deviceToken}));
    // Aynı socket'teki sonraki ICE mesajının B'ye ulaşması işlem sırası bariyeridir.
    A.send(envelope(a.deviceId,'ICE',id,{toDeviceId:b.deviceId,candidate:null}));
    assert.equal((await B.next()).type,'ICE');
    assert.equal(f.server.snapshot().transfers,1);
    assert.equal(incoming.length,0);
    assert.ok(f.logs.some(e=>e.event==='notice'&&e.type===type));
    assert.ok(!JSON.stringify(f.logs).includes(a.deviceToken));
    A.send(envelope(a.deviceId,'CANCEL',id,{code:'END',reason:''}));
    assert.equal((await B.next()).type,'CANCEL');
    assert.equal(f.server.snapshot().transfers,0);
  });
  test(`${type} null: kayıt öncesi ve başka cihaz kimliğiyle gönderim yetkisizdir`,async t=>{
    const f=await fixture(t),{A,a,b}=await accepted(f),guest=await f.connect();
    guest.send(envelope(a.deviceId,type,null,{code:'X',reason:''}));
    assert.equal((await guest.next()).payload.code,'UNAUTHORIZED');
    A.send(envelope(b.deviceId,type,null,{code:'X',reason:''}));
    assert.equal((await A.next()).payload.code,'UNAUTHORIZED');
    assert.equal(f.server.snapshot().transfers,1);
  });
  test(`${type} UUID: doğru eşe iletilir; bilinmeyen aktarım hatası korunur`,async t=>{
    const f=await fixture(t),{A,B,a,id}=await accepted(f);
    A.send(envelope(a.deviceId,type,id,{code:'END',reason:''}));
    assert.equal((await B.next()).type,type);assert.equal(f.server.snapshot().transfers,0);
    A.send(envelope(a.deviceId,type,randomUUID(),{code:'END',reason:''}));
    assert.equal((await A.next()).payload.code,'TRANSFER_NOT_FOUND');
  });
}

for (const type of ['CANCEL', 'ERROR']) {
  test(`${type} UUID: kayıtlı üçüncü cihaz mevcut aktarımı etkileyemez`, async t => {
    const f = await fixture(t), { A, B, a, b, id } = await accepted(f);
    const stranger = config.devices[2], C = await f.connect(stranger);
    C.send(envelope(stranger.deviceId, type, id, { code: 'X', reason: '' }));
    assert.equal((await C.next()).payload.code, 'UNAUTHORIZED');
    assert.equal(f.server.snapshot().transfers, 1);
    A.send(envelope(a.deviceId, 'ICE', id, { toDeviceId: b.deviceId, candidate: null }));
    assert.equal((await B.next()).type, 'ICE');
  });
}
