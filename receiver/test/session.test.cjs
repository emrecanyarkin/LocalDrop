// LocalDrop alıcı oturumu testi (Selinay Arslan)
// Yaren'in GERÇEK göndericisi (sender/session.js) ile bu alıcının
// (receiver/receiver-session.js) tüm akışı: FILE_OFFER -> ACCEPT ->
// SDP_OFFER/ANSWER -> ICE -> DataChannel -> CHUNK -> ACK -> COMPLETE.
//
// Ağ parçaları sahtedir: helper+S yerine mesajları karşıya ileten bir
// "router", WebRTC yerine iki kanalı birbirine bağlayan sahte bağlantı.
// Bu test fiziksel LAN testinin YERİNE GEÇMEZ; arayüz uyumunu kanıtlar.
//
// Çalıştırma: node --test receiver/test/session.test.cjs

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

require(path.join(sharedPath, "chunk.js"));
require(path.join(sharedPath, "hash.js"));
require(path.join(sharedPath, "protocol.js"));

const Storage = require("../storage.js");
require("../receiver-core.js");
const LocalDropReceiver = require("../receiver-session.js");

const senderDir = path.resolve(__dirname, "..", "..", "sender");
const haveSender = fs.existsSync(path.join(senderDir, "session.js"));
const skip = !haveSender && "sender/ klasörü yok (Yaren'in branch'i birleştirilmeli)";

const tick = () => new Promise(r => setImmediate(r));

// ---------------------------------------------------------------
// Sahte WebRTC: ilk bağlantı gönderici, ikincisi alıcı
// ---------------------------------------------------------------
class FakeChannel {
    constructor(label) {
        this.label = label;
        this.readyState = "connecting";
        this.bufferedAmount = 0;
        this.bufferedAmountLowThreshold = 0;
        this.peer = null;
        this.listeners = {};
    }
    send(data) {
        if (this.readyState !== "open") throw new Error("kanal kapalı");
        const copy = typeof data === "string" ? data : data.slice().buffer;
        const peer = this.peer;
        setImmediate(() => {
            if (peer.readyState === "open") peer.onmessage?.({ data: copy });
        });
    }
    close() {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        setImmediate(() => this.onclose?.());
        const peer = this.peer;
        if (peer && peer.readyState !== "closed") {
            peer.readyState = "closed";
            setImmediate(() => peer.onclose?.());
        }
    }
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
    removeEventListener(t, f) {
        this.listeners[t] = (this.listeners[t] || []).filter(x => x !== f);
    }
}

class FakePC {
    constructor() {
        FakePC.all.push(this);
        this.remoteDescription = null;
        this.localDescription = null;
        this.connectionState = "new";
        this.added = [];
    }
    createDataChannel(label) { this.channel = new FakeChannel(label); return this.channel; }
    async createOffer() { return { type: "offer", sdp: "fake-offer" }; }
    async createAnswer() { return { type: "answer", sdp: "fake-answer" }; }
    async setLocalDescription(d) {
        this.localDescription = d;
        // Bir ICE adayı + bitiş üret
        setImmediate(() => {
            this.onicecandidate?.({
                candidate: { toJSON: () => ({ candidate: "candidate:1 1 udp 1 192.168.1.20 50000 typ host", sdpMid: "0", sdpMLineIndex: 0 }) }
            });
            this.onicecandidate?.({ candidate: null });
        });
    }
    async setRemoteDescription(d) {
        this.remoteDescription = d;
        // Gönderici cevabı aldı -> kanalları bağla
        if (d.type === "answer") setImmediate(() => FakePC.link());
    }
    async addIceCandidate(c) { this.added.push(c); }
    async getStats() { return new Map(); }
    close() { this.connectionState = "closed"; }

    static link() {
        const [s, r] = FakePC.all.slice(-2);
        const a = s.channel;
        const b = new FakeChannel(a.label);
        a.peer = b; b.peer = a;
        r.ondatachannel({ channel: b });
        a.readyState = b.readyState = "open";
        b.onopen?.();
        a.onopen?.();
    }
}
FakePC.all = [];

