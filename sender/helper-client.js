class HelperClient {
    constructor() {
        this.socket = null;
        this.ownDeviceId = null;
        this.peers = [];
        this.onReady = null;
        this.onPeers = null;
        this.onError = null;
        this.onClose = null;
    }

    async connect() {
        try {
            const response = await fetch("/tab-token", {
                cache: "no-store"
            });

            if (!response.ok) {
                throw new Error("Tab token alınamadı.");
            }

            const { tabToken } = await response.json();

            const socket = new WebSocket(
                `ws://${location.host}/bridge`
            );

            this.socket = socket;

            socket.onopen = () => {
                socket.send(JSON.stringify({
                    v: 1,
                    type: "LOCAL_HELLO",
                    messageId: crypto.randomUUID(),
                    deviceId: null,
                    transferId: null,
                    payload: { tabToken }
                }));
            };

            socket.onmessage = (event) => {
                try {
                    const msg = JSON.parse(event.data);

                    switch (msg.type) {
                        case "LOCAL_READY":
                            this.ownDeviceId = msg.payload.ownDeviceId;
                            this.onReady?.(this.ownDeviceId);
                            break;

                        case "PEER_LIST":
                            this.peers = msg.payload.peers;
                            this.onPeers?.(this.peers);
                            break;

                        case "ERROR":
                            this.onError?.(msg.payload);
                            break;
                    }
                } catch (error) {
                    this.onError?.({
                        message: error.message
                    });
                }
            };

            socket.onclose = () => {
                this.ownDeviceId = null;
                this.peers = [];
                this.onClose?.();
            };

            socket.onerror = () => {
                this.onError?.({
                    message: "Helper bağlantı hatası."
                });
            };

        } catch (error) {
            this.onError?.({
                message: error.message
            });
        }
    }
}

window.HelperClient = HelperClient;