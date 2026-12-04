# LocalDrop — Yapay zekâlar için ortak proje bağlamı

> Bu dosya, farklı yapay zekâlarla çalışan altı ekip üyesinin aynı proje bağlamını kullanması için hazırlanmıştır. Yeni bir proje önerisi değildir. Proje gereksinimlerini, konuşmada kararlaştırılan çalışma düzenini ve önerileri birlikte aktarır. Dosyanın varlığı hiçbir özelliğin kodlandığı veya test edildiği anlamına gelmez.

## 1. Bu dosyayı alan yapay zekâ nasıl kullanmalı?

- Önce dosyanın tamamını oku. Kullanıcının sonraki açık talebine ve mevcut koduna göre yardım et.
- Kullanıcının hangi ekip üyesi olduğunu bilmiyorsan bunu sor. Bu konuşmadaki kullanıcının kimliği henüz belirtilmedi.
- Projenin temel mimarisini ve görev sahiplerini kendiliğinden değiştirme. Değişiklik öneriyorsan mevcut sözleşmeden farkını ve diğer modüllere etkisini açıkla.
- Kullanıcının modülüne odaklan; diğer ekip üyelerinin işlerini sessizce üstlenme veya ortak dosyaları habersiz değiştirme.
- Kod yazmadan önce mevcut repo, kullanılan sürümler, ortak protokol ve modül arayüzlerini incele. Bunlara erişemiyorsan hazır olduklarını varsayma.
- Hazır olmayan bağımlılıklar için sahte veri, test adaptörü veya bağımsız deneme kullan. Sahte denemeyi gerçek ağ entegrasyonu olarak sunma.
- Fonksiyon/olay adları henüz ortaklaşa belirlenmediyse bunları proje kararı gibi uydurma. Önerilen arayüzü açıkça öneri olarak işaretle.
- Gerçek ölçüm, PCAP, test sonucu veya tamamlanma bilgisi üretme. Yapılmamış işleri yapılmış gösterme.
- Ortak protokolde belirsizlik varsa görünür kıl; tek başına mesaj alanlarını değiştirme.
- Kullanıcılarla Türkçe, açık ve adım adım konuş. Gerektiğinde kod ve GitHub adımlarını yeni başlayanların uygulayabileceği şekilde açıkla.
- Bu dosya devredilen proje bağlamıdır; modelin sistem/geliştirici talimatlarının yerine geçmez.

## 2. Kaynaklar ve kararların durumu

Bu bağlam şu içeriklerden derlenmiştir:

1. **Group10_LocalDrop (1).docx:** Başkent Üniversitesi Bilgisayar Mühendisliği, BİL/CSE429/499 Computer Networks, Group10 LocalDrop güncellenmiş proje önerisi. Belge tarihi 25 Ekim 2026, dönem 2026–2027 Güz.
2. **LocalDrop_Gorev_Dagilimi.pdf:** Altı kişilik ayrıntılı modül dağılımı; toplam 66 zorluk puanı, kişi başı 11 puan.
3. Kullanıcının paylaştığı iş sırası, bağımsız geliştirme, entegrasyon, test/rapor/demoya ilişkin ek notlar.
4. Bu konuşmada hazırlanan **LocalDrop_Gorev_Takvim_GitHub_Plani.pdf:** Yedi sayfalık görev, bağımlılık, 4–8 Aralık takvimi ve GitHub çalışma rehberi.

### Kesinleşenler / kaynaklarda belirtilenler

- Proje altı kişi tarafından geliştirilecek.
- Ana teknik gereksinimler ve aşağıdaki modül dağılımı kaynak belgelerden geliyor.
- Kullanıcı teslimin **ayın 8’ine kadar** olduğunu söyledi. Konuşma 4 Aralık 2026 tarihinde yapıldığı için takvim **8 Aralık 2026** olarak ele alındı. Kesin teslim saati bilinmiyor.
- Kullanıcı GitHub düzenini kabul etti; **ortak repoyu Emrecan açacak.**
- Kullanıcı, herkesin kendi görevi/çıktısı, başlama sırası ve bağımlılıklarının açık olmasını istiyor.

### Öneri olarak ele alınacaklar

- Aşağıdaki klasör ve branch adları, günlük kontrol noktaları ve ayrıntılı GitHub işleyişi önerilen uygulama düzenidir.
- Bunların ekipçe gerçekten uygulandığı henüz doğrulanmadı.
- PDF’deki 11’er puan eşit süre veya eşit iş yükü garantisi değildir. Entegrasyon ve ortak kütüphane işleri ayrıca izlenmelidir.

### Henüz bilinmeyenler

- Kodlamaya başlanıp başlanmadığı, hazır modüller, çalışan prototip veya test sonuçları.
- Repo URL’si, reponun oluşturulup oluşturulmadığı, mevcut klasörler ve branch’ler.
- Gerçek cihazlar, LAN adresleri, tarayıcı/Node.js sürümleri, sertifikalar ve cihaz yapılandırmaları.
- Ortak fonksiyon/olay adları ve aşağıda işaretlenen protokol açıklıklarının çözümü.
- Ders değerlendirme çalışma kitabı kaynak DOCX’te anılıyor; bu konuşmada incelenmedi. İçeriği hakkında ek kural uydurulmamalı.

## 3. Projenin amacı ve sınırları

