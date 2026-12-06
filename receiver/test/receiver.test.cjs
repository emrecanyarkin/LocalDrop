// LocalDrop alıcı testleri (Selinay Arslan)
// Çalıştırma (repo kök klasöründe):  node --test receiver/test/receiver.test.cjs
//
// Ela'nın shared/ dosyaları gereklidir. Başka yerdeyse:
//   LOCALDROP_SHARED=/yol/shared node --test receiver/test/receiver.test.cjs

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const sharedPath = process.env.LOCALDROP_SHARED
    ? path.resolve(process.env.LOCALDROP_SHARED)
    : path.resolve(__dirname, "..", "..", "shared");

// Ela'nın shared/ dosyaları bu branch'te yoksa testleri atla (hata verme).
if (!fs.existsSync(path.join(sharedPath, "chunk.js"))) {
    test("shared/ bulunamadı", { skip: "Ela'nın shared/ klasörü bu branch'te yok. main güncellenince çalışır." }, () => {});
    return;
}

const Chunk = require(path.join(sharedPath, "chunk.js"));
const Hash = require(path.join(sharedPath, "hash.js"));
require(path.join(sharedPath, "protocol.js"));

const Storage = require("../storage.js");
const ReceiverCore = require("../receiver-core.js");

const CHUNK = 32768;
const senderId = crypto.randomUUID();
const receiverId = crypto.randomUUID();

// ---------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------

// Tekrarlanabilir sahte dosya içeriği
function makeFile(size, seed = 1) {
    const data = new Uint8Array(size);
    let x = seed;
    for (let i = 0; i < size; i++) {
        x = (x * 1103515245 + 12345) >>> 0;
        data[i] = x >>> 24;
    }
    return data;
}

async function makeOffer(data, overrides = {}) {
    const sha256 = await Hash.calculateSHA256(data);
    return {
        v: 1,
        type: "FILE_OFFER",
        messageId: crypto.randomUUID(),
        deviceId: senderId,
        transferId: crypto.randomUUID(),
        payload: {
            toDeviceId: receiverId,
            fileName: "test.bin",
            size: data.length,
            mime: "application/octet-stream",
            chunkSize: CHUNK,
            totalChunks: Math.ceil(data.length / CHUNK),
            sha256,
            ...overrides
        }
    };
}

function chunkOf(data, transferId, i) {
    return Chunk.encodeChunk(
        transferId,
        i,
        data.slice(i * CHUNK, Math.min((i + 1) * CHUNK, data.length))
    );
}

function control(type, transferId, payload = {}) {
    return JSON.stringify({
        v: 1,
        type,
        messageId: crypto.randomUUID(),
        deviceId: senderId,
        transferId,
        payload
    });
}

// Alıcıyı sahte bir kanala bağlar; gönderdiği mesajları toplar.
async function setup(data, options = {}) {
    const storage = options.storage || Storage.createMemoryStorage();
    const events = [];
    const sent = [];

    const core = new ReceiverCore({
        storage,
        ownDeviceId: receiverId,
        ackIntervalMs: options.ackIntervalMs ?? 500,
        onEvent: e => events.push(e)
    });

    const offer = options.offer || await makeOffer(data);
    const prepared = await core.prepare(offer);

    core.attachChannel(text => sent.push(JSON.parse(text)));

    const transferId = offer.transferId;

    async function sendChunks(from, to) {
        for (let i = from; i < to; i++) {
            core.handleData(chunkOf(data, transferId, i).buffer);
        }
        await core.chain;
    }

    return { core, storage, events, sent, offer, transferId, prepared, sendChunks };
}

const acks = sent => sent.filter(m => m.type === "ACK").map(m => m.payload.nextIndex);

// ---------------------------------------------------------------
// Testler
// ---------------------------------------------------------------

test("1. Küçük dosya: kaydet, son ACK, SHA-256, COMPLETE", async () => {
    const data = makeFile(CHUNK * 2 + 100);
    const t = await setup(data);

    await t.sendChunks(0, 3);
    t.core.handleData(control("FILE_END", t.transferId));
    await t.core.chain;

    assert.equal(t.sent[0].type, "RESUME_STATE");
    assert.equal(t.sent[0].payload.nextIndex, 0);
    assert.deepEqual(acks(t.sent).at(-1), 3);

    const complete = t.sent.find(m => m.type === "COMPLETE");
    assert.ok(complete, "COMPLETE gönderilmeli");
    assert.equal(complete.payload.size, data.length);
    assert.equal(complete.payload.sha256, t.offer.payload.sha256);
    assert.equal(complete.deviceId, receiverId);

    assert.equal(t.core.state, "COMPLETE");
    const saved = await t.storage.readFile(t.core.fileKey);
    assert.deepEqual(saved, data);
});

