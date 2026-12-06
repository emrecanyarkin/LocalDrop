'use strict';

// LocalDrop - yardımcı servisin kullandığı ortak JSON zarfı araçları.
//
// NOT: Bu dosyadaki kontroller yalnızca ZARF düzeyindedir (v, type, messageId,
// deviceId, transferId, payload). Her mesajın payload alanlarının ayrıntılı
// doğrulaması Ela'nın shared/ kütüphanesinin işidir; o main'e gelince burası
// onu kullanacak şekilde güncellenecek.

const crypto = require('crypto');
const { isUuid } = require('./discovery-utils');

const CONTROL_MAX_BYTES = 16 * 1024; // genel kontrol mesajı sınırı
const SDP_MAX_BYTES = 128 * 1024; // SDP_OFFER / SDP_ANSWER sınırı

// Tarayıcıdan S'ye iletilmesine izin verilen mesajlar (WSS kontrol yolu)
const TAB_TO_SIGNAL = new Set([
  'FILE_OFFER',
  'ACCEPT',
  'REJECT',
  'SDP_OFFER',
  'SDP_ANSWER',
  'ICE',
  'CANCEL',
  'ERROR',
]);

function maxBytesFor(type) {
  return type === 'SDP_OFFER' || type === 'SDP_ANSWER' ? SDP_MAX_BYTES : CONTROL_MAX_BYTES;
}

function makeMessage(type, deviceId, payload = {}, transferId = null) {
  return {
    v: 1,
    type,
    messageId: crypto.randomUUID(),
    deviceId,
    transferId,
    payload,
  };
}

function makeError(deviceId, code, reason, transferId = null) {
  return makeMessage('ERROR', deviceId, { code, reason: String(reason).slice(0, 256) }, transferId);
}

// Metni çözüp zarfı kontrol eder. { ok: true, msg } veya { ok: false, code, reason } döner.
function parseEnvelope(text) {
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > SDP_MAX_BYTES) return { ok: false, code: 'INVALID_FRAME', reason: 'mesaj çok büyük' };

  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return { ok: false, code: 'INVALID_FRAME', reason: 'JSON çözülemedi' };
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { ok: false, code: 'INVALID_FRAME', reason: 'JSON nesnesi değil' };
  }
  if (msg.v !== 1) return { ok: false, code: 'UNSUPPORTED_VERSION', reason: 'v=1 olmalı' };
  if (typeof msg.type !== 'string') return { ok: false, code: 'INVALID_FRAME', reason: 'type eksik' };
  if (bytes > maxBytesFor(msg.type)) return { ok: false, code: 'INVALID_FRAME', reason: 'mesaj çok büyük' };
  if (!isUuid(msg.messageId)) return { ok: false, code: 'INVALID_FRAME', reason: 'messageId UUID değil' };
  if (!isUuid(msg.deviceId)) return { ok: false, code: 'INVALID_FRAME', reason: 'deviceId UUID değil' };
  if (msg.transferId !== null && !isUuid(msg.transferId)) {
    return { ok: false, code: 'INVALID_FRAME', reason: 'transferId UUID veya null olmalı' };
  }
  if (!msg.payload || typeof msg.payload !== 'object' || Array.isArray(msg.payload)) {
    return { ok: false, code: 'INVALID_FRAME', reason: 'payload nesne olmalı' };
  }
  return { ok: true, msg };
}

module.exports = {
  CONTROL_MAX_BYTES,
  SDP_MAX_BYTES,
  TAB_TO_SIGNAL,
  makeMessage,
  makeError,
  parseEnvelope,
};