**LocalDrop**, aynı yerel ağdaki kullanıcıların dosya ve fotoğrafları alıcı onayıyla doğrudan paylaşmasını sağlayacak bir sistemdir.

Ana kapsam:

- UDP broadcast ile cihaz keşfi.
- Web arayüzü ve her masaüstünde küçük bir Node.js yardımcı servisi.
- Ayrı bir bilgisayarda WSS sinyalleşme servisi.
- WebRTC DataChannel üzerinden doğrudan cihazlar arası dosya aktarımı.
- 32 KiB parçalama, kalıcı alım kaydı ve kesintiden sonra devam.
- SHA-256 bütünlük doğrulaması; WebRTC DTLS şifrelemesi.
- HTTP referansıyla performans karşılaştırması.
- 2,4/5 GHz ağ koşulları; Linux tc/netem ile kayıp, gecikme ve jitter deneyleri.
- Wireshark/PCAP, uygulama kayıtları, getStats, ham CSV ve grafiklerle kanıt.

Sınırlar:

- Ana P2P modunda dosya baytları sinyalleşme sunucusundan geçmez; sunucu dosya saklamaz.
- HTTP modu yalnızca karşılaştırma içindir; bu modda sunucuda geçici dosya olabilir.
- Cihaz listesi merkezi sunucudan alınmaz; her yardımcı servis kendi UDP keşif listesini üretir.
- Socket.IO, Firebase ve benzeri hizmetler temel iletişimin yerine kullanılmayacak.
- Zorunlu kabul testleri bilgisayarlar arasında yapılacak. Windows/macOS masaüstü; Linux ağ koşulu deneylerinde de kullanılır.
- Mobil HTTPS/QR katılım ek uyumluluk hedefidir. Yardımcı servissiz mobil tarayıcıda otomatik UDP keşfi vaat edilmez.
- Mobil arka plan, ekran kilidi ve yerel mobil uygulama zorunlu kapsamda değildir.
- TURN ana demo kapsamında yapılandırılmaz. Doğrudan bağlantı kurulamazsa başarısızlık açıkça raporlanır.
- Dosya sınırı 100 MiB = 104857600 bayt. İlk sürümde boş dosya reddedilir.

## 4. Teknolojiler ve ağ mimarisi

| Bileşen | Teknoloji / sorumluluk |
|---|---|
| Tarayıcı | HTML/CSS/JavaScript; dosya seçimi, onay, ilerleme, WebRTC ve IndexedDB |
| Yerel yardımcı | Node.js dgram ile keşif; localhost sunucusu; yerel WebSocket köprüsü; WSS mesajlarını iletme |
| Sinyalleşme S | Node.js + WebSocket/WSS; kimliğe göre kayıt ve kontrol mesajı yönlendirme |
| Veri yolu | Güvenilir ve sıralı RTCDataChannel; SCTP/DTLS; CHUNK, ACK ve devam mesajları |
| Referans aktarım | Node.js HTTP; POST yükleme, geçici kayıt ve GET indirme |
| Ölçüm | Wireshark/tshark, Linux tc/netem + IFB, getStats ve CSV |

### Üç bilgisayarlı deney düzeni

- **A:** Gönderici.
- **B:** Alıcı; kontrollü ağ deneylerinde Linux.
- **S:** Gönderici ve alıcıdan ayrı sinyalleşme/referans bilgisayarı; demo boyunca açık.
- HTTP yolu: `A -> S -> B`.
- P2P dosya yolu: `A -> B`.
- Kontrol yolu: `A tarayıcı -> A yardımcı -> S -> B yardımcı -> B tarayıcı`.

### Adresler ve portlar

| Bağlantı | Adres / sınır |
|---|---|
| Masaüstü arayüzü | `http://127.0.0.1:8787/`; yalnızca yerel bilgisayar |
| Yerel köprü | `ws://127.0.0.1:8787/bridge`; yalnızca loopback |
| Sinyalleşme | `wss://S_IP:8443/signal`; LAN erişimi |
| UDP keşfi | Seçilen IPv4 arayüzünün broadcast adresi; UDP `45890` |
| HTTP referansı | `http://S_IP:8080/`; ayrı süreç |
| WebRTC | ICE ile seçilen dinamik A–B uçları |
| Mobil ek mod | `https://S_IP:8443/` ve `/signal`; localhost köprüsü ve UDP keşfi kullanılmaz |

DOCX’teki `192.168.1.10` yalnızca örnek S adresidir. Gerçek IP henüz bilinmiyor; yapılandırmaya yazılmalı ve sunucu sertifikasının IP SAN alanıyla eşleşmelidir.

## 5. Keşif, kimlik ve güvenlik kuralları

### UDP keşfi

- Seçilen IPv4 arayüzünde 2 saniyede bir HELLO.
- 6 saniye duyulmayan eş listeden çıkarılır; aralıklar yapılandırılabilir.
- HELLO/GOODBYE: `app="LocalDrop"`, `displayName`, `signallingId`.
- `signallingId`, kayıtla onaylanmış `deviceId` değeridir.
- Eş IP’si HELLO içindeki keyfî bir alandan değil UDP kaynak adresinden alınır.
- Keşif kabul hedefi: yeni eş en geç 4 saniye, ayrılma en geç 8 saniye; en az 3 eşle deneme.

