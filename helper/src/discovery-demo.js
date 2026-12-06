'use strict';

// LocalDrop - UDP keşfi deneme programı
//
// Kullanım (proje klasöründe, terminalde):
//   node helper/src/discovery-demo.js --name "Zeynep Mac"
//   node helper/src/discovery-demo.js --name "Zeynep Mac" --iface en0
//   node helper/src/discovery-demo.js --list     (ağ arayüzlerini gösterir)
//
// Durdurmak için: Ctrl + C  (GOODBYE gönderip kapanır)
//
// NOT: Bu denemede deviceId her çalıştırmada rastgele üretilir.
// Gerçek sistemde deviceId, Emrecan'ın sinyalleşme sunucusuna kayıtlı kalıcı kimlik olacak.

const crypto = require('crypto');
const { Discovery } = require('./discovery');
const { listIPv4Interfaces } = require('./discovery-utils');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--name') args.name = argv[++i];
    else if (argv[i] === '--iface') args.iface = argv[++i];
    else if (argv[i] === '--id') args.id = argv[++i];
    else if (argv[i] === '--list') args.list = true;
  }
  return args;
}

function time() {
  return new Date().toLocaleTimeString('tr-TR');
}

function printPeers(peers) {
  if (peers.length === 0) {
    console.log('   (listede kimse yok)');
    return;
  }
  for (const p of peers) console.log(`   - ${p.displayName}  ${p.ip}  ${p.deviceId}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.list) {
    console.log('Ağ arayüzleri:');
    for (const i of listIPv4Interfaces()) {
      console.log(`  ${i.name}: ${i.address} (broadcast ${i.broadcast})`);
    }
    return;
  }

  const discovery = new Discovery({
    deviceId: args.id || crypto.randomUUID(),
    displayName: args.name || require('os').hostname().slice(0, 64),
    interfaceName: args.iface,
  });

  discovery.on('peer-joined', (p) => console.log(`[${time()}] + KATILDI: ${p.displayName} (${p.ip})`));
  discovery.on('peer-left', (p, reason) => {
    const why = reason === 'goodbye' ? 'GOODBYE geldi' : 'zaman aşımı';
    console.log(`[${time()}] - AYRILDI: ${p.displayName} (${p.ip}) - ${why}`);
  });
  discovery.on('peers-changed', (peers) => {
    console.log(`[${time()}] Eş listesi (${peers.length}):`);
    printPeers(peers);
  });
  discovery.on('error', (err) => console.error(`[${time()}] Hata: ${err.message}`));

  const iface = await discovery.start();
  console.log('LocalDrop UDP keşfi çalışıyor');
  console.log(`  Ad:        ${discovery.displayName}`);
  console.log(`  deviceId:  ${discovery.deviceId}`);
  console.log(`  Arayüz:    ${iface.name} ${iface.address} -> broadcast ${iface.broadcast}:${discovery.port}`);
  console.log('Diğer bilgisayarlar bekleniyor... (durdurmak için Ctrl + C)\n');

  let stopping = false;
  process.on('SIGINT', async () => {
    if (stopping) return;
    stopping = true;
    console.log('\nGOODBYE gönderiliyor ve kapanıyor...');
    await discovery.stop();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Başlatılamadı:', err.message);
  process.exit(1);
});
