
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Ela'nın ortak modülleri
const sharedPath = process.env.LOCALDROP_SHARED
    ? path.resolve(process.env.LOCALDROP_SHARED)
    : path.resolve(__dirname, "..", "shared");

require(path.join(sharedPath, "chunk.js"));
require(path.join(sharedPath, "hash.js"));
require(path.join(sharedPath, "protocol.js"));

require("./transfer.js");
require("./session.js");

const senderId = crypto.randomUUID();
const receiverId = crypto.randomUUID();

// Test amaçlı WebRTC bağlantısı
class MockPeerConnection {
    constructor() {
        MockPeerConnection.last = this;

        this.remoteDescription = null;
        this.localDescription = null;
        this.iceCandidates = [];
        this.connectionState = "new";
    }

    createDataChannel() {
        this.channel = {
            readyState: "connecting",
            bufferedAmount: 0,
            sent: [],

            send(data) {
                this.sent.push(data);
            },

            close() {
                this.readyState = "closed";
            }
        };

        return this.channel;
    }

    async createOffer() {
        return {
            type: "offer",
            sdp: "test-offer-sdp"
        };
    }

    async setLocalDescription(description) {
        this.localDescription = description;

        this.onicecandidate?.({
            candidate: null
        });
    }

    async setRemoteDescription(description) {
        this.remoteDescription = description;
    }

    async addIceCandidate(candidate) {
        this.iceCandidates.push(candidate);
    }

    close() {
        this.connectionState = "closed";
    }
}

globalThis.RTCPeerConnection = MockPeerConnection;

// Test ortamını hazırlar.
async function setup(t) {
    MockPeerConnection.last = null;

    const socket = new EventTarget();

    socket.readyState = 1;
    socket.sent = [];

    socket.send = function (data) {
        this.sent.push(JSON.parse(data));
    };

    const helper = {
        socket,
        ownDeviceId: senderId
    };

    const events = [];

    const sender = new LocalDropSender(
        helper,
        event => events.push(event)
    );

    t.after(() => sender.cancel());

    const file = new File(
        [new Uint8Array(32769)],
        "test.bin",
        { type: "application/octet-stream" }
    );

    const transferId = await sender.offer(
        file,
        receiverId
    );

    function createMessage(
        type,
        payload = {},
        id = transferId,
        device = receiverId
    ) {
        return JSON.stringify({
            v: 1,
            type,
            messageId: crypto.randomUUID(),
            deviceId: device,
            transferId: id,
            payload
        });
    }

    async function emit(
        type,
        payload = {},
        id = transferId,
        device = receiverId
    ) {
        socket.dispatchEvent(
            new MessageEvent("message", {
                data: createMessage(
                    type,
                    payload,
                    id,
                    device
                )
            })
        );

        await new Promise(resolve =>
            setImmediate(resolve)
        );
    }

    function receive(
        channel,
        type,
        payload = {},
        id = transferId,
        device = receiverId
    ) {
        channel.onmessage({
            data: createMessage(
                type,
                payload,
                id,
                device
            )
        });
    }

    // Gerçek alıcı gibi RESUME_STATE gönderir.
    // null verilirse devam mesajı gönderilmez.
    async function openChannel(resumeIndex = 0) {
        await emit("ACCEPT");

        await emit("SDP_ANSWER", {
            toDeviceId: senderId,
            sdp: "test-answer-sdp"
        });

        const channel =
            MockPeerConnection.last.channel;

        channel.readyState = "open";
        channel.onopen();

        if (resumeIndex !== null) {
            receive(channel, "RESUME_STATE", {
                nextIndex: resumeIndex
            });
        }

        return channel;
    }

    return {
        sender,
        socket,
        events,
        transferId,
        createMessage,
        emit,
        receive,
        openChannel
    };
}

// TEST 1
test("FILE_OFFER gönderilmeli", async t => {
    const { socket, transferId } = await setup(t);

    assert.equal(socket.sent.length, 1);
    assert.equal(socket.sent[0].type, "FILE_OFFER");
    assert.equal(socket.sent[0].transferId, transferId);

    assert.equal(
        socket.sent[0].payload.toDeviceId,
        receiverId
    );
});

// TEST 2
test("ACCEPT öncesinde gönderim engellenmeli", async t => {
    const { sender } = await setup(t);

    await assert.rejects(sender.send());

    assert.equal(MockPeerConnection.last, null);
});

// TEST 3
test("Yanlış transferId dikkate alınmamalı", async t => {
    const { emit } = await setup(t);

    await emit("ACCEPT", {}, crypto.randomUUID());

    assert.equal(MockPeerConnection.last, null);
});

// TEST 4
test("Yanlış cihazdan gelen ACCEPT reddedilmeli", async t => {
    const { emit, transferId } = await setup(t);

    await emit(
        "ACCEPT",
        {},
        transferId,
        crypto.randomUUID()
    );

    assert.equal(MockPeerConnection.last, null);
});

// TEST 5
test("REJECT transferi sonlandırmalı", async t => {
    const { sender, emit, events } = await setup(t);

    await emit("REJECT", {
        reason: "Dosya reddedildi."
    });

    assert.equal(sender.current, null);
    assert.equal(events.at(-1).state, "REJECTED");
});

// TEST 6
test("ACCEPT sonrasında SDP_OFFER gönderilmeli", async t => {
    const { socket, emit } = await setup(t);

    await emit("ACCEPT");

    assert.ok(MockPeerConnection.last);

    assert.equal(
        socket.sent[1].type,
        "SDP_OFFER"
    );

    assert.equal(
        socket.sent[1].payload.toDeviceId,
        receiverId
    );
});

// TEST 7
test("Tekrarlanan ACCEPT yeni bağlantı açmamalı", async t => {
    const { emit } = await setup(t);

    await emit("ACCEPT");

    const first = MockPeerConnection.last;

    await emit("ACCEPT");

    assert.equal(MockPeerConnection.last, first);
});

// TEST 8
test("SDP_ANSWER uygulanmalı", async t => {
    const { emit } = await setup(t);

    await emit("ACCEPT");

    await emit("SDP_ANSWER", {
        toDeviceId: senderId,
        sdp: "test-answer-sdp"
    });

    assert.equal(
        MockPeerConnection.last.remoteDescription.type,
        "answer"
    );
});

// TEST 9
test("Erken gelen ICE bekletilmeli", async t => {
    const { emit } = await setup(t);

    await emit("ACCEPT");

    await emit("ICE", {
        toDeviceId: senderId,
        candidate: null
    });

    assert.equal(
        MockPeerConnection.last.iceCandidates.length,
        0
    );

    await emit("SDP_ANSWER", {
        toDeviceId: senderId,
        sdp: "test-answer-sdp"
    });

    assert.equal(
        MockPeerConnection.last.iceCandidates.length,
        1
    );
});

// TEST 10
test("DataChannel açılmalı", async t => {
    const { sender, openChannel } = await setup(t);

    const channel = await openChannel();

    assert.equal(channel.readyState, "open");
    assert.equal(sender.current.state, "CHANNEL_OPEN");
});

// TEST 11
test("Ortak CHUNK formatıyla gönderim", async t => {
    const {
        sender,
        openChannel,
        transferId
    } = await setup(t);

    const channel = await openChannel();

    await sender.send();

    assert.equal(channel.sent.length, 3);

    const first =
        LocalDropChunk.decodeChunk(channel.sent[0]);

    const second =
        LocalDropChunk.decodeChunk(channel.sent[1]);

    assert.equal(first.transferId, transferId);
    assert.equal(first.chunkIndex, 0);
    assert.equal(first.payloadLength, 32768);

    assert.equal(second.chunkIndex, 1);
    assert.equal(second.payloadLength, 1);
});

// TEST 12
test("FILE_END gönderilmeli", async t => {
    const { sender, openChannel } = await setup(t);

    const channel = await openChannel();

    await sender.send();

    const end = JSON.parse(channel.sent.at(-1));

    assert.equal(end.type, "FILE_END");
    assert.deepEqual(end.payload, {});

    assert.equal(
        sender.current.state,
        "WAITING_COMPLETE"
    );
});

// TEST 13
test("Geçersiz ACK dikkate alınmamalı", async t => {
    const {
        sender,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel();

    await sender.send();

    receive(channel, "ACK", {
        nextIndex: 99
    });

    assert.equal(
        sender.current.acknowledgedChunks,
        0
    );
});

// TEST 14
test("Geçerli ACK işlenmeli", async t => {
    const {
        sender,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel();

    await sender.send();

    receive(channel, "ACK", {
        nextIndex: 2
    });

    assert.equal(
        sender.current.acknowledgedChunks,
        2
    );

    assert.equal(
        sender.current.finalAckReceived,
        true
    );
});

// TEST 15
test("Doğru hash ve COMPLETE başarıyla bitirmeli", async t => {
    const {
        sender,
        socket,
        events,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel();

    await sender.send();

    receive(channel, "ACK", {
        nextIndex: 2
    });

    receive(channel, "COMPLETE", {
        size: 32769,
        sha256: socket.sent[0].payload.sha256
    });

    assert.equal(events.at(-1).state, "COMPLETE");
    assert.equal(sender.current, null);
});

// TEST 16
test("Yanlış SHA-256 başarı sayılmamalı", async t => {
    const {
        sender,
        events,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel();

    await sender.send();

    receive(channel, "ACK", {
        nextIndex: 2
    });

    receive(channel, "COMPLETE", {
        size: 32769,
        sha256: "a".repeat(64)
    });

    assert.equal(events.at(-1).state, "ERROR");
});

// TEST 17
test("Aktarım iptal edilebilmeli", async t => {
    const { sender, socket, events } = await setup(t);

    sender.cancel();

    assert.equal(socket.sent.at(-1).type, "CANCEL");
    assert.equal(events.at(-1).state, "CANCELLED");
    assert.equal(sender.current, null);
});

// TEST 18
test("Helper koparsa bekleyen teklif temizlenmeli", async t => {
    const { sender, socket } = await setup(t);

    socket.readyState = 3;

    socket.dispatchEvent(new Event("close"));

    assert.equal(sender.current, null);
});

// YENİ RESUME TESTLERİ

// TEST 19
test("RESUME_STATE gelmeden CHUNK gönderilmemeli", async t => {
    const {
        sender,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel(null);

    const sending = sender.send();

    assert.equal(
        sender.current.state,
        "WAITING_RESUME"
    );

    assert.equal(channel.sent.length, 0);

    receive(channel, "RESUME_STATE", {
        nextIndex: 0
    });

    await sending;

    assert.equal(channel.sent.length, 3);
});

// TEST 20
test("RESUME_STATE ile ilk eksik parçadan başlanmalı", async t => {
    const {
        sender,
        openChannel
    } = await setup(t);

    const channel = await openChannel(1);

    await sender.send();

    assert.equal(channel.sent.length, 2);

    const chunk =
        LocalDropChunk.decodeChunk(channel.sent[0]);

    assert.equal(chunk.chunkIndex, 1);
    assert.equal(chunk.payloadLength, 1);

    const end = JSON.parse(channel.sent[1]);

    assert.equal(end.type, "FILE_END");
});

// TEST 21
test("Geçersiz RESUME_STATE değerleri reddedilmeli", async t => {
    const {
        sender,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel(null);

    for (const nextIndex of [-1, 3, 1.5, "1"]) {
        receive(channel, "RESUME_STATE", {
            nextIndex
        });

        assert.equal(
            sender.current.resumeIndex,
            undefined
        );
    }

    receive(channel, "RESUME_STATE", {
        nextIndex: 1
    });

    assert.equal(sender.current.resumeIndex, 1);
});

// TEST 22
test("Yanlış cihaz ve transferden RESUME_STATE reddedilmeli", async t => {
    const {
        sender,
        openChannel,
        receive,
        transferId
    } = await setup(t);

    const channel = await openChannel(null);

    receive(
        channel,
        "RESUME_STATE",
        { nextIndex: 1 },
        crypto.randomUUID()
    );

    assert.equal(
        sender.current.resumeIndex,
        undefined
    );

    receive(
        channel,
        "RESUME_STATE",
        { nextIndex: 1 },
        transferId,
        crypto.randomUUID()
    );

    assert.equal(
        sender.current.resumeIndex,
        undefined
    );

    receive(channel, "RESUME_STATE", {
        nextIndex: 1
    });

    assert.equal(sender.current.resumeIndex, 1);
});

// TEST 23
test("Tekrarlanan RESUME_STATE başlangıcı değiştirmemeli", async t => {
    const {
        sender,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel(1);

    receive(channel, "RESUME_STATE", {
        nextIndex: 0
    });

    assert.equal(sender.current.resumeIndex, 1);

    await sender.send();

    receive(channel, "RESUME_STATE", {
        nextIndex: 2
    });

    assert.equal(sender.current.resumeIndex, 1);
    assert.equal(channel.sent.length, 2);
});

// TEST 24
test("Devam edilen aktarımda yalnızca yeni baytlar ölçülmeli", async t => {
    const {
        sender,
        socket,
        events,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel(1);

    await sender.send();

    assert.equal(sender.current.sentBytes, 1);
    assert.equal(sender.current.acknowledgedChunks, 1);

    receive(channel, "ACK", {
        nextIndex: 2
    });

    receive(channel, "COMPLETE", {
        size: 32769,
        sha256: socket.sent[0].payload.sha256
    });

    const complete = events.at(-1);

    assert.equal(complete.state, "COMPLETE");
    assert.equal(complete.sentBytes, 1);
    assert.equal(complete.resumeIndex, 1);

    assert.ok(Number.isFinite(complete.seconds));
    assert.ok(Number.isFinite(complete.mbps));

    const expectedMbps = complete.seconds > 0
        ? 8 / complete.seconds / 1000000
        : 0;

    assert.equal(complete.mbps, expectedMbps);
});

// TEST 25
test("Tüm parçalar kayıtlıysa yalnızca FILE_END gönderilmeli", async t => {
    const {
        sender,
        socket,
        events,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel(2);

    await sender.send();

    assert.equal(channel.sent.length, 1);

    const end = JSON.parse(channel.sent[0]);

    assert.equal(end.type, "FILE_END");

    assert.equal(sender.current.sentBytes, 0);
    assert.equal(sender.current.finalAckReceived, false);

    receive(channel, "ACK", {
        nextIndex: 2
    });

    assert.equal(sender.current.finalAckReceived, true);

    receive(channel, "COMPLETE", {
        size: 32769,
        sha256: socket.sent[0].payload.sha256
    });

    const complete = events.at(-1);

    assert.equal(complete.state, "COMPLETE");
    assert.equal(complete.sentBytes, 0);
    assert.equal(complete.seconds, 0);
    assert.equal(complete.mbps, 0);
});

// TEST 26
test("Son ACK olmadan COMPLETE başarılı sayılmamalı", async t => {
    const {
        sender,
        socket,
        events,
        openChannel,
        receive
    } = await setup(t);

    const channel = await openChannel(2);

    await sender.send();

    receive(channel, "COMPLETE", {
        size: 32769,
        sha256: socket.sent[0].payload.sha256
    });

    assert.equal(events.at(-1).state, "ERROR");
    assert.equal(sender.current, null);
});

// TEST 27
test("RESUME_STATE beklerken iptal işlemi temizlenmeli", async t => {
    const {
        sender,
        events,
        openChannel
    } = await setup(t);

    const channel = await openChannel(null);

    const sending = sender.send();

    assert.equal(
        sender.current.state,
        "WAITING_RESUME"
    );

    sender.cancel();

    await sending;

    assert.equal(sender.current, null);
    assert.equal(events.at(-1).state, "CANCELLED");

    assert.equal(channel.sent.length, 1);

    const cancel = JSON.parse(channel.sent[0]);

    assert.equal(cancel.type, "CANCEL");
});

// TEST 28
test("RESUME_STATE beklerken bağlantı koparsa duraklatılmalı", async t => {
    const {
        sender,
        events,
        openChannel
    } = await setup(t);

    const channel = await openChannel(null);

    const sending = sender.send();

    channel.readyState = "closed";
    channel.onclose();

    await sending;

    assert.equal(sender.current, null);
    assert.equal(events.at(-1).state, "PAUSED");
    assert.equal(channel.sent.length, 0);
});
