// Her parça 32 KiB
const CHUNK_SIZE = 32 * 1024;

// Kuyruk sınırları
const HIGH_WATER_MARK = 1024 * 1024;
const LOW_WATER_MARK = 256 * 1024;

const fileInput = document.getElementById("fileInput");
const progress = document.getElementById("progress");
const percentage = document.getElementById("percentage");
const download = document.getElementById("download");

// Geçici test alıcısı
let receivedChunks = [];
let receivedSize = 0;
let fileInfo = null;
let downloadURL = null;

// Aktarım istatistikleri
let transferStartTime = 0;
let bufferWaitCount = 0;
let maxBufferedAmount = 0;
let transferInProgress = false;

// Kuyruğun boşalmasını bekle
function waitForBuffer(channel) {

    return new Promise((resolve, reject) => {

        if (channel.readyState !== "open") {
            reject(new Error("Bağlantı kapalı."));
            return;
        }

        if (channel.bufferedAmount <= HIGH_WATER_MARK) {
            resolve();
            return;
        }

        bufferWaitCount++;

        channel.bufferedAmountLowThreshold = LOW_WATER_MARK;

        function cleanup() {
            channel.removeEventListener(
                "bufferedamountlow", onLow
            );
            channel.removeEventListener("close", onClose);
        }

        function onLow() {
            cleanup();
            resolve();
        }

        function onClose() {
            cleanup();
            reject(new Error("Bağlantı kesildi."));
        }

        channel.addEventListener("bufferedamountlow", onLow);
        channel.addEventListener("close", onClose);

        if (channel.bufferedAmount <= LOW_WATER_MARK) {
            onLow();
        }
    });
}

// Aktarım sonuçlarını hesapla
function calculateTransferStats(fileSize) {

    const endTime = performance.now();

    const duration = (endTime - transferStartTime) / 1000;

    const speedMbps = duration > 0
        ? (fileSize * 8) / (duration * 1000000)
        : 0;

    const sizeMiB = fileSize / (1024 * 1024);

    log("----------------------------");
    log("AKTARIM İSTATİSTİKLERİ");
    log("----------------------------");

    log("Dosya boyutu: " +
        sizeMiB.toFixed(2) + " MiB");

    log("Aktarım süresi: " +
        duration.toFixed(4) + " saniye");

    log("Ortalama hız: " +
        speedMbps.toFixed(2) + " Mbps");

    log("Kuyruk bekleme sayısı: " +
        bufferWaitCount);

    log("En yüksek kuyruk boyutu: " +
        maxBufferedAmount + " bayt");

    log("----------------------------");
}

// Dosya gönderme
async function sendFile() {

    const file = fileInput.files[0];

    if (!file) {
        alert("Lütfen bir dosya seçin.");
        return;
    }

    if (transferInProgress) {
        log("Devam eden bir aktarım var.");
        return;
    }

    if (dataChannel?.readyState !== "open") {
        log("Bağlantı açık değil.");
        return;
    }

    transferInProgress = true;
    fileButton.disabled = true;

    progress.value = 0;
    percentage.textContent = "%0";

    bufferWaitCount = 0;
    maxBufferedAmount = 0;

    const totalChunks = Math.ceil(
        file.size / CHUNK_SIZE
    );

    try {

        log("----------------------------");
        log("Dosya: " + file.name);
        log("Boyut: " + file.size + " bayt");
        log("Toplam parça: " + totalChunks);

        transferStartTime = performance.now();

        // Dosya bilgilerini gönder
        dataChannel.send(JSON.stringify({
            type: "FILE_START",
            name: file.name,
            size: file.size,
            mime: file.type,
            totalChunks: totalChunks
        }));

        // Dosyayı parçalara ayır ve gönder
        for (let i = 0; i < totalChunks; i++) {

            await waitForBuffer(dataChannel);

            const start = i * CHUNK_SIZE;

            const end = Math.min(
                start + CHUNK_SIZE,
                file.size
            );

            const chunk = await file
                .slice(start, end)
                .arrayBuffer();

            if (dataChannel.readyState !== "open") {
                throw new Error("Bağlantı kesildi.");
            }

            dataChannel.send(chunk);

            maxBufferedAmount = Math.max(
                maxBufferedAmount,
                dataChannel.bufferedAmount
            );

            const percent = Math.floor(
                ((i + 1) / totalChunks) * 100
            );

            progress.value = percent;
            percentage.textContent = "%" + percent;
        }

        dataChannel.send(JSON.stringify({
            type: "FILE_END"
        }));

        progress.value = 100;
        percentage.textContent = "%100";

        log("Tüm parçalar gönderim kuyruğuna eklendi.");

    } catch (error) {

        log("Gönderim hatası: " + error.message);

        transferInProgress = false;

        fileButton.disabled =
            dataChannel.readyState !== "open";
    }
}

// Geçici test alıcısı
function handleReceivedData(data) {

    if (typeof data === "string") {

        const packet = JSON.parse(data);

        if (packet.type === "MESSAGE") {

            log("Alınan mesaj: " + packet.text);
        }

        else if (packet.type === "FILE_START") {

            fileInfo = packet;

            receivedChunks = [];
            receivedSize = 0;

            download.hidden = true;

            if (downloadURL) {
                URL.revokeObjectURL(downloadURL);
                downloadURL = null;
            }

            log("Dosya alımı başladı.");
        }

        else if (packet.type === "FILE_END" && fileInfo) {

            log("Alınan parça: " + receivedChunks.length);
            log("Alınan boyut: " + receivedSize + " bayt");

            if (
                receivedSize === fileInfo.size &&
                receivedChunks.length === fileInfo.totalChunks
            ) {

                calculateTransferStats(receivedSize);

                const blob = new Blob(receivedChunks, {
                    type: fileInfo.mime
                });

                downloadURL = URL.createObjectURL(blob);

                download.href = downloadURL;
                download.download = fileInfo.name;
                download.hidden = false;

                log("Dosya alındı ve boyut doğrulandı.");
                log("Dosya indirilmeye hazır.");

            } else {

                log("Hata: Dosya eksik alındı.");
            }

            receivedChunks = [];
            fileInfo = null;

            transferInProgress = false;

            fileButton.disabled =
                dataChannel.readyState !== "open";
        }

    } else if (fileInfo) {

        receivedChunks.push(data);
        receivedSize += data.byteLength;
    }
}

fileButton.addEventListener("click", sendFile);