### S kaydı ve yönlendirme

- Kalıcı UUID v4 `deviceId`; cihaz yapılandırmasında ayrı `deviceToken`.
- S, önceden tanımlanmış deviceId–token eşleşmesini doğrular.
- Kayıt: `deviceId -> {socket, sessionId, lastSeen}`; yalnızca yönlendirme içindir.
- REGISTERED sonrasında doğrulanmış bağlantı kimliği ile sonraki mesajların deviceId’si karşılaştırılır.
- Hedef yoksa PEER_OFFLINE; kimlik uyuşmazsa UNAUTHORIZED.
- Yeniden bağlanan doğrulanmış cihazın eski oturumu kapatılır.
- 10 saniyelik ping/pong; 30 saniye yanıt yoksa oturum temizliği.
- Kapanışta yalnızca ilgili socket’e ait kayıt silinir.

### Köprü ve sertifikalar

- `/bridge` için Origin ve kısa ömürlü tabToken kontrol edilir.
- WSS için yerel CA ve S sertifikası; gerçek IP/DNS için doğru SAN.
- Yardımcıdaki WSS istemcisi `ca` ile rootCA.pem kullanır; sertifika/adres doğrulaması açık kalır.
- `rejectUnauthorized=false` veya sertifika hatasını yok sayma kullanılmaz.
- CA özel anahtarı ve S özel anahtarı istemcilere dağıtılmaz.
- Tokenlar UDP duyurusuna, loglara veya repoya yazılmaz.
- rootCA.pem özel anahtar değildir; istemcilere güven kökü olarak verilebilir.
- Mobil ek testte kök sertifikaya cihazda güven verilmesi gerekebilir; sertifika uyarısız HTTPS açılışı doğrulanır.

## 6. LocalDrop v1 ortak protokol özeti

Bu bölüm mevcut DOCX’in teknik sözleşmesini özetler. Ortak değişiklik yapılırsa protokol belgesi ve tüm ilgili modüller birlikte güncellenmelidir.

### Ortak JSON zarfı

Kontrol mesajları UTF-8 JSON nesnesidir. Ortak alanlar zorunludur:

| Alan | Tip / kural |
|---|---|
| `v` | integer; yalnızca `1` |
| `type` | Tanımlı mesaj adı; bilinmeyen tür reddedilir |
| `messageId` | Kanonik 36 karakterli UUID metni |
| `deviceId` | Gönderen UUID; sunucu yanıtında S kimliği |
| `transferId` | Dosya işlemlerinde UUID; kayıt/keşif/yerel liste işlerinde null |
| `payload` | Mesaja özgü nesne |

Tam sayılar JSON number olarak taşınır. UDP kontrol sınırı 1 KiB; diğer kontrol mesajları 16 KiB; SDP için 128 KiB.

### Mesajlar

| Mesaj / kanal | Payload özeti |
|---|---|
| REGISTER / yardımcı -> S | `displayName` string 1–64, `deviceToken` string 64 hex |
| REGISTERED / S -> yardımcı | `registeredDeviceId`, `sessionId` UUID; `heartbeatMs=10000` |
| HELLO, GOODBYE / UDP | `app="LocalDrop"`, `displayName`, `signallingId=deviceId` |
| LOCAL_HELLO / köprü | `tabToken` string |
| LOCAL_READY / köprü | `ownDeviceId` UUID |
| PEER_LIST / köprü | `peers`: deviceId, displayName, ip, lastSeenMs (epoch ms) |
| FILE_OFFER / WSS kontrol yolu | `toDeviceId`, `fileName`, `size`, `mime`, `chunkSize`, `totalChunks`, `sha256` |
| ACCEPT / WSS kontrol yolu | Boş nesne olarak tanımlı; yönlendirme açıklığı için aşağıdaki notu oku |
| REJECT / WSS kontrol yolu | İsteğe bağlı `reason`; yönlendirme açıklığı için aşağıdaki notu oku |
| SDP_OFFER, SDP_ANSWER / WSS | `toDeviceId` UUID, `sdp` string |
| ICE / WSS | `toDeviceId`; candidate RTCIceCandidateInit nesnesi veya null |
| ACK, RESUME_STATE / DataChannel | `nextIndex`: ilk eksik kalıcı parça, 0–totalChunks |
| RESUME_REQUEST / DataChannel | `size`, `sha256` |
| FILE_END / DataChannel | Boş nesne |
| COMPLETE / DataChannel | Doğrulanan `size`, `sha256` |
| CANCEL, ERROR / etkin kontrol kanalı | `code`, `reason` string en çok 256 karakter; dosya öncesinde transferId null olabilir |

FILE_OFFER kısıtları:

- `fileName`: 1–255 karakter, yalnızca dosya adı; yol/yol ayırıcı içermez.
- `size`: integer, 1–104857600.
- `mime`: string.
- `chunkSize`: 32768.
- `totalChunks`: ceil(size / 32768).
- `sha256`: 64 küçük hex karakter.

### CHUNK ikili çerçevesi

36 bayt başlık ve ardından en fazla 32768 bayt veri:

