(function (root) {
    "use strict";

    const MAX_FILE_SIZE = 100 * 1024 * 1024;
    const CHUNK_SIZE = 32768;

    function validateFile(file) {
        if (!file) {
            throw new Error("Dosya seçilmedi.");
        }

        if (
            !Number.isSafeInteger(file.size) ||
            file.size < 1 ||
            file.size > MAX_FILE_SIZE
        ) {
            throw new Error(
                "Dosya boyutu 1 bayt ile 100 MiB arasında olmalıdır."
            );
        }
    }

    // Ela'nın ortak SHA-256 fonksiyonunu kullanır.
    async function calculateFileHash(file) {
        validateFile(file);

        const data = new Uint8Array(
            await file.arrayBuffer()
        );

        return root.LocalDropHash.calculateSHA256(data);
    }

    // Ortak protokole uygun dosya teklifi oluşturur.
    async function createFileOffer(
        file,
        ownDeviceId,
        toDeviceId
    ) {
        validateFile(file);

        const protocol = root.LocalDropProtocol;

        if (
            !protocol.isUUID(ownDeviceId) ||
            !protocol.isUUID(toDeviceId)
        ) {
            throw new Error("Geçersiz cihaz kimliği.");
        }

        ownDeviceId = ownDeviceId.toLowerCase();
        toDeviceId = toDeviceId.toLowerCase();

        if (ownDeviceId === toDeviceId) {
            throw new Error(
                "Kendi cihazınıza dosya gönderemezsiniz."
            );
        }

        const transferId = crypto.randomUUID();

        const sha256 = await calculateFileHash(file);

        const offer = {
            v: 1,
            type: "FILE_OFFER",
            messageId: crypto.randomUUID(),
            deviceId: ownDeviceId,
            transferId,

            payload: {
                toDeviceId,
                fileName: file.name,
                size: file.size,
                mime: file.type || "application/octet-stream",
                chunkSize: CHUNK_SIZE,
                totalChunks: Math.ceil(
                    file.size / CHUNK_SIZE
                ),
                sha256
            }
        };

        if (offer.payload.mime.length > 255) {
            throw new Error("Geçersiz MIME türü.");
        }

        const result = protocol.validateMessage(offer);

        if (!result.valid) {
            throw new Error(result.error);
        }

        return offer;
    }

    // Belirtilen parçayı ortak CHUNK formatına dönüştürür.
    async function createChunkPacket(
        file,
        transferId,
        chunkIndex
    ) {
        validateFile(file);

        if (
            !root.LocalDropProtocol.isUUID(transferId)
        ) {
            throw new Error("Geçersiz transfer kimliği.");
        }

        const totalChunks = Math.ceil(
            file.size / CHUNK_SIZE
        );

        if (
            !Number.isInteger(chunkIndex) ||
            chunkIndex < 0 ||
            chunkIndex >= totalChunks
        ) {
            throw new Error("Geçersiz parça numarası.");
        }

        const start = chunkIndex * CHUNK_SIZE;

        const end = Math.min(
            start + CHUNK_SIZE,
            file.size
        );

        const data = new Uint8Array(
            await file.slice(start, end).arrayBuffer()
        );

        return root.LocalDropChunk.encodeChunk(
            transferId,
            chunkIndex,
            data
        );
    }

    // UI ve diğer modüllerin kullanabileceği fonksiyonlar.
    root.LocalDropTransfer = {
        MAX_FILE_SIZE,
        CHUNK_SIZE,
        validateFile,
        calculateFileHash,
        createFileOffer,
        createChunkPacket
    };

})(globalThis);