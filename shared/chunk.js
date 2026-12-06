
(function (root) {
    const CHUNK_VERSION = 1;
    const CHUNK_TYPE = 1;
    const HEADER_SIZE = 36;
    const CHUNK_SIZE = 32768;

    const CHUNK_OFFSETS = {
        version: 0,
        type: 1,
        flags: 2,
        transferId: 4,
        chunkIndex: 20,
        offset: 24,
        payloadLength: 32
    };

function uuidToBytes(uuid) {
    const hex = uuid.replace(/-/g, "");

    if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
        throw new Error("Invalid transfer ID.");
    }

    const bytes = new Uint8Array(16);

    for (let i = 0; i < 16; i++) {
        bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }

    return bytes;
}

function bytesToUUID(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 16) {
        throw new Error("Invalid UUID bytes.");
    }

    const hex = Array.from(bytes, byte =>
        byte.toString(16).padStart(2, "0")
    ).join("");

    return [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20, 32)
    ].join("-");
}

function encodeChunk(transferId, chunkIndex, data) {
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
        throw new Error("Invalid chunk index.");
    }

    if (!(data instanceof Uint8Array)) {
        throw new Error("Chunk data must be Uint8Array.");
    }

    if (data.length > CHUNK_SIZE) {
        throw new Error("Chunk data exceeds maximum size.");
    }
    if (data.length === 0) {
    throw new Error("Chunk data cannot be empty.");
    }

    const offset = chunkIndex * CHUNK_SIZE;
    const buffer = new ArrayBuffer(HEADER_SIZE + data.length);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    view.setUint8(0, CHUNK_VERSION);
    view.setUint8(1, CHUNK_TYPE);
    view.setUint16(2, 0, false);

    bytes.set(uuidToBytes(transferId), 4);

    view.setUint32(20, chunkIndex, false);
    view.setBigUint64(24, BigInt(offset), false);
    view.setUint32(32, data.length, false);

    bytes.set(data, HEADER_SIZE);

    return bytes;
}

function decodeChunk(packet) {
    if (!(packet instanceof Uint8Array)) {
        throw new Error("Packet must be Uint8Array.");
    }

    if (packet.length < HEADER_SIZE) {
        throw new Error("Packet is too short.");
    }

    const view = new DataView(
        packet.buffer,
        packet.byteOffset,
        packet.byteLength
    );

    const version = view.getUint8(0);
    const type = view.getUint8(1);
    const flags = view.getUint16(2, false);

    if (version !== CHUNK_VERSION) {
        throw new Error("Unsupported chunk version.");
    }

    if (type !== CHUNK_TYPE) {
        throw new Error("Invalid chunk type.");
    }

    if (flags !== 0) {
        throw new Error("Invalid chunk flags.");
    }

    const transferId = bytesToUUID(packet.slice(4, 20));
    const chunkIndex = view.getUint32(20, false);
    const offset = Number(view.getBigUint64(24, false));
    const payloadLength = view.getUint32(32, false);

    if (payloadLength > CHUNK_SIZE) {
        throw new Error("Payload exceeds maximum size.");
    }

    if (packet.length !== HEADER_SIZE + payloadLength) {
        throw new Error("Payload length mismatch.");
    }

    if (offset !== chunkIndex * CHUNK_SIZE) {
        throw new Error("Invalid chunk offset.");
    }

    const data = packet.slice(HEADER_SIZE);

    return {
        version,
        type,
        flags,
        transferId,
        chunkIndex,
        offset,
        payloadLength,
        data
    };
}

    const chunk = {
        CHUNK_VERSION,
        CHUNK_TYPE,
        HEADER_SIZE,
        CHUNK_SIZE,
        CHUNK_OFFSETS,
        uuidToBytes,
        bytesToUUID,
        encodeChunk,
        decodeChunk
    };

    root.LocalDropChunk = chunk;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = chunk;
    }
})(globalThis);
