import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { createSignalingServer } from './server.js';

try {
  const path = resolve(process.argv[2] ?? 'local/server.local.json');
  const config = JSON.parse(await readFile(path, 'utf8'));
  const base = dirname(path);
  const server = createSignalingServer({
    serverId: config.serverId, devices: config.devices,
    host: config.host ?? '127.0.0.1', port: config.port ?? 8443,
    tls: {
      key: await readFile(resolve(base, config.tls.key)),
      cert: await readFile(resolve(base, config.tls.cert)),
    },
    log: entry => console.log(JSON.stringify({ time: new Date().toISOString(), ...entry })),
  });
  const address = await server.start();
  console.log(`LocalDrop S: wss://${address.address}:${address.port}/signal`);
  let stopping = false;
  async function stop() { if (stopping) return; stopping = true; await server.stop(); }
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
} catch (e) {
  console.error(`Başlatılamadı: ${e.code ?? 'CONFIG_ERROR'}. README kurulum adımlarını kontrol edin.`);
  process.exitCode = 1;
}
