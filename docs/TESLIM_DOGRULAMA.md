# Teslim adayı doğrulaması - 8 Aralık 2026

## Kaynak ve sürüm

Başlangıçtaki birleşik sürüm `test/okul` b26af57 idi. Ekip üyeleri teslim için
son sürümlerini teyit etti: Yaren 95680041e4cff67cec803daa52400fffefc56ff5;
Ela cf3f8bb9dc29f506e1624c023cadf7f300117d58.

Bu iki commit test/okul'a normal merge ile alındı; uygulama tabanı
185ab366793e1c8ec90e68a9b329011e103f948c oldu. Çakışma çıkmadı.
Değişen uygulama dosyaları yalnız sender/session.js ve shared/protocol.js;
beraberinde sender testleri/README ve shared testleri güncellendi.
Helper, signaling, receiver ve UI uygulama dosyaları b26af57 ile aynıdır.
Başka ekip branch'i gelişigüzel birleştirilmedi. Yerel main'e de aynı birleşim alındı.
GitHub push ve uzaktaki main güncellemesi kullanıcı onayı bekler; fetch/pull yapılmadı.

## Otomatik testler

Ortak sürümde ve yerel main birleşiminde kök README'deki komutlar kullanılır.
Güncel sonuç: **131/131 Node testi + 57/57 shared kontrolü; hata ve atlanan yok.**

| Modül | Başarılı kontrol |
|---|---:|
| Helper | 30 |
| Sender | 54 |
| Receiver | 21 |
| Signaling | 25 |
| Ortak kontrol | 1 |
| Shared | 57 |

RESUME_STATE, ACK ve COMPLETE payload doğrulaması ile sender devam testleri birlikte
çalıştırılmıştır. Testlerin bir kısmı sahte bağlantı/saat veya bellek deposu kullanır;
gerçek fiziksel LAN deneyinin yerine geçmez. Testler geçici CA ve kimlik üretir.

## İzole gerçek tarayıcı kontrolleri

Aynı MacBook, headless Chrome, iki localhost origin, gerçek S/WSS/helper/WebRTC
ve IndexedDB. UDP eş listesi simüledir. Sonuçlar docs/test-results/ altındadır.

- Teklif reddinde DataChannel açılmadı, alıcı dosya kaydı oluşmadı.
- 32.769 bayt A→B ve 1 MiB B→A: ACK/SHA-256/COMPLETE; indirilen baytlar aynı.
- Tamamlanmış dosya yenilemede korundu; Sil sonrasında geri gelmedi.
- 10 MiB (320 parça), %30 kesinti: 96/320 kalıcı parça. Alıcı sayfası yenilendi.
  Yeni oturum ilk olarak 96. parçayı gönderdi; yalnız kalan 224 parça gönderildi.
- 10 MiB, %70 kesinti: 224/320 kalıcı parça. Yeni oturum 224. parçadan başlayıp
  yalnız kalan 96 parçayı gönderdi.
- İki devam senaryosunda da ACK→COMPLETE ve indirilen dosyanın baytları doğrulandı.
  Gönderilen CHUNK indeksleri izlenerek kayıtlı parçaların tekrar gönderilmediği kontrol edildi.
- Aynı isim/boyut, değiştirilmiş içerik: yeni hash ile nextIndex=0; yeni aktarım
  doğru tamamlandı. Eski yarım dosyanın kaydı korundu. Bu durumda başarılı hash
  doğrulaması beklenir; yanlış devam testi olarak değerlendirilmez.
- Eski dosyanın receiver çekirdeğine yanlış hash'li RESUME_REQUEST verildi:
  RESUME_MISMATCH. Gerçek IndexedDB kullanıldı; bu isteğin ağ iletimi simüle edildi.
- Gerçek DataChannel üzerindeki CHUNK içeriği değiştirilip teklif hash'i korundu:
  receiver HASH_MISMATCH, sender ERROR; COMPLETE oluşmadı.
- Tarayıcıda yakalanan JavaScript hatası yoktu.

Kanal kesintisi test amacıyla DataChannel kapatılarak oluşturulmuştur. Bu çalışma
iki fiziksel cihaz veya Wi-Fi kapatma testi değildir. Gerçek uygulama koduna
kesinti/bozma mantığı eklenmemiş; yalnız izole test ortamında uygulanmıştır.

## Fiziksel deneyler ve rapor

7 Aralık'taki iki MacBook/hotspot aktarımı ve önceki signaling PCAP/Terminal
kanıtları ayrı raporlardadır. Bu oturumda fiziksel iki/üç cihaz, hotspot, Wi-Fi
kesintisi, netem veya yeni PCAP deneyi yapılmadı. Ekip raporları ile bu otomatik
sonuçların sürümü ve kapsamı birbirinden ayrılmalıdır.

## Gizli dosyalar ve paket

Gerçek config, cihaz tokenları, sunucu sertifikası/anahtarı, kök CA ve helper
config/CA dosyaları mevcut konumlarında tutuldu. Yerel içerik parmak izleriyle
önce/sonra korunmaları karşılaştırılır; bu özel envanter teslim ZIP'ine girmez.
Takip edilen kaynaklardan ZIP oluşturulur; yeniden açılıp CRC, kaynak bütünlüğü,
yasak yollar, gerçek token ve özel anahtar açısından denetlenir. node_modules,
.git ve gerçek yerel config/sertifika/anahtarlar eklenmez. Yeni cihazda sertifika
ve kayıt hazırlanması kök README'de açıklanır. ÖYS yüklemesi yapılmaz.
