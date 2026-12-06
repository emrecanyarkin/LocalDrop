// LocalDrop - Alıcı çekirdeği (Selinay Arslan)
//
// Bu dosya ağdan bağımsızdır: WebRTC, WebSocket bilmez. Ona sadece
//   - gelen teklif (FILE_OFFER),
//   - DataChannel'dan gelen veriler (ikili CHUNK veya JSON metin),
//   - mesaj göndermek için bir fonksiyon
// verilir. Bu sayede Node.js'te sahte verilerle test edilebilir.
//
// Akış:
//   prepare(offer)        -> IndexedDB'de kayıt açar / eski kaydı bulur (devam)
//   attachChannel(send)   -> kanal açıldı; RESUME_STATE { nextIndex } gönderilir
//   handleData(data)      -> CHUNK: doğrula -> kalıcı kaydet -> gerekirse ACK
//                            FILE_END: son ACK -> SHA-256 -> COMPLETE veya ERROR
//   detachChannel()       -> kanal koptu; durum PAUSED, kaydedilenler korunur
//
// Kurallar (ortak protokol, docs/AI_CONTEXT.md bölüm 6):
//   - ACK yalnızca parça IndexedDB'ye yazıldıktan SONRA gönderilir.
//   - ACK her 32 kalıcı parçada veya 500 ms'de bir; son parçada hemen.
//   - nextIndex = diske yazılmış ilk eksik parça numarası.
//   - Yinelenen parça (index < nextIndex) yeniden yazılmaz.
//   - Hatalı uzunluk / sıra / bozuk çerçeve reddedilir (INVALID_FRAME).
//   - Başarı yalnızca tüm dosyanın SHA-256'sı eşleşince (COMPLETE).

