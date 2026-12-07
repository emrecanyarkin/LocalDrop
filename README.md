# LocalDrop

Group 10 - Yerel ağda onaya dayalı dosya paylaşımı.

Bu teslim adayı, `test/okul` ortak sürümüne Yaren'in **9568004** ve Ela'nın
**cf3f8bb** son commit'leri alınarak hazırlanmıştır. Uygulama tabanı
`185ab366793e1c8ec90e68a9b329011e103f948c` sürümüdür. Yerel main'de birleştirme
ve testler yapılmıştır; GitHub push işlemi ayrıca kullanıcı onayı bekler.

## Bu sürümün durumu

- UDP keşfi, helper köprüsü, WSS kayıt/yönlendirme, ana UI, sender ve receiver birlikte bulunur.
- Dosyalar 32 KiB parçalarla WebRTC DataChannel üzerinden doğrudan A'dan B'ye gider.
  S dosya saklamaz; alıcı IndexedDB ve SHA-256 doğrulaması kullanır.
- Sender `RESUME_STATE.nextIndex` ile ilk eksik parçadan devam eder.
- ACK, RESUME_STATE, RESUME_REQUEST, COMPLETE ve FILE_END payload doğrulaması vardır.
- 8 Aralık 2026 kontrolünde **131 Node testi + 57 shared kontrolü** başarılıdır.
- Aynı MacBook'ta gerçek tarayıcı/WSS/helper/WebRTC/IndexedDB ile 10 MiB dosya
  %30 ve %70'te kesilmiş, 96/320 ve 224/320 noktalarından devam etmiştir.
  %30 senaryosunda alıcı sayfası ayrıca yenilenmiştir. Önceden kalıcı kaydedilen
  parçaların yeniden gönderilmediği ve indirilen baytların aynı olduğu kontrol edilmiştir.
- Aynı isim ve boyutta farklı içerik yeni hash ile yeni aktarım sayılır; sıfırdan
  başlaması ve kendi hash'ini doğrulaması beklenir. Eski aktarım için yanlış hash'li
  RESUME_REQUEST, RESUME_MISMATCH; teklif hash'i korunup veri bozulursa HASH_MISMATCH verir.
- Bu oturumdaki tarayıcı testlerinde UDP eş listesi simüle edilmiştir; fiziksel
  Wi-Fi kesintisi veya iki gerçek cihaz testi yeniden yapılmamıştır.
- `http-reference/` ve `experiments/` başlangıç belgeleridir; HTTP/netem kıyası tamamlanmış değildir.
- [Test kapsamı ve kanıt ayrımı](docs/TESLIM_DOGRULAMA.md)

## Gereksinimler

- Node.js 22 veya üzeri; test edilen Node sürümü 24.16.0.
- npm ve signaling kilit dosyası için pnpm (doğrulamada 11.25.0).
- Sertifika üretimi ve otomatik signaling testleri için OpenSSL.
- Güncel Chrome gibi WebRTC destekli masaüstü tarayıcı.
- Aynı LAN'da istemciler; broadcast ve cihazlar arası iletişime izin veren ağ.

Kök klasörde çalıştırın:

```sh
npm ci --prefix helper
cd signaling
pnpm install --frozen-lockfile
cd ..
```

Helper için `package-lock.json`, signaling için `pnpm-lock.yaml` kullanılır.
ZIP bağımlılıkları içermez; kurulum için paket kayıt servisine erişim gerekir.
Kök klasörde ayrı bir npm uygulaması / `npm start` komutu yoktur.

## 1. Mevcut çalışan kurulumunuz varsa

Gerçek CA, özel anahtarlar, cihaz kayıtları ve config dosyaları teslim ZIP'inde yoktur.
Mevcut ortamda **setup-local.js çalıştırmayın**, aynı cihazın kimliğini yeniden üretmeyin.
Bu ZIP'i ayrı bir klasöre çıkarın; eski kurulumun üzerine açmayın.

S'nin mevcut config'ini mutlak yoluyla kullanın:

```sh
node signaling/src/index.js /SUNUCUYA_OZEL/server.local.json
```

Config içindeki TLS dosya yolları config'in bulunduğu klasöre göre çözülür. Mevcut
host/IP, port, CA ve cihaz listesini koruyun. Helper kendi özel paketini kullanır.
Yeni çıkarılan klasöre, yetkili yöneticinin verdiği yalnız o cihaza ait
`helper/config.local.json` ve `helper/certs/rootCA.pem` dosyalarını özel olarak yerleştirin.

## 2. Başka bilgisayarda ilk kez, tamamen yeni bir deney ortamı kurmak

Aşağıdaki işlem **yeni CA ve yeni test cihazları** üretir; mevcut ekip CA'sını veya
kayıtlarını taşımak için kullanılmaz. Gerçek sırlar ZIP'te hazır gelmez.

1. S'nin gerçek LAN IPv4 adresini belirleyin. `GERCEK_S_IP` bir yer tutucudur.
2. Yalnız S üzerinde, henüz bulunmayan özel dizine yeni deney ortamı üretin:

   ```sh
   node signaling/scripts/setup-local.js --ip GERCEK_S_IP --out signaling/local/yeni-deney
   ```

3. Oluşan `signaling/local/yeni-deney/server.local.json` dosyasını yerel editörde
   açın. `host` değerini gerçek S IP'sine ayarlayın. Port varsayılan 8443'tür.
   Script güvenlik için başlangıçta yalnız 127.0.0.1 dinler; bu adım LAN için gereklidir.
   Sertifika SAN alanı aynı S IP'sini içermelidir.
