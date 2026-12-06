
'use strict';

// ==========================================
// 1. HTML ELEMENTLERİ
// ==========================================

const fileInput = document.getElementById("fileInput");
const selectButton = document.querySelector(".select-button");
const selectedFile = document.getElementById("selectedFile");
const sendButton = document.querySelector(".send-button");

const fileName = selectedFile.querySelector(".file-name");
const fileMeta = selectedFile.querySelector(".file-meta");
const removeButton = selectedFile.querySelector(".remove-file");

const connectionStatus = document.querySelector(".connection-status");
const statusText = connectionStatus.querySelector("span:last-child");
const statusDot = connectionStatus.querySelector(".status-dot");

const deviceList = document.getElementById("deviceList");
const deviceCount = document.getElementById("deviceCount");

const transfersPanel = document.querySelector(".transfers-panel");
const transferStatus = document.createElement("p");
const transferProgress = document.createElement("progress");
const transferDetails = document.createElement("p");

transferStatus.textContent = "Henüz aktif bir dosya aktarımı yok.";
transferProgress.max = 100;
transferProgress.value = 0;
transferProgress.hidden = true;

transfersPanel.querySelector(".empty-state").replaceWith(
    transferStatus,
    transferProgress,
    transferDetails
);

const MAX_FILE_SIZE = 100 * 1024 * 1024;

// ==========================================
// 2. DOSYA SEÇME İŞLEMLERİ
// ==========================================

function formatFileSize(bytes) {
    if (bytes < 1024) {
        return bytes + " Bytes";
    }

    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(2) + " KB";
    }

    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function clearSelectedFile() {
    fileInput.value = "";
    fileName.textContent = "Henüz dosya seçilmedi.";
    fileMeta.textContent = "";
    removeButton.hidden = true;
    sendButton.disabled = true;
}

selectButton.addEventListener("click", () => {
    fileInput.click();
});

fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];

    if (!file) {
        return;
    }

    if (file.size === 0) {
        alert("Boş dosyalar gönderilemez.");
        clearSelectedFile();
        return;
    }

    if (file.size > MAX_FILE_SIZE) {
        alert("Dosya boyutu 100 MiB sınırını aşıyor.");
        clearSelectedFile();
        return;
    }

    fileName.textContent = file.name;
    fileMeta.textContent =
        `${formatFileSize(file.size)} · ${file.type || "Tür bilinmiyor"}`;

    removeButton.hidden = false;
    updateSendButton();
});

removeButton.addEventListener("click", () => {
    clearSelectedFile();
});

sendButton.addEventListener("click", async () => {
    const file = fileInput.files[0];

    if (!file || !selectedDeviceId || !sender) {
        return;
    }

    sendButton.disabled = true;
    transferProgress.hidden = true;
    transferProgress.value = 0;
    transferDetails.textContent = "";
    transferStatus.textContent = "Dosya hazırlanıyor...";

    try {
        await sender.offer(file, selectedDeviceId);
    } catch (error) {
        transferStatus.textContent = `Gönderim başlatılamadı: ${error.message}`;
        updateSendButton();
    }
});

// ==========================================
// 3. BAĞLANTI DURUMU
// ==========================================

function setConnectionStatus(text, connected) {
    statusText.textContent = text;

    statusDot.classList.toggle("connected", connected);
    statusDot.classList.toggle("disconnected", !connected);
}

// ==========================================
// 4. CİHAZ LİSTESİ
// ==========================================

let currentPeers = [];

function updateSendButton() {
    const hasFile = fileInput.files.length > 0;
    const helperReady = helper.socket?.readyState === 1 &&
        Boolean(helper.ownDeviceId);
    const transferActive = Boolean(sender?.current);

    sendButton.disabled =
        !hasFile || !selectedDeviceId || !helperReady || transferActive;
}

