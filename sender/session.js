
(function (root) {
    "use strict";

    class LocalDropSender {
        constructor(helper, onEvent = () => {}) {
            this.helper = helper;
            this.onEvent = onEvent;
            this.current = null;
        }

        emit(state, details = {}) {
            this.onEvent({
                state,
                ...details
            });
        }

        // Ortak mesaj zarfı oluşturur.
        createMessage(type, payload) {
            const session = this.current;

            if (!session) {
                throw new Error("Aktif transfer bulunamadı.");
            }

            return {
                v: 1,
                type,
                messageId: crypto.randomUUID(),
                deviceId: session.ownDeviceId,
                transferId: session.transferId,
                payload
            };
        }

        // Helper üzerinden signaling mesajı gönderir.
        sendSignal(message) {
            const socket = this.current?.socket;

            if (!socket || socket.readyState !== 1) {
                throw new Error("Helper bağlantısı kapalı.");
            }

            const result =
                root.LocalDropProtocol.validateMessage(message);

            if (!result.valid) {
                throw new Error(result.error);
            }

            const text = JSON.stringify(message);

            const limit = [
                "SDP_OFFER",
                "SDP_ANSWER"
            ].includes(message.type)
                ? 128 * 1024
                : 16 * 1024;

            if (new TextEncoder().encode(text).length > limit) {
                throw new Error("Mesaj boyutu sınırı aşıldı.");
            }

            socket.send(text);
        }

        // Transfer zaman aşımı yönetimi.
        setTimeoutForSession(session, milliseconds) {
            clearTimeout(session.timer);

            session.timer = setTimeout(() => {
                if (this.current === session) {
                    this.cancel("İşlem zaman aşımına uğradı.");
                }
            }, milliseconds);
        }

        // Ela'nın gönder butonundan çağrılacak fonksiyon.
        async offer(file, toDeviceId) {
            if (this.current) {
                throw new Error("Devam eden bir transfer var.");
            }

            const socket = this.helper.socket;
            const ownDeviceId = this.helper.ownDeviceId;

            if (!ownDeviceId || socket?.readyState !== 1) {
                throw new Error("Helper bağlantısı hazır değil.");
            }

            const session = {
                file,
                socket,
                ownDeviceId,
                toDeviceId,
                transferId: null,
                offer: null,
                state: "PREPARING",
                pc: null,
                channel: null,
                pendingICE: [],
                localICE: [],
                offerSent: false,
                queuedChunks: 0,
                acknowledgedChunks: 0,
                resumeIndex: undefined,
                resumeReady: null,
                resumeTimer: null,
                finalAckReceived: false,
                sentBytes: 0,
                startTime: undefined,
                elapsedMs: 0,
                timer: null,
                chain: Promise.resolve()
            };

            this.current = session;

            try {
                this.emit("HASHING");

                const offer =
                    await root.LocalDropTransfer.createFileOffer(
                        file,
                        ownDeviceId,
                        toDeviceId
                    );

                if (this.current !== session) return;

                if (
                    this.helper.socket !== socket ||
                    this.helper.ownDeviceId !== ownDeviceId
                ) {
                    throw new Error("Helper bağlantısı değişti.");
                }

                session.offer = offer;
                session.transferId = offer.transferId;
                session.toDeviceId = offer.payload.toDeviceId;
                session.state = "WAITING_ACCEPT";

                session.listener = event => {
                    let message;

                    try {
                        message = JSON.parse(event.data);
                    } catch {
                        return;
                    }

                    if (
                        this.current !== session ||
                        message?.transferId !== session.transferId
                    ) {
                        return;
                    }

                    session.chain = session.chain
                        .then(() => {
                            if (this.current === session) {
                                return this.handleSignal(
                                    session,
                                    message
                                );
                            }
                        })
                        .catch(error => {
                            if (this.current === session) {
                                this.cancel(error.message);
                            }
                        });
                };

                session.closeListener = () => {
                    if (
                        this.current === session &&
                        session.channel?.readyState !== "open"
                    ) {
                        this.finish(
                            "ERROR",
                            "Helper bağlantısı kesildi."
                        );
                    }
                };

                socket.addEventListener(
                    "message",
                    session.listener
                );

                socket.addEventListener(
                    "close",
                    session.closeListener
                );

                this.sendSignal(offer);

                this.setTimeoutForSession(session, 60000);

                this.emit("OFFER_SENT", {
                    transferId: session.transferId,
                    fileName: file.name,
                    size: file.size,
                    sha256: offer.payload.sha256
                });

                return session.transferId;

            } catch (error) {
                if (this.current === session) {
                    this.finish("ERROR", error.message);
                }

                throw error;
            }
        }

        // Signaling sunucusundan gelen mesajlar.
        async handleSignal(session, message) {
            if (message.type === "ERROR") {
                if (session.channel?.readyState !== "open") {
                    this.finish(
                        "ERROR",
                        message.payload?.reason ||
                        message.payload?.code ||
                        "Sunucu hatası."
                    );
                }

                return;
            }

            if (message.deviceId !== session.toDeviceId) {
                return;
            }

            const result =
                root.LocalDropProtocol.validateMessage(message);

            if (!result.valid) return;

            switch (message.type) {
                case "ACCEPT":
                    if (session.state !== "WAITING_ACCEPT") {
                        return;
                    }

                    session.state = "CONNECTING";

                    this.emit("ACCEPTED");

                    this.setTimeoutForSession(session, 30000);

                    await this.startWebRTC(session);
                    break;

                case "REJECT":
                    if (session.state === "WAITING_ACCEPT") {
                        this.finish(
                            "REJECTED",
                            message.payload.reason ||
                            "Dosya teklifi reddedildi."
                        );
                    }
                    break;

                case "SDP_ANSWER":
                    if (
                        !session.pc ||
                        session.pc.remoteDescription ||
                        message.payload.toDeviceId !==
                            session.ownDeviceId
                    ) {
                        return;
                    }

                    await session.pc.setRemoteDescription({
                        type: "answer",
                        sdp: message.payload.sdp
                    });

                    for (const candidate of session.pendingICE) {
                        await session.pc.addIceCandidate(candidate);
                    }

                    session.pendingICE = [];

                    this.emit("SDP_ANSWER_RECEIVED");
                    break;

                case "ICE":
                    if (
                        !session.pc ||
                        message.payload.toDeviceId !==
                            session.ownDeviceId
                    ) {
                        return;
                    }

                    if (session.pc.remoteDescription) {
                        await session.pc.addIceCandidate(
                            message.payload.candidate
                        );
                    } else if (session.pendingICE.length < 256) {
                        session.pendingICE.push(
                            message.payload.candidate
                        );
                    }
                    break;

                case "CANCEL":
                    this.finish(
                        "CANCELLED",
                        message.payload.reason
                    );
                    break;
            }
        }

        // Yalnızca ACCEPT sonrasında çalışır.
        async startWebRTC(session) {
            if (
                this.current !== session ||
                session.state !== "CONNECTING"
            ) {
                return;
            }

            const pc = new RTCPeerConnection({
                iceServers: []
            });

            session.pc = pc;

            const channel = pc.createDataChannel("file", {
                ordered: true
            });

            session.channel = channel;

            channel.binaryType = "arraybuffer";
            channel.bufferedAmountLowThreshold = 256 * 1024;

            pc.onicecandidate = event => {
                if (
                    this.current !== session ||
                    session.channel.readyState === "open"
                ) {
                    return;
                }

                const candidate = event.candidate
                    ? event.candidate.toJSON()
                    : null;

                const message = this.createMessage("ICE", {
                    toDeviceId: session.toDeviceId,
                    candidate
                });

                try {
                    if (session.offerSent) {
                        this.sendSignal(message);
                    } else {
                        session.localICE.push(message);
                    }
                } catch (error) {
                    this.cancel(error.message);
                }
            };

            pc.onconnectionstatechange = () => {
                if (this.current !== session) return;

                this.emit("CONNECTION_STATE", {
                    connectionState: pc.connectionState
                });

                if (pc.connectionState === "failed") {
                    this.finish(
                        "PAUSED",
                        "WebRTC bağlantısı kesildi."
                    );
                }
            };

            channel.onopen = () => {
                if (this.current !== session) return;

                clearTimeout(session.timer);

                session.state = "CHANNEL_OPEN";

                this.emit("CHANNEL_OPEN", {
                    transferId: session.transferId
                });
            };

            channel.onmessage = event => {
                this.handleDataMessage(session, event.data);
            };

            channel.onclose = () => {
                if (this.current === session) {
                    this.finish(
                        "PAUSED",
                        "DataChannel kapandı."
                    );
                }
            };

            channel.onerror = () => {
                if (this.current === session) {
                    this.finish(
                        "ERROR",
                        "DataChannel hatası."
                    );
                }
            };

            const offer = await pc.createOffer();

            await pc.setLocalDescription(offer);

            if (this.current !== session) return;

            this.sendSignal(
                this.createMessage("SDP_OFFER", {
                    toDeviceId: session.toDeviceId,
                    sdp: pc.localDescription.sdp
                })
            );

            session.offerSent = true;

            for (const message of session.localICE) {
                this.sendSignal(message);
            }

            session.localICE = [];

            this.emit("SDP_OFFER_SENT");
        }

        // Gönderim kuyruğunun boşalmasını bekler.
        async waitForBuffer(channel) {
            if (channel.bufferedAmount <= 1024 * 1024) {
                return;
            }

            await new Promise((resolve, reject) => {
                const cleanup = () => {
                    clearTimeout(timer);

                    channel.removeEventListener(
                        "bufferedamountlow",
                        ready
                    );

                    channel.removeEventListener(
                        "close",
                        closed
                    );
                };

                const ready = () => {
                    cleanup();
                    resolve();
                };

                const closed = () => {
                    cleanup();

                    reject(
                        new Error("Gönderim kanalı kapandı.")
                    );
                };

                const timer = setTimeout(() => {
                    cleanup();

                    reject(
                        new Error("Buffer zaman aşımı.")
                    );
                }, 30000);

                channel.addEventListener(
                    "bufferedamountlow",
                    ready
                );

                channel.addEventListener("close", closed);

                if (channel.readyState !== "open") {
                    closed();
                } else if (
                    channel.bufferedAmount <=
                    channel.bufferedAmountLowThreshold
                ) {
                    ready();
                }
            });
        }

        // Alıcının ilk eksik parça bilgisini bekler.
        async waitForResume(session) {
            if (session.resumeIndex !== undefined) {
                return;
            }

            const ready = new Promise(resolve => {
                session.resumeReady = resolve;
            });

            // Alıcı normalde kanal açılınca RESUME_STATE gönderir.
            // Gelmezse iki saniye sonra tekrar istenir.
            session.resumeTimer = setTimeout(() => {
                if (
                    this.current !== session ||
                    session.resumeIndex !== undefined
                ) {
                    return;
                }

                const { size, sha256 } = session.offer.payload;

                try {
                    const request = this.createMessage(
                        "RESUME_REQUEST",
                        { size, sha256 }
                    );

                    const result =
                        root.LocalDropProtocol.validateMessage(request);

                    if (!result.valid) {
                        throw new Error(result.error);
                    }

                    session.channel.send(
                        JSON.stringify(request)
                    );

                } catch {
                    this.finish(
                        "PAUSED",
                        "Devam bilgisi istenemedi."
                    );
                }
            }, 2000);

            clearTimeout(session.timer);

            session.timer = setTimeout(() => {
                if (this.current === session) {
                    this.finish(
                        "PAUSED",
                        "RESUME_STATE alınamadı. Dosyayı tekrar teklif edin."
                    );
                }
            }, 10000);

            this.emit("WAITING_RESUME");

            await ready;

            clearTimeout(session.timer);
            clearTimeout(session.resumeTimer);

            session.resumeReady = null;
        }

        // Ortak CHUNK formatıyla gerçek dosya gönderimi.
        async send() {
            const session = this.current;

            if (
                !session ||
                session.state !== "CHANNEL_OPEN" ||
                session.channel.readyState !== "open"
            ) {
                throw new Error(
                    "Gönderim için kabul ve açık kanal gerekli."
                );
            }

            session.state = "WAITING_RESUME";

            try {
                await this.waitForResume(session);

                if (this.current !== session) return;

                if (session.channel.readyState !== "open") {
                    this.finish(
                        "PAUSED",
                        "Gönderim kanalı kapandı."
                    );
                    return;
                }

                session.state = "SENDING";

                const channel = session.channel;
                const totalChunks =
                    session.offer.payload.totalChunks;

                const start = session.resumeIndex;

                session.bufferWaits = 0;
                session.peakBuffer = 0;

                session.queuedChunks = start;
                session.acknowledgedChunks = start;

                session.sentBytes = Math.max(
                    0,
                    session.file.size -
                    start * session.offer.payload.chunkSize
                );

                const percentage = Math.floor(
                    start * 100 / totalChunks
                );

                this.emit("RESUME_STATE", {
                    nextIndex: start,
                    totalChunks,
                    percentage,
                    remainingBytes: session.sentBytes
                });

                if (this.current !== session) return;

                this.emit("SENDING");

                if (this.current !== session) return;

                // Arayüzde kayıtlı ilerlemeyi gösterir.
                this.emit("QUEUED", {
                    queuedChunks: start,
                    totalChunks,
                    percentage
                });

                if (this.current !== session) return;

                this.emit("ACK_RECEIVED", {
                    nextIndex: start,
                    totalChunks,
                    percentage,
                    resumed: true
                });

                if (this.current !== session) return;

                // Yalnızca eksik parçalar gönderilir.
                for (let i = start; i < totalChunks; i++) {
                    const packet =
                        await root.LocalDropTransfer
                            .createChunkPacket(
                                session.file,
                                session.transferId,
                                i
                            );

                    if (channel.bufferedAmount > 1024 * 1024) {
                        session.bufferWaits++;

                        await this.waitForBuffer(channel);
                    }

                    if (
                        this.current !== session ||
                        channel.readyState !== "open"
                    ) {
                        throw new Error("Gönderim kesildi.");
                    }

                    if (i === start) {
                        session.startTime = performance.now();
                    }

                    channel.send(packet);

                    session.queuedChunks = i + 1;

                    session.peakBuffer = Math.max(
                        session.peakBuffer,
                        channel.bufferedAmount
                    );

                    this.emit("QUEUED", {
                        queuedChunks: i + 1,
                        totalChunks,
                        percentage: Math.floor(
                            ((i + 1) / totalChunks) * 100
                        )
                    });

                    if (this.current !== session) return;
                }

                if (this.current !== session) return;

                const endMessage = this.createMessage(
                    "FILE_END",
                    {}
                );

                session.state = "WAITING_COMPLETE";

                channel.send(JSON.stringify(endMessage));

                this.setTimeoutForSession(session, 120000);

                this.emit("FILE_END_SENT", {
                    totalChunks,
                    bufferWaits: session.bufferWaits,
                    peakBuffer: session.peakBuffer
                });

            } catch (error) {
                if (this.current === session) {
                    this.cancel(error.message);
                }

                throw error;
            }
        }

        // Selinay'ın alıcı modülünden gelen mesajlar.
        handleDataMessage(session, data) {
            if (
                this.current !== session ||
                typeof data !== "string" ||
                data.length > 16384
            ) {
                return;
            }

            let message;

            try {
                message = JSON.parse(data);
            } catch {
                return;
            }

            if (
                message?.transferId !== session.transferId ||
                message.deviceId !== session.toDeviceId
            ) {
                return;
            }

            const result =
                root.LocalDropProtocol.validateMessage(message);

            if (!result.valid) return;

            const payload = message.payload;

            // Alıcının kayıtlı ilk eksik parça numarası.
            if (message.type === "RESUME_STATE") {
                if (
                    session.state !== "CHANNEL_OPEN" &&
                    session.state !== "WAITING_RESUME"
                ) {
                    return;
                }

                const nextIndex = payload.nextIndex;

                const totalChunks =
                    session.offer.payload.totalChunks;

                if (
                    !Number.isSafeInteger(nextIndex) ||
                    nextIndex < 0 ||
                    nextIndex > totalChunks
                ) {
                    return;
                }

                // Aynı devam mesajı ikinci kez işlenmez.
                if (session.resumeIndex !== undefined) {
                    return;
                }

                session.resumeIndex = nextIndex;

                clearTimeout(session.resumeTimer);

                session.resumeReady?.();

                return;
            }

            // Alıcının kalıcı olarak kaydettiği parçalar.
            if (message.type === "ACK") {
                if (
                    session.state !== "SENDING" &&
                    session.state !== "WAITING_COMPLETE"
                ) {
                    return;
                }

                const nextIndex = payload.nextIndex;

                if (
                    !Number.isSafeInteger(nextIndex) ||
                    nextIndex < session.acknowledgedChunks ||
                    (
                        nextIndex === session.acknowledgedChunks &&
                        (
                            nextIndex !==
                                session.offer.payload.totalChunks ||
                            session.finalAckReceived
                        )
                    ) ||
                    nextIndex > session.queuedChunks
                ) {
                    return;
                }

                session.acknowledgedChunks = nextIndex;

                const total =
                    session.offer.payload.totalChunks;

                if (nextIndex === total) {
                    session.finalAckReceived = true;

                    session.elapsedMs =
                        session.startTime === undefined
                            ? 0
                            : performance.now() -
                                session.startTime;
                }

                if (session.state === "WAITING_COMPLETE") {
                    this.setTimeoutForSession(session, 120000);
                }

                this.emit("ACK_RECEIVED", {
                    nextIndex,
                    totalChunks: total,
                    percentage: Math.floor(
                        nextIndex * 100 / total
                    )
                });
            }

            // Son ACK ve SHA-256 doğrulaması kontrol edilir.
            if (
                message.type === "COMPLETE" &&
                session.state === "WAITING_COMPLETE"
            ) {
                const expected = session.offer.payload;

                if (
                    payload.sha256 !== expected.sha256 ||
                    payload.size !== expected.size ||
                    !session.finalAckReceived ||
                    session.acknowledgedChunks !==
                        expected.totalChunks
                ) {
                    this.finish(
                        "ERROR",
                        "Dosya doğrulaması veya son ACK eksik."
                    );

                    return;
                }

                const seconds = session.elapsedMs / 1000;

                // Yalnızca bu oturumda gönderilen baytlar.
                const mbps = seconds > 0
                    ? session.sentBytes * 8 / seconds / 1000000
                    : 0;

                this.finish("COMPLETE", null, {
                    fileName: expected.fileName,
                    size: expected.size,
                    sha256: expected.sha256,
                    seconds,
                    mbps,
                    sentBytes: session.sentBytes,
                    resumeIndex: session.resumeIndex
                });
            }

            if (
                message.type === "ERROR" ||
                message.type === "CANCEL"
            ) {
                this.finish(
                    message.type,
                    payload.reason
                );
            }
        }

        // Kullanıcı tarafından aktarımı iptal etme.
        cancel(reason = "Kullanıcı iptal etti.") {
            const session = this.current;

            if (!session) return;

            if (session.transferId) {
                const message = this.createMessage("CANCEL", {
                    code: "CANCELLED",
                    reason: String(reason).slice(0, 256)
                });

                try {
                    if (session.channel?.readyState === "open") {
                        session.channel.send(
                            JSON.stringify(message)
                        );
                    } else {
                        this.sendSignal(message);
                    }
                } catch {
                    // Bağlantı zaten kapanmış olabilir.
                }
            }

            this.finish("CANCELLED", reason);
        }

        // Aktarım bittikten sonra kaynakları temizler.
        finish(state, reason = null, details = {}) {
            const session = this.current;

            if (!session) return;

            this.current = null;

            clearTimeout(session.timer);
            clearTimeout(session.resumeTimer);

            session.resumeReady?.();
            session.resumeReady = null;

            if (session.listener) {
                session.socket.removeEventListener(
                    "message",
                    session.listener
                );
            }

            if (session.closeListener) {
                session.socket.removeEventListener(
                    "close",
                    session.closeListener
                );
            }

            session.channel?.close();
            session.pc?.close();

            this.emit(state, {
                transferId: session.transferId,
                reason,
                ...details
            });
        }
    }

    root.LocalDropSender = LocalDropSender;

})(globalThis);
