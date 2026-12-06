'use strict';

// LocalDrop - UDP keşfi için yardımcı (saf) fonksiyonlar.
// Ağ kullanmazlar; bu yüzden kolayca test edilebilirler.
//
// NOT: Mesaj doğrulaması burada GEÇİCİ olarak yazıldı. Ela'nın ortak protokol
// kütüphanesi (shared/) main'e eklendiğinde onun doğrulayıcısına geçilecek.

const os = require('os');
const crypto = require('crypto');

const APP_NAME = 'LocalDrop';
const PROTOCOL_VERSION = 1;
const DISCOVERY_PORT = 45890;
const UDP_MAX_BYTES = 1024; // Protokol: UDP kontrol mesajı en fazla 1 KiB

// Kanonik UUID metni (küçük harf, 36 karakter)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

function isValidDisplayName(value) {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64;
}

// "192.168.1.23" -> 32 bitlik sayı
function ipToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    throw new Error(`Geçersiz IPv4 adresi: ${ip}`);
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function intToIp(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

// Broadcast adresi = adres VEYA (maskenin tersi)
// Örn. 192.168.1.23 / 255.255.255.0 -> 192.168.1.255
function computeBroadcast(address, netmask) {
  const addr = ipToInt(address);
  const mask = ipToInt(netmask);
  return intToIp((addr | (~mask >>> 0)) >>> 0);
}

// İki adres aynı alt ağda mı?
function sameSubnet(ipA, ipB, netmask) {
  const mask = ipToInt(netmask);
  return ((ipToInt(ipA) & mask) >>> 0) === ((ipToInt(ipB) & mask) >>> 0);
}

// Bilgisayardaki dışa açık IPv4 arayüzlerini listeler (loopback hariç).
function listIPv4Interfaces(interfaces = os.networkInterfaces()) {
  const result = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    for (const a of addrs || []) {
      const isV4 = a.family === 'IPv4' || a.family === 4;
      if (isV4 && !a.internal) {
        result.push({
          name,
          address: a.address,
          netmask: a.netmask,
          broadcast: computeBroadcast(a.address, a.netmask),
        });
      }
    }
  }
  return result;
}

// Sanal/VPN arayüzleri (VirtualBox, Hyper-V, Docker, VPN tünelleri...) otomatik
// seçimde en sona atılır; Wi-Fi/Ethernet öne alınır.
const VIRTUAL_RE = /vethernet|virtualbox|vmware|vbox|docker|hyper-v|wsl|utun|tun\d|tap\d|awdl|llw|bridge|zerotier|tailscale|hamachi|loopback|npcap/i;
const PREFERRED_RE = /^(en0|wlan\d*|wlp\S*|wi-?fi|kablosuz|wireless)/i;

function interfaceScore(i) {
  if (VIRTUAL_RE.test(i.name)) return 2;
  if (PREFERRED_RE.test(i.name)) return 0;
  return 1;
}

// Kullanılacak arayüzü seçer. İsim verilirse o, verilmezse en uygun arayüz.
function selectInterface(name, interfaces) {
  const list = listIPv4Interfaces(interfaces);
  if (list.length === 0) {
    throw new Error('Kullanılabilir IPv4 ağ arayüzü bulunamadı. Wi-Fi/Ethernet bağlı mı?');
  }
  if (!name) {
    // sort kararlıdır: aynı puandakiler sistemdeki sırasını korur
    return [...list].sort((a, b) => interfaceScore(a) - interfaceScore(b))[0];
  }
  const found = list.find((i) => i.name === name);
  if (!found) {
    const names = list.map((i) => i.name).join(', ');
    throw new Error(`"${name}" arayüzü bulunamadı. Mevcut arayüzler: ${names}`);
  }
  return found;
}

// HELLO veya GOODBYE mesajını oluşturur (ortak JSON zarfı).
function buildDiscoveryMessage(type, deviceId, displayName) {
  if (type !== 'HELLO' && type !== 'GOODBYE') throw new Error(`Bilinmeyen tür: ${type}`);
  if (!isUuid(deviceId)) throw new Error('deviceId kanonik UUID olmalı');
  if (!isValidDisplayName(displayName)) throw new Error('displayName 1-64 karakter olmalı');

  const msg = {
    v: PROTOCOL_VERSION,
    type,
    messageId: crypto.randomUUID(),
    deviceId,
    transferId: null,
    payload: {
      app: APP_NAME,
      displayName,
      signallingId: deviceId,
    },
  };
  const buf = Buffer.from(JSON.stringify(msg), 'utf8');
  if (buf.length > UDP_MAX_BYTES) throw new Error('UDP mesajı 1 KiB sınırını aşıyor');
  return buf;
}

// Gelen UDP paketini çözer ve kontrol eder.
// Geçerliyse { type, deviceId, displayName, ip } döner; değilse null.
// IP adresi mesajın içinden DEĞİL, UDP kaynak adresinden (rinfo) alınır.
function parseDiscoveryMessage(buf, rinfo) {
  if (!Buffer.isBuffer(buf) || buf.length === 0 || buf.length > UDP_MAX_BYTES) return null;

  let msg;
  try {
    msg = JSON.parse(buf.toString('utf8'));
  } catch {
    return null;
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;

  if (msg.v !== PROTOCOL_VERSION) return null;
  if (msg.type !== 'HELLO' && msg.type !== 'GOODBYE') return null;
  if (!isUuid(msg.messageId) || !isUuid(msg.deviceId)) return null;
  if (msg.transferId !== null) return null;

  const p = msg.payload;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  if (p.app !== APP_NAME) return null;
  if (!isValidDisplayName(p.displayName)) return null;
  if (p.signallingId !== msg.deviceId) return null;

  if (!rinfo || typeof rinfo.address !== 'string') return null;

  return {
    type: msg.type,
    deviceId: msg.deviceId,
    displayName: p.displayName,
    ip: rinfo.address,
  };
}

module.exports = {
  APP_NAME,
  PROTOCOL_VERSION,
  DISCOVERY_PORT,
  UDP_MAX_BYTES,
  isUuid,
  isValidDisplayName,
  computeBroadcast,
  sameSubnet,
  listIPv4Interfaces,
  selectInterface,
  buildDiscoveryMessage,
  parseDiscoveryMessage,
};