| Alan | Bayt | Başlangıç ofseti |
|---|---:|---:|
| version | 1 | 0 |
| type; CHUNK=1 | 1 | 1 |
| flags; v1’de 0 | 2 | 2 |
| transferId; UUID’nin 16 bayt biçimi | 16 | 4 |
| chunkIndex | 4 | 20 |
| offset | 8 | 24 |
| payloadLength | 4 | 32 |

- Sayılar unsigned big-endian.
- Parça numarası 0’dan başlar; `offset = chunkIndex * chunkSize`.
- Son parça daha kısa olabilir.
- payloadLength gerçek veri uzunluğuyla, chunkIndex toplam parçayla, offset beklenen konumla kontrol edilir.
- Yinelenen parça `(transferId, chunkIndex)` ile ayıklanır. Hatalı uzunluk/sıra reddedilir.

### ACK, bitiş ve devam

- ACK ancak IndexedDB işlemiyle kalıcı kayıt tamamlandıktan sonra üretilir.
- ACK her 32 kalıcı parçada veya 500 ms’de bir; son parçada hemen.
- bufferedAmount ile gönderici kuyruğu sınırlandırılır.
- Kopmada PAUSED; yeni bağlantıda alıcı ilk eksik kalıcı parçayı RESUME_STATE ile bildirir.
- Gönderici yeniden seçilen dosyayı size ve SHA-256 ile doğrular, nextIndex’ten devam eder.
- Sayfa yeniden açılsa da devam hedeflenir; gerekirse aynı dosya yeniden seçilir.
- Son alımda tüm dosyanın SHA-256 değeri karşılaştırılır.
- Yalnızca hash eşleşmesi ve COMPLETE sonrasında başarı gösterilir; kullanıcıya kaydetme seçeneği sunulur.

Temel hata kodları: UNSUPPORTED_VERSION, PEER_OFFLINE, UNAUTHORIZED, INVALID_FRAME, RESUME_MISMATCH, STORAGE_QUOTA, HASH_MISMATCH. Diğer hata kodları ortak protokolde netleştirilir.

### Kodlamadan önce ekipçe çözülmesi gereken açıklıklar

Kaynak belge bazı mesajlarda ayrıntı bırakıyor. Bunlar çözülmüş karar değildir:

1. S yönlendirmeyi `payload.toDeviceId` üzerinden anlatıyor; ACCEPT boş payload, REJECT yalnızca reason olarak tanımlı. ACCEPT/REJECT ve gerekli diğer kontrol yanıtlarının hedefi, transfer kaydıyla mı yoksa ortak kararla eklenecek alanla mı bulunacak? Ekip tek yöntem belirlemeli.
2. Sayfa yeniden açılınca transferId, dosya meta verisi ve kalıcı parçaların nasıl eşleneceği; yeniden bağlantı teklif/onay akışı netleştirilmeli.
3. RESUME_REQUEST/STATE sırası, kabul durumu, zaman aşımı ve iptal temizliği için ortak durum geçişleri yazılmalı.
4. Köprü tabToken’ının üretilmesi/iletilmesi ve izin verilen Origin değerleri somutlaştırılmalı.
5. Ortak hash modülünün parça parça hesaplama yöntemi, tarayıcı/Node.js uyumu ve veri arayüzü belirlenmeli. Parça hash’lerini birleştirmek otomatik olarak tüm dosyanın SHA-256’sı değildir.
6. HTTP son kalıcı alım onayının göndericiye dönmesi ve ortak ölçüm kayıtlarının arayüzü netleşmeli.

## 7. Altı kişinin görevleri ve somut çıktıları

### Emrecan Yarkın

PDF’de: sinyalleşme 6 + sertifika 3 + olumsuz testler 2 = 11 puan.

- **Ana işi:** Sistem/sinyalleşme, sertifikalar, GitHub ilk kurulumu, entegrasyon koordinasyonu.
- **İlk teslim:** Repo iskeleti, örnek config, minimum REGISTER ve yönlendirme, WSS/CA kurulumu.
- **Tam çıktı:** Token/kimlik doğrulama, hedef yönlendirme, PEER_OFFLINE/UNAUTHORIZED, heartbeat, oturum yenileme/temizlik ve kurulum yönergesi.
- **Test/rapor:** Yetkisiz cihaz, alıcının ayrılması, iptal; WSS/REGISTER/yönlendirme paket açıklaması.
- **Bağımlılık:** Bağımsız başlar; ortak doğrulayıcıyı Ela’dan alır. Zeynep’e adres, CA ve test kimliği/yapılandırması verir.
- **Entegrasyon:** Ortak prototipi koordine eder; herkes kendi modül hatasını düzeltir. Emrecan bütün modülleri tek başına yazmaz.

### Zeynep Uz

PDF’de: UDP 4 + yardımcı 4 + mobil 3 = 11 puan.

- **Ana işi:** UDP keşfi ve yerel yardımcı servis; sonra mobil HTTPS bağlantı desteği.
- **İlk teslim:** Bağımsız HELLO/GOODBYE, arayüz seçimi, zaman aşımı ve eş listesi; localhost/köprü iskeleti.
- **Tam çıktı:** /bridge, Origin/tabToken kontrolü, WSS köprüsü, LOCAL_READY ve PEER_LIST; son aşamada mobil HTTPS/QR katılımı.
- **Test/rapor:** Keşif katılma/ayrılma, en az 3 eş, UDP paket açıklaması ve mobil denemeler.
- **Bağımlılık:** UDP/localhost için kimseyi beklemez; gerçek S için Emrecan’ın WSS/CA/kayıt bilgileri gerekir.
- **Sağladığı:** Ela’ya cihaz olayları; Yaren’e sinyalleşme taşıma yolu. Mobil arayüzde Ela ve sertifikada Emrecan’la çalışır.

