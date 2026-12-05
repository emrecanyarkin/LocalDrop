# Emrecan’ın kod okuma ve sunum notları

Bu notları ezberlemek yerine kodu açıp her adımı göstererek çalış.
Kod AI desteğiyle hazırlandı; kendin çalıştırıp akışını anlamadan kendi testin gibi anlatma.

## Bir dakikalık anlatım

“LocalDrop aynı yerel ağdaki cihazlar arasında doğrudan dosya paylaşımı sağlıyor.
Benim modülüm S sinyalleşme sunucusu. Node.js üzerinde HTTPS ve WebSocket kullanıyorum.
Cihaz önce WSS bağlantısı açıp REGISTER gönderiyor. UUID ve cihaz tokenını doğrulayıp
bağlantıyı kayıt tablosuna ekliyorum. Bir dosya teklifi gelince yalnızca hedefe iletiyorum;
alıcı kabul ettikten sonra SDP ve ICE mesajlarını yönlendiriyorum. Dosyanın kendisi bu
sunucuya gelmiyor; diğer modüller WebRTC DataChannel ile doğrudan aktarıyor.
Ping/pong ile kopan bağlantıları temizliyorum; testlerde yanlış token, sahte kimlik,
oturum yenilenmesi ve sertifika doğrulamasını kontrol ettim.”

**Son cümleyi ancak bu testleri kendi bilgisayarında çalıştırıp gördükten sonra böyle söyle.**
Gerçek LAN/WebRTC/PCAP henüz yapılmadıysa yapılmış gibi ekleme.

## Kodu hangi sırayla oku?

1. `src/index.js`: JSON config ve TLS dosyaları nereden okunuyor? Sunucuya hangi bilgiler geçiliyor?
2. `src/protocol.js` içindeki `envelope`: Her mesajın ortak altı alanı nasıl oluşuyor?
3. `parseControl`: JSON ayrıştırma, sürüm, UUID, byte sınırı ve türe özel alanlar nasıl kontrol ediliyor?
4. `src/server.js` içindeki `https.createServer` ve upgrade: Neden yalnızca `/signal` kabul ediliyor?
5. `register`: Token doğrulaması, sessions Map ve REGISTERED cevabı.
6. `route`: FILE_OFFER kaydı, ACCEPT/REJECT hedefi, SDP/ICE ön koşulları.
7. `removeSession`: Kapanan socket gerçekten kayıtlı güncel socket mi?
8. `sweep`: Ping/pong ve zaman aşımı; transfer kayıtlarının bellek sınırı/TTL’i.
9. `test/signaling.test.js`: Hangi hatanın gerçekten hangi testle kanıtlandığı.

## Hocanın sorabileceği sorular

### Neden sunucu var, doğrudan değil mi?

Dosya yolu doğrudan, bağlantı kurma kontrol yolu sunuculu. WebRTC uçlarının SDP/ICE
bilgilerini birbirine ulaştırmak gerekiyor. S bu mesajları taşır, dosyayı taşımaz.

### Cihazları sunucu mu buluyor?

Hayır. Keşif Zeynep’in UDP broadcast modülünde. S’deki sessions tablosu yalnızca
doğrulanmış bağlantıya mesaj yönlendirmek için. İstemcilere cihaz listesi verilmez.

### WebSocket, WSS ve WebRTC farklı mı?

WebSocket sürekli iki yönlü kontrol bağlantısıdır. WSS, TLS ile korunmuş WebSocket’tir.
WebRTC DataChannel ayrı A–B veri yoludur; DTLS şifrelemesini WebRTC sağlar.
WSS sertifikası, uygulamanın dosya hash’i ve WebRTC DTLS farklı görevler yapar.

### Token neden gerekli, cihaz adını bilmek yetmez mi?

displayName kullanıcıya gösterilen isimdir; kimlik kanıtı değildir. UUID cihazı tanımlar,
gizli token cihazın kayda yetkili olduğunu gösterir. Token eşleşmesi TLS üzerinden yapılır.
Token çalınırsa o cihaz taklit edilebilir; bu yüzden repoya ve loglara konmaz.

### Token karşılaştırması nasıl?

Önce 64 hex biçimi doğrulanır, 32 bayt Buffer’a çevrilir. Kayıtlı değerle
`timingSafeEqual` kullanılır. Bu tek başına bütün saldırıları önlemez; biçim kontrolü,
TLS ve mesaj/bağlantı sınırlarıyla birlikte kullanılır.

### Aynı cihaz iki kez bağlanırsa?

