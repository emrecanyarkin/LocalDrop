'use strict';

// helper/config.local.json içindeki sinyalleşme sunucusu adresini günceller.
// Token, deviceId ve diğer ayarlara dokunmaz.
//
// Kullanım (proje kök klasöründe):
//   node helper/src/set-server.js 172.20.10.5
//   node helper/src/set-server.js wss://172.20.10.5:8443/signal
//
// Yalnızca IP verilirse wss://IP:8443/signal biçimine çevrilir.

const fs = require('fs');
const path = require('path');
const { isSecureUrl } = require('./signal-client');

const file = path.join(__dirname, '..', 'config.local.json');
const arg = process.argv[2];

if (!arg) {
  console.error('Sunucu adresini yazın. Örnek: node helper/src/set-server.js 172.20.10.5');
  process.exit(1);
}
if (!fs.existsSync(file)) {
  console.error(`Bulunamadı: ${file}\nÖnce Emrecan'ın gönderdiği config.local.json dosyasını helper/ klasörüne koyun.`);
  process.exit(1);
}

const url = arg.includes('://') ? arg : `wss://${arg}:8443/signal`;
if (!isSecureUrl(url)) {
  console.error(`Adres wss:// ile başlamalı: ${url}`);
  process.exit(1);
}

const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
const old = cfg.signallingUrl || '(boş)';
cfg.signallingUrl = url;
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log(`Sunucu adresi güncellendi:\n  eski: ${old}\n  yeni: ${url}`);
