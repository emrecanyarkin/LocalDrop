# Güncel ortak teslim sürümü - 8 Aralık 2026

Yaren'in 9568004 ve Ela'nın cf3f8bb commit'leri ortak test/okul sürümüne alınmıştır.
131 Node testi ve 57 shared kontrolü geçti. Gerçek tarayıcıda %30/%70 kesinti,
alıcı sayfası yenileme, kayıtlı parçaları yeniden göndermeden devam, yanlış hash'li
devam isteği ve yolda bozulan veri senaryoları kontrol edildi. Fiziksel cihaz
deneyleri bu hazırlıkta yeniden yapılmadı. Güncel kurulum kök README'de,
ayrıntılı sonuçlar docs/TESLIM_DOGRULAMA.md ve docs/test-results/ altındadır.

Aşağıdaki bölüm b26af57 sürümünün tarihsel kaydıdır. Oradaki "RESUME henüz yok"
ve 44 sender / 50 shared sayıları eski sürüme aittir; güncel durum değildir.

---

# Okul ortak ön test sürümü

Bu sürüm, aşağıdaki kaynakları Emrecan'ın signaling sürümü üzerinde birleştirir.
Bu belge ilk hazırlanırken fiziksel aktarım henüz doğrulanmamıştı. 7 Aralık
tarihinde ekip iki MacBook ile gerçek aktarım yaptı; sonraki ekip raporları daha
yeni branch çalışmaları da içerebilir. Bu teslimin sabit kodu b26af57 olup,
bu hazırlık oturumunda fiziksel deneyler yeniden yapılmadı. Güncel teslim kapsamı
için kök README ve docs/TESLIM_DOGRULAMA.md esas alınmalıdır.

| Modül | Kaynak commit | Durum |
|---|---|---|
| S sunucusu | cde838c + 9191692 | WSS/kayıt/yönlendirme ve CANCEL/ERROR null uyumu |
| Helper | 9850b48 | Aynı origin altında UI/shared/sender/receiver dosyaları sunulur |
| UI ve shared | d43aa75 | Helper, sender ve receiver ana UI üzerinde bağlı; kabul/ret, dosya aktarımı ve kaydet/sil |
| Sender | 252009e | Teklif/onay, SDP/ICE, CHUNK, ACK/COMPLETE; session-test.html mevcut |
| Receiver | 284bf0b | IndexedDB, kalıcı ACK, SHA-256, receiver oturumu ve birleşik deneme ekranı |

Ela'nın helper klasörü Zeynep 9850b48 ile birebir aynıdır. Ana `/ui/` ekranı
sender/receiver entegrasyonunu içerir ve aynı MacBook üzerinde doğrulanmıştır.
`/receiver/` ekranı da ek entegrasyon denemeleri için kullanılabilir.
Sender'da RESUME henüz tamamlanmamıştır. Ela ile eşleştirilen CANCEL/ERROR
davranışı uygulanmıştır: UUID varsa mevcut aktarım ve katılımcı denetlenerek
karşı tarafa iletilir; null ise yalnız kayıtlı cihazın kendi bildirimi kabul
edilir, yönlendirilmez, açık aktarımı etkilemez ve yanıt üretilmez.

## Kurulum

Node.js 22 veya üzeri ve testler için OpenSSL gerekir. Repo kökünde:

```sh
npm ci --prefix helper
cd signaling
pnpm install --frozen-lockfile
cd ..
```

Her istemci yalnız kendisine ait `helper/config.local.json` ve
`helper/certs/rootCA.pem` dosyalarını özel paketinden alır. Bu dosyalar bu kaynak
paketinde bulunmaz. Bir başka cihazın kimliği/tokenı kopyalanmaz.

S üzerinde mevcut özel CA ve kayıtlar korunur. Yeni ortam için mevcut gerçek
kurulumda `setup:local` çalıştırmayın. Yeni IP için aynı CA ile sertifika hazırlanır.
Otomatik testler kendi geçici CA'larını üretir; gerçek kurulum dosyalarını kullanmaz.

## Sunucu ve istemciler

S sunucusu kendi özel yapılandırma yoluyla başlatılır:

```sh
node signaling/src/index.js /SUNUCUYA_OZEL/server.local.json
```

Hotspot'a bağlandıktan sonra her istemcide gerçek S IP'si güncellenir:

```sh
node helper/src/set-server.js GERCEK_S_IP
node helper/src/main.js --config helper/config.local.json
```

- Helper terminali açık kalır. S'ye kayıt mesajı beklenir.
- `http://127.0.0.1:8787/`: helper test ekranı ve UDP eş listesi.
- `http://127.0.0.1:8787/sender/integration-test.html`: göndericinin helper bağlantı ekranı.
- `http://127.0.0.1:8787/sender/session-test.html`: yeni gönderici oturum ekranı.
  Karşı bilgisayarda `/receiver/` açık olmalı ve gelen teklif kabul edilmelidir.