function renderDevices(peers) {
    currentPeers = peers;

    if (
        selectedDeviceId &&
        !peers.some(peer => peer.deviceId === selectedDeviceId)
    ) {
        selectedDeviceId = null;
    }

    updateSendButton();
    deviceCount.textContent = `${peers.length} cihaz`;

    deviceList.innerHTML = "";

    if (peers.length === 0) {
        const emptyState = document.createElement("div");
        emptyState.className = "empty-state";

        const icon = document.createElement("div");
        icon.className = "empty-icon";
        icon.textContent = "⌕";

        const heading = document.createElement("h3");
        heading.textContent = "Henüz cihaz bulunamadı";

        const description = document.createElement("p");
        description.textContent =
            "Aynı ağa bağlı cihazlar burada görünecek.";

        emptyState.append(icon, heading, description);
        deviceList.appendChild(emptyState);

        return;
    }

    for (const peer of peers) {
        const card = document.createElement("div");
        card.className = "device-card";
        card.classList.toggle(
            "selected",
            peer.deviceId === selectedDeviceId
        );

        card.addEventListener("click", () => {
            selectedDeviceId = peer.deviceId;
            renderDevices(currentPeers);
        });

        const name = document.createElement("h3");
        name.className = "device-name";
        name.textContent = peer.displayName;

        const ip = document.createElement("p");
        ip.className = "device-ip";
        ip.textContent = peer.ip;

        const deviceId = document.createElement("p");
        deviceId.className = "device-id";
        deviceId.textContent = peer.deviceId;

        card.append(name, ip, deviceId);
        deviceList.appendChild(card);
    }
}

// ==========================================
// 5. HELPER WEBSOCKET BAĞLANTISI
// ==========================================

let selectedDeviceId = null;

let ownDeviceId = null;
const helper = { socket: null, ownDeviceId: null };
let sender = null;
// Receiver modülü
let receiverStorage = null;
let receiver = null;

const incomingOffers = document.getElementById("incomingOffers");
const receivedFiles = document.getElementById("receivedFiles");

const receiveStatus = document.createElement("p");
const receiveProgress = document.createElement("progress");

receiveStatus.textContent = "Henüz dosya alınmıyor.";
receiveProgress.max = 100;
receiveProgress.value = 0;
receiveProgress.hidden = true;

incomingOffers.after(receiveStatus, receiveProgress);
let socket = null;
let reconnectTimer = null;
let reconnecting = false;

