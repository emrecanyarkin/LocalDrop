
# Sender – WebRTC ve Dosya Gönderimi

**Sorumlu:** Yaren Deniz Gündoğan  
**Branch:** `yaren/sender`

## Kapsam

WebRTC bağlantısının kurulması, SDP/ICE bilgilerinin
paylaşılması, güvenilir ve sıralı DataChannel üzerinden
dosya gönderimi, dosya parçalama, gönderim kuyruğu kontrolü
ve bağlantı istatistiklerinin elde edilmesi.

## Durum

| Özellik | Durum |
|---|---|
| RTCPeerConnection oluşturma | Yerel test başarılı |
| SDP Offer/Answer | Yerel test başarılı |
| ICE adaylarının toplanması | Yerel test başarılı |
| Güvenilir ve sıralı DataChannel | Yerel test başarılı |
| Mesaj gönderimi | Yerel test başarılı |
| 32 KiB dosya parçalama | Yerel test başarılı |
| Dosya gönderimi | Yerel test başarılı |
| bufferedAmount kuyruk kontrolü | Test edildi |
| Aktarım süresi ve hız ölçümü | Test edildi |
| getStats ile ICE çifti kontrolü | Test edildi |
| 100 MiB dosya aktarımı | Yerel test başarılı |
| Helper ve signaling entegrasyonu | Bekliyor |
| Ortak CHUNK formatı | Bekliyor |
| SHA-256 doğrulama | Bekliyor |
| ACK ve RESUME_STATE | Bekliyor |
| İki fiziksel cihazda test | Bekliyor |
| Wireshark analizi | Bekliyor |

## Gereksinimler

- WebRTC destekleyen güncel bir tarayıcı
- Python 3 (yerel test sunucusu için)
- Ek JavaScript paketi gerekmemektedir.

## Dosyalar

| Dosya | Açıklama |
|---|---|
| test.html | Bağımsız test arayüzü |
| webrtc.js | WebRTC bağlantısı, SDP/ICE ve DataChannel yönetimi |
| sender.js | Dosya parçalama, gönderim, kuyruk kontrolü ve performans ölçümü |
| stats.js | Bağlantı istatistikleri ve ICE aday çifti kontrolü |

## Çalıştırma

Projenin kök dizininde aşağıdaki komut çalıştırılır.

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Tarayıcı üzerinden aşağıdaki adres açılır.

http://127.0.0.1:8000/sender/test.html

1. Bağlantı Kur butonuna basılır.
2. DataChannel bağlantısının açılması beklenir.
3. Gönderilecek dosya seçilir.
4. Dosya Gönder butonuna basılır.
5. Aktarım sonuçları kontrol edilir.
6. Dosyayı İndir seçeneğiyle alınan dosya indirilebilir.
7. Bağlantı İstatistikleri butonuyla ICE bilgileri incelenir.

## Teknik Özellikler

### WebRTC

- Gönderici ve test alıcısı için RTCPeerConnection oluşturulur.
- SDP Offer/Answer işlemleri gerçekleştirilir.
- ICE adaylarının toplanması beklenir.
- Güvenilir ve sıralı RTCDataChannel kullanılır.
- Bağımsız testlerde harici STUN/TURN sunucusu kullanılmaz.

### Dosya parçalama

- Parça boyutu 32 KiB (32768 bayt).
- Dosya File.slice() ile parçalara ayrılır.
- Parçalar ArrayBuffer biçiminde gönderilir.
- Son parça kalan dosya boyutuna göre oluşturulur.

### Kuyruk kontrolü

Gönderim kuyruğunun kontrolsüz büyümesini önlemek için
bufferedAmount ve bufferedamountlow kullanılır.

| Parametre | Değer |
|---|---|
| CHUNK_SIZE | 32 KiB |
| HIGH_WATER_MARK | 1 MiB |
| LOW_WATER_MARK | 256 KiB |

Kuyruk üst sınırı geçtiğinde yeni parçaların gönderimi
bekletilir. Alt sınıra düştüğünde gönderime devam edilir.

### Bağlantı istatistikleri

RTCPeerConnection.getStats() üzerinden aşağıdaki bilgiler
elde edilir.

