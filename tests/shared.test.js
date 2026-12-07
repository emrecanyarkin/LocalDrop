
const assert = require("node:assert/strict");

const protocol = require("../shared/protocol.js");
function makeTransferMessage(type, payload) {
    return {
        v: 1,
        type,
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload
    };
}
const chunk = require("../shared/chunk.js");
const hash = require("../shared/hash.js");

const TEST_UUID = "550e8400-e29b-41d4-a716-446655440000";

let passed = 0;

function test(name, callback) {
    try {
        callback();
        console.log("PASS:", name);
        passed++;
    } catch (error) {
        console.error("FAIL:", name);
        console.error(error.message);
        process.exitCode = 1;
    }
}

test("UUID validation", () => {
    assert.equal(protocol.isUUID(TEST_UUID), true);
    assert.equal(protocol.isUUID("123"), false);
});

test("Valid HELLO message", () => {
    const message = {
        v: 1,
        type: "HELLO",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            app: "LocalDrop",
            displayName: "Ela",
            signallingId: TEST_UUID
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});
test("Valid GOODBYE message", () => {
    const message = {
        v: 1,
        type: "GOODBYE",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            app: "LocalDrop",
            displayName: "Ela",
            signallingId: TEST_UUID
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});
test("Valid LOCAL_HELLO message", () => {
    const message = {
        v: 1,
        type: "LOCAL_HELLO",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            tabToken: "test-token-123"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});
test("Valid LOCAL_READY message", () => {
    const message = {
        v: 1,
        type: "LOCAL_READY",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            ownDeviceId: TEST_UUID
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});
test("LOCAL_HELLO rejects empty tabToken", () => {
    const message = {
        v: 1,
        type: "LOCAL_HELLO",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            tabToken: ""
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("LOCAL_READY rejects invalid ownDeviceId", () => {
    const message = {
        v: 1,
        type: "LOCAL_READY",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            ownDeviceId: "invalid-id"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("Invalid protocol version", () => {
    const message = {
        v: 2,
        type: "HELLO",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {}
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("CHUNK UUID conversion", () => {
    const bytes = chunk.uuidToBytes(TEST_UUID);
    assert.equal(bytes.length, 16);
    assert.equal(chunk.bytesToUUID(bytes), TEST_UUID);
});

test("CHUNK encode and decode", () => {
    const data = new TextEncoder().encode("LocalDrop test");
    const packet = chunk.encodeChunk(TEST_UUID, 0, data);
    const decoded = chunk.decodeChunk(packet);

    assert.equal(decoded.transferId, TEST_UUID);
    assert.equal(decoded.chunkIndex, 0);
    assert.deepEqual(decoded.data, data);
});

test("Valid FILE_OFFER", () => {
    const message = {
        v: 1,
        type: "FILE_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            fileName: "test.pdf",
            size: 65536,
            mime: "application/pdf",
            chunkSize: 32768,
            totalChunks: 2,
            sha256: "a".repeat(64)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Invalid FILE_OFFER size", () => {
    const message = {
        v: 1,
        type: "FILE_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            fileName: "test.pdf",
            size: 0,
            mime: "application/pdf",
            chunkSize: 32768,
            totalChunks: 0,
            sha256: "a".repeat(64)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("Valid REGISTER", () => {
    const message = {
        v: 1,
        type: "REGISTER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            displayName: "Ela",
            deviceToken: "a".repeat(64)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid REGISTERED", () => {
    const message = {
        v: 1,
        type: "REGISTERED",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            registeredDeviceId: TEST_UUID,
            sessionId: TEST_UUID,
            heartbeatMs: 10000
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid PEER_LIST", () => {
    const message = {
        v: 1,
        type: "PEER_LIST",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            peers: [{
                deviceId: TEST_UUID,
                displayName: "Yaren Mac",
                ip: "192.168.1.10",
                lastSeenMs: 1764900000000
            }]
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});
test("PEER_LIST rejects invalid deviceId", () => {
    const message = {
        v: 1,
        type: "PEER_LIST",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            peers: [{
                deviceId: "invalid-id",
                displayName: "Yaren Mac",
                ip: "192.168.1.10",
                lastSeenMs: 1764900000000
            }]
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});
test("PEER_LIST rejects invalid IP", () => {
    const message = {
        v: 1,
        type: "PEER_LIST",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            peers: [{
                deviceId: TEST_UUID,
                displayName: "Yaren Mac",
                ip: "999.999.999.999",
                lastSeenMs: 1764900000000
            }]
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});
test("PEER_LIST accepts valid IPv6", () => {
    const message = {
        v: 1,
        type: "PEER_LIST",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            peers: [{
                deviceId: TEST_UUID,
                displayName: "IPv6 Device",
                ip: "2001:db8::1",
                lastSeenMs: 1764900000000
            }]
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("PEER_LIST rejects invalid IPv6", () => {
    const message = {
        v: 1,
        type: "PEER_LIST",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            peers: [{
                deviceId: TEST_UUID,
                displayName: "Invalid IPv6",
                ip: "::::",
                lastSeenMs: 1764900000000
            }]
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("PEER_LIST rejects invalid lastSeenMs", () => {
    const message = {
        v: 1,
        type: "PEER_LIST",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {
            peers: [{
                deviceId: TEST_UUID,
                displayName: "Yaren Mac",
                ip: "192.168.1.10",
                lastSeenMs: -1
            }]
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});
test("Valid ACCEPT", () => {
    const message = {
        v: 1,
        type: "ACCEPT",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {}
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid REJECT", () => {
    const message = {
        v: 1,
        type: "REJECT",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            reason: "User rejected the transfer."
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});
test("ACCEPT rejects non-empty payload", () => {
    const message = {
        v: 1,
        type: "ACCEPT",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            reason: "Unexpected field"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});
test("REJECT rejects long reason", () => {
    const message = {
        v: 1,
        type: "REJECT",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            reason: "a".repeat(257)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("Invalid CHUNK payload size", () => {
    assert.throws(() => {
        chunk.encodeChunk(TEST_UUID, 0, new Uint8Array(32769));
    });
});

test("Empty CHUNK is rejected", () => {
    assert.throws(() => {
        chunk.encodeChunk(TEST_UUID, 0, new Uint8Array(0));
    });
});

test("Corrupted CHUNK is rejected", () => {
    const data = new TextEncoder().encode("LocalDrop");
    const packet = chunk.encodeChunk(TEST_UUID, 0, data);

    packet[0] = 2;

    assert.throws(() => {
        chunk.decodeChunk(packet);
    });
});

test("Truncated CHUNK is rejected", () => {
    const packet = new Uint8Array(20);

    assert.throws(() => {
        chunk.decodeChunk(packet);
    });
});

test("CHUNK payload length mismatch is rejected", () => {
    const data = new TextEncoder().encode("LocalDrop");
    const packet = chunk.encodeChunk(TEST_UUID, 0, data);

    packet[35] = 100;

    assert.throws(() => {
        chunk.decodeChunk(packet);
    });
});

test("Invalid CHUNK offset is rejected", () => {
    const data = new TextEncoder().encode("LocalDrop");
    const packet = chunk.encodeChunk(TEST_UUID, 0, data);

    packet[27] = 1;

    assert.throws(() => {
        chunk.decodeChunk(packet);
    });
});

test("Invalid CHUNK index is rejected", () => {
    assert.throws(() => {
        chunk.encodeChunk(TEST_UUID, -1, new Uint8Array([1]));
    });
});
test("REGISTER must have null transferId", () => {
    const message = {
        v: 1,
        type: "REGISTER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            displayName: "Ela",
            deviceToken: "a".repeat(64)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("FILE_OFFER requires a valid transferId", () => {
    const message = {
        v: 1,
        type: "FILE_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: null,
        payload: {}
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("Valid SDP_OFFER", () => {
    const message = {
        v: 1,
        type: "SDP_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            sdp: "v=0\r\no=- 123 2 IN IP4 127.0.0.1"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid SDP_ANSWER", () => {
    const message = {
        v: 1,
        type: "SDP_ANSWER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            sdp: "v=0\r\no=- 123 2 IN IP4 127.0.0.1"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("SDP rejects invalid target device ID", () => {
    const message = {
        v: 1,
        type: "SDP_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: "invalid-id",
            sdp: "v=0"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("SDP rejects empty description", () => {
    const message = {
        v: 1,
        type: "SDP_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            sdp: ""
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("Valid ICE with null candidate", () => {
    const message = {
        v: 1,
        type: "ICE",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            candidate: null
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid ICE candidate object", () => {
    const message = {
        v: 1,
        type: "ICE",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            candidate: {
                candidate: "candidate:1 1 UDP 2122260223 192.168.1.10 5000 typ host",
                sdpMid: "0",
                sdpMLineIndex: 0,
                usernameFragment: "abc123"
            }
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("ICE rejects invalid target device ID", () => {
    const message = {
        v: 1,
        type: "ICE",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: "invalid-id",
            candidate: null
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("ICE rejects invalid candidate index", () => {
    const message = {
        v: 1,
        type: "ICE",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            candidate: {
                candidate: "candidate:test",
                sdpMLineIndex: -1
            }
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("FILE_OFFER requires a valid target device ID", () => {
    const message = {
        v: 1,
        type: "FILE_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: "invalid-id",
            fileName: "photo.jpg",
            size: 1000,
            mime: "image/jpeg",
            chunkSize: 32768,
            totalChunks: 1,
            sha256: "a".repeat(64)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("FILE_OFFER accepts a valid target device ID", () => {
    const message = {
        v: 1,
        type: "FILE_OFFER",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            toDeviceId: TEST_UUID,
            fileName: "photo.jpg",
            size: 1000,
            mime: "image/jpeg",
            chunkSize: 32768,
            totalChunks: 1,
            sha256: "a".repeat(64)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid CANCEL message", () => {
    const message = {
        v: 1,
        type: "CANCEL",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            code: "USER_CANCELLED",
            reason: "Transfer cancelled by user."
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("Valid ERROR message", () => {
    const message = {
        v: 1,
        type: "ERROR",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            code: "HASH_MISMATCH",
            reason: "File integrity check failed."
        }
    };

    assert.equal(protocol.validateMessage(message).valid, true);
});

test("CANCEL rejects empty error code", () => {
    const message = {
        v: 1,
        type: "CANCEL",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            code: "",
            reason: "Cancelled."
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("ERROR rejects long reason", () => {
    const message = {
        v: 1,
        type: "ERROR",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            code: "HASH_MISMATCH",
            reason: "a".repeat(257)
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});

test("CANCEL rejects unknown payload fields", () => {
    const message = {
        v: 1,
        type: "CANCEL",
        messageId: TEST_UUID,
        deviceId: TEST_UUID,
        transferId: TEST_UUID,
        payload: {
            code: "USER_CANCELLED",
            reason: "Cancelled.",
            extra: "not allowed"
        }
    };

    assert.equal(protocol.validateMessage(message).valid, false);
});
test("ACK accepts valid nextIndex", () => {
    assert.equal(
        protocol.validateMessage(makeTransferMessage("ACK", { nextIndex: 0 })).valid,
        true
    );
    assert.equal(
        protocol.validateMessage(makeTransferMessage("ACK", { nextIndex: 3200 })).valid,
        true
    );
});

test("ACK rejects invalid nextIndex", () => {
    for (const nextIndex of [-1, 3201, 1.5, "5"]) {
        assert.equal(
            protocol.validateMessage(makeTransferMessage("ACK", { nextIndex })).valid,
            false
        );
    }
});

test("RESUME_STATE validates nextIndex", () => {
    assert.equal(
        protocol.validateMessage(makeTransferMessage("RESUME_STATE", { nextIndex: 10 })).valid,
        true
    );
    assert.equal(
        protocol.validateMessage(makeTransferMessage("RESUME_STATE", { nextIndex: -1 })).valid,
        false
    );
});

test("RESUME_REQUEST validates size and sha256", () => {
    const validPayload = {
        size: 1,
        sha256: "a".repeat(64)
    };

    assert.equal(
        protocol.validateMessage(makeTransferMessage("RESUME_REQUEST", validPayload)).valid,
        true
    );

    assert.equal(
        protocol.validateMessage(makeTransferMessage("RESUME_REQUEST", {
            size: 0,
            sha256: "a".repeat(64)
        })).valid,
        false
    );

    assert.equal(
        protocol.validateMessage(makeTransferMessage("RESUME_REQUEST", {
            size: 1,
            sha256: "A".repeat(64)
        })).valid,
        false
    );
});

test("COMPLETE validates size and sha256", () => {
    assert.equal(
        protocol.validateMessage(makeTransferMessage("COMPLETE", {
            size: 104857600,
            sha256: "b".repeat(64)
        })).valid,
        true
    );

    assert.equal(
        protocol.validateMessage(makeTransferMessage("COMPLETE", {
            size: 104857601,
            sha256: "b".repeat(64)
        })).valid,
        false
    );
});

test("FILE_END requires an empty payload", () => {
    assert.equal(
        protocol.validateMessage(makeTransferMessage("FILE_END", {})).valid,
        true
    );

    assert.equal(
        protocol.validateMessage(makeTransferMessage("FILE_END", { size: 100 })).valid,
        false
    );
});

test("ERROR_CODES contains common receiver error codes", () => {
    assert.equal(protocol.ERROR_CODES.includes("INCOMPLETE_TRANSFER"), true);
    assert.equal(protocol.ERROR_CODES.includes("STORAGE_ERROR"), true);
    assert.equal(protocol.ERROR_CODES.includes("INTERNAL_ERROR"), true);
});

async function runHashTests() {
    const data = new TextEncoder().encode("hello");

    const result = await hash.calculateSHA256(data);

    assert.equal(
        result,
        "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
    );

    console.log("PASS: SHA-256 calculation");
    passed++;

    assert.equal(await hash.verifySHA256(data, result), true);

    console.log("PASS: SHA-256 verification");
    passed++;

    console.log("\nPassed tests:", passed);
    console.log("Failed tests:", process.exitCode ? "Some tests failed" : 0);
}

runHashTests().catch(error => {
    console.error("Hash test failed:", error);
    process.exitCode = 1;
});