### Yaren Deniz Gündoğan

PDF’de: WebRTC 4 + gönderici 4 + doğrudan bağlantı kanıtı 3 = 11 puan.

- **Ana işi:** SDP/ICE, DataChannel, gönderici ve doğrudan bağlantı kanıtı.
- **İlk teslim:** Deneme uçları arasında sahte/elle sinyalleşmeyle kanal ve örnek veri gönderimi.
- **Tam çıktı:** 32 KiB parçalama, bufferedAmount kuyruk kontrolü, nextIndex’ten devam ve aktarım kayıtları.
- **Test/rapor:** getStats ile aktif ICE çifti; PCAP uçlarıyla eşleştirme ve A–B doğrudan aktarım kanıtı.
- **Bağımlılık:** Gerçek sinyalleşme Emrecan/Zeynep; CHUNK/hash Ela; ACK/devam Selinay.
- **Sınır:** Sahte iki sekmeli başarı fiziksel LAN testinin yerine geçmez.

### Selinay Arslan

PDF’de: alıcı 5 + devam 4 + olumsuz testler 2 = 11 puan.

- **Ana işi:** IndexedDB alıcı, kalıcı ACK, yinelenen parça kontrolü, devam.
- **İlk teslim:** Sahte parça kaydetme/okuma; kalıcı ilk eksik parça ve ACK durumu hesabı.
- **Tam çıktı:** ACK politikası, çerçeve kontrolü, PAUSED/RESUME_REQUEST/STATE, RESUME_MISMATCH, sayfa yeniden açılınca devam; hash sonucu ve COMPLETE akışı.
- **Test/rapor:** %30 ve %70 kesinti, bağlantı/sayfa yeniden açma, bozuk parça, yanlış dosyayla devam ve kota aşımı.
- **Bağımlılık:** Depolamaya hemen başlar; Ela’nın decode/doğrulama/hash araçları, Yaren’in gönderici ve yeniden gönderimiyle birleşir.

### Ela Dolunay

PDF’de: arayüz 4 + protokol 4 + SHA-256 3 = 11 puan.

- **Ana işi:** Ortak protokol doğrulama kütüphanesi, hash modülü ve web arayüzü.
- **İlk öncelik:** JSON tip/sınır kontrolü, hata kodları, 36 bayt CHUNK encode/decode ve örnek testler. Tam arayüz bitmeden bu parça paylaşılır.
- **Tam çıktı:** Node.js/tarayıcı kullanımına uygun ortak araçlar; 100 MiB hedefi için parça parça hash; cihaz/dosya seçimi, kabul-ret, ilerleme, PAUSED ve hata ekranları.
- **Test/rapor:** Protokol/hash doğrulama, kabul-ret ve arayüz davranışı. Ret halinde veri gitmediğini Yaren’le kontrol eder.
- **Bağımlılık:** Ortak sözleşme sonrası hemen başlar; arayüzde Zeynep’in cihaz olaylarını ve Yaren/Selinay’ın aktarım olaylarını kullanır.
- **Sınır:** Protokolü Ela kodlar; kararları tek başına değiştirmez. Hash aracını Ela yazar, kendi akışlarına Yaren ve Selinay bağlar.

### Çelik Fındıkçıoğlu

PDF’de: HTTP 3 + netem/IFB 4 + ölçüm 4 = 11 puan.

- **Ana işi:** HTTP referansı, ağ koşulları, ölçüm otomasyonu ve karşılaştırma bölümü.
- **İlk teslim:** POST/GET referansı, Linux/netem/IFB ortamı, ortak CSV alanları ve ölçüm sözleşmesi.
- **Tam çıktı:** Geçici sunucu kaydı, son alım onayı, doğru veri yolunda filtre/sayaçlar; monotonic zamanlama, CSV, ortalama/standart sapma ve grafikler.
- **Test/rapor:** 2,4/5 GHz koşuları, kayıp/gecikme/jitter; HTTP/P2P PCAP karşılaştırması ve ölçüm raporu.
- **Bağımlılık:** Altyapıya hemen başlar. Tam deney için çalışan HTTP/P2P, Yaren’den aktif ICE uçları, Selinay’dan kalıcı alım onayı gerekir.
- **Sınır:** Tüm raporun tek yazarı değildir; herkes kendi modül bölümünü yazar.

## 8. Başlama sırası ve bağımlılıklar

İlk gün herkes başlayabilir. Önce birkaç saatlik ortak sözleşme gerekir; günlerce bütün ekibin Ela’yı veya Emrecan’ı beklemesi amaçlanmıyor.

| Kişi | Beklemeden başlayacağı iş | Gerçek entegrasyon için beklediği |
|---|---|---|
| Emrecan | Repo, S, sertifika | Ela’nın ortak doğrulayıcısı |
| Zeynep | UDP ve localhost | Emrecan’ın WSS/CA/kayıt bilgileri |
| Yaren | Sahte sinyalleşmeyle WebRTC ve gönderici | Kontrol köprüsü + protokol + alıcı |
| Selinay | IndexedDB ve sahte parçalar | Protokol + gerçek gönderici + yeniden kanal |
| Ela | Protokol, basit test ekranı, hash | Gerçek UI için cihaz/aktarım olayları |
| Çelik | HTTP, netem, ölçüm şablonu | Kararlı P2P ve ortak ölçüm olayları |

