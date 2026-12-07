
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


## Sender Session Entegrasyonu (07.12.2026)

### Dosyalar

| Dosya | Görevi |
|---|---|
| helper-client.js | Helper WebSocket bağlantısı ve cihaz keşfi |
| transfer.js | SHA-256, FILE_OFFER ve CHUNK oluşturma |
| session.js | Teklif, WebRTC bağlantısı ve dosya gönderimi |
| session-test.html | Örnek gönderici entegrasyon ekranı |
| sender.test.cjs | Temel gönderici ve helper testleri |
| transfer.test.cjs | Ortak protokol uyumluluk testleri |
| session.test.cjs | Gönderim oturumu testleri |

### Script yükleme sırası

```html
<script src="/shared/protocol.js"></script>
<script src="/shared/chunk.js"></script>
<script src="/shared/hash.js"></script>
<script src="/sender/helper-client.js"></script>
<script src="/sender/transfer.js"></script>
<script src="/sender/session.js"></script>
```

### Çalıştırma

Ortak test sürümünde helper, shared ve sender
klasörlerinin birlikte bulunması gerekir.

Helper yapılandırması hazırlandıktan sonra proje kökünde:

```bash
npm install --prefix helper
node helper/src/main.js --config helper/config.local.json
```

Tarayıcıdan açılacak adres:

http://127.0.0.1:8787/sender/session-test.html

Güncel helper sürümü sender/ ve shared/ klasörlerini
sunmalıdır. Sayfa file:// veya Live Server üzerinden
çalıştırılmamalıdır.

### UI entegrasyonu

```javascript
const helper = new HelperClient();

const sender = new LocalDropSender(helper, event => {
    console.log(event);

    if (event.state === "CHANNEL_OPEN") {
        sender.send().catch(console.error);
    }

    if (event.state === "ACK_RECEIVED") {
        console.log("İlerleme:", event.percentage);
    }

    if (event.state === "COMPLETE") {
        console.log("Aktarım doğrulandı.");
    }
});

helper.onReady = deviceId => {
    console.log("Cihaz kimliği:", deviceId);
};

helper.onPeers = peers => {
    console.log("Cihazlar:", peers);
};

helper.connect();
```

Helper bağlantısı hazır olduğunda kullanıcı tarafından
seçilen dosya ve hedef cihaz kimliğiyle teklif başlatılır.

```javascript
await sender.offer(file, toDeviceId);
```

İptal işlemi:

```javascript
sender.cancel();
```

Aynı anda tek aktif aktarım desteklenmektedir.

### Gönderim akışı

1. Dosya boyutu kontrol edilir.
2. SHA-256 hesaplanır.
3. FILE_OFFER helper üzerinden gönderilir.
4. ACCEPT veya REJECT beklenir.
5. ACCEPT sonrasında SDP_OFFER oluşturulur.
6. SDP_ANSWER ve ICE mesajları işlenir.
7. Güvenilir ve sıralı DataChannel açılır.
8. Dosya ortak CHUNK formatında gönderilir.
9. FILE_END gönderilir.
10. Son kalıcı ACK ve COMPLETE doğrulanır.

### UI olayları

| Olay | Açıklama |
|---|---|
| HASHING | SHA-256 hesaplanıyor |
| OFFER_SENT | Teklif gönderildi |
| ACCEPTED | Alıcı kabul etti |
| REJECTED | Alıcı reddetti |
| SDP_OFFER_SENT | SDP teklifi gönderildi |
| SDP_ANSWER_RECEIVED | SDP yanıtı alındı |
| CONNECTION_STATE | WebRTC bağlantı durumu |
| CHANNEL_OPEN | Dosya gönderimi başlatılabilir |
| SENDING | Gönderim başladı |
| QUEUED | Kuyruğa eklenen parça oranı |
| ACK_RECEIVED | Kalıcı olarak onaylanan ilerleme |
| FILE_END_SENT | Alıcı doğrulaması bekleniyor |
| COMPLETE | Aktarım başarıyla doğrulandı |
| CANCELLED | Aktarım iptal edildi |
| CANCEL | Karşı taraf aktarımı iptal etti |
| ERROR | Aktarım hatası |
| PAUSED | Bağlantı kesildi |

### Receiver ile beklenen mesaj yapıları

DataChannel etiketi: file

Parça boyutu: 32768 bayt (32 KiB).

CHUNK paketleri shared/chunk.js içerisindeki
encodeChunk() ile oluşturulur.

Kontrol mesajları ortak JSON zarfını kullanır.
Aşağıdaki örnekler yalnızca payload alanlarıdır.

ACK:

```json
{
    "nextIndex": 2
}
```

nextIndex, ilk eksik kalıcı parçanın indeksidir.
ACK, IndexedDB kayıt işlemi tamamlandıktan sonra
gönderilmelidir.

FILE_END:

```json
{}
```

COMPLETE:

```json
{
    "size": 32769,
    "sha256": "<64 karakterlik küçük harfli hex>"
}
```

COMPLETE, alıcı tüm dosyayı birleştirip SHA-256
doğrulamasını tamamladıktan sonra gönderilmelidir.

Son ACK alınmadan veya COMPLETE içerisindeki boyut
ve SHA-256 eşleşmeden başarı gösterilmez.

### Performans ölçümü

- Süre ilk CHUNK gönderilirken başlatılır.
- Son kalıcı ACK göndericiye ulaştığında durdurulur.
- Ortalama hız Mbps cinsinden hesaplanır.
- bufferedAmount ile gönderim kuyruğu kontrol edilir.
- Kuyruğa ekleme ve onaylanan ilerleme ayrı gösterilir.

### Otomatik testler

