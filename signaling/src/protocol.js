// S sunucusuna özel adaptör. Ela'nın shared/ doğrulayıcısıyla daha sonra eşlenecek.
// Dosya verisi/CHUNK decode etmez; yalnızca WSS kontrol mesajlarını kabul eder.
import { randomUUID } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const string = (value, min, max) => typeof value === 'string' && [...value].length >= min && [...value].length <= max;
export const isUUID = value => typeof value === 'string' && UUID.test(value);
export const MAX_MESSAGE_BYTES = 128 * 1024;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export class ProtocolError extends Error {
  constructor(code, reason) { super(reason); this.code = code; }
}
export function fail(code, reason) { throw new ProtocolError(code, reason); }
function requireRule(ok, reason) { if (!ok) fail('INVALID_FRAME', reason); }
function keys(value, required, optional = []) {
  requireRule(plain(value), 'Nesne bekleniyor.');
  requireRule(required.every(key => Object.hasOwn(value, key)), 'Zorunlu alan eksik.');
  requireRule(Object.keys(value).every(key => [...required, ...optional].includes(key)), 'Tanınmayan alan.');
}

export function envelope(deviceId, type, transferId = null, payload = {}) {
  return { v: 1, type, messageId: randomUUID(), deviceId, transferId, payload };
}

export function parseControl(data, isBinary = false) {
  requireRule(!isBinary, 'S dosya veya ikili veri kabul etmez.');
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  requireRule(bytes.length <= MAX_MESSAGE_BYTES, 'Kontrol mesajı çok büyük.');
  let m;
  try { m = JSON.parse(bytes.toString('utf8')); }
  catch { fail('INVALID_FRAME', 'Geçersiz JSON.'); }
  keys(m, ['v', 'type', 'messageId', 'deviceId', 'transferId', 'payload']);
  if (m.v !== 1) fail('UNSUPPORTED_VERSION', 'Yalnızca v1 destekleniyor.');
  requireRule(isUUID(m.messageId) && isUUID(m.deviceId), 'UUID biçimi geçersiz.');
  requireRule(plain(m.payload), 'payload nesne olmalı.');
  const sdpType = ['SDP_OFFER', 'SDP_ANSWER'].includes(m.type);
  requireRule(bytes.length <= (sdpType ? MAX_MESSAGE_BYTES : 16 * 1024), 'Mesaj türünün boyut sınırı aşıldı.');
  const p = m.payload;
  if (m.type === 'REGISTER') {
    requireRule(m.transferId === null, 'REGISTER transferId null olmalı.');
    keys(p, ['displayName', 'deviceToken']);
    requireRule(string(p.displayName, 1, 64), 'displayName 1-64 karakter olmalı.');
    requireRule(typeof p.deviceToken === 'string' && /^[0-9a-fA-F]{64}$/.test(p.deviceToken), 'Token 64 hex olmalı.');
    return m;
  }
  const notice = ['CANCEL', 'ERROR'].includes(m.type);
  requireRule(isUUID(m.transferId) || (notice && m.transferId === null), 'Dosya kontrolünde transferId UUID olmalı.');
  switch (m.type) {
    case 'FILE_OFFER':
      keys(p, ['toDeviceId', 'fileName', 'size', 'mime', 'chunkSize', 'totalChunks', 'sha256']);
      requireRule(isUUID(p.toDeviceId), 'Hedef UUID geçersiz.');
      requireRule(string(p.fileName, 1, 255) && !/[\\/\u0000-\u001f\u007f]/.test(p.fileName) && !['.', '..'].includes(p.fileName), 'Dosya adı yol içeremez.');
      requireRule(integer(p.size, 1, MAX_FILE_BYTES), 'Dosya boyutu 1-104857600 olmalı.');
      requireRule(string(p.mime, 0, 255), 'mime string olmalı.');
      requireRule(p.chunkSize === 32768 && p.totalChunks === Math.ceil(p.size / 32768), 'Parça bilgisi geçersiz.');
      requireRule(typeof p.sha256 === 'string' && HEX64.test(p.sha256), 'sha256 küçük hex olmalı.');
      break;
    case 'ACCEPT': keys(p, []); break;
    case 'REJECT':
      keys(p, [], ['reason']);
      requireRule(p.reason === undefined || string(p.reason, 0, 256), 'reason en fazla 256 karakter.');
      break;
    case 'SDP_OFFER': case 'SDP_ANSWER':
      keys(p, ['toDeviceId', 'sdp']);
      requireRule(isUUID(p.toDeviceId) && string(p.sdp, 1, MAX_MESSAGE_BYTES), 'SDP alanı geçersiz.');
      break;
    case 'ICE':
      keys(p, ['toDeviceId', 'candidate']);
      requireRule(isUUID(p.toDeviceId), 'ICE hedefi geçersiz.');
      if (p.candidate !== null) {
        keys(p.candidate, ['candidate'], ['sdpMid', 'sdpMLineIndex', 'usernameFragment']);
        requireRule(string(p.candidate.candidate, 0, 4096), 'ICE candidate geçersiz.');
        requireRule(p.candidate.sdpMid == null || string(p.candidate.sdpMid, 0, 256), 'sdpMid geçersiz.');
        requireRule(p.candidate.sdpMLineIndex == null || integer(p.candidate.sdpMLineIndex, 0, 65535), 'sdpMLineIndex geçersiz.');
        requireRule(p.candidate.usernameFragment == null || string(p.candidate.usernameFragment, 0, 256), 'usernameFragment geçersiz.');
      }
      break;
    case 'CANCEL': case 'ERROR':
      keys(p, ['code', 'reason']);
      requireRule(string(p.code, 1, 64) && string(p.reason, 0, 256), 'Hata alanı geçersiz.');
      break;
    default: fail('INVALID_FRAME', 'Bu mesaj S kontrol yolunda desteklenmiyor.');
  }
  return m;
}