### Birleştirme kapıları

1. **Emrecan + Zeynep:** İstemciler S’ye kaydolur, UDP’den keşif yapılır; merkezi cihaz listesi kullanılmaz.
2. **Ela + Zeynep + Emrecan:** FILE_OFFER ve ACCEPT/REJECT tarayıcılar arasında taşınır.
3. **Yaren + kontrol yolu:** İki fiziksel bilgisayarda SDP/ICE ve DataChannel.
4. **Yaren + Selinay + Ela’nın protokolü:** Küçük dosya, kalıcı kayıt ve ACK.
5. **Ela + Yaren + Selinay:** Tüm dosya hash’i, COMPLETE ve doğru başarı durumu.
6. **Selinay + Yaren + bağlantı katmanı:** Kesinti ve sayfa yeniden açma sonrası devam.
7. **Çelik + ilgili modül sahipleri:** Karşılaştırılabilir HTTP/P2P ve ağ deneyleri.
8. **Zeynep + Ela + gerektiğinde Emrecan:** Mobil ek mod.

**Devam tek kişilik iş değildir:** Selinay kalıcı durumu belirler; Yaren doğru parçadan gönderir; bağlantı katmanı yeni kanal kurar; Ela durumu gösterir.

## 9. 4–8 Aralık önerilen çalışma takvimi

Mevcut kodun durumu bilinmediğinden bu bir hedeftir; bitmiş iş veya garanti değildir. Kesin teslim saati kullanıcıdan öğrenilmelidir.

| Tarih | Kontrol noktası |
|---|---|
| 4 Aralık | Emrecan repo/minimum S/sertifika; ortak sözleşme; Ela protokol ilk sürümü; herkes paralel modül başlangıcı |
| 5 Aralık | UDP + yardımcı + S; teklif/onay/ret; gerçek WebRTC bağlantısı ve ilk entegrasyon denemesi |
| 6 Aralık | En geç küçük dosyanın kalıcı kaydı + ACK + SHA-256; 100 MiB denemesi, ilk HTTP/P2P ölçümü ve devam entegrasyonu |
| 7 Aralık | %30/%70 kesinti, sayfa yeniden açma, hata testleri; 2,4/5 GHz/netem; PCAP/CSV; rapor ve demo hazırlığı |
| 8 Aralık | Teslim saatinden önce temiz kurulum, son kontrol, demo provası ve teslim paketi |

- Çelik ölçüm için 7 Aralık’ı beklemez; ortamı ilk gün kurar, çalışan ilk sürümde ölçüme başlar.
- İlk 2–3 günü yalnızca hazırlığa ayırma önerisi bu dar takvime uygun görülmedi; hazırlık ilk gün birkaç saate sıkıştırıldı.
- Sorun birkaç saattir ilerlemeyi engelliyorsa ekip kanalına hata ve ihtiyaç yazılır; bir gün sessiz beklenmez.
- Mobil ek kapsam, zorunlu masaüstü işlerini geriye atmamalı.
- Deney kapsamı ağırdır; takvim riski açıkça izlenmeli. Zorunlu testleri sessizce silme veya yapılmış gösterme.

## 10. GitHub ortak çalışma düzeni

### Kullanıcının tercihi ve gerekçe

Kullanıcı önce ZIP/WhatsApp/Drive ile paylaşmayı düşündü. Teknik olarak mümkün olduğu, ancak sürüm birleştirme ve kişisel katkı takibi sorunu olduğu anlatıldı. DOCX’te kişisel Git commit geçmişi beklentisi var. Kullanıcı daha sonra ortak GitHub düzenine geçti ve Emrecan’ın repoyu açmasını istedi.

### Emrecan’ın ilk kurulumu

1. Tek ortak LocalDrop reposu açar; diğer beş kişiyi collaborator olarak ekler.
2. Görünürlüğü ders beklentisine göre belirler; public olacağı varsayılmaz.
3. README, .gitignore, örnek config, klasör yapısı ve başlangıç çalışma komutlarını main’e koyar.
4. Ortak Node.js sürümü, bağımlılıklar ve lock dosyası düzenini netleştirir.
5. Protokol ve modül arayüzlerini docs/ altında tutar.
6. PR ve en az bir arkadaş incelemesi ekip kuralı olur; uygunsa main koruması ayarlanır.

### Önerilen branch ve klasörler

| Kişi | Başlangıç branch’i | Klasör |
|---|---|---|
| Emrecan | `emrecan/signaling` | `signaling/` |
| Zeynep | `zeynep/discovery-helper` | `helper/` |
| Yaren | `yaren/sender` | `sender/` |
| Selinay | `selinay/receiver` | `receiver/` |
| Ela | `ela/protocol-ui` | `shared/`, `ui/` |
| Çelik | `celik/http-tests` | `http-reference/`, `experiments/` |

Ek alanlar: `docs/`, gizli bilgi içermeyen `config/`, ortak mesaj örnekleri için `tests/fixtures/`.