- Bağlantı durumu
- Seçilen ICE candidate pair
- Yerel ve uzak aday türleri
- IP ve port bilgileri (tarayıcının izin verdiği ölçüde)
- Taşıma protokolü
- Gönderilen ve alınan toplam bayt
- Round Trip Time (RTT)
- Relay kullanım durumu

### Performans ölçümü

performance.now() kullanılarak aktarım süresi ölçülür.

Ortalama hız (Mbps) = (Dosya boyutu × 8) /
(Aktarım süresi × 1.000.000)

Ayrıca maksimum gönderim kuyruğu boyutu ve kuyruk
bekleme sayısı kaydedilir.

## Önceki sürümün yerel test sonuçları

Testler aynı bilgisayarda, aynı tarayıcı sayfası içerisinde
oluşturulan iki WebRTC bağlantı ucu ile gerçekleştirilmiştir.

| Parametre | Test 1 | Test 2 |
|---|---:|---:|
| Dosya boyutu | 32.78 MiB | 100 MiB |
| Parça sayısı | 1049 | 3200 |
| Aktarım süresi | 1.7474 s | 4.4751 s |
| Ortalama hız | 157.34 Mbps | 187.45 Mbps |
| Kuyruk bekleme sayısı | 0 | 2 |
| Maksimum kuyruk | 797156 bayt | 1068456 bayt |
| Protokol | UDP | UDP |
| Yerel aday türü | host | host |
| Uzak aday türü | host | host |
| Relay kullanımı | Hayır | Hayır |
| Boyut doğrulaması | Başarılı | Başarılı |

100 MiB dosya aktarımında kuyruk kontrol mekanizması
iki kez devreye girmiş ve aktarım başarıyla tamamlanmıştır.

Ölçümler yerel test sonuçlarıdır. Gerçek Wi-Fi performansı
ve kalıcı dosya kayıt süresi henüz ölçülmemiştir.

## Geçici Test Yapısı

Bağımsız geliştirme amacıyla sender.js içerisinde geçici
bir alıcı bulunmaktadır.

Geçici mesaj türleri:

- MESSAGE
- TMP_START
- Binary dosya parçaları
- TMP_END ve TMP_RECEIVED

Bu yapı ortak protokol hazır olduğunda güncellenecektir.

Mevcut test alıcısı dosyayı bellekte birleştirir ve boyut
ile parça sayısını doğrular. Kalıcı depolama ve SHA-256
doğrulaması henüz entegre edilmemiştir.

## Diğer Modüllerle Entegrasyon

### Zeynep – Discovery / Helper

- /bridge WebSocket bağlantısı
- tabToken ve LOCAL_HELLO
- LOCAL_READY ve PEER_LIST
- SDP_OFFER, SDP_ANSWER ve ICE mesajlarının taşınması

### Emrecan – Signaling

- Gerçek sinyalleşme sunucusu üzerinden SDP/ICE paylaşımı
- İki fiziksel cihaz arasında WebRTC bağlantısı

### Ela – Protocol / UI

- Ortak mesaj formatlarının kullanılması
- CHUNK encode işlemleri
- SHA-256 hesaplama aracının göndericiye bağlanması
- Aktarım olaylarının kullanıcı arayüzüne iletilmesi

### Selinay – Receiver

- Gönderilen parçaların kalıcı kaydedilmesi
- ACK mesajlarının alınması
- RESUME_STATE üzerinden nextIndex bilgisinin alınması
- İlk eksik parçadan itibaren yeniden gönderim
- COMPLETE sonucunun işlenmesi

### Çelik – Experiments

- P2P performans ölçümleri
- Seçilen ICE bağlantı bilgilerinin paylaşılması
- HTTP ve P2P için ortak ölçüm sınırlarının belirlenmesi

## Yapılacaklar

- Ortak protokole geçiş
- Gerçek signaling ve helper entegrasyonu
- ACK ve RESUME mekanizması
- SHA-256 bütünlük doğrulaması
- Kesinti ve yeniden bağlantı testleri
- İki fiziksel bilgisayar arasında dosya transferi
- Wireshark PCAP ve ICE bilgilerinin eşleştirilmesi
- Rapor ve demo hazırlığı