test("2. ACK politikası: her 32 parçada bir, son parçada hemen", async () => {
    const data = makeFile(CHUNK * 100);
    const t = await setup(data);

    await t.sendChunks(0, 100);

    assert.deepEqual(acks(t.sent), [32, 64, 96, 100]);
});

test("3. ACK, kayıt bitmeden gönderilmemeli", async () => {
    const data = makeFile(CHUNK * 3);
    const storage = Storage.createMemoryStorage({ saveDelayMs: 30 });
    const t = await setup(data, { storage });

    t.core.handleData(chunkOf(data, t.transferId, 0).buffer);
    t.core.handleData(chunkOf(data, t.transferId, 1).buffer);
    t.core.handleData(chunkOf(data, t.transferId, 2).buffer);

    await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(acks(t.sent), [], "kayıt sürerken ACK olmamalı");

    await t.core.chain;
    assert.deepEqual(acks(t.sent), [3]);
});

test("4. 500 ms zamanlayıcısı: az parça gelirse yine ACK gider", async () => {
    const data = makeFile(CHUNK * 10);
    const t = await setup(data, { ackIntervalMs: 50 });

    await t.sendChunks(0, 5);
    assert.deepEqual(acks(t.sent), []);

    await new Promise(r => setTimeout(r, 80));
    assert.deepEqual(acks(t.sent), [5]);
});

test("5. %30 kesinti -> yeni teklif (yeni transferId) -> kalınan yerden devam", async () => {
    const data = makeFile(CHUNK * 20 + 7);
    const storage = Storage.createMemoryStorage();

    // İlk deneme: 7 parça (yaklaşık %30) sonra kanal kopuyor
    const first = await setup(data, { storage });
    await first.sendChunks(0, 7);
    await first.core.detachChannel("Test: kanal koptu");
    assert.equal(first.core.state, "PAUSED");

    // "Sayfa yeniden açıldı": aynı depo, yepyeni alıcı ve yeni transferId
    const offer2 = await makeOffer(data);
    const second = await setup(data, { storage, offer: offer2 });

    assert.equal(second.prepared.nextIndex, 7);
    assert.equal(second.prepared.resumed, true);
    assert.equal(second.sent[0].type, "RESUME_STATE");
    assert.equal(second.sent[0].payload.nextIndex, 7);

    await second.sendChunks(7, 21);
    second.core.handleData(control("FILE_END", offer2.transferId));
    await second.core.chain;

    assert.equal(second.core.state, "COMPLETE");
    assert.deepEqual(await storage.readFile(second.core.fileKey), data);
});

test("6. %70 kesinti, gönderici BAŞTAN gönderse bile doğru tamamlanır", async () => {
    // Yaren'in şu anki göndericisi RESUME_STATE'i okumuyor, 0'dan gönderiyor.
    const data = makeFile(CHUNK * 10);
    const storage = Storage.createMemoryStorage();

    const first = await setup(data, { storage });
    await first.sendChunks(0, 7);
    await first.core.detachChannel();

    const second = await setup(data, { storage });
    await second.sendChunks(0, 10);
    second.core.handleData(control("FILE_END", second.transferId));
    await second.core.chain;

    assert.equal(second.core.state, "COMPLETE");
    assert.equal(second.core.duplicates, 7, "7 parça yeniden yazılmamalı");
    assert.equal(acks(second.sent).at(-1), 10);
});

test("7. Yinelenen parça tekrar yazılmaz, hata da vermez", async () => {
    const data = makeFile(CHUNK * 3);
    const t = await setup(data);

    await t.sendChunks(0, 2);
    await t.sendChunks(1, 2); // parça 1 tekrar
    assert.equal(t.core.duplicates, 1);
    assert.equal(t.core.state, "RECEIVING");
    assert.equal(t.core.nextIndex, 2);
});

test("8. Bozuk parça reddedilir (INVALID_FRAME)", async () => {
    const data = makeFile(CHUNK * 3);
    const t = await setup(data);

    const bad = chunkOf(data, t.transferId, 0);
    bad[0] = 9; // sürüm alanını boz
    t.core.handleData(bad.buffer);
    await t.core.chain;

    const err = t.sent.find(m => m.type === "ERROR");
    assert.equal(err.payload.code, "INVALID_FRAME");
    assert.equal(t.core.state, "ERROR");
});