Mevcut repo başka yapıdaysa incelemeden bu klasörleri dayatma. Branch tüm reponun sürümüdür; kullanıcı yine esas olarak kendi sorumlu klasörlerini değiştirir.

### Herkesin günlük döngüsü

1. Daveti kabul et, repoyu kendi bilgisayarına clone et; Git yazar adı/e-postası kendine ait olsun.
2. Güncel main’den kendi branch’ini oluştur; ilk paylaşımda publish et.
3. Modülünde küçük çalışan parça geliştir; ilgili dosyaları kendi hesabınla commit et.
4. Push ile GitHub’a gönder. Commit yerel kayıt, push uzak repoya gönderimdir.
5. Base `main`, kaynak kendi branch’in olacak şekilde PR aç.
6. PR’da ne değiştiğini, nasıl denendiğini ve diğer modüllere etkisini yaz.
7. Bir arkadaş incelesin; düzeltmeleri aynı branch’e ekle. Emrecan merge’i koordine eder; katkı geçmişini korumak için normal merge önerildi.
8. Diğerleri main’i güncelleyip kendi branch’lerine birleştirerek yeni ortak kodu alır.

GitHub Desktop ile terminal kullanmadan yapılabilir:

- File -> Clone repository.
- Güncel main’den Current Branch -> New Branch; ilk paylaşım Publish branch.
- Değişiklikleri seç -> Commit to [branch] -> Push origin.
- PR oluştur; base main olduğuna bak.
- Güncel ortak kod için önce yerel işini commit et; main’e geç -> Fetch origin / varsa Pull origin -> kendi branch’ine dön -> Branch -> Merge into current branch ile main’i seç -> test et -> push.

**Fetch/Pull tek başına main değişikliklerini feature branch’ine katmaz.** Hangi branch’i güncellediğini bil. Yeni iş için merge sonrası güncel main’den yeni branch açılabilir; branch’in sürekli aynı kalması zorunlu değildir.

### Çakışma ve ortak dosya kuralları

- Farklı branch’ler aynı satırdaki çakışmayı engellemez.
- `shared/` değişikliklerini Ela, kök yapılandırma/bağımlılık değişikliklerini Emrecan koordine eder.
- Başka birinin alanını değiştirmeden haber ver.
- Çakışmada dosya sahibiyle gerekli iki değişikliği koruyarak çöz; körlemesine bir tarafı seçme, force push yapma.
- main çalışır durumda tutulur; bozuk denemeler kendi branch’inde kalır.
- Küçük PR’lar sık birleştirilir. Son gün altı büyük modülü ilk kez birleştirme.
- node_modules, geçici dosyalar, .env, deviceToken, özel anahtar ve CA özel anahtarı commit edilmez.
- ZIP/Drive kaynak kodun paralel ana sürümü olmaz. Büyük PCAP/ham veriler için paylaşım yeri ayrıca kararlaştırılabilir; repo içinde bağlantı ve açıklama tutulabilir.

GitHub resmî rehberleri:

