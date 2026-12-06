
let sender;
let receiver;
let dataChannel;

const connectButton = document.getElementById("connect");
const sendButton = document.getElementById("send");
const messageInput = document.getElementById("message");
const logs = document.getElementById("logs");
const fileButton = document.getElementById("sendFile");

function log(message) {
    logs.textContent += message + "\n";
}

// ICE adaylarını bekle
function waitForIce(peer, ms = 10000) {
    return new Promise((resolve, reject) => {
        function finish(error) {
            clearTimeout(timer);
            peer.removeEventListener('icegatheringstatechange', check);
            if (error) reject(error);
            else resolve();
        }
        function check() {
            if (peer.iceGatheringState === 'complete') finish();
        }
        const timer = setTimeout(() => finish(new Error('ICE toplama zaman aşımı.')), ms);
        peer.addEventListener('icegatheringstatechange', check);
        check();
    });
}

async function connect() {

    connectButton.disabled = true;

    try {

        sender = new RTCPeerConnection({ iceServers: [] });
        receiver = new RTCPeerConnection({ iceServers: [] });

        log("Gönderici ve alıcı oluşturuldu.");

        dataChannel = sender.createDataChannel("LocalDrop", {
            ordered: true
        });

        dataChannel.binaryType = "arraybuffer";

        dataChannel.onopen = () => {

            log("DataChannel açıldı."); showStats();
            log("Bağlantı başarılı.");

            sendButton.disabled = false;
            fileButton.disabled = false;
        };

        dataChannel.onclose = () => {

            log("Bağlantı kapandı.");

            sendButton.disabled = true;
            fileButton.disabled = true;
        };

        // Geçici test alıcısı
        receiver.ondatachannel = (event) => {

            attachReceiver(event.channel);
        };

        // SDP Offer
        const offer = await sender.createOffer();

        await sender.setLocalDescription(offer);
        await waitForIce(sender);

        log("SDP Offer oluşturuldu.");

        await receiver.setRemoteDescription(
            sender.localDescription
        );

        // SDP Answer
        const answer = await receiver.createAnswer();

        await receiver.setLocalDescription(answer);
        await waitForIce(receiver);

        log("SDP Answer oluşturuldu.");

        await sender.setRemoteDescription(
            receiver.localDescription
        );

        log("SDP ve ICE bilgileri paylaşıldı.");

    } catch (error) {

        log("Hata: " + error.message);

        sender?.close();
        receiver?.close();

        connectButton.disabled = false;
    }
}

// Mesaj gönderme
function sendMessage() {

    const message = messageInput.value;

    if (message.trim() === "") return;

    if (dataChannel?.readyState === "open") {

        dataChannel.send(JSON.stringify({
            type: "MESSAGE",
            text: message
        }));

        log("Gönderilen mesaj: " + message);

        messageInput.value = "";
    }
}

connectButton.addEventListener("click", connect);
sendButton.addEventListener("click", sendMessage);
