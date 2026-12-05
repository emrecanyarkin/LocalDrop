let sender;
let receiver;
let dataChannel;

const connectButton = document.getElementById("connect");
const sendButton = document.getElementById("send");
const messageInput = document.getElementById("message");
const logs = document.getElementById("logs");

function log(message) {
    logs.textContent += message + "\n";
}

// ICE adaylarının toplanmasını bekle
function waitForIce(peer) {
    return new Promise(resolve => {
        if (peer.iceGatheringState === "complete") {
            resolve();
            return;
        }

        peer.addEventListener("icegatheringstatechange",
            function check() {
                if (peer.iceGatheringState === "complete") {
                    peer.removeEventListener(
                        "icegatheringstatechange", check
                    );
                    resolve();
                }
            }
        );
    });
}

// WebRTC bağlantısını kur
async function connect() {

    connectButton.disabled = true;

    try {
        sender = new RTCPeerConnection({iceServers: []});
        receiver = new RTCPeerConnection({iceServers: []});

        log("Gönderici ve alıcı oluşturuldu.");

        // Güvenilir ve sıralı veri kanalı
        dataChannel = sender.createDataChannel("LocalDrop", {
            ordered: true
        });

        dataChannel.onopen = () => {
            log("DataChannel açıldı.");
            log("Bağlantı başarılı.");
            sendButton.disabled = false;
        };

        dataChannel.onclose = () => {
            log("DataChannel kapandı.");
            sendButton.disabled = true;
        };

        // Alıcı tarafı
        receiver.ondatachannel = (event) => {

            const receiveChannel = event.channel;

            receiveChannel.onmessage = (event) => {
                log("Alınan mesaj: " + event.data);
            };
        };

        // SDP Offer oluştur
        const offer = await sender.createOffer();
        await sender.setLocalDescription(offer);
        await waitForIce(sender);

        log("SDP Offer oluşturuldu.");

        await receiver.setRemoteDescription(
            sender.localDescription
        );

        // SDP Answer oluştur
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

    if (message.trim() === "") {
        return;
    }

    if (dataChannel?.readyState === "open") {
        dataChannel.send(message);
        log("Gönderilen mesaj: " + message);
        messageInput.value = "";
    }
}

connectButton.addEventListener("click", connect);
sendButton.addEventListener("click", sendMessage);