import https from 'node:https';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { envelope, parseControl, ProtocolError, fail, isUUID, MAX_MESSAGE_BYTES } from './protocol.js';

export function createSignalingServer({ serverId, devices, tls, host = '127.0.0.1', port = 8443,
  heartbeatMs = 10000, timeoutMs = 30000, registrationTimeoutMs = 10000,
  transferTtlMs = 300000, maxTransfers = 1000, now = Date.now, log = () => {} }) {
  if (!isUUID(serverId) || !Array.isArray(devices) || devices.length === 0) throw new Error('Sunucu/cihaz yapılandırması geçersiz.');
  if (!tls?.key || !tls?.cert) throw new Error('TLS key ve cert gerekli.');
  const credentials = new Map();
  for (const d of devices) {
    if (!isUUID(d.deviceId) || !/^[0-9a-fA-F]{64}$/.test(d.deviceToken) || credentials.has(d.deviceId) || d.deviceId === serverId) {
      throw new Error('Cihaz kimlikleri benzersiz, tokenlar 64 hex olmalı.');
    }
    credentials.set(d.deviceId, Buffer.from(d.deviceToken, 'hex'));
  }
  const sessions = new Map();
  const transfers = new Map();
  const sockets = new Set();
  const http = https.createServer({ ...tls, minVersion: 'TLSv1.2' }, (req, res) => {
    const health = req.method === 'GET' && req.url === '/health';
    res.writeHead(health ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(health ? { service: 'LocalDrop signaling', v: 1 } : { error: 'NOT_FOUND' }));
  });
  // Olağan LAN demosu için sınırlı eşzamanlı bağlantı; kayıt öncesi kaynak tüketimini sınırlar.
  http.maxConnections = 128;
  http.requestTimeout = 10000;
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });
  http.on('upgrade', (req, socket, head) => {
    if (req.url !== '/signal') { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });

  function send(ws, message) {
    if (ws.readyState !== WebSocket.OPEN) return false;
    // Yavaş alıcı için sunucu belleğinde sınırsız mesaj birikmez.
    if (ws.bufferedAmount > 1024 * 1024) { ws.terminate(); return false; }
    ws.send(JSON.stringify(message));
    return true;
  }
  function error(ws, code, reason, transferId = null) {
    send(ws, envelope(serverId, 'ERROR', transferId, { code, reason }));
    log({ event: 'error', code }); // Token, dosya adı, SDP veya ham mesaj günlüğe yazılmaz.
  }
  function dropTransfers(deviceId, reason) {
    for (const [id, t] of transfers) {
      if (t.sender === deviceId || t.receiver === deviceId) {
        transfers.delete(id);
        const other = sessions.get(t.sender === deviceId ? t.receiver : t.sender);
        if (other) error(other.socket, 'PEER_OFFLINE', reason, id);
      }
    }
  }
  function removeSession(ws) {
    // Eski socket kapanınca yeni oturumun kaydı silinmemeli.
    if (sessions.get(ws.deviceId)?.socket === ws) {
      sessions.delete(ws.deviceId);
      dropTransfers(ws.deviceId, 'Eş bağlantısı kapandı.');
      log({ event: 'disconnected', deviceId: ws.deviceId });
    }
  }
  function register(ws, m) {
    const expected = credentials.get(m.deviceId);
    const presented = Buffer.from(m.payload.deviceToken, 'hex');
    if (!expected || !timingSafeEqual(expected, presented)) {
      error(ws, 'UNAUTHORIZED', 'Cihaz/token doğrulanamadı.');
      ws.close(1008, 'UNAUTHORIZED'); return;
    }
    const old = sessions.get(m.deviceId);
    if (old) {
      dropTransfers(m.deviceId, 'Eşin oturumu yenilendi; yeni teklif gerekli.');
      old.socket.close(4001, 'SESSION_REPLACED');
    }
    const record = { socket: ws, sessionId: randomUUID(), lastSeen: now() };
    ws.deviceId = m.deviceId;
    ws.lastPong = now();
    sessions.set(m.deviceId, record);
    send(ws, envelope(serverId, 'REGISTERED', null, {
      registeredDeviceId: m.deviceId, sessionId: record.sessionId, heartbeatMs,
    }));
    log({ event: 'registered', deviceId: m.deviceId, sessionId: record.sessionId });
  }
  function route(ws, m) {
    const record = sessions.get(ws.deviceId);
    if (!record || record.socket !== ws || m.deviceId !== ws.deviceId) fail('UNAUTHORIZED', 'Bağlantı kimliği uyuşmuyor.');
    // Aktarım dışı bildirim yalnızca kimliği doğrulanmış kaynaktan kabul edilir.
    // Hedefi yoktur; eşe iletilmez, aktarımlar değişmez ve ERROR döngüsü üretilmez.
    if (m.transferId === null && ['CANCEL', 'ERROR'].includes(m.type)) {
      log({ event: 'notice', type: m.type });
      return;
    }
    const p = m.payload;
    if (m.type === 'FILE_OFFER') {
      if (p.toDeviceId === m.deviceId) fail('INVALID_FRAME', 'Kendine teklif gönderilemez.');
      const target = sessions.get(p.toDeviceId);
      if (!target || target.socket.readyState !== WebSocket.OPEN) fail('PEER_OFFLINE', 'Alıcı çevrimdışı.');
      if (transfers.has(m.transferId)) fail('INVALID_FRAME', 'transferId kullanımda.');
      if (transfers.size >= maxTransfers) fail('SERVER_BUSY', 'Bekleyen aktarım sınırı dolu.');
      transfers.set(m.transferId, { sender: m.deviceId, receiver: p.toDeviceId, state: 'OFFERED', touchedAt: now() });
      if (!send(target.socket, m)) { transfers.delete(m.transferId); fail('PEER_OFFLINE', 'Alıcı mesaj alamıyor.'); }
      log({ event: 'routed', type: m.type, transferId: m.transferId });
      return;
    }
    const t = transfers.get(m.transferId);
    if (!t) fail('TRANSFER_NOT_FOUND', 'Aktif kontrol oturumu yok; önce FILE_OFFER gerekli.');
    const fromSender = m.deviceId === t.sender;
    if (!fromSender && m.deviceId !== t.receiver) fail('UNAUTHORIZED', 'Bu aktarımın katılımcısı değilsin.');
    const targetId = fromSender ? t.receiver : t.sender;
    if (p.toDeviceId !== undefined && p.toDeviceId !== targetId) fail('UNAUTHORIZED', 'Aktarım hedefi uyuşmuyor.');
    if (['ACCEPT', 'REJECT'].includes(m.type)) {
      if (fromSender || t.state !== 'OFFERED') fail('INVALID_STATE', 'Yalnızca alıcı bekleyen teklife yanıt verebilir.');
    } else if (['SDP_OFFER', 'SDP_ANSWER', 'ICE'].includes(m.type)) {
      if (t.state !== 'ACCEPTED') fail('INVALID_STATE', 'Önce alıcının ACCEPT yanıtı gerekli.');
      if ((m.type === 'SDP_OFFER' && !fromSender) || (m.type === 'SDP_ANSWER' && fromSender)) fail('INVALID_STATE', 'SDP rolü geçersiz.');
    }
    const target = sessions.get(targetId);
    if (!target || !send(target.socket, m)) { transfers.delete(m.transferId); fail('PEER_OFFLINE', 'Eş çevrimdışı.'); }
    if (m.type === 'ACCEPT') t.state = 'ACCEPTED';
    if (['REJECT', 'CANCEL', 'ERROR'].includes(m.type)) transfers.delete(m.transferId);
    else t.touchedAt = now();
    log({ event: 'routed', type: m.type, transferId: m.transferId });
  }

  wss.on('connection', ws => {
    sockets.add(ws);
    ws.connectedAt = now(); ws.lastPong = now();
    ws.rateStart = now(); ws.rateCount = 0;
    ws.on('error', () => log({ event: 'socket_error' }));
    ws.on('pong', () => {
      ws.lastPong = now();
      const s = sessions.get(ws.deviceId);
      if (s?.socket === ws) s.lastSeen = now();
    });
    ws.on('message', (data, isBinary) => {
      let m;
      try {
        if (now() - ws.rateStart >= 10000) { ws.rateStart = now(); ws.rateCount = 0; }
        if (++ws.rateCount > 200) { error(ws, 'RATE_LIMITED', 'Kontrol mesajı sınırı aşıldı.'); ws.close(1008, 'RATE_LIMITED'); return; }
        m = parseControl(data, isBinary);
        if (!ws.deviceId) {
          if (m.type !== 'REGISTER') fail('UNAUTHORIZED', 'Önce REGISTER gerekli.');
          register(ws, m);
        } else {
          if (m.type === 'REGISTER') fail('INVALID_STATE', 'Bu bağlantı zaten kayıtlı.');
          route(ws, m);
        }
      } catch (e) {
        if (e instanceof ProtocolError) error(ws, e.code, e.message, m?.transferId ?? null);
        else { error(ws, 'INTERNAL_ERROR', 'Sunucu kontrol hatası.'); log({ event: 'internal_error' }); }
      }
    });
    ws.on('close', () => {
      sockets.delete(ws);
      removeSession(ws);
    });
  });

  function sweep() {
    const time = now();
    for (const ws of sockets) {
      if ((!ws.deviceId && time - ws.connectedAt >= registrationTimeoutMs) || time - ws.lastPong >= timeoutMs) {
        removeSession(ws); ws.terminate(); continue;
      }
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    }
    for (const [id, t] of transfers) if (time - t.touchedAt >= transferTtlMs) transfers.delete(id);
  }
  const timer = setInterval(sweep, heartbeatMs); timer.unref();
  return {
    async start() {
      return new Promise((resolve, reject) => {
        const onError = e => reject(e);
        http.once('error', onError);
        http.listen(port, host, () => { http.removeListener('error', onError); resolve(http.address()); });
      });
    },
    async stop() {
      clearInterval(timer);
      for (const ws of sockets) ws.terminate();
      await new Promise(resolve => wss.close(resolve));
      if (http.listening) await new Promise(resolve => http.close(resolve));
    },
    snapshot: () => ({ sessions: sessions.size, transfers: transfers.size }),
    sweep, // Deterministik saat testleri için; ağda yayımlanmaz.
  };
}
