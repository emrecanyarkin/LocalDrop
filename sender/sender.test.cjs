const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

// Tarayıcı ortamını test için taklit eder.
function load(file, context) {
    vm.runInNewContext(
        fs.readFileSync(__dirname + "/" + file, "utf8"),
        context
    );

    return context;
}

const { sendFile } = load("sender.js", {
    crypto,
    performance,
    setTimeout,
    clearTimeout,
    fileButton: new EventTarget()
});

// Dosya boyutu testleri
for (const size of [0, 104857601]) {
    test("Dosya boyutu reddi: " + size, async () => {
        await assert.rejects(
            sendFile({ size }),
            /100 MiB/
        );
    });
}

// Başlangıç indeksi testleri
for (const index of [-1, 0.5, 2]) {
    test("Geçersiz indeks: " + index, async () => {
        await assert.rejects(
            sendFile({ size: 1 }, null, index),
            /başlangıç/
        );
    });
}

// Dosya parçalama testleri
for (const [size, count] of [
    [1, 1],
    [32768, 1],
    [32769, 2],
    [104857600, 3200]
]) {
    test(
        size + " bayt için " + count + " parça",
        async () => {
            let bytes = 0;
            let n = 0;

            const channel = Object.assign(
                new EventTarget(),
                {
                    readyState: "open",
                    bufferedAmount: 0,

                    send(data) {
                        if (typeof data !== "string") {
                            assert.equal(
                                data.byteLength,
                                Math.min(32768, size - bytes)
                            );

                            bytes += data.byteLength;
                            n++;

                        } else {
                            const { type, id } =
                                JSON.parse(data);

                            if (type === "TMP_END") {
                                queueMicrotask(() => {
                                    this.dispatchEvent(
                                        new MessageEvent("message", {
                                            data: JSON.stringify({
                                                type: "TMP_RECEIVED",
                                                id,
                                                size: bytes
                                            })
                                        })
                                    );
                                });
                            }
                        }
                    }
                }
            );

            const file = {
                size,
                name: "test",

                slice(a, b) {
                    return {
                        arrayBuffer: async () =>
                            new ArrayBuffer(
                                Math.min(size, b) - a
                            )
                    };
                }
            };

            await sendFile(file, channel);

            assert.equal(bytes, size);
            assert.equal(n, count);
        }
    );
}

// Helper bağlantısını taklit eden test ortamı
function setup() {
    const timers = new Map();
    let tokens = 0;

    const window = {};

    load("helper-client.js", {
        window,
        crypto,
        AbortController,

        location: {
            host: "127.0.0.1:8787"
        },

        setTimeout(fn, ms) {
            timers.set(fn, ms);
            return fn;
        },

        clearTimeout(fn) {
            timers.delete(fn);
        },

        fetch: async () => ({
            ok: true,
            json: async () => ({
                tabToken: String(++tokens)
            })
        }),

        WebSocket: class {
            close() {}

            send(data) {
                this.sent = JSON.parse(data);
            }

            emit(type, payload) {
                this.onmessage({
                    data: JSON.stringify({
                        type,
                        payload
                    })
                });
            }
        }
    });

    return {
        client: new window.HelperClient(),
        timers,

        async fire(ms) {
            const fn = [...timers.keys()].find(
                key => timers.get(key) === ms
            );

            assert.ok(fn);

            timers.delete(fn);
            await fn();

            await new Promise(resolve =>
                setImmediate(resolve)
            );
        }
    };
}

// Zaman aşımı ve yeniden bağlantı testi
test("Zaman aşımı ve yeni token", async () => {
    const { client, fire, timers } = setup();

    await client.connect();

    const old = client.socket;

    old.onopen();

    await fire(10000);
    await fire(1000);

    client.socket.onopen();

    assert.notEqual(
        client.socket.sent.payload.tabToken,
        old.sent.payload.tabToken
    );

    old.onclose({ code: 1006 });

    assert.ok(client.socket);

    client.disconnect();

    assert.equal(timers.size, 0);
});

// Cihaz listesi ve bağlantı kopması testi
test("Cihaz listesi ve yeniden bağlantı", async () => {
    const { client, fire, timers } = setup();

    await client.connect();

    client.socket.emit("LOCAL_READY", {
        ownDeviceId: "a"
    });

    assert.equal(timers.size, 0);

    const peers = [
        {
            deviceId: "b",
            displayName: "Test Cihazı"
        }
    ];

    client.socket.emit("PEER_LIST", { peers });

    assert.equal(client.peers.length, 1);

    client.socket.emit("PEER_LIST", {
        peers: []
    });

    assert.equal(client.peers.length, 0);

    client.socket.emit("PEER_LIST", { peers });

    client.socket.onclose({ code: 1006 });

    assert.equal(client.peers.length, 0);
    assert.equal(client.ownDeviceId, null);

    await fire(1000);

    client.socket.emit("LOCAL_READY", {
        ownDeviceId: "a"
    });

    assert.equal(client.ownDeviceId, "a");

    client.disconnect();
});