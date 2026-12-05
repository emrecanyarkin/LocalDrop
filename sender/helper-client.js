class HelperClient {
    constructor() {
        this.socket = null;
        this.ownDeviceId = null;
        this.peers = [];

        this.attempt = 0;
        this.running = false;
        this.retry = null;

        this.onReady = null;
        this.onPeers = null;
        this.onError = null;
        this.onClose = null;
    }

    connect() {
        if (this.running) return;

        this.running = true;
        return this.openBridge();
    }

    disconnect() {
        this.running = false;
        clearTimeout(this.retry);

        this.stopAttempt?.();
        this.attempt = 0;
    }

    async openBridge() {
        const request = new AbortController();
        let socket;
        let ended = false;

        const timeout = setTimeout(() => {
            finish("Helper zaman aşımı (10 saniye).");
        }, 10000);

        const finish = (message) => {
            if (ended) return;

            ended = true;
            clearTimeout(timeout);
            request.abort();

            socket?.close();

            this.socket = null;
            this.ownDeviceId = null;
            this.peers = [];

            if (this.running) {
                const delay = Math.min(
                    10,
                    2 ** this.attempt++
                );

                this.retry = setTimeout(() => {
                    this.openBridge();
                }, delay * 1000);

                this.onError?.({
                    message: message + " " + delay +
                        " sn sonra tekrar denenecek."
                });
            }

            this.onClose?.();
        };

        this.stopAttempt = () => finish("");

        try {
            const response = await fetch("/tab-token", {
                cache: "no-store",
                signal: request.signal
            });

            if (!response.ok) {
                return finish(
                    "Token alınamadı. HTTP " + response.status
                );
            }

            const { tabToken } = await response.json();

            if (ended) return;

            if (!tabToken || typeof tabToken !== "string") {
                return finish("Geçersiz token yanıtı.");
            }

            socket = new WebSocket(
                "ws://" + location.host + "/bridge"
            );

            this.socket = socket;

            socket.onopen = () => {
                if (ended) return;

                try {
                    socket.send(JSON.stringify({
                        v: 1,
                        type: "LOCAL_HELLO",
                        messageId: crypto.randomUUID(),
                        deviceId: null,
                        transferId: null,
                        payload: { tabToken }
                    }));
                } catch {
                    finish("LOCAL_HELLO gönderilemedi.");
                }
            };

            socket.onclose = (event) => {
                finish(
                    "Köprü kapandı. Kod " + event.code + "."
                );
            };

            socket.onerror = () => {
                finish("Helper bağlantısı kurulamadı.");
            };

            socket.onmessage = (event) => {
                if (ended) return;

                try {
                    const { type, payload } =
                        JSON.parse(event.data);

                    if (type === "LOCAL_READY") {
                        if (
                            !payload.ownDeviceId ||
                            typeof payload.ownDeviceId !== "string"
                        ) {
                            return finish(
                                "Cihaz kimliği alınamadı."
                            );
                        }

                        clearTimeout(timeout);
                        this.attempt = 0;
                        this.ownDeviceId = payload.ownDeviceId;

                        this.onReady?.(this.ownDeviceId);

                    } else if (
                        type === "PEER_LIST" &&
                        this.ownDeviceId
                    ) {
                        if (
                            !Array.isArray(payload.peers) ||
                            !payload.peers.every(peer =>
                                typeof peer?.deviceId === "string" &&
                                typeof peer.displayName === "string"
                            )
                        ) {
                            return finish(
                                "Geçersiz cihaz listesi."
                            );
                        }

                        this.peers = payload.peers;
                        this.onPeers?.(this.peers);

                    } else if (type === "ERROR") {
                        const message =
                            payload.code === "SIGNAL_UNAVAILABLE"
                                ? "Sinyalleşme sunucusuna erişilemiyor."
                                : payload.reason ||
                                  payload.message ||
                                  payload.code ||
                                  "Helper hatası.";

                        this.onError?.({
                            ...payload,
                            message
                        });
                    }

                } catch {
                    this.onError?.({
                        message: "Köprü mesajı okunamadı."
                    });
                }
            };

        } catch {
            finish(
                "Yerel helper'a ulaşılamadı. Servisi kontrol et."
            );
        }
    }
}

window.HelperClient = HelperClient;