test("9. Sıra dışı parça ve yanlış uzunluk reddedilir", async () => {
    const data = makeFile(CHUNK * 3);

    const a = await setup(data);
    await a.sendChunks(1, 2); // 0 gelmeden 1
    assert.equal(a.sent.find(m => m.type === "ERROR").payload.code, "INVALID_FRAME");

    const b = await setup(data);
    b.core.handleData(Chunk.encodeChunk(b.transferId, 0, new Uint8Array(100)).buffer);
    await b.core.chain;
    assert.equal(b.sent.find(m => m.type === "ERROR").payload.code, "INVALID_FRAME");
});

test("10. SHA-256 uyuşmazlığı: HASH_MISMATCH, kayıt silinir", async () => {
    const data = makeFile(CHUNK + 10);
    // Teklifteki hash başka içeriğe ait (aynı boyut)
    const wrong = await makeOffer(makeFile(CHUNK + 10, 99));
    const t = await setup(data, { offer: wrong });

    await t.sendChunks(0, 2);
    t.core.handleData(control("FILE_END", t.transferId));
    await t.core.chain;

    const err = t.sent.find(m => m.type === "ERROR");
    assert.equal(err.payload.code, "HASH_MISMATCH");
    assert.equal(t.sent.some(m => m.type === "COMPLETE"), false);
    assert.equal(await t.storage.getFile(t.core.fileKey), null);
});

test("11. RESUME_REQUEST: aynı dosya -> RESUME_STATE, farklı dosya -> RESUME_MISMATCH", async () => {
    const data = makeFile(CHUNK * 4);

    const ok = await setup(data);
    await ok.sendChunks(0, 2);
    ok.core.handleData(control("RESUME_REQUEST", ok.transferId, {
        size: data.length, sha256: ok.offer.payload.sha256
    }));
    await ok.core.chain;
    const state = ok.sent.filter(m => m.type === "RESUME_STATE").at(-1);
    assert.equal(state.payload.nextIndex, 2);

    const bad = await setup(data);
    bad.core.handleData(control("RESUME_REQUEST", bad.transferId, {
        size: data.length, sha256: "0".repeat(64)
    }));
    await bad.core.chain;
    assert.equal(bad.sent.find(m => m.type === "ERROR").payload.code, "RESUME_MISMATCH");
});

test("12. Depolama dolarsa STORAGE_QUOTA", async () => {
    const data = makeFile(CHUNK * 4);
    const storage = Storage.createMemoryStorage({ quotaBytes: CHUNK * 2 });
    const t = await setup(data, { storage });

    await t.sendChunks(0, 4);

    assert.equal(t.sent.find(m => m.type === "ERROR").payload.code, "STORAGE_QUOTA");
    assert.equal(t.core.nextIndex, 2, "sığan 2 parça kalıcı kalmalı");
});

test("13. Eksik parçayla FILE_END başarı sayılmaz", async () => {
    const data = makeFile(CHUNK * 3);
    const t = await setup(data);

    await t.sendChunks(0, 2);
    t.core.handleData(control("FILE_END", t.transferId));
    await t.core.chain;

    assert.equal(t.sent.some(m => m.type === "COMPLETE"), false);
    assert.equal(t.core.state, "ERROR");
});

test("14. Göndericiden CANCEL: kayıt silinir", async () => {
    const data = makeFile(CHUNK * 3);
    const t = await setup(data);

    await t.sendChunks(0, 1);
    t.core.handleData(control("CANCEL", t.transferId, {
        code: "CANCELLED", reason: "iptal"
    }));
    await t.core.chain;

    assert.equal(t.core.state, "CANCELLED");
    assert.equal(await t.storage.getFile(t.core.fileKey), null);
});

test("15. Başka cihazdan gelen kontrol mesajı yok sayılır", async () => {
    const data = makeFile(CHUNK);
    const t = await setup(data);

    t.core.handleData(JSON.stringify({
        v: 1, type: "CANCEL", messageId: crypto.randomUUID(),
        deviceId: crypto.randomUUID(), transferId: t.transferId,
        payload: { code: "CANCELLED", reason: "saldırı" }
    }));
    await t.core.chain;

    assert.equal(t.core.state, "RECEIVING");
});

// ---------------------------------------------------------------
// Uçtan uca: Yaren'in GERÇEK gönderici kodu + bu alıcı
// (sender/ klasörü yoksa atlanır)
// ---------------------------------------------------------------
const senderDir = path.resolve(__dirname, "..", "..", "sender");
const haveSender = fs.existsSync(path.join(senderDir, "session.js"));