Ortak gereksinimler: [Proje bağlamı](../docs/AI_CONTEXT.md)
## Güncel test sürümü

1 bayt–100 MiB kabul edilir. İlerleme gönderim kuyruğunu gösterir.
Gönderici ilk veri parçasından geçici TMP_RECEIVED yanıtına kadar ölçer.
Bu yanıt bellekte boyut kontrolüdür. Kalıcı ACK, SHA-256 ve COMPLETE henüz yok.
Önceki ölçümler yeni sürüme ait değildir.

Aynı ağdaki iki bilgisayarda proje kökünde yukarıdaki Python komutunu ayrı ayrı çalıştırın.
Her ikisinde http://127.0.0.1:8000/sender/manual-test.html açın.
Gönderici teklif oluşturur, alıcı girişe yapıştırır ve yanıt oluşturur.
Gönderici bu yanıtı girişe yapıştırıp uygular. SDP bilgisini yalnız test eşinizle paylaşın.
Kanal açılınca gönderici art arda iki dosya göndersin. Her dosyayı yeni aktarımdan önce indirin.
Tekrar bağlantı için iki sayfayı yenileyin. Bağlantı 10 saniyede ICE toplamayı bitiremezse hata verir.

sendFile(file, channel, startIndex, onProgress) bir Promise döndürür.
onProgress(kuyruğaEklenenParçaKonumu, toplamParça) çağrılır.
startIndex 0 ile toplam parça sayısı arasında olmalıdır. Geçici alıcı ön ek saklamaz,
bu nedenle test ekranları sıfırdan başlar. Gerçek devam için önceki parçalar,
dosya kimliği ve alıcı durumu doğrulanmalıdır. Tek başına bu parametre devam sağlamaz.
## Helper Entegrasyonu ve Ek Testler (05.12.2026)

### Tamamlanan Geliştirmeler

- Helper ile /tab-token ve /bridge üzerinden bağlantı kurulması.
- LOCAL_HELLO, LOCAL_READY ve PEER_LIST mesajlarının işlenmesi.
- Cihaz kimliğinin ve ağdaki cihaz listesinin alınması.
- Bağlantı için 10 saniyelik zaman aşımı kontrolü.
- Bağlantı koptuğunda otomatik yeniden bağlanma.
- 1, 2, 4, 8 ve en fazla 10 saniyelik yeniden deneme aralıkları.
- Bağlantı koptuğunda cihaz kimliğinin ve cihaz listesinin temizlenmesi.
- Açıklayıcı bağlantı hata mesajları.

### Otomatik Test Sonuçları

Test komutu:

`node --test sender/sender.test.cjs`

| Test grubu | Sonuç |
|---|---|
| Dosya boyutu kontrolleri | 2/2 |
| Başlangıç indeksi kontrolleri | 3/3 |
| Dosya parçalama kontrolleri | 4/4 |
| Zaman aşımı ve token yenileme | 1/1 |
| Cihaz listesi ve yeniden bağlantı | 1/1 |
| Toplam | 11/11 başarılı |

### Gerçek Yerel Helper Testi

Helper servisi durdurulduğunda bağlantının koptuğu
algılandı ve otomatik yeniden bağlantı denemeleri başladı.

Helper yeniden başlatıldığında tarayıcı sayfası
yenilenmeden bağlantı başarıyla kuruldu.
LOCAL_READY ve PEER_LIST mesajları tekrar alındı.

Bu test yerel tarayıcı-helper bağlantısını doğrulamaktadır.
Signaling sunucusuyla uçtan uca bağlantı ve iki fiziksel
bilgisayar arasındaki aktarım henüz test edilmemiştir.

### Kalan Entegrasyon İşleri

- FILE_OFFER, ACCEPT ve REJECT mesajları.
- Helper ve signaling üzerinden otomatik SDP/ICE aktarımı.
- Ortak CHUNK formatı ve SHA-256 entegrasyonu.
- ACK, RESUME_STATE ve COMPLETE entegrasyonu.
- Kalıcı ACK üzerinden aktarım süresi ölçümü.
- İki fiziksel bilgisayar arasında dosya aktarımı.
- Wireshark ve PCAP trafik analizi.
