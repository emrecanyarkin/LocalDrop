// LocalDrop - Alıcı oturumu: helper + WebRTC bağlantısı (Selinay Arslan)
//
// Bu dosya alıcı çekirdeğini (receiver-core.js) gerçek ağa bağlar:
//   1. Helper köprüsünden (/bridge) gelen FILE_OFFER'ı yakalar.
//   2. Kullanıcı "Kabul" derse ACCEPT, "Ret" derse REJECT gönderir.
//   3. Göndericinin SDP_OFFER'ına SDP_ANSWER ile cevap verir, ICE adaylarını
//      değiştirir ve göndericinin açtığı "file" DataChannel'ını kabul eder.
//   4. Kanaldan gelen her şeyi çekirdeğe verir; çekirdeğin ACK/COMPLETE
//      mesajlarını kanala yazar.
//
// Yaren'in sender/session.js dosyasıyla aynı kalıp kullanılır:
//   - helper.socket üzerinde "message" dinleyicisi
//   - signaling mesajları yalnızca transferId + karşı cihaz kimliğiyle kabul
//   - RTCPeerConnection({ iceServers: [] })  (TURN/STUN yok, aynı LAN)
//
// Kullanım:
//   const receiver = new LocalDropReceiver(helper, storage, event => {...});
//   receiver.start();                 // helper bağlanınca dinlemeye başlar
//   receiver.accept(transferId);      // OFFER olayından sonra
//   receiver.reject(transferId, "İstemiyorum");
//   const blob = await receiver.getBlob(fileKey, mime);