Yeni token doğrulanınca eski socket kapatılır ve yeni sessionId üretilir.
Eski socket’in close olayı geç gelebilir. Bu nedenle silmeden önce
`sessions.get(deviceId)?.socket === ws` kontrolü yapılır; yeni kayıt yanlışlıkla silinmez.

### ACCEPT’te hedef yoksa nereye göndereceğini nasıl biliyorsun?

FILE_OFFER sırasında transferId -> sender/receiver kaydı tutulur. Alıcının ACCEPT’i
bu kayıttan göndericiye döner. Bu uygulama tercihi yeni payload alanı eklemiyor;
INTEGRATION.md’de ortak ekip incelemesine sunuldu.

### Alıcı kabul etmeden SDP gelirse?

Transfer OFFERED durumundadır; ACCEPTED olmadığı için INVALID_STATE döner.
Bu kontrol doğru onay akışını zorlar. Gerçek göndericinin ret halinde dosya göndermediğini
ayrıca Yaren/UI entegrasyonunda test etmek gerekir.

### Bağlantının koptuğunu nasıl anlıyorsun?

10 saniyede bir WebSocket ping, istemciden pong. Son pong 30 saniye eskiyse
oturum temizlenir ve socket sonlandırılır. Kontrol 10 saniyelik aralıklarla olduğundan
duvar saatinde algılama bir tarama aralığı kadar gecikebilir. WebSocket close olayı
normal kopmayı daha erken de bildirebilir.

### Şifrelemeyi sen mi yazdın?

Hayır. HTTPS/WSS için Node TLS ve yerel CA imzalı sertifika kullanıldı.
Dosya kanalının DTLS’si WebRTC tarafından sağlanacak. Özel kripto algoritması tasarlanmadı.
İstemci CA’yı yükler, SAN/adres kontrolü yapar; sertifika doğrulaması kapatılmadı.

### S dosyayı almadığını nasıl kanıtlarsın?

Kodda ikili mesajlar ve CHUNK/ACK türleri reddediliyor, dosya kaydetme yolu yok.
Bu tasarım kanıtıdır. Gerçek aktarım kanıtı ayrıca A–B aktif ICE çifti ve PCAP,
S’de dosya boyutuyla büyüyen akış olmamasıyla gösterilmeli. Yalnızca kod/test yeterli değil.

### Sunucu yeniden başlarsa? Devamı kim yapıyor?

S’nin yönlendirme kayıtları bellekte; yeniden başlatınca cihazlar tekrar REGISTER olmalı.
Kalıcı dosya parçaları Selinay’ın IndexedDB’sinde. Yeni kontrol bağlantısı/teklif ve
WebRTC kurulduktan sonra Yaren/Selinay devam protokolünü yürütecek. S dosya parçası saklamaz.

### Neden Map, neden veritabanı yok?

S yönlendirme ve kısa ömürlü oturum tutuyor; dosya veya kullanıcı listesi hizmeti değil.
Map ile UUID anahtarından bağlantı bulunur. Başlangıç cihaz izinleri yerel özel config’de,
oturumlar bellekte. Bu prototipte çok sunuculu ölçekleme ve kalıcı oturum hedeflenmedi.

### Logda ne var?

Kayıt/kopma/yönlendirme gibi olaylar ve kimlik metadata’sı var. Token, tam mesaj, SDP,
dosya içeriği ve dosya adı yok. Metadata’yı da herkese açık test verisi gibi paylaşmamak gerekir.

## Sunum demosu

1. `node src/index.js` ile S’yi aç.
2. İkinci terminalde `node scripts/demo.js` çalıştır; iki REGISTERED ve kontrol akışını göster.
3. Bunun gerçek dosya/WebRTC demosu olmadığını belirt; örnek SDP/hash kullanılır.
4. `node --test test/signaling.test.js` ile olumsuz testleri göster.
5. Gerçek LAN demosu hazır olduğunda yardımcılar, arayüz ve getStats/PCAP ile akışı tamamla.

## Doğrulama kaydı

- Geliştirme ortamı: Windows, Node.js 24.22.3; ws sürümü package.json’da sabit.
- Otomatik testler: gerçek loopback WSS, geçici CA, gerçek sertifika/adres doğrulaması.
- 4 Aralık 2026: 16 otomatik testin tamamı geçti.
- CLI kontrol demosu iki test cihazıyla çalıştı: REGISTERED, FILE_OFFER, ACCEPT,
  örnek SDP_OFFER ve CANCEL. Sunucu demo sonunda kapatıldı.
- Gerçek LAN, UDP yardımcı köprüsü, WebRTC dosyası ve PCAP: henüz doğrulanmadı.