Ortak shared klasörünün mevcut olduğu proje kökünde:

```bash
node --test sender/sender.test.cjs sender/transfer.test.cjs sender/session.test.cjs
```

| Test grubu | Sonuç |
|---|---|
| Sender ve helper | 11/11 |
| Shared uyumluluğu | 15/15 |
| Session | 18/18 |
| Toplam | 44/44 |

### Entegrasyon durumu

- Sender oturum kodu ve örnek ekran hazırlandı.
- Ortak CHUNK ve SHA-256 fonksiyonları kullanılıyor.
- Session testlerinde WebRTC, signaling ve receiver
  davranışları simüle edildi.
- Yeni örnek ekranın gerçek ortak sistemde testi bekleniyor.
- Gerçek receiver ile ACK ve COMPLETE uyumluluğu
  doğrulanmalıdır.
- İki fiziksel bilgisayar arasında aktarım testi bekleniyor.
- Kesintiden devam (RESUME) henüz tamamlanmadı.
- Son hash doğrulama süresinin ayrı ölçümü bekleniyor.


## RESUME ve Receiver Entegrasyonu (07.12.2026)

Bu bölüm sender modülünün en güncel durumunu göstermektedir.
Yukarıdaki önceki geliştirme aşamaları tarihsel kayıt niteliğindedir.

### Tamamlanan Geliştirmeler

- DataChannel açıldıktan sonra RESUME_STATE mesajı beklenir.
- Yeni dosya aktarımında nextIndex = 0 kullanılır.
- Kesintiden sonra ilk eksik parçadan itibaren gönderim yapılır.
- Alıcıda kayıtlı parçalar yeniden gönderilmez.
- Geçersiz, tekrarlanan veya farklı cihazdan gelen
  RESUME_STATE mesajları dikkate alınmaz.
- RESUME_STATE alınamazsa 2 saniye sonra
  RESUME_REQUEST gönderilir.
- 10 saniye içinde devam bilgisi alınamazsa
  aktarım PAUSED durumuna geçer.
- Bağlantı kesilirse dosya yeniden teklif edilerek
  aktarım kaldığı yerden sürdürülebilir.
- Son kalıcı ACK ve SHA-256 doğrulaması olmadan
  aktarım başarılı sayılmaz.
- Tüm parçalar alıcıda kayıtlıysa yalnızca FILE_END
  gönderilir ve son doğrulama beklenir.

### Yeni UI Olayları

| Olay | Açıklama |
|---|---|
| WAITING_RESUME | Alıcıdan devam bilgisi bekleniyor |
| RESUME_STATE | İlk eksik parça ve kalan veri bilgisi alındı |

RESUME_STATE olayının alanları:

- nextIndex
- totalChunks
- percentage
- remainingBytes

ACK_RECEIVED ve QUEUED olayları devam edilen
aktarımın başlangıç ilerlemesini de gösterir.

### Güncellenen Performans Ölçümü

- Süre ilk yeni CHUNK gönderilirken başlatılır.
- Son kalıcı ACK alındığında ölçüm durdurulur.
- Devam edilen aktarımda yalnızca yeniden gönderilmesi
  gereken veri miktarı hız hesabına dahil edilir.
- Tüm parçalar kayıtlıysa süre ve hız sıfır olarak raporlanır.
- COMPLETE mesajında dosya boyutu ve SHA-256 doğrulanır.

Ortalama hız (Mbps):

(gönderilen yeni bayt sayısı x 8) /
(aktarım süresi x 1.000.000)

COMPLETE olayına eklenen alanlar:

- sentBytes: Bu aktarımda gönderilen dosya verisi.
- resumeIndex: Gönderimin başladığı parça indeksi.

### Güncel Otomatik Test Sonuçları

| Test grubu | Sonuç |
|---|---|
| Sender ve helper | 11/11 |
| Transfer ve ortak protokol | 15/15 |
| Sender session ve RESUME | 28/28 |
| Receiver core ve session | 21/21 |
| Toplam | 75/75 |

Başarısız test: 0

Sender test komutu:

```bash
node --test sender/sender.test.cjs sender/transfer.test.cjs sender/session.test.cjs
```

Receiver entegrasyon test komutu:

```bash
node --test receiver/test/receiver.test.cjs receiver/test/session.test.cjs
```

Testler origin/test/okul branch'inin b26af57
sürümünden oluşturulan ayrı bir yerel çalışma
klasöründe güncel sender dosyalarıyla gerçekleştirildi.

### Doğrulanan Senaryolar

- Normal dosya aktarımı.
- İlk eksik parçadan itibaren gönderim.
- Geçersiz RESUME_STATE kontrolü.
- Tekrarlanan RESUME_STATE kontrolü.
- Kesinti sırasında aktarımın duraklatılması.
- Devam edilen aktarımda doğru hız hesabı.
- Son ACK ve SHA-256 doğrulaması.
- Receiver ile 100 parçalık dosya aktarımı.
- Receiver ile %70 kesinti, yeniden teklif ve COMPLETE.
- Mevcut sender ve receiver işlevlerinin korunması.

### Kalan Testler

- RESUME_REQUEST zamanlayıcısı ve yanıt alınamaması testi.
- Güncel RESUME mekanizmasının gerçek WebRTC ile testi.
- Gerçek helper ve signaling ile uçtan uca aktarım.
- İki fiziksel bilgisayar arasında LAN testi.
- UI üzerinde devam ve ilerleme durumlarının doğrulanması.
- Wireshark ve PCAP analizi.

75 otomatik testin tamamı başarılıdır. Ancak bu
sonuçlar gerçek fiziksel ağ testinin yerine geçmez.
