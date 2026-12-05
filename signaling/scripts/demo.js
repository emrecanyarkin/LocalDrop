// Aynı makinede iki sahte yardımcı cihaz. Dosya/WebRTC aktarımı yapmaz.
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { envelope } from '../src/protocol.js';

async function connect(url, ca, device) {
  const socket = new WebSocket(url, { ca, rejectUnauthorized: true });
  const queue = [];
  const waiters = [];
  socket.on('message', data => {
    const message = JSON.parse(data.toString());
    if (waiters.length) waiters.shift()(message); else queue.push(message);
  });
  const next = () => queue.length ? Promise.resolve(queue.shift()) : new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('Yanıt zaman aşımı.')), 5000);
    waiters.push(value => { clearTimeout(timer); res(value); });
  });
  try {
    await new Promise((res, rej) => { socket.once('open', res); socket.once('error', rej); });
    socket.on('error', () => {});
    socket.send(JSON.stringify(envelope(device.deviceId, 'REGISTER', null, { displayName: device.displayName, deviceToken: device.deviceToken })));
    const registered = await next();
    if (registered.type !== 'REGISTERED') throw new Error('Cihaz kayıt olamadı.');
    return { socket, next, send: m => socket.send(JSON.stringify(m)) };
  } catch (e) { socket.terminate(); throw e; }
}

const clients = [];
try {
  const configPath = resolve(process.argv[2] ?? 'local/server.local.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const ca = await readFile(resolve(dirname(configPath), 'rootCA.pem'));
  const url = `wss://127.0.0.1:${config.port}/signal`;
  const [a, b] = config.devices;
  clients.push(await connect(url, ca, a));
  clients.push(await connect(url, ca, b));
  const [A, B] = clients;
  console.log('A ve B TLS doğrulamasıyla REGISTERED aldı.');
  const id = randomUUID();
  A.send(envelope(a.deviceId, 'FILE_OFFER', id, { toDeviceId: b.deviceId, fileName: 'demo.txt', size: 1, mime: 'text/plain', chunkSize: 32768, totalChunks: 1, sha256: '0'.repeat(64) }));
  if ((await B.next()).type !== 'FILE_OFFER') throw new Error('Teklif ulaşmadı.');
  B.send(envelope(b.deviceId, 'ACCEPT', id));
  if ((await A.next()).type !== 'ACCEPT') throw new Error('Onay ulaşmadı.');
  A.send(envelope(a.deviceId, 'SDP_OFFER', id, { toDeviceId: b.deviceId, sdp: 'v=0\r\ns=LocalDrop control-only demo\r\n' }));
  if ((await B.next()).type !== 'SDP_OFFER') throw new Error('SDP ulaşmadı.');
  A.send(envelope(a.deviceId, 'CANCEL', id, { code: 'DEMO_END', reason: 'Kontrol demosu bitti.' }));
  if ((await B.next()).type !== 'CANCEL') throw new Error('İptal ulaşmadı.');
  console.log('FILE_OFFER -> ACCEPT -> örnek SDP_OFFER -> CANCEL başarılı.');
  console.log('Bu yalnızca kontrol demosudur; SDP/hash örnektir, dosya aktarımı veya gerçek WebRTC kanıtı değildir.');
} catch (e) { console.error(`Demo başarısız: ${e.code ?? e.message}`); process.exitCode = 1; }
finally { for (const client of clients) client.socket.terminate(); }
