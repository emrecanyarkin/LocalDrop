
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
    sendButton.disabled = false;
});

removeButton.addEventListener("click", () => {
    clearSelectedFile();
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

function renderDevices(peers) {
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

            setConnectionStatus("Bağlantı kesildi", false);
            renderDevices([]);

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
// 6. HELPER MESAJLARINI İŞLEME
// ==========================================

function handleHelperMessage(message) {
    switch (message.type) {

        case "LOCAL_READY":
            setConnectionStatus("Bağlı", true);

            console.log(
                "Helper bağlantısı kuruldu.",
                message.payload.ownDeviceId
            );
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