(function (root) {
    "use strict";

    const CHUNK_SIZE = 32768;
    const MAX_TEXT = 16 * 1024;
    const TERMINAL = new Set(["COMPLETE", "ERROR", "CANCELLED"]);

    function now() {
        return root.performance && root.performance.now
            ? root.performance.now()
            : Date.now();
    }

    class LocalDropReceiverCore {
        constructor(options = {}) {
            if (!options.storage) {
                throw new Error("storage gerekli.");
            }

            if (!options.ownDeviceId) {
                throw new Error("ownDeviceId gerekli.");
            }

            this.storage = options.storage;
            this.ownDeviceId = String(options.ownDeviceId).toLowerCase();
            this.onEvent = options.onEvent || (() => {});
            this.ackEvery = options.ackEvery ?? 32;
            this.ackIntervalMs = options.ackIntervalMs ?? 500;

            this.protocol = options.protocol || root.LocalDropProtocol;
            this.chunkLib = options.chunk || root.LocalDropChunk;
            this.hashLib = options.hash || root.LocalDropHash;

            if (!this.chunkLib || !this.hashLib) {
                throw new Error(
                    "shared/chunk.js ve shared/hash.js yüklenmeli."
                );
            }

            this.state = "IDLE";
            this.sendText = null;
            this.chain = Promise.resolve();
            this.ackTimer = null;
            this.unacked = 0;
            this.lastAckSent = -1;
            this.duplicates = 0;
            this.firstChunkAt = null;
        }

        emit(state, details = {}) {
            try {
                this.onEvent({
                    state,
                    transferId: this.transferId,
                    ...details
                });
            } catch {
                // Arayüz hatası alıcıyı bozmamalı.
            }
        }

        // --------------------------------------------------------------
        // 1) Teklifi hazırla
        // --------------------------------------------------------------
        async prepare(offer) {
            if (this.state !== "IDLE") {
                throw new Error("Bu alıcı zaten hazırlanmış.");
            }

            if (this.protocol) {
                const result = this.protocol.validateMessage(offer);

                if (!result.valid) {
                    throw new Error("Geçersiz teklif: " + result.error);
                }
            }

            if (offer.type !== "FILE_OFFER") {
                throw new Error("FILE_OFFER bekleniyordu.");
            }

            const p = offer.payload;

            if (String(p.toDeviceId).toLowerCase() !== this.ownDeviceId) {
                throw new Error("Teklif bu cihaza ait değil.");
            }

            this.transferId = String(offer.transferId).toLowerCase();
            this.peerDeviceId = String(offer.deviceId).toLowerCase();
            this.meta = {
                fileName: p.fileName,
                size: p.size,
                mime: p.mime,
                sha256: p.sha256,
                totalChunks: p.totalChunks
            };

            const Storage = root.LocalDropReceiverStorage;
            this.fileKey = Storage
                ? Storage.fileKeyOf(p.size, p.sha256)
                : p.sha256 + ":" + p.size;

            let record = await this.storage.getFile(this.fileKey);
            let resumed = false;

            // Tamamlanmış eski kayıt yeniden kullanılmaz: aynı dosya tekrar
            // gönderilirse baştan alınır (ölçüm tekrarları gerçek olsun).
            if (
                record &&
                record.state !== "COMPLETED" &&
                record.totalChunks === p.totalChunks &&
                record.size === p.size &&
                record.nextIndex <= p.totalChunks
            ) {
                // Aynı dosyanın yarım kalmış kaydı var: devam!
                resumed = record.nextIndex > 0;
                record.transferId = this.transferId;
                record.fileName = p.fileName;
                record.state = "RECEIVING";
                record.updatedAt = Date.now();
                await this.storage.putFile(record);
            } else {
                if (record) {
                    await this.storage.deleteFile(this.fileKey);
                }

                record = {
                    fileKey: this.fileKey,
                    transferId: this.transferId,
                    fromDeviceId: this.peerDeviceId,
                    ...this.meta,
                    nextIndex: 0,
                    state: "RECEIVING",
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                };

                await this.storage.putFile(record);
            }

            this.nextIndex = record.nextIndex;
            this.state = "READY";

            this.emit("READY", {
                fileKey: this.fileKey,
                nextIndex: this.nextIndex,
                totalChunks: this.meta.totalChunks,
                resumed
            });

            return { nextIndex: this.nextIndex, resumed };
        }

        // --------------------------------------------------------------
        // 2) Kanal bağlandı / koptu
        // --------------------------------------------------------------
        attachChannel(sendText) {
            if (TERMINAL.has(this.state) || this.state === "IDLE") {
                return;
            }

            this.sendText = sendText;
            this.state = "RECEIVING";
            this.lastAckSent = -1;

            this.emit("CHANNEL_OPEN", { nextIndex: this.nextIndex });

            // Yeni bağlantıda ilk eksik kalıcı parçayı bildir.
            this.send("RESUME_STATE", { nextIndex: this.nextIndex });
            this.emit("RESUME_STATE_SENT", { nextIndex: this.nextIndex });
        }

        // Kanal kapandığında, kapanmadan ÖNCE gelmiş parçalar hâlâ kayıt
        // kuyruğunda olabilir. Onlar da diske yazılsın diye duraklatma
        // kuyruğun sonuna eklenir. (Artık ACK gönderilemez, ama yazılan
        // her parça bir sonraki bağlantıda RESUME_STATE ile bildirilir.)
        detachChannel(reason = "Bağlantı koptu.") {
            this.sendText = null;
            this.clearAckTimer();

            this.chain = this.chain.then(() => {
                this.clearAckTimer();

                if (
                    TERMINAL.has(this.state) ||
                    this.state === "IDLE" ||
                    this.state === "PAUSED"
                ) {
                    return;
                }

                this.state = "PAUSED";

                this.emit("PAUSED", {
                    reason,
                    nextIndex: this.nextIndex,
                    totalChunks: this.meta.totalChunks
                });
            });

            return this.chain;
        }

        // --------------------------------------------------------------
        // 3) Gelen veri (sırayla işlenir)
        // --------------------------------------------------------------
        handleData(data) {
            this.chain = this.chain
                .then(() => this.process(data))
                .catch(error => {
                    this.fail(
                        "INTERNAL_ERROR",
                        "Alıcı hatası: " + (error && error.message)
                    );
                });

            return this.chain;
        }

        async process(data) {
            if (this.state !== "RECEIVING") {
                return;
            }

            if (typeof data === "string") {
                return this.handleText(data);
            }

            let bytes = null;

            if (data instanceof Uint8Array) {
                bytes = data;
            } else if (data instanceof ArrayBuffer) {
                bytes = new Uint8Array(data);
            } else if (ArrayBuffer.isView(data)) {
                bytes = new Uint8Array(
                    data.buffer,
                    data.byteOffset,
                    data.byteLength
                );
            }

            if (!bytes) {
                return this.fail("INVALID_FRAME", "Tanınmayan veri türü.");
            }

            return this.handleChunk(bytes);
        }

        async handleChunk(bytes) {
            let frame;

            try {
                frame = this.chunkLib.decodeChunk(bytes);
            } catch (error) {
                return this.fail(
                    "INVALID_FRAME",
                    "Bozuk parça: " + error.message
                );
            }

            const total = this.meta.totalChunks;
            const i = frame.chunkIndex;

            if (frame.transferId !== this.transferId) {
                return this.fail(
                    "INVALID_FRAME",
                    "Parça başka bir aktarıma ait."
                );
            }

            if (i >= total) {
                return this.fail(
                    "INVALID_FRAME",
                    "Parça numarası sınır dışında: " + i
                );
            }

            const expectedLength = i === total - 1
                ? this.meta.size - i * CHUNK_SIZE
                : CHUNK_SIZE;

            if (frame.payloadLength !== expectedLength) {
                return this.fail(
                    "INVALID_FRAME",
                    "Parça " + i + " uzunluğu hatalı: " +
                    frame.payloadLength + " (beklenen " +
                    expectedLength + ")."
                );
            }

            // Zaten diskte olan parça: tekrar yazma.
            if (i < this.nextIndex) {
                this.duplicates++;
                return this.afterChunk(i);
            }

            if (i > this.nextIndex) {
                return this.fail(
                    "INVALID_FRAME",
                    "Sıra dışı parça: beklenen " + this.nextIndex +
                    ", gelen " + i + "."
                );
            }

            if (this.firstChunkAt === null) {
                this.firstChunkAt = now();
            }

            try {
                this.nextIndex = await this.storage.saveChunk(
                    this.fileKey,
                    i,
                    frame.data
                );
            } catch (error) {
                if (error && error.code === "STORAGE_QUOTA") {
                    return this.fail(
                        "STORAGE_QUOTA",
                        "Alıcıda depolama alanı yetersiz."
                    );
                }

                return this.fail(
                    "STORAGE_ERROR",
                    "Parça kaydedilemedi: " + (error && error.message)
                );
            }

            // Kayıt beklerken kanal kopmuş olabilir.
            if (this.state !== "RECEIVING") {
                return;
            }

            this.unacked++;

            this.emit("PROGRESS", {
                nextIndex: this.nextIndex,
                totalChunks: total,
                percentage: Math.floor(this.nextIndex * 100 / total)
            });

            return this.afterChunk(i);
        }

        // ACK politikası: son parça -> hemen; 32 parça -> hemen; yoksa 500 ms.
        afterChunk(chunkIndex) {
            const total = this.meta.totalChunks;

            if (chunkIndex === total - 1) {
                return this.sendAck(true);
            }

            if (this.unacked >= this.ackEvery) {
                return this.sendAck(false);
            }

            if (!this.ackTimer) {
                this.ackTimer = setTimeout(() => {
                    this.ackTimer = null;
                    this.sendAck(false);
                }, this.ackIntervalMs);
            }
        }

        // force=true: aynı nextIndex daha önce gönderilmiş olsa bile tekrar gönder.
        // (Gönderici baştan gönderdiğinde, erken ACK'ler onun tarafında
        //  "henüz gönderilmedi" diye düşebilir; son ACK mutlaka ulaşmalı.)
        sendAck(force) {
            this.clearAckTimer();

            if (this.state !== "RECEIVING") return;
            if (!force && this.nextIndex === this.lastAckSent) return;

            this.unacked = 0;
            this.lastAckSent = this.nextIndex;

            this.send("ACK", { nextIndex: this.nextIndex });
            this.emit("ACK_SENT", { nextIndex: this.nextIndex });
        }

        clearAckTimer() {
            if (this.ackTimer) {
                clearTimeout(this.ackTimer);
                this.ackTimer = null;
            }
        }

        // --------------------------------------------------------------
        // 4) JSON kontrol mesajları
        // --------------------------------------------------------------
        async handleText(text) {
            if (text.length > MAX_TEXT) {
                return this.fail("INVALID_FRAME", "Kontrol mesajı çok büyük.");
            }

            let message;

            try {
                message = JSON.parse(text);
            } catch {
                return this.fail("INVALID_FRAME", "JSON çözülemedi.");
            }

            if (this.protocol) {
                const result = this.protocol.validateMessage(message);

                if (!result.valid) {
                    return this.fail("INVALID_FRAME", result.error);
                }
            }

            if (
                String(message.transferId).toLowerCase() !== this.transferId ||
                String(message.deviceId).toLowerCase() !== this.peerDeviceId
            ) {
                return; // başka aktarıma ait, yok say
            }

            const payload = message.payload || {};

            switch (message.type) {
                case "FILE_END":
                    return this.finishTransfer();

                case "RESUME_REQUEST":
                    return this.handleResumeRequest(payload);

                case "CANCEL":
                    return this.remoteStop("CANCELLED", payload);

                case "ERROR":
                    return this.remoteStop("ERROR", payload);

                default:
                    return; // bilinmeyen ama geçerli tür: yok say
            }
        }

        handleResumeRequest(payload) {
            if (
                payload.size !== this.meta.size ||
                payload.sha256 !== this.meta.sha256
            ) {
                return this.fail(
                    "RESUME_MISMATCH",
                    "Devam için seçilen dosya ilk dosyayla aynı değil."
                );
            }

            this.send("RESUME_STATE", { nextIndex: this.nextIndex });
            this.emit("RESUME_STATE_SENT", { nextIndex: this.nextIndex });
        }

        async finishTransfer() {
            const total = this.meta.totalChunks;

            // Son ACK'yi her durumda (tekrar) gönder.
            this.sendAck(true);

            if (this.nextIndex !== total) {
                return this.fail(
                    "INCOMPLETE_TRANSFER",
                    "FILE_END geldi ama " + (total - this.nextIndex) +
                    " parça eksik."
                );
            }

            const lastChunkAt = now();
            this.state = "VERIFYING";
            this.emit("VERIFYING");

            const hashStart = now();
            const bytes = await this.storage.readFile(this.fileKey);
            const actual = await this.hashLib.calculateSHA256(bytes);
            const hashMs = now() - hashStart;

            if (this.state !== "VERIFYING") return;

            if (actual !== this.meta.sha256) {
                await this.storage.deleteFile(this.fileKey);
                return this.fail(
                    "HASH_MISMATCH",
                    "SHA-256 eşleşmedi; dosya bozuk, kayıt silindi."
                );
            }

            const record = await this.storage.getFile(this.fileKey);

            if (record) {
                record.state = "COMPLETED";
                record.completedAt = Date.now();
                await this.storage.putFile(record);
            }

            this.send("COMPLETE", {
                size: this.meta.size,
                sha256: actual
            });
            this.state = "COMPLETE";

            this.emit("COMPLETE", {
                fileKey: this.fileKey,
                ...this.meta,
                duplicates: this.duplicates,
                receiveMs: this.firstChunkAt === null
                    ? 0
                    : lastChunkAt - this.firstChunkAt,
                hashMs
            });
        }

        // --------------------------------------------------------------
        // 5) İptal ve hata
        // --------------------------------------------------------------
        async remoteStop(state, payload) {
            this.clearAckTimer();
            this.state = state;

            if (state === "CANCELLED") {
                await this.storage.deleteFile(this.fileKey);
            }

            this.emit(state, {
                code: payload.code,
                reason: payload.reason || "Karşı taraf aktarımı durdurdu.",
                remote: true,
                nextIndex: this.nextIndex
            });
        }

        // Kullanıcı alıcı tarafında iptal ederse.
        async cancel(reason = "Alıcı iptal etti.") {
            if (TERMINAL.has(this.state)) return;

            this.clearAckTimer();

            this.state = "CANCELLED";
            this.send("CANCEL", {
                code: "CANCELLED",
                reason: String(reason).slice(0, 256)
            });

            if (this.fileKey) {
                await this.storage.deleteFile(this.fileKey);
            }

            this.emit("CANCELLED", { reason, remote: false });
        }

        fail(code, reason) {
            if (TERMINAL.has(this.state)) return;

            this.clearAckTimer();

            this.send("ERROR", {
                code,
                reason: String(reason).slice(0, 256)
            });

            this.state = "ERROR";

            this.emit("ERROR", {
                code,
                reason,
                nextIndex: this.nextIndex
            });
        }

        // --------------------------------------------------------------
        // Ortak zarf ile DataChannel'a JSON gönderme
        // --------------------------------------------------------------
        send(type, payload) {
            if (!this.sendText) {
                return false;
            }

            const message = {
                v: 1,
                type,
                messageId: root.crypto.randomUUID(),
                deviceId: this.ownDeviceId,
                transferId: this.transferId,
                payload
            };

            if (this.protocol) {
                const result = this.protocol.validateMessage(message);

                if (!result.valid) {
                    throw new Error("Giden mesaj geçersiz: " + result.error);
                }
            }

            try {
                this.sendText(JSON.stringify(message));
                return true;
            } catch {
                return false;
            }
        }
    }

    root.LocalDropReceiverCore = LocalDropReceiverCore;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = LocalDropReceiverCore;
    }
})(globalThis);