async function connectToHelper() {
    if (reconnecting) {
        return;
    }

    reconnecting = true;
    setConnectionStatus("Bağlanıyor...", false);

    try {
        // Helper'dan tek kullanımlık token al.
        const response = await fetch("/tab-token", {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Helper token alınamadı.");
        }

        const data = await response.json();

        if (!data.tabToken) {
            throw new Error("Token bulunamadı.");
        }

        // Yerel helper ile WebSocket bağlantısı kur.
        socket = new WebSocket(
            `ws://${location.host}/bridge`
        );

        socket.onopen = () => {
            // Helper'a LOCAL_HELLO mesajı gönder.
            const helloMessage = {
                v: 1,
                type: "LOCAL_HELLO",
                messageId: crypto.randomUUID(),
                deviceId: null,
                transferId: null,
                payload: {
                    tabToken: data.tabToken
                }
            };

            socket.send(JSON.stringify(helloMessage));
        };

        socket.onmessage = (event) => {
            let message;

            try {
                message = JSON.parse(event.data);
            } catch {
                console.error("Geçersiz JSON mesajı alındı.");
                return;
            }

            handleHelperMessage(message);
        };

        socket.onclose = () => {
            reconnecting = false;
            socket = null;
            helper.socket = null;
            helper.ownDeviceId = null;
            ownDeviceId = null;

            setConnectionStatus("Bağlantı kesildi", false);
            renderDevices([]);
            updateSendButton();

            scheduleReconnect();
        };

        socket.onerror = (error) => {
            console.error("Helper WebSocket hatası:", error);
        };

    } catch (error) {
        console.error("Helper bağlantı hatası:", error);

        reconnecting = false;
        setConnectionStatus("Yardımcı servise ulaşılamadı", false);

        scheduleReconnect();
    }
}
// ==========================================
// RECEIVER: GELEN DOSYA TEKLİFLERİ
// ==========================================

const offers = new Map();

function renderIncomingOffers() {
    incomingOffers.replaceChildren();

    if (offers.size === 0) {
        const empty = document.createElement("p");
        empty.textContent = "Henüz gelen dosya teklifi yok.";
        incomingOffers.appendChild(empty);
        return;
    }

    for (const [id, offer] of offers) {
        const item = document.createElement("div");
        item.className = "incoming-offer";

        const info = document.createElement("p");
        const peer = currentPeers.find(
            p => p.deviceId === offer.fromDeviceId
        );

        info.textContent =
            `${peer?.displayName || offer.fromDeviceId}: ` +
            `${offer.fileName} (${formatFileSize(offer.size)})`;

        const acceptButton = document.createElement("button");
        acceptButton.textContent = "Kabul";

        acceptButton.addEventListener("click", async () => {
            try {
                await receiver.accept(id);
                offers.delete(id);
                renderIncomingOffers();
                receiveStatus.textContent = "Dosya kabul edildi. Bağlantı kuruluyor...";
            } catch (error) {
                receiveStatus.textContent =
                    `Kabul hatası: ${error.message}`;
            }
        });

        const rejectButton = document.createElement("button");
        rejectButton.textContent = "Reddet";

        rejectButton.addEventListener("click", () => {
            try {
                receiver.reject(id, "Alıcı reddetti.");
                offers.delete(id);
                renderIncomingOffers();
            } catch (error) {
                receiveStatus.textContent =
                    `Ret hatası: ${error.message}`;
            }
        });

        item.append(info, acceptButton, rejectButton);
        incomingOffers.appendChild(item);
    }
}
// ==========================================
// RECEIVER: AKTARIM OLAYLARI
// ==========================================

async function handleReceiverEvent(event) {
    switch (event.state) {
        case "OFFER":
            offers.set(event.transferId, event);
            renderIncomingOffers();
            receiveStatus.textContent =
                `Yeni dosya teklifi: ${event.fileName}`;
            break;

        case "OFFER_WITHDRAWN":
            offers.delete(event.transferId);
            renderIncomingOffers();
            break;

        case "PROGRESS":
            receiveProgress.hidden = false;
            receiveProgress.value = event.percentage || 0;
            receiveStatus.textContent =
                `Dosya alınıyor: ${event.percentage || 0}%`;
            break;

        case "ACK_SENT":
            break;

        case "READY":
            receiveStatus.textContent = event.resumed
                ? `Aktarıma devam ediliyor: ${event.nextIndex}/${event.totalChunks}`
                : "Dosya alımı başladı.";
            break;

        case "ICE_PAIR":
            console.log("ICE çifti:", event.local, event.remote);
            break;

        case "COMPLETE":
            receiveProgress.value = 100;
            receiveStatus.textContent =
                `Dosya alındı ve SHA-256 doğrulandı: ${event.fileName}`;
            await refreshReceivedFiles();
            break;

        case "ERROR":
            receiveStatus.textContent =
                `Alıcı hatası: ${event.reason || event.code || "Bilinmeyen hata"}`;
            break;

        default:
            console.log("Receiver olayı:", event);
    }
}
// ==========================================
// RECEIVER: ALINAN DOSYALAR
// ==========================================

async function refreshReceivedFiles() {
    if (!receiverStorage) return;

    const files = await receiverStorage.listFiles();
    receivedFiles.replaceChildren();

    const heading = document.createElement("h3");
    heading.textContent = "Alınan dosyalar";
    receivedFiles.appendChild(heading);

    if (files.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "Henüz dosya alınmadı.";
        receivedFiles.appendChild(empty);
        return;
    }

    for (const file of files) {
        const item = document.createElement("div");
        item.className = "received-file";

        const name = document.createElement("p");
        name.textContent =
            `${file.fileName} · ${formatFileSize(file.size)} · ${file.state}`;

        item.appendChild(name);

        if (file.state === "COMPLETED") {
            const saveButton = document.createElement("button");
            saveButton.textContent = "Kaydet";

            saveButton.addEventListener("click", async () => {
                try {
                    const blob = await receiver.getBlob(
                        file.fileKey,
                        file.mime
                    );

                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");

                    link.href = url;
                    link.download = file.fileName;
                    link.click();

                    setTimeout(() => URL.revokeObjectURL(url), 10000);
                } catch (error) {
                    alert(`Dosya kaydedilemedi: ${error.message}`);
                }
            });

            item.appendChild(saveButton);
        }

        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Sil";

        deleteButton.addEventListener("click", async () => {
            try {
                await receiverStorage.deleteFile(file.fileKey);
                await refreshReceivedFiles();
            } catch (error) {
                alert(`Dosya silinemedi: ${error.message}`);
            }
        });

        item.appendChild(deleteButton);
        receivedFiles.appendChild(item);
    }
}
// ==========================================
// 6. HELPER MESAJLARINI İŞLEME
// ==========================================

function handleSenderEvent(event) {
    const { state, percentage, fileName: transferredFile, reason } = event;

    switch (state) {
        case "HASHING":
            transferStatus.textContent = "Dosyanın SHA-256 değeri hesaplanıyor...";
            break;

        case "OFFER_SENT":
            transferStatus.textContent = "Dosya teklifi karşı cihaza gönderildi. Kabul bekleniyor.";
            transferDetails.textContent = event.fileName || "";
            break;

        case "ACCEPTED":
            transferStatus.textContent = "Dosya teklifi kabul edildi. WebRTC bağlantısı kuruluyor...";
            break;

        case "CHANNEL_OPEN":
            transferStatus.textContent = "Bağlantı kuruldu. Dosya gönderiliyor...";
            transferProgress.hidden = false;
            transferProgress.value = 0;

            sender.send().catch(error => {
                console.error("Dosya gönderme hatası:", error);
            });
            break;

        case "SENDING":
            transferStatus.textContent = "Dosya gönderiliyor...";
            transferProgress.hidden = false;
            break;

        case "QUEUED":
        case "ACK_RECEIVED":
            transferProgress.value = percentage || 0;
            transferStatus.textContent =
                `Dosya aktarılıyor: ${percentage || 0}%`;
            break;

        case "FILE_END_SENT":
            transferStatus.textContent = "Dosya gönderildi. Alıcı doğrulaması bekleniyor...";
            break;

        case "COMPLETE":
            transferProgress.value = 100;
            transferProgress.hidden = false;
            transferStatus.textContent = "Dosya başarıyla aktarıldı ve doğrulandı.";
            transferDetails.textContent =
                `${transferredFile || event.fileName || ""} · SHA-256 doğrulandı`;
            updateSendButton();
            break;

        case "REJECTED":
            transferStatus.textContent = `Dosya teklifi reddedildi: ${reason || ""}`;
            updateSendButton();
            break;

        case "CANCELLED":
            transferStatus.textContent = `Aktarım iptal edildi: ${reason || ""}`;
            updateSendButton();
            break;

        case "ERROR":
        case "PAUSED":
            transferStatus.textContent =
                `${state}: ${reason || "Aktarım tamamlanamadı."}`;
            updateSendButton();
            break;

        case "CONNECTION_STATE":
            console.log("WebRTC bağlantı durumu:", event.connectionState);
            break;

        default:
            console.log("Sender olayı:", event);
            break;
    }
}
// ==========================================
// RECEIVER: BAŞLATMA
// ==========================================

async function initializeReceiver() {
    try {
        if (!receiverStorage) {
            receiverStorage =
                await LocalDropReceiverStorage.openIndexedDBStorage();
        }

        if (!receiver) {
            receiver = new LocalDropReceiver(
                helper,
                receiverStorage,
                handleReceiverEvent
            );
        }

        receiver.start();

        await refreshReceivedFiles();

        console.log("Receiver hazır.");
    } catch (error) {
        console.error("Receiver başlatılamadı:", error);
        receiveStatus.textContent =
            `Alıcı modülü başlatılamadı: ${error.message}`;
    }
}
function handleHelperMessage(message) {
    switch (message.type) {

        case "LOCAL_READY":
    ownDeviceId = message.payload.ownDeviceId;
    helper.socket = socket;
    helper.ownDeviceId = ownDeviceId;

    if (!sender) {
        sender = new LocalDropSender(helper, handleSenderEvent);
    }

    initializeReceiver();

    setConnectionStatus("Bağlı", true);
    updateSendButton();

    console.log("Helper bağlantısı kuruldu.", ownDeviceId);
    break;

        case "PEER_LIST":
            if (Array.isArray(message.payload.peers)) {
                renderDevices(message.payload.peers);

                console.log(
                    "Bulunan cihaz sayısı:",
                    message.payload.peers.length
                );
            }
            break;

        default:
            console.log("Helper mesajı:", message);
            break;
    }
}

// ==========================================
// 7. YENİDEN BAĞLANMA
// ==========================================

function scheduleReconnect() {
    if (reconnectTimer !== null) {
        return;
    }

    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToHelper();
    }, 2000);
}

// ==========================================
// 8. UYGULAMAYI BAŞLAT
// ==========================================

connectToHelper();
