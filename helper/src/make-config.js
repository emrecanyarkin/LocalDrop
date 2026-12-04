'use strict';

// helper/config.local.json dosyasını oluşturur (kalıcı, rastgele deviceId ile).
//
// Kullanım (proje kök klasöründe):
//   node helper/src/make-config.js --name "Zeynep Mac"
//
// Dosya zaten varsa üzerine YAZMAZ (deviceId kalıcı kalmalı).
// S bilgileri (signallingUrl, deviceToken, caFile) Emrecan'dan gelince
// dosyaya elle eklenir. deviceToken gizlidir: kimseyle paylaşma, repoya ekleme.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const file = path.join(__dirname, '..', 'config.local.json');
const i = process.argv.indexOf('--name');
const name = (i >= 0 ? process.argv[i + 1] : require('os').hostname()).slice(0, 64);

if (fs.existsSync(file)) {
  console.log(`Zaten var, değiştirilmedi: ${file}`);
  process.exit(0);
}

const cfg = {
  deviceId: crypto.randomUUID(),
  displayName: name,
  interfaceName: '',
  port: 8787,
  signallingUrl: '',
  deviceToken: '',
  caFile: '',
  staticDir: '',
};
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Oluşturuldu: ${file}`);
console.log(`deviceId: ${cfg.deviceId}`);
console.log('Bu deviceId\'yi Emrecan\'a ilet; S tarafında kaydı ve deviceToken için gerekli.');
