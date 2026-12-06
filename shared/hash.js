
(function (root) {

    async function calculateSHA256(data) {
        if (!(data instanceof Uint8Array)) {
            throw new Error("Data must be Uint8Array.");
        }

        let hashBuffer;

        if (root.crypto && root.crypto.subtle) {
            hashBuffer = await root.crypto.subtle.digest(
                "SHA-256",
                data
            );
        } else {
            throw new Error("Web Crypto API is not available.");
        }

        const hashArray = Array.from(new Uint8Array(hashBuffer));

        return hashArray
            .map(byte => byte.toString(16).padStart(2, "0"))
            .join("");
    }
        function verifySHA256(data, expectedHash) {
        if (
            typeof expectedHash !== "string" ||
            !/^[0-9a-f]{64}$/.test(expectedHash)
        ) {
            throw new Error("Invalid expected SHA-256 hash.");
        }

        return calculateSHA256(data).then(actualHash => {
            return actualHash === expectedHash;
        });
    }

    const hash = {
        calculateSHA256,
        verifySHA256
    };

    root.LocalDropHash = hash;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = hash;
    }

})(globalThis);