- [Branch yönetimi](https://docs.github.com/en/desktop/making-changes-in-a-branch/managing-branches-in-github-desktop)
- [Branch güncelleme](https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/syncing-your-branch-in-github-desktop)
- [Pull Request oluşturma](https://docs.github.com/en/desktop/working-with-your-remote-repository-on-github-or-github-enterprise/creating-an-issue-or-pull-request-from-github-desktop)

## 11. Doğrudan bağlantı ve ölçüm kuralları

### Doğrudan bağlantı kanıtı

- SDP/ICE değişimi tek başına P2P kanıtı değildir.
- Kanal açılınca ve her yeniden bağlantıda getStats üzerinden `transport.selectedCandidatePairId` ile aktif başarılı candidate-pair bulunur.
- localCandidateId/remoteCandidateId üzerinden aday türleri, mevcut adres/port, protokol ve bayt sayaçları kaydedilir.
- İki aday relay olmamalı; aynı LAN’da host–host beklenir.
- mDNS adresleri gizliyorsa getStats bilgisi PCAP uçlarıyla ilişkilendirilir.
- S kayıtlarında sinyalleşme dışında dosya boyutuyla büyüyen veri akışı bulunmamalı.
- DTLS şifreli içeriğin Wireshark’ta açık dosya/SCTP olarak görünmesi beklenmez; uygulama kayıtlarıyla eşleştirilir.

### Ağ deneylerinin yerleşimi

- S erişim noktasına Ethernet; A/B aynı 2,4 veya 5 GHz SSID’ye sabit.
- Otomatik bant geçişi kapalı, konum ve ortam bilgileri kayıtlı.
- B Linux ingress trafiği filtre/mirred ile IFB’ye, netem IFB çıkışına uygulanır.
- HTTP: S -> B, S IP ve TCP kaynak portu 8080 filtresi; A -> S yüklemesine yapay kayıp eklenmez.
- P2P: A -> B, seçilen aktif ICE IP/UDP uçlarına göre filtre; UDP keşfi ve S sinyalleşmesi dışarıda.
- ACK dönüş yönüne yapay kayıp eklenmez; raporda belirtilir.
- Gerçek veri yoluna uygulanma tc filtre/qdisc sayaçları ve PCAP ile doğrulanır. Yanlış filtreli veya paket işlemeyen koşul tekrarlanır.
- Netem istenen kayıp oranı, doğal Wi-Fi kaybı dahil gözlenen toplam kayıp ile aynı sayılmaz.

### Deney matrisi

- HTTP/P2P: 1, 10, 100 MiB; 2,4/5 GHz; her koşulda en az 3 tekrar.
- Kayıp: 100 MiB; %0, %1, %3, %5; iki yöntem/iki bant; en az 3 tekrar.
- Gecikme/jitter: 100 MiB; tek yön 50±10 ve 150±20 ms; ayrıca %3 kayıpla birleşik koşul; en az 3 tekrar.
- Kayıp taramasında ek gecikme 0; gecikme taramasında kayıp %0; jitter uniform dağılım.
- Kesinti: 100 MiB aktarımı yaklaşık %30 ve %70’te kesme; bağlantı ve sayfa yeniden açma.
- Olumsuz durumlar: ret, iptal, alıcı ayrılması, yetkisiz cihaz, bozuk parça, yanlış dosyayla devam, kota.

### Zaman ve sonuç yorumu

- Monotonic saat kullanılır.
- Veri süresi: göndericide ilk dosya verisinin gönderiminden alıcının son kalıcı parça onayının aynı göndericide alınmasına kadar.
- HTTP’de POST + geçici kayıt + GET bu süreye dahildir; son alım onayı kontrol yoluyla göndericiye döner.
- P2P’de doğrudan aktarım + son ACK.
- Dosya seçimi ve ön hash dışarıda; bağlantı kurma ve son hash doğrulama ayrıca ölçülür.
- Faydalı hız: `8 * dosya_baytı / süre_saniye / 1_000_000` Mbit/s.
- Ortalama, standart sapma, tamamlanma oranı, başarısız denemeler ve kayıp–hız grafikleri raporlanır.
- Yöntem sırası dönüşümlü/rastgele; aynı cihaz, dosya, tarayıcı ve alıcı kalıcı kayıt biçimi; geçici dosyalar deney öncesinde temizlenir.
- HTTP şifresiz referans, WebRTC DTLS şifreli; yolların ağ geçiş sayısı da farklı. Sonuçları saf TCP–SCTP kıyası olarak sunma veya P2P her zaman daha hızlı varsayma.

## 12. Tamamlandı tanımı, rapor ve demo

Bir görev ancak şu koşullarda tamamlanmış sayılır:

- Kod çalışıyor; ilgili olumlu/olumsuz senaryolar denenmiş.
- README’de kurulum, çalıştırma ve deneme adımları var.
- Başka bir ekip üyesi çalıştırıp denemiş.
- Değişiklikler incelenerek main’e alınmış; kişisel commit geçmişi izlenebilir.
- İlgili kayıt, test sonucu ve kanıtlar ortak teslim yerine konmuş.

Teslim paketi:

- Kaynak kod ve kişisel katkı geçmişi.
- Çalıştırma ve sertifika kurulum yönergesi.
- LocalDrop v1 protokolü ve ortak sözleşmeler.
- Test komutları, PCAP kayıtları ve ham CSV’ler.
- Grafikler, ölçüm karşılaştırması ve rapor.

Herkes raporda kendi modülünü yazar ve canlı demoda kendi modülünü açıklar. Emrecan entegrasyonu koordine eder; Çelik deney/karşılaştırma bölümünü toparlar. Demo akışı: keşif -> teklif/onay -> doğrudan aktarım -> hash -> kesinti/devam -> ölçüm sonucu.

## 13. Yeni sohbette kullanılabilecek kısa başlangıç mesajı

```text
Ekli LocalDrop_Yapay_Zeka_Baglam.md dosyasını tamamen oku ve bu proje için bağlam olarak kullan.
Benim adım: [ekip üyesinin adı].
Benim modülüm: [sorumluluk].
Şu an hazır olanlar: [kod/repo/test durumu].
Repo veya dosyalar: [erişim bilgisi; gizli token/özel anahtar paylaşma].
Şimdi senden istediğim: [somut görev].
Mevcut protokol ve görev paylaşımını koru. Belirsizlikleri belirt; yapılmamış işleri tamamlanmış sayma.
```

---

**Bağlam sürümü:** 1.1 — 4 Aralık 2026. Bu tarih, proje durumunun son doğrulandığı tarih değildir; yalnızca bu konuşmadan derlenen belgenin tarihidir. Sonraki ekip kararları, gerçek repo ve doğrulanmış sonuçlar ayrıca eklenmelidir.


## Sonraki konuşmada doğrulanan güncellemeler

- Kullanıcı Emrecan’ın GitHub hesabında LocalDrop reposunu Public olarak oluşturduğunu, clone ettiğini ve ekip davetlerini gönderdiğini bildirdi. Davetlerin kabulü doğrulanmadı.
- Kullanıcı branch adlarında kişi adları istedi; yukarıdaki tablo güncellendi. Branchlerin açılması henüz doğrulanmadı.
- Bu repo başlangıç dosyaları hazırlanırken uygulama kodu bulunmuyordu.
- Bu bilgisayarda asistana açık izin verilmeden Fetch origin yapılmayacak. Bu, kullanıcıya ait yerel çalışma tercihidir; diğer ekip üyelerine genel bir fetch yasağı koymaz.