4. Script üç ayrı demo deviceId/token kaydı üretir. Her istemciye farklı bir kayıt
   tahsis edin. S config'indeki `devices` listesinden yalnız kendi kaydını özel
   yolla o istemciye verin; bütün listeyi göndermeyin. Mevcut cihaz ekleniyorsa onun
   kalıcı deviceId'sini koruyarak S yöneticisiyle yeni kaydı eşleştirin.
5. Her istemcide `helper/config.example.json` dosyasını `helper/config.local.json`
   adıyla **yalnız dosya henüz yoksa** kopyalayın. Yerel editörde aşağıdaki alanları doldurun:

   | Alan | Değer |
   |---|---|
   | `deviceId` | S'ye kayıtlı, o istemciye özel kanonik UUID |
   | `displayName` | Cihazın görünen adı |
   | `deviceToken` | S'deki aynı kaydın gizli 64 hex tokenı |
   | `signallingUrl` | `wss://GERCEK_S_IP:8443/signal` |
   | `caFile` | `certs/rootCA.pem` (helper config'ine göre göreli yol) |
   | `interfaceName` | Gerekirse gerçek IPv4 ağ arayüzü; boşsa otomatik seçim |
   | `port` | `8787` |
   | `staticDir` | `""` (repo içindeki varsayılan statik dosyalar) |

6. S'deki yeni deneyin **yalnız rootCA.pem** dosyasını her istemcide
   `helper/certs/rootCA.pem` yoluna özel olarak aktarın. CA özel anahtarı
   `rootCA.key` ve sunucu özel anahtarı `server.key` yalnız S'de kalır.
7. S'de başlatın:

   ```sh
   node signaling/src/index.js signaling/local/yeni-deney/server.local.json
   ```

8. Her istemcide ayrı Terminal'de helper'ı başlatın:

   ```sh
   node helper/src/main.js --config helper/config.local.json
   ```

Helper terminalinde `S'ye kayıt tamam` görüldükten sonra tarayıcıda
**http://127.0.0.1:8787/ui/** açılır. Bu adres her istemcinin kendi helper'ıdır.
S'nin `https://...:8443/` kök adresi ana arayüz değildir.

S'de güvenlik duvarı TCP 8443'e, istemcilerde UDP keşfi 45890'a ve WebRTC'nin
seçtiği cihazlar arası UDP trafiğine izin vermelidir. 8787 yalnız localhost içindir.
Tarayıcı/macOS yerel ağ izni sorarsa kullanıcı tarafından değerlendirilmelidir.

## Sertifika, kayıt ve sorun çözme

- Örnek config'ler çalışır kimlik içermez. `config/server.example.json` şema örneğidir.
- IP değişirse mevcut CA'yı koruyarak yeni IP SAN içeren sunucu sertifikası yetkili
  yönetici tarafından hazırlanır; istemci ve S adresi birlikte eşleştirilir.
  Sertifika kontrolünü kapatmayın, `rejectUnauthorized=false` kullanmayın.
- `ERR_CONNECTION_REFUSED`: helper Terminal'i çalışıyor mu, doğru klasör ve port mu kontrol edin.
- `UNAUTHORIZED`: istemcinin kendi kimlik/token eşleşmesini S yöneticisiyle kontrol edin;
  config'i veya tokenı terminale, rapora, sohbete dökmeyin.
- Cihaz yoksa aynı ağ, doğru IPv4 arayüzü ve broadcast izolasyonunu kontrol edin.
- Arayüzü `file://` veya ayrı bir Live Server portundan açmayın.
- Kapatmak için ilgili servis Terminal'inde Ctrl+C; başka kullanıcı süreçlerini durdurmayın.

## Otomatik testler

Bağımlılık kurulumundan sonra repo kökünde:

```sh
node --test helper/test/bridge.test.js helper/test/discovery.test.js sender/sender.test.cjs sender/transfer.test.cjs sender/session.test.cjs receiver/test/receiver.test.cjs receiver/test/session.test.cjs signaling/test/signaling.test.js tests/okul-control.test.cjs
node tests/shared.test.js
```

Beklenen: ilk komutta **131/131**, shared komutunda **57/57**. Otomatik testler
geçici CA ve test kimlikleri kullanır; gerçek local/config dosyalarına gerek yoktur.
UDP ağ testleri yerel işletim sisteminin UDP izinlerini gerektirir. Fiziksel hotspot,
kaldığı yerden devam veya PCAP kanıtının yerine geçmez.

## Teslim ve belgeler

- [Teslim kontrolü, kaynak sürüm ve kapsam](docs/TESLIM_DOGRULAMA.md)
- [Ortak okul sürümü ve geçmiş doğrulama notları](docs/OKUL_TESTI.md)
- [S kurulumu](signaling/README.md), [Helper kurulumu](helper/KURULUM_VE_TEST.md)
- [Protokol](docs/PROTOCOL.md), [Görev dağılımı](docs/TEAM.md)

ZIP kaynak kodu, örnek config'leri ve bağımlılık kilitlerini içerir. `.git`,
`node_modules`, gerçek yerel config'ler, CA/sertifika anahtarları ve cihaz tokenları
pakete alınmaz. Rapor PDF'leri ve fiziksel kanıtlar ayrı teslim dosyalarıdır.