// ---------------------------------------------------------------
// Sahte helper + S: bir taraftan gönderileni diğerine iletir
// ---------------------------------------------------------------
function makePair() {
    const senderId = crypto.randomUUID();
    const receiverId = crypto.randomUUID();
    const log = [];

    function makeSocket(name) {
        const s = new EventTarget();
        s.readyState = 1;
        s.send = text => {
            const m = JSON.parse(text);
            log.push(name + " -> " + m.type);
            setImmediate(() => s.other.dispatchEvent(
                new MessageEvent("message", { data: text })
            ));
        };
        return s;
    }

    const a = makeSocket("gönderici");
    const b = makeSocket("alıcı");
    a.other = b; b.other = a;

    return {
        log,
        senderHelper: { socket: a, ownDeviceId: senderId },
        receiverHelper: { socket: b, ownDeviceId: receiverId },
        receiverId
    };
}

function makeFile(size) {
    const d = new Uint8Array(size);
    for (let i = 0; i < size; i++) d[i] = (i * 31 + 7) & 255;
    return d;
}

async function waitFor(fn, ms = 10000) {
    const end = Date.now() + ms;
    while (!fn()) {
        if (Date.now() > end) throw new Error("zaman aşımı");
        await tick();
    }
}

function loadSender() {
    if (globalThis.LocalDropSender) return;
    globalThis.RTCPeerConnection = FakePC;
    require(path.join(senderDir, "transfer.js"));
    require(path.join(senderDir, "session.js"));
}

// ---------------------------------------------------------------

test("Tam akış: teklif -> kabul -> WebRTC -> COMPLETE", { skip }, async () => {
    loadSender();
    const net = makePair();
    const data = makeFile(32768 * 40 + 123);

    const sEvents = [];
    const rEvents = [];
    const sender = new LocalDropSender(net.senderHelper, e => sEvents.push(e));
    const storage = Storage.createMemoryStorage();
    const receiver = new LocalDropReceiver(net.receiverHelper, storage, e => rEvents.push(e));
    receiver.start();

    const file = new File([data], "foto.jpg", { type: "image/jpeg" });
    const transferId = await sender.offer(file, net.receiverId);

    await waitFor(() => rEvents.some(e => e.state === "OFFER"));
    const offer = rEvents.find(e => e.state === "OFFER");
    assert.equal(offer.fileName, "foto.jpg");
    assert.equal(offer.size, data.length);

    await receiver.accept(transferId);
    await waitFor(() => sEvents.some(e => e.state === "CHANNEL_OPEN"));

    await sender.send();
    await waitFor(() => ["COMPLETE", "ERROR"].includes(sEvents.at(-1).state));

    assert.equal(sEvents.at(-1).state, "COMPLETE", JSON.stringify(sEvents.at(-1)));
    const done = rEvents.find(e => e.state === "COMPLETE");
    assert.ok(done);
    const blob = await receiver.getBlob(done.fileKey, done.mime);
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), data);

    // Doğru sırayla gitti mi?
    const order = net.log.filter(x => !x.endsWith("ICE"));
    assert.deepEqual(order, [
        "gönderici -> FILE_OFFER",
        "alıcı -> ACCEPT",
        "gönderici -> SDP_OFFER",
        "alıcı -> SDP_ANSWER"
    ]);
    assert.ok(net.log.includes("alıcı -> ICE"));
});

test("Ret: REJECT gider, gönderici REJECTED olur, veri gitmez", { skip }, async () => {
    loadSender();
    const net = makePair();
    const sEvents = [];
    const rEvents = [];
    const sender = new LocalDropSender(net.senderHelper, e => sEvents.push(e));
    const receiver = new LocalDropReceiver(net.receiverHelper, Storage.createMemoryStorage(), e => rEvents.push(e));
    receiver.start();

    const before = FakePC.all.length;
    const transferId = await sender.offer(new File([makeFile(1000)], "a.txt"), net.receiverId);
    await waitFor(() => rEvents.some(e => e.state === "OFFER"));

    receiver.reject(transferId, "İstemiyorum");
    await waitFor(() => sEvents.at(-1).state === "REJECTED");

    assert.equal(FakePC.all.length, before, "WebRTC bağlantısı hiç açılmamalı");
});

test("Başka cihaza giden teklif gösterilmez", { skip }, async () => {
    loadSender();
    const net = makePair();
    const rEvents = [];
    const sender = new LocalDropSender(net.senderHelper, () => {});
    const receiver = new LocalDropReceiver(net.receiverHelper, Storage.createMemoryStorage(), e => rEvents.push(e));
    receiver.start();

    await sender.offer(new File([makeFile(10)], "x"), crypto.randomUUID());
    for (let i = 0; i < 5; i++) await tick();

    assert.equal(rEvents.some(e => e.state === "OFFER"), false);
    sender.cancel();
});