- `http://127.0.0.1:8787/ui/`: ana arayüz; cihaz/dosya seçimi, gönderme, kabul/ret ve alınan dosyaları kaydet/sil.
- `http://127.0.0.1:8787/receiver/`: iki tarafta açılacak birleşik gönderme/alma deneme ekranı.
- Sayfaları file:// veya ayrı porttan açmayın. Özel config/anahtarları tarayıcıya yüklemeyin.

MacBook hem S hem istemci olarak ön testte kullanılabilir. Proje belgesindeki
final demo/deney düzeninde S, gönderici A ve alıcı B ayrı bilgisayarlardır.
Hotspot'un eşler arası ve UDP broadcast iletişimine izin verdiği ayrıca denenmelidir.

## Doğrulama

Repo kökünde:

```sh
node --test helper/test/bridge.test.js helper/test/discovery.test.js
node tests/shared.test.js
node --test sender/sender.test.cjs sender/transfer.test.cjs sender/session.test.cjs
node --test tests/okul-control.test.cjs
node --test receiver/test/receiver.test.cjs receiver/test/session.test.cjs
cd signaling
node --test test/signaling.test.js
```

Bu birleştirilmiş çalışma kopyasında sonuçlar: helper 30/30, shared 50/50,
sender 44/44, receiver 21/21, signaling 25/25, ortak kontrol 1/1. Atlanan test yok.
Ortak kontrol gerçek S/HTTPS/WSS ve iki gerçek helper köprüsü kullanır; UDP eş
listesi ve RTCPeerConnection simüledir. PCAP, fiziksel keşif, gerçek WebRTC dosya
aktarımı, IndexedDB kalıcılığı ve kesintiden devam kanıtı değildir.

## Fiziksel test sırası

1. Aynı ağa bağlanın; S IP ve sertifika SAN alanını eşleştirin.
2. Her iki cihazda helper başlasın; S kayıt mesajını doğrulayın.
3. UDP listesinde diğer cihazı görün; ayrılma ve yeniden katılmayı kontrol edin.
4. Birleşik deneme ekranından küçük dosya için teklif/onay →
   gerçek DataChannel → CHUNK → kalıcı ACK → SHA-256 → COMPLETE akışını deneyin.
   İki tarafta da ana `/ui/` ekranını kullanın; `/receiver/` ek test ekranıdır.
5. Küçük aktarım başarılı olduktan sonra büyük dosya ve RESUME işlerini takip edin.

Sonuçları çalışan commit, cihazlar, saat ve hata koduyla kaydedin.
Token, özel anahtar veya tam gizli config çıktısı kaydetmeyin.

## Aynı MacBook üzerinde gerçek tarayıcı doğrulaması

7 Aralık 2026, izole headless Google Chrome, iki farklı localhost origin:

- Ela UI gerçek `/tab-token` ve `/bridge` yolundan bağlandı; bir eş listelendi.
- `/receiver/` ekranları kullanılarak 32.769 bayt A→B, 1 MiB B→A aktarıldı.
- Gerçek S, WSS helper köprüleri, WebRTC ve IndexedDB kullanıldı.
- ACK, SHA-256 ve COMPLETE alındı; indirilen dosyalar gönderilenle bayt bayt aynı.
- Alıcı sayfası yeniden yüklendiğinde tamamlanmış dosya IndexedDB'de korundu.
- Bu tarayıcı testinde UDP keşfi yerine iki eşin listesi simüle edildi.
  Fiziksel LAN/hotspot, PCAP, performans kıyası veya RESUME doğrulaması değildir.
- Tarayıcıda gerçek kota aşımı ve kesintiden devam ayrıca denenmelidir.

## d43aa75 ana UI doğrulaması

7 Aralık 2026, ortak sürümde 121 Node testi ve 50 shared kontrolü geçti; atlanan yok.
İzole headless Google Chrome'da iki ayrı localhost origin, gerçek S, iki gerçek
helper köprüsü, gerçek WebRTC ve IndexedDB ile ana `/ui/` ekranları denendi:

- Her iki UI helper'a bağlandı ve karşı eşi listeledi (eş listesi simüle edildi).
- Dosya teklifi reddedildiğinde gönderici ret gösterdi; DataChannel açılmadı ve
  alıcıda dosya kaydı oluşmadı.
- 32.769 bayt A→B ve 1 MiB B→A dosyaları kabul/onay sonrası aktarıldı.
- Kalıcı ACK, SHA-256 ve COMPLETE sonrası Kaydet ile indirilen baytlar birebir eşleşti.
- UI yenilendiğinde kayıtlı dosya ve Kaydet düğmesi geri geldi.
- Sil sonrasında yeniden yüklenen UI'da silinen dosya geri gelmedi.
- Sayfalarda yakalanan JavaScript hatası olmadı.

Bu, iki fiziksel bilgisayar/hotspot veya gerçek UDP keşfi kanıtı değildir.
RESUME_STATE'ten kalan parçaları gönderme ve fiziksel kesinti testleri hâlâ açıktır.
Ela'nın e8f8a70 merge sürümü ortak test/okul sürümüne alınmıştır.
Kaynak kodu, önceki d43aa75 ana UI doğrulamasındaki kodla birebir aynıdır.
