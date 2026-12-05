'use strict';

// LocalDrop - yardımcı servisin ana programı
//
// Kullanım (proje kök klasöründe):
//   node helper/src/main.js --config helper/config.local.json
//
// Yapılandırma dosyası örneği: helper/config.example.json
// config.local.json gizli deviceToken içerir; repoya EKLENMEZ (helper/.gitignore).

const fs = require('fs');
const path = require('path');
const { Discovery } = require('./discovery');
const { SignalClient, isSecureUrl } = require('./signal-client');
const { HelperServer } = require('./bridge-server');
const { isUuid } = require('./discovery-utils');

function loadConfig(file) {
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  const dir = path.dirname(path.resolve(file));
  const errors = [];
  if (!isUuid(cfg.deviceId)) errors.push('deviceId kanonik UUID olmalı (küçük harf)');
  if (typeof cfg.displayName !== 'string' || cfg.displayName.length < 1 || cfg.displayName.length > 64) {
    errors.push('displayName 1-64 karakter olmalı');
  }
  if (cfg.signallingUrl) {
    if (!isSecureUrl(cfg.signallingUrl)) errors.push('signallingUrl wss:// ile başlamalı (token şifresiz gönderilmez)');
    if (!/^[0-9a-f]{64}$/.test(cfg.deviceToken || '')) errors.push('deviceToken 64 hex karakter olmalı');
    if (!cfg.caFile) errors.push('caFile (rootCA.pem yolu) gerekli');
  }
  if (errors.length) throw new Error('Yapılandırma hatası:\n  - ' + errors.join('\n  - '));
  return {
    ...cfg,
    caFile: cfg.caFile ? path.resolve(dir, cfg.caFile) : undefined,
    staticDir: cfg.staticDir ? path.resolve(dir, cfg.staticDir) : undefined,
  };
}

function log(...args) {
  console.log(`[${new Date().toLocaleTimeString('tr-TR')}]`, ...args);
}

async function main() {
  const i = process.argv.indexOf('--config');
  const file = i >= 0 ? process.argv[i + 1] : path.join(__dirname, '..', 'config.local.json');
  const cfg = loadConfig(file);

  const discovery = new Discovery({
    deviceId: cfg.deviceId,
    displayName: cfg.displayName,
    interfaceName: cfg.interfaceName,
  });
  discovery.on('peer-joined', (p) => log(`+ eş: ${p.displayName} (${p.ip})`));
  discovery.on('peer-left', (p, why) => log(`- eş: ${p.displayName} (${why})`));
  discovery.on('error', (e) => log('UDP hata:', e.message));

  let signal = null;
  if (cfg.signallingUrl) {
    signal = new SignalClient({
      url: cfg.signallingUrl,
      caFile: cfg.caFile,
      deviceId: cfg.deviceId,
      deviceToken: cfg.deviceToken,
      displayName: cfg.displayName,
    });
    signal.on('registered', (p) => log(`S'ye kayıt tamam (sessionId ${p.sessionId})`));
    signal.on('disconnected', (r) => log(`S bağlantısı koptu: ${r}`));
    signal.on('retry', ({ waitMs }) => log(`S'ye ${Math.round(waitMs / 1000)} sn sonra yeniden bağlanılacak`));
    signal.on('error', (e) => log('S hata:', e.message));
  } else {
    log('signallingUrl yok: yalnızca UDP keşfi ve yerel köprü çalışacak.');
  }

  const server = new HelperServer({
    port: cfg.port ?? 8787,
    ownDeviceId: cfg.deviceId,
    discovery,
    signal,
    staticDir: cfg.staticDir,
  });

  const iface = await discovery.start();
  const port = await server.start();
  signal?.start();

  log(`LocalDrop yardımcı servisi çalışıyor`);
  log(`  Ad: ${cfg.displayName}   deviceId: ${cfg.deviceId}`);
  log(`  UDP keşfi: ${iface.name} ${iface.address} -> ${iface.broadcast}:${discovery.port}`);
  log(`  Arayüz: http://127.0.0.1:${port}/`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    log('Kapanıyor...');
    signal?.stop();
    await server.stop();
    await discovery.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Başlatılamadı:', err.message);
    process.exit(1);
  });
}

module.exports = { loadConfig };
