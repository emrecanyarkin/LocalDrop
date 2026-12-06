const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Ela'nın ortak modüllerini yükle.
const sharedPath = process.env.LOCALDROP_SHARED
    ? path.resolve(process.env.LOCALDROP_SHARED)
    : path.resolve(__dirname, "..", "shared");

require(path.join(sharedPath, "chunk.js"));
require(path.join(sharedPath, "hash.js"));
require(path.join(sharedPath, "protocol.js"));

// Kendi transfer modülümüzü yükle.
require("./transfer.js");

const transfer = globalThis.LocalDropTransfer;
const chunk = globalThis.LocalDropChunk;
const hash = globalThis.LocalDropHash;
const protocol = globalThis.LocalDropProtocol;

const senderId = crypto.randomUUID();
const receiverId = crypto.randomUUID();

function createFile(size, type = "application/octet-stream") {
    return new File(
        [new Uint8Array(size)],
        "test.bin",
        { type }
    );
}

test("SHA-256 hesaplama", async () => {
    const file = new File(["abc"], "test.txt");

    const result = await transfer.calculateFileHash(file);

    assert.equal(
        result,
        "ba7816bf8f01cfea414140de5dae2223" +
        "b00361a396177a9cb410ff61f20015ad"
    );
});

test("SHA-256 doğrulama", async () => {
    const data = new Uint8Array([1, 2, 3]);
    const digest = await hash.calculateSHA256(data);

    assert.equal(
        await hash.verifySHA256(data, digest),
        true
    );
});

test("Değiştirilmiş veri reddedilmeli", async () => {
    const data = new Uint8Array([1, 2, 3]);
    const digest = await hash.calculateSHA256(data);

    data[0] = 99;

    assert.equal(
        await hash.verifySHA256(data, digest),
        false
    );
});

test("FILE_OFFER ortak protokole uygun", async () => {
    const file = createFile(32769);

    const offer = await transfer.createFileOffer(
        file,
        senderId,
        receiverId
    );

    assert.equal(offer.type, "FILE_OFFER");
    assert.equal(offer.deviceId, senderId);
    assert.equal(offer.payload.toDeviceId, receiverId);
    assert.equal(offer.payload.size, 32769);
    assert.equal(offer.payload.chunkSize, 32768);
    assert.equal(offer.payload.totalChunks, 2);
    assert.match(offer.payload.sha256, /^[0-9a-f]{64}$/);

    const result = protocol.validateMessage(offer);

    assert.equal(result.valid, true);
});

test("Boş MIME türü desteklenmeli", async () => {
    const file = createFile(100, "");

    const offer = await transfer.createFileOffer(
        file,
        senderId,
        receiverId
    );

    assert.equal(
        offer.payload.mime,
        "application/octet-stream"
    );
});

test("Kendi cihazına gönderim reddedilmeli", async () => {
    await assert.rejects(
        transfer.createFileOffer(
            createFile(100),
            senderId,
            senderId
        ),
        /Kendi cihazınıza/
    );
});

test("Boş dosya reddedilmeli", () => {
    assert.throws(
        () => transfer.validateFile({ size: 0 }),
        /Dosya boyutu/
    );
});

test("100 MiB üzeri dosya reddedilmeli", () => {
    assert.throws(
        () => transfer.validateFile({
            size: 104857601
        }),
        /Dosya boyutu/
    );
});

test("100 MiB dosya kabul edilmeli", () => {
    assert.doesNotThrow(
        () => transfer.validateFile({
            size: 104857600
        })
    );
});

test("CHUNK encode ve decode uyumluluğu", async () => {
    const file = createFile(32768);
    const transferId = crypto.randomUUID();

    const packet = await transfer.createChunkPacket(
        file,
        transferId,
        0
    );

    const decoded = chunk.decodeChunk(packet);

    assert.equal(packet.length, 32804);
    assert.equal(decoded.transferId, transferId);
    assert.equal(decoded.chunkIndex, 0);
    assert.equal(decoded.offset, 0);
    assert.equal(decoded.payloadLength, 32768);
});

test("Son parçanın boyutu doğru olmalı", async () => {
    const file = createFile(32769);
    const transferId = crypto.randomUUID();

    const packet = await transfer.createChunkPacket(
        file,
        transferId,
        1
    );

    const decoded = chunk.decodeChunk(packet);

    assert.equal(decoded.chunkIndex, 1);
    assert.equal(decoded.offset, 32768);
    assert.equal(decoded.payloadLength, 1);
});

test("Parça içeriği korunmalı", async () => {
    const data = new Uint8Array([10, 20, 30, 40, 50]);
    const file = new File([data], "test.bin");

    const packet = await transfer.createChunkPacket(
        file,
        crypto.randomUUID(),
        0
    );

    const decoded = chunk.decodeChunk(packet);

    assert.deepEqual(decoded.data, data);
});

test("Negatif parça numarası reddedilmeli", async () => {
    await assert.rejects(
        transfer.createChunkPacket(
            createFile(100),
            crypto.randomUUID(),
            -1
        ),
        /Geçersiz parça/
    );
});

test("Sınır dışı parça reddedilmeli", async () => {
    await assert.rejects(
        transfer.createChunkPacket(
            createFile(100),
            crypto.randomUUID(),
            1
        ),
        /Geçersiz parça/
    );
});

test("Geçersiz transfer kimliği reddedilmeli", async () => {
    await assert.rejects(
        transfer.createChunkPacket(
            createFile(100),
            "invalid-id",
            0
        ),
        /Geçersiz transfer/
    );
});