test("16. Uçtan uca: Yaren'in göndericisi ile 100 parçalık dosya", { skip: !haveSender && "sender/ yok" }, async () => {
    const r = await endToEnd(makeFile(CHUNK * 99 + 5000));
    assert.equal(r.senderFinal.state, "COMPLETE");
    assert.equal(r.core.state, "COMPLETE");
    assert.deepEqual(await r.storage.readFile(r.core.fileKey), r.data);
});

test("17. Uçtan uca: %70'te kesinti, yeniden teklif, COMPLETE", { skip: !haveSender && "sender/ yok" }, async () => {
    const data = makeFile(CHUNK * 20);
    const storage = Storage.createMemoryStorage();

    const first = await endToEnd(data, { storage, cutAt: 14 });
    assert.equal(first.core.state, "PAUSED");
    assert.equal(first.core.nextIndex, 14);

    const second = await endToEnd(data, { storage });
    assert.equal(second.prepared.nextIndex, 14);
    assert.equal(second.senderFinal.state, "COMPLETE");
    assert.deepEqual(await storage.readFile(second.core.fileKey), data);
});

let MockPC;
function loadSender() {
    if (MockPC) return;

    MockPC = class {
        constructor() { MockPC.last = this; this.remoteDescription = null; }
        createDataChannel() {
            this.channel = {
                readyState: "connecting",
                bufferedAmount: 0,
                bufferedAmountLowThreshold: 0,
                send: () => {},
                close() { this.readyState = "closed"; },
                addEventListener() {},
                removeEventListener() {}
            };
            return this.channel;
        }
        async createOffer() { return { type: "offer", sdp: "x" }; }
        async setLocalDescription(d) { this.localDescription = d; }
        async setRemoteDescription(d) { this.remoteDescription = d; }
        async addIceCandidate() {}
        close() {}
    };

    globalThis.RTCPeerConnection = MockPC;
    require(path.join(senderDir, "transfer.js"));
    require(path.join(senderDir, "session.js"));
}

async function endToEnd(data, { storage = Storage.createMemoryStorage(), cutAt = null } = {}) {
    loadSender();

    const socket = new EventTarget();
    socket.readyState = 1;
    socket.sent = [];
    socket.send = text => socket.sent.push(JSON.parse(text));

    const senderEvents = [];
    const sender = new globalThis.LocalDropSender(
        { socket, ownDeviceId: senderId },
        e => senderEvents.push(e)
    );

    const file = new File([data], "e2e.bin", { type: "application/octet-stream" });
    const transferId = await sender.offer(file, receiverId);
    const offer = socket.sent[0];

    // Alıcı tarafı
    const core = new ReceiverCore({ storage, ownDeviceId: receiverId });
    const prepared = await core.prepare(offer);

    const reply = (type, payload) => {
        socket.dispatchEvent(new MessageEvent("message", {
            data: JSON.stringify({
                v: 1, type, messageId: crypto.randomUUID(),
                deviceId: receiverId, transferId, payload
            })
        }));
        return new Promise(r => setImmediate(r));
    };

    await reply("ACCEPT", {});
    await reply("SDP_ANSWER", { toDeviceId: senderId, sdp: "y" });

    const channel = MockPC.last.channel;
    const session = sender.current;
    let count = 0;

    channel.send = d => {
        if (channel.readyState !== "open") throw new Error("kapalı");
        if (typeof d !== "string") {
            count++;
            if (cutAt !== null && count > cutAt) {
                // Kablo çekildi: bu parça ve sonrası ulaşmaz.
                channel.readyState = "closed";
                core.detachChannel("Test: kesinti");
                throw new Error("kanal kapandı");
            }
        }
        core.handleData(d);
    };

    core.attachChannel(text => sender.handleDataMessage(session, text));

    channel.readyState = "open";
    channel.onopen();

    if (cutAt !== null) {
        await sender.send().catch(() => {});
        await core.chain;
    } else {
        await sender.send();
        await core.chain;
    }

    return {
        data, core, storage, prepared,
        senderFinal: senderEvents.at(-1)
    };
}

test("18. Tamamlanmış dosya tekrar gelirse baştan alınır (ölçüm tekrarı)", async () => {
    const data = makeFile(CHUNK * 3);
    const storage = Storage.createMemoryStorage();

    const first = await setup(data, { storage });
    await first.sendChunks(0, 3);
    first.core.handleData(control("FILE_END", first.transferId));
    await first.core.chain;
    assert.equal(first.core.state, "COMPLETE");

    const second = await setup(data, { storage });
    assert.equal(second.prepared.nextIndex, 0);
    assert.equal(second.prepared.resumed, false);
});