(function (root) {
    "use strict";

    class LocalDropReceiver {
        constructor(helper, storage, onEvent = () => {}) {
            this.helper = helper;
            this.storage = storage;
            this.onEvent = onEvent;
            this.offers = new Map();   // transferId -> FILE_OFFER mesajı
            this.current = null;       // etkin aktarım
            this.socket = null;
            this.listener = event => this.onSocketMessage(event);
        }

        emit(state, details = {}) {
            try {
                this.onEvent({ state, ...details });
            } catch {
                // Arayüz hatası alıcıyı bozmamalı.
            }
        }

        // Helper her yeniden bağlandığında yeni bir socket açıyor; dinleyiciyi
        // güncel socket'e taşı. Helper hazır olunca (onReady) çağrılmalı.
        start() {
            const socket = this.helper.socket;

            if (!socket || socket === this.socket) return;

            if (this.socket) {
                this.socket.removeEventListener("message", this.listener);
            }

            this.socket = socket;
            socket.addEventListener("message", this.listener);
        }

        get ownDeviceId() {
            return String(this.helper.ownDeviceId || "").toLowerCase();
        }

        // ------------------------------------------------------------
        // Helper'dan gelen mesajlar
        // ------------------------------------------------------------
        onSocketMessage(event) {
            let message;

            try {
                message = JSON.parse(event.data);
            } catch {
                return;
            }

            if (!message || typeof message.type !== "string") return;

            if (message.type === "FILE_OFFER") {
                this.onOffer(message);
                return;
            }

            const cur = this.current;

            if (!cur || message.transferId !== cur.transferId) {
                // Bekleyen (henüz cevaplanmamış) teklif iptal edildiyse
                if (
                    (message.type === "CANCEL" || message.type === "ERROR") &&
                    this.offers.has(message.transferId)
                ) {
                    this.offers.delete(message.transferId);
                    this.emit("OFFER_WITHDRAWN", {
                        transferId: message.transferId,
                        reason: message.payload && message.payload.reason
                    });
                }
                return;
            }

            cur.chain = cur.chain
                .then(() => this.handleSignal(cur, message))
                .catch(error => this.abort(cur, error.message));
        }

        onOffer(message) {
            const protocol = root.LocalDropProtocol;

            if (protocol && !protocol.validateMessage(message).valid) {
                return;
            }

            const p = message.payload;

            if (String(p.toDeviceId).toLowerCase() !== this.ownDeviceId) {
                return; // başka cihaza ait
            }

            this.offers.set(message.transferId, message);

            this.emit("OFFER", {
                transferId: message.transferId,
                fromDeviceId: message.deviceId,
                fileName: p.fileName,
                size: p.size,
                mime: p.mime,
                totalChunks: p.totalChunks
            });
        }

        // ------------------------------------------------------------
        // Kullanıcı kararı
        // ------------------------------------------------------------
        async accept(transferId) {
            const offer = this.offers.get(transferId);

            if (!offer) throw new Error("Teklif bulunamadı.");
            if (this.current) throw new Error("Devam eden bir alım var.");

            this.offers.delete(transferId);

            const core = new root.LocalDropReceiverCore({
                storage: this.storage,
                ownDeviceId: this.ownDeviceId,
                onEvent: event => this.onCoreEvent(cur, event)
            });

            const cur = {
                transferId,
                peerDeviceId: String(offer.deviceId).toLowerCase(),
                mime: offer.payload.mime,
                core,
                pc: null,
                channel: null,
                pendingICE: [],
                chain: Promise.resolve(),
                timer: null
            };

            this.current = cur;

            try {
                await core.prepare(offer);
                this.sendSignal(cur, "ACCEPT", {});
                this.emit("ACCEPTED", { transferId });
                this.setTimeout(cur, 30000, "Bağlantı kurulamadı (zaman aşımı).");
            } catch (error) {
                this.abort(cur, error.message);
                throw error;
            }
        }

        reject(transferId, reason = "") {
            const offer = this.offers.get(transferId);

            if (!offer) return;

            this.offers.delete(transferId);

            const message = {
                v: 1,
                type: "REJECT",
                messageId: crypto.randomUUID(),
                deviceId: this.ownDeviceId,
                transferId,
                payload: reason ? { reason: String(reason).slice(0, 256) } : {}
            };

            this.rawSend(message);
            this.emit("REJECTED", { transferId });
        }

        cancel(reason = "Alıcı iptal etti.") {
            const cur = this.current;

            if (!cur) return;

            if (!cur.channel || cur.channel.readyState !== "open") {
                try {
                    this.sendSignal(cur, "CANCEL", {
                        code: "CANCELLED",
                        reason: String(reason).slice(0, 256)
                    });
                } catch { /* bağlantı yok */ }
            }

            cur.core.cancel(reason);   // kanal açıksa CANCEL'ı kanaldan yollar
            this.cleanup(cur, 500);
        }

        // ------------------------------------------------------------
        // Signaling (SDP / ICE)
        // ------------------------------------------------------------
        async handleSignal(cur, message) {
            if (message.type === "ERROR") {
                if (!cur.channel || cur.channel.readyState !== "open") {
                    this.abort(
                        cur,
                        (message.payload && (message.payload.reason || message.payload.code)) ||
                        "Sunucu hatası."
                    );
                }
                return;
            }

            if (String(message.deviceId).toLowerCase() !== cur.peerDeviceId) {
                return;
            }

            const protocol = root.LocalDropProtocol;

            if (protocol && !protocol.validateMessage(message).valid) {
                return;
            }

            const payload = message.payload;

            switch (message.type) {
                case "SDP_OFFER": {
                    if (
                        cur.pc ||
                        String(payload.toDeviceId).toLowerCase() !== this.ownDeviceId
                    ) {
                        return;
                    }

                    const pc = this.createPeerConnection(cur);

                    await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });

                    for (const candidate of cur.pendingICE) {
                        await pc.addIceCandidate(candidate);
                    }

                    cur.pendingICE = [];

                    const answer = await pc.createAnswer();
                    await pc.setLocalDescription(answer);

                    this.sendSignal(cur, "SDP_ANSWER", {
                        toDeviceId: cur.peerDeviceId,
                        sdp: pc.localDescription.sdp
                    });

                    this.emit("SDP_ANSWER_SENT", { transferId: cur.transferId });
                    break;
                }

                case "ICE": {
                    if (String(payload.toDeviceId).toLowerCase() !== this.ownDeviceId) {
                        return;
                    }

                    // null = aday listesi bitti; ayrıca eklemeye gerek yok.
                    if (!payload.candidate) return;

                    if (cur.pc && cur.pc.remoteDescription) {
                        await cur.pc.addIceCandidate(payload.candidate);
                    } else if (cur.pendingICE.length < 256) {
                        cur.pendingICE.push(payload.candidate);
                    }
                    break;
                }

                case "CANCEL":
                    // Kanal açılmadan önce gönderici vazgeçti.
                    await cur.core.handleData(JSON.stringify(message));
                    this.cleanup(cur);
                    break;
            }
        }

        createPeerConnection(cur) {
            const pc = new RTCPeerConnection({ iceServers: [] });
            cur.pc = pc;

            pc.onicecandidate = event => {
                if (this.current !== cur) return;
                if (cur.channel && cur.channel.readyState === "open") return;

                try {
                    this.sendSignal(cur, "ICE", {
                        toDeviceId: cur.peerDeviceId,
                        candidate: event.candidate ? event.candidate.toJSON() : null
                    });
                } catch (error) {
                    this.abort(cur, error.message);
                }
            };

            pc.onconnectionstatechange = () => {
                this.emit("CONNECTION_STATE", {
                    transferId: cur.transferId,
                    connectionState: pc.connectionState
                });

                if (pc.connectionState === "failed") {
                    cur.core.detachChannel("WebRTC bağlantısı kesildi.");
                    this.cleanup(cur);
                }
            };

            pc.ondatachannel = event => {
                const channel = event.channel;

                if (cur.channel || channel.label !== "file") {
                    channel.close();
                    return;
                }

                cur.channel = channel;
                channel.binaryType = "arraybuffer";

                const open = () => {
                    clearTimeout(cur.timer);
                    cur.core.attachChannel(text => {
                        if (channel.readyState === "open") channel.send(text);
                    });
                    this.recordSelectedPair(cur);
                };

                channel.onmessage = e => cur.core.handleData(e.data);

                channel.onclose = () => {
                    cur.core.detachChannel("DataChannel kapandı.");
                    this.cleanup(cur);
                };

                if (channel.readyState === "open") open();
                else channel.onopen = open;
            };

            return pc;
        }

        // Doğrudan bağlantı kanıtı için seçilen ICE çiftini kaydeder
        // (Yaren'in stats.js'iyle aynı yöntem: getStats + selectedCandidatePairId).
        async recordSelectedPair(cur) {
            try {
                const stats = await cur.pc.getStats();
                let pairId = null;

                stats.forEach(r => {
                    if (r.type === "transport" && r.selectedCandidatePairId) {
                        pairId = r.selectedCandidatePairId;
                    }
                });

                const pair = pairId && stats.get(pairId);
                if (!pair) return;

                const local = stats.get(pair.localCandidateId) || {};
                const remote = stats.get(pair.remoteCandidateId) || {};

                this.emit("ICE_PAIR", {
                    transferId: cur.transferId,
                    local: `${local.candidateType} ${local.address || local.ip}:${local.port} ${local.protocol}`,
                    remote: `${remote.candidateType} ${remote.address || remote.ip}:${remote.port} ${remote.protocol}`
                });
            } catch {
                // İstatistik alınamadı; aktarımı etkilemez.
            }
        }

        // ------------------------------------------------------------
        // Yardımcılar
        // ------------------------------------------------------------
        onCoreEvent(cur, event) {
            this.emit(event.state, event);

            if (["COMPLETE", "ERROR", "CANCELLED"].includes(event.state)) {
                // Gönderici COMPLETE'i aldıktan sonra kanalı kendisi kapatır.
                this.cleanup(cur, 2000);
            }
        }

        sendSignal(cur, type, payload) {
            this.rawSend({
                v: 1,
                type,
                messageId: crypto.randomUUID(),
                deviceId: this.ownDeviceId,
                transferId: cur.transferId,
                payload
            });
        }

        rawSend(message) {
            const socket = this.helper.socket;

            if (!socket || socket.readyState !== 1) {
                throw new Error("Helper bağlantısı kapalı.");
            }

            const protocol = root.LocalDropProtocol;

            if (protocol) {
                const result = protocol.validateMessage(message);
                if (!result.valid) throw new Error(result.error);
            }

            socket.send(JSON.stringify(message));
        }

        setTimeout(cur, ms, reason) {
            clearTimeout(cur.timer);
            cur.timer = setTimeout(() => {
                if (this.current === cur && !(cur.channel && cur.channel.readyState === "open")) {
                    this.abort(cur, reason);
                }
            }, ms);
        }

        abort(cur, reason) {
            if (this.current !== cur) return;
            cur.core.detachChannel(reason);
            this.emit("ERROR", { transferId: cur.transferId, reason });
            this.cleanup(cur);
        }

        cleanup(cur, delayMs = 0) {
            const close = () => {
                clearTimeout(cur.timer);
                try { cur.channel && cur.channel.close(); } catch { /* */ }
                try { cur.pc && cur.pc.close(); } catch { /* */ }
            };

            if (this.current === cur) this.current = null;

            if (delayMs) setTimeout(close, delayMs);
            else close();
        }

        // Kayıtlı (tamamlanmış) dosyayı indirilebilir Blob olarak verir.
        async getBlob(fileKey, mime = "application/octet-stream") {
            const bytes = await this.storage.readFile(fileKey);
            return new Blob([bytes], { type: mime });
        }
    }

    root.LocalDropReceiver = LocalDropReceiver;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = LocalDropReceiver;
    }
})(globalThis);
