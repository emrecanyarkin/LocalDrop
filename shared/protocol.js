
(function (root) {
    const PROTOCOL_VERSION = 1;

    const MESSAGE_TYPES = [
        "REGISTER",
        "REGISTERED",
        "HELLO",
        "GOODBYE",
        "LOCAL_HELLO",
        "LOCAL_READY",
        "PEER_LIST",
        "FILE_OFFER",
        "ACCEPT",
        "REJECT",
        "SDP_OFFER",
        "SDP_ANSWER",
        "ICE",
        "ACK",
        "RESUME_REQUEST",
        "RESUME_STATE",
        "FILE_END",
        "COMPLETE",
        "CANCEL",
        "ERROR"
    ];

    function isUUID(value) {
        const uuidPattern =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        return typeof value === "string" && uuidPattern.test(value);
    }
    
function isValidIP(value) {
    if (typeof value !== "string") {
        return false;
    }

    // IPv4 kontrolü
    const ipv4Parts = value.split(".");

    if (ipv4Parts.length === 4) {
        return ipv4Parts.every(part =>
            /^\d{1,3}$/.test(part) &&
            Number(part) >= 0 &&
            Number(part) <= 255
        );
    }

    // IPv6 kontrolü
    if (value.includes(":")) {
        if (!/^[0-9a-fA-F:]+$/.test(value)) {
            return false;
        }

        if (value.includes(":::")) {
            return false;
        }

        const doubleColonParts = value.split("::");

        if (doubleColonParts.length > 2) {
            return false;
        }

        const groups = value.split(":").filter(Boolean);

        if (!groups.every(group =>
            /^[0-9a-fA-F]{1,4}$/.test(group)
        )) {
            return false;
        }

        // :: kullanılmıyorsa tam 8 grup olmalı.
        if (doubleColonParts.length === 1) {
            return groups.length === 8;
        }

        // :: en az bir sıfır grubunu temsil etmeli.
        return groups.length < 8;
    }

    return false;
}


function validateFileOffer(payload) {
    if (typeof payload.fileName !== "string" ||
        payload.fileName.length < 1 ||
        payload.fileName.length > 255 ||
        payload.fileName.includes("/") ||
        payload.fileName.includes("\\") ||
        payload.fileName === "." ||
        payload.fileName === "..") {
        return { valid: false, error: "Invalid file name." };
    }

    if (!Number.isInteger(payload.size) ||
        payload.size < 1 ||
        payload.size > 104857600) {
        return { valid: false, error: "Invalid file size." };
    }

    if (typeof payload.mime !== "string" ||
        payload.mime.length === 0) {
        return { valid: false, error: "Invalid MIME type." };
    }

    if (payload.chunkSize !== 32768) {
        return { valid: false, error: "Invalid chunk size." };
    }

    const expectedChunks = Math.ceil(payload.size / 32768);

    if (payload.totalChunks !== expectedChunks) {
        return { valid: false, error: "Invalid total chunks." };
    }

    if (typeof payload.sha256 !== "string" ||
        !/^[0-9a-f]{64}$/.test(payload.sha256)) {
        return { valid: false, error: "Invalid SHA-256 hash." };
    }

    return { valid: true, error: null };
}

function validateRegister(payload) {
    if (
        typeof payload.displayName !== "string" ||
        payload.displayName.length < 1 ||
        payload.displayName.length > 64
    ) {
        return { valid: false, error: "Invalid display name." };
    }

    if (
        typeof payload.deviceToken !== "string" ||
        !/^[0-9a-fA-F]{64}$/.test(payload.deviceToken)
    ) {
        return { valid: false, error: "Invalid device token." };
    }

    return { valid: true, error: null };
}

function validateRegistered(payload) {
    if (!isUUID(payload.registeredDeviceId)) {
        return { valid: false, error: "Invalid registered device ID." };
    }

    if (!isUUID(payload.sessionId)) {
        return { valid: false, error: "Invalid session ID." };
    }

    if (payload.heartbeatMs !== 10000) {
        return { valid: false, error: "Invalid heartbeat interval." };
    }

    return { valid: true, error: null };
}

function validatePeerList(payload) {
    if (!Array.isArray(payload.peers)) {
        return { valid: false, error: "Peers must be an array." };
    }

    for (const peer of payload.peers) {
        if (!peer || typeof peer !== "object" || Array.isArray(peer)) {
            return { valid: false, error: "Invalid peer entry." };
        }

        if (!isUUID(peer.deviceId)) {
            return { valid: false, error: "Invalid peer device ID." };
        }

        if (
            typeof peer.displayName !== "string" ||
            peer.displayName.length < 1 ||
            peer.displayName.length > 64
        ) {
            return { valid: false, error: "Invalid peer display name." };
        }

        if (!isValidIP(peer.ip)) {
            return { valid: false, error: "Invalid peer IP." };
        }

        if (
            !Number.isInteger(peer.lastSeenMs) ||
            peer.lastSeenMs < 0
        ) {
            return { valid: false, error: "Invalid peer last seen time." };
        }
    }

    return { valid: true, error: null };
}

function validateDiscoveryMessage(payload) {
    if (payload.app !== "LocalDrop") {
        return { valid: false, error: "Invalid application name." };
    }

    if (
        typeof payload.displayName !== "string" ||
        payload.displayName.length < 1 ||
        payload.displayName.length > 64
    ) {
        return { valid: false, error: "Invalid display name." };
    }

    if (!isUUID(payload.signallingId)) {
        return { valid: false, error: "Invalid signalling ID." };
    }

    return { valid: true, error: null };
}
function validateLocalHello(payload) {
    if (
        typeof payload.tabToken !== "string" ||
        payload.tabToken.length === 0
    ) {
        return { valid: false, error: "Invalid tab token." };
    }

    return { valid: true, error: null };
}
function validateLocalReady(payload) {
    if (!isUUID(payload.ownDeviceId)) {
        return { valid: false, error: "Invalid own device ID." };
    }

    return { valid: true, error: null };
}
function validateAccept(payload) {
    if (Object.keys(payload).length !== 0) {
        return {
            valid: false,
            error: "ACCEPT payload must be empty."
        };
    }

    return { valid: true, error: null };
}

function validateReject(payload) {
    const allowedKeys = ["reason"];

    if (Object.keys(payload).some(key => !allowedKeys.includes(key))) {
        return {
            valid: false,
            error: "REJECT contains an unknown field."
        };
    }

    if (
        payload.reason !== undefined &&
        (typeof payload.reason !== "string" || payload.reason.length > 256)
    ) {
        return {
            valid: false,
            error: "Invalid REJECT reason."
        };
    }

    return { valid: true, error: null };
}

    function validateMessage(message) {
        if (
            message === null ||
            typeof message !== "object" ||
            Array.isArray(message)
        ) {
            return { valid: false, error: "Message must be an object." };
        }

        if (message.v !== PROTOCOL_VERSION) {
            return { valid: false, error: "Unsupported protocol version." };
        }

        if (
            typeof message.type !== "string" ||
            !MESSAGE_TYPES.includes(message.type)
        ) {
            return { valid: false, error: "Unknown message type." };
        }

        if (!isUUID(message.messageId)) {
            return { valid: false, error: "Invalid messageId." };
        }

        if (!isUUID(message.deviceId)) {
            return { valid: false, error: "Invalid deviceId." };
        }
        

        const NULL_TRANSFER_TYPES = [
        "REGISTER",
        "REGISTERED",
        "HELLO",
        "GOODBYE",
        "LOCAL_HELLO",
        "LOCAL_READY",
        "PEER_LIST"
];

if (NULL_TRANSFER_TYPES.includes(message.type)) {
    if (message.transferId !== null) {
        return { valid: false, error: "This message must have a null transferId." };
    }
} else if (message.type === "CANCEL" || message.type === "ERROR") {
    if (message.transferId !== null && !isUUID(message.transferId)) {
        return { valid: false, error: "Invalid transferId." };
    }
} else if (!isUUID(message.transferId)) {
        return { valid: false, error: "This message requires a valid transferId." };
       }

        if (
            message.payload === null ||
            typeof message.payload !== "object" ||
            Array.isArray(message.payload)
        ) {
            return { valid: false, error: "Payload must be an object." };
        }
        if (
            message.type === "HELLO" ||
            message.type === "GOODBYE"
        ) {
            return validateDiscoveryMessage(message.payload);
        }
        if (message.type === "LOCAL_HELLO") {
            return validateLocalHello(message.payload);
        }
        if (message.type === "LOCAL_READY") {
            return validateLocalReady(message.payload);
        }
        if (message.type === "FILE_OFFER") {
            return validateFileOffer(message.payload);
        }
                if (message.type === "REGISTER") {
            return validateRegister(message.payload);
        }

        if (message.type === "REGISTERED") {
    return validateRegistered(message.payload);
}

if (message.type === "PEER_LIST") {
    return validatePeerList(message.payload);
}

if (message.type === "ACCEPT") {
    return validateAccept(message.payload);
}

if (message.type === "REJECT") {
    return validateReject(message.payload);
}

return { valid: true, error: null };
    }

    const protocol = {
        PROTOCOL_VERSION,
        MESSAGE_TYPES,
        isUUID,
        validateFileOffer,
        validateRegister,
        validateRegistered,
        validatePeerList,
        validateAccept,
        validateReject,
        isValidIP,
        validateLocalHello,
        validateDiscoveryMessage,
        validateLocalReady,
        validateMessage
    };

    root.LocalDropProtocol = protocol;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = protocol;
    }
})(globalThis);
