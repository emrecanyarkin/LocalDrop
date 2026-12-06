
// WebRTC bağlantı istatistiklerini getir
async function showStats() {

    if (!sender || sender.connectionState !== "connected") {
        log("Önce bağlantı kurmalısınız.");
        return;
    }

    try {

        const stats = await sender.getStats();

        let selectedPair = null;

        // Kullanılan ICE bağlantı çiftini bul
        stats.forEach(report => {

            if (
                report.type === "transport" &&
                report.selectedCandidatePairId
            ) {
                selectedPair = stats.get(
                    report.selectedCandidatePairId
                );
            }
        });

        if (!selectedPair) {
            const marked = [...stats.values()].filter(r =>
                r.type === 'candidate-pair' && r.selected === true && r.state === 'succeeded');
            if (marked.length === 1) selectedPair = marked[0];
        }
        if (!selectedPair) {
            log("Seçilen ICE bağlantısı bulunamadı.");
            return;
        }

        // Yerel ve uzak bağlantı bilgileri
        const local = stats.get(
            selectedPair.localCandidateId
        );

        const remote = stats.get(
            selectedPair.remoteCandidateId
        );

        if (!local || !remote) {
            log("ICE aday bilgileri bulunamadı.");
            return;
        }

        log("----------------------------");
        log("BAĞLANTI İSTATİSTİKLERİ");
        log("----------------------------");

        log("Bağlantı durumu: " + sender.connectionState);

        log("ICE durumu: " + selectedPair.state);

        log("Yerel aday türü: " + local.candidateType);
        log("Uzak aday türü: " + remote.candidateType);

        log("Yerel IP: " + (local.address || local.ip || "Gizli"));
        log("Uzak IP: " + (remote.address || remote.ip || "Gizli"));

        log("Yerel port: " + local.port);
        log("Uzak port: " + remote.port);

        log("Protokol: " + local.protocol);

        log("Gönderilen veri: " +
            selectedPair.bytesSent + " bayt");

        log("Alınan veri: " +
            selectedPair.bytesReceived + " bayt");

        // Gidiş-dönüş süresi
        if (selectedPair.currentRoundTripTime != null) {

            const rtt =
                selectedPair.currentRoundTripTime * 1000;

            log("RTT: " + rtt.toFixed(2) + " ms");
        }

        // Doğrudan bağlantı kontrolü
        if (
            selectedPair.state === "succeeded" &&
            local.candidateType &&
            remote.candidateType &&
            local.candidateType !== "relay" &&
            remote.candidateType !== "relay"
        ) {
            log("Sonuç: Doğrudan bağlantı (relay yok).");
        } else if (
            local.candidateType === "relay" ||
            remote.candidateType === "relay"
        ) {
            log("Sonuç: Relay bağlantısı kullanılıyor.");
        } else {
            log("Bağlantı türü doğrulanamadı.");
        }

        log("----------------------------");

    } catch (error) {

        log("İstatistik hatası: " + error.message);
    }
}

document.getElementById("statsButton")
    .addEventListener("click", showStats);
