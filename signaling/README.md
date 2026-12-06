# LocalDrop S — Emrecan’ın sinyalleşme modülü

**Sorumlu:** Emrecan Yarkın · **Branch:** `emrecan/signaling`

## Ne yapar?

S, cihazları doğrulayıp bağlantı kurma mesajlarını diğer cihaza iletir.
WSS `/signal`, REGISTER/token, yönlendirme, onay/ret, oturum yenileme,
10 saniyelik ping/pong, 30 saniyelik zaman aşımı ve kontrollü hata cevapları içerir.

**Dosya yükleme/indirmez; cihaz keşfi veya merkezi cihaz listesi sağlamaz.**
CHUNK, ACK, RESUME ve COMPLETE, Yaren/Selinay’ın doğrudan DataChannel yolundadır.
Bu modül tek başına LocalDrop’un tamamı değildir.

## Dosyalar

| Dosya | Görevi |
|---|---|
| `src/index.js` | Yerel config/sertifikaları okur; sunucuyu başlatır ve kapatır |
| `src/server.js` | HTTPS/WSS, kayıt, transfer yönlendirme kaydı, heartbeat ve temizlik |
| `src/protocol.js` | S’ye özel geçici doğrulama adaptörü; ortak zarf üretimi |
| `scripts/setup-local.js` | Yerel kök CA, IP SAN’lı sunucu sertifikası ve rastgele demo kimlikleri |
| `scripts/demo.js` | İki test cihazıyla kontrol mesajı alışverişi; dosya aktarımı yapmaz |
| `test/signaling.test.js` | Gerçek loopback WSS bağlantılarıyla otomatik testler |
| `INTEGRATION.md` | Zeynep, Ela ve Yaren ile ortak arayüz/karar notları |
| `SUNUM_NOTLARI.md` | Kod okuma sırası, hocaya anlatım ve soru-cevap |

## Gereksinimler

- Node.js 22 veya üzeri (yerel doğrulama Node.js 24 ile yapıldı).
- Bağımlılık: `ws` (package.json içinde sabit sürüm).
- Test CA/sertifikası üretmek için OpenSSL. Windows Git for Windows kurulumu bunu içerebilir;
  macOS/Linux’ta `openssl version` ile erişimi kontrol edin. OpenSSL yoksa kurulum adımı çalışmaz.
- Node.js/npm veya pnpm komutlarının terminalden erişilebilir olması gerekir.
  Geliştirmede kullanılan Codex’in paketli Node.js’si sisteminize npm kurulduğu anlamına gelmez.

Komutları repo kökündeki **signaling klasöründe** çalıştırın:

```sh
cd signaling
npm install
```

Alternatif olarak pnpm kullananlar `pnpm install --frozen-lockfile` çalıştırabilir.
Repo npm için henüz package-lock içermiyor; pnpm kilidi mevcut. Tek paket yöneticisi
tercihini ekipçe sabitleyin; kök bağımlılık dosyalarını habersiz değiştirmeyin.

## 1. Yerel demo sertifikası ve test kimlikleri

```sh
node scripts/setup-local.js
```

OpenSSL Windows PATH’inde değilse:

```powershell
node scripts/setup-local.js --openssl "C:\Program Files\Git\usr\bin\openssl.exe"
```

`local/` oluşur: rootCA.pem, rootCA.key, server.pem, server.key, server.local.json
ve sertifika yardımcı dosyaları. Bu klasör `.gitignore` ile bütünüyle dışarıdadır.
Tokenlar rastgele üretilir ve ekrana/loglara yazılmaz. Script mevcut klasörün üzerine
yazmaz; böylece CA ve kimlikler kazara değişmez.

**local klasörünü public repoya veya gruba yüklemeyin.** Kök CA özel anahtarı ile
S’nin özel anahtarı S’de kalır. Gerçek istemciye yalnızca rootCA.pem ve o cihazın
kendi kimlik/token yapılandırması verilir. Her istemciye tüm cihaz listesini vermeyin.
Windows’ta dosya erişimini işletim sisteminin kullanıcı izinleri belirler;
Unix `mode` değerleri tek başına Windows erişim denetimi sağlamaz.

## 2. Sunucuyu açma

Birinci terminal:

```sh
node src/index.js
```

Varsayılan: `wss://127.0.0.1:8443/signal`. Sunucu yalnızca loopback dinler.
`https://127.0.0.1:8443/health` basit servis sağlığı döndürür;
tarayıcı işletim sistemi güvenine CA eklenmediyse uyarı gösterebilir.
Uyarıyı atlamayın. Node demo istemcileri CA’yı açıkça yükler; sisteme güven eklenmesi gerekmez.
Bu modül kök URL’de arayüz veya mobil sayfa sunmaz.

## 3. İki sahte cihazla kontrol demosu

Sunucu açıkken ikinci terminal:

```sh
node scripts/demo.js
```

Beklenen:

```text
A ve B TLS doğrulamasıyla REGISTERED aldı.
FILE_OFFER -> ACCEPT -> örnek SDP_OFFER -> CANCEL başarılı.
```

Bu demoda SDP ve hash örnektir. Gerçek RTCPeerConnection kurulmaz,
dosya okunmaz veya aktarılmaz. Yalnızca güvenli kontrol yolunu gösterir.
Sunucuyu ilk terminalde Ctrl+C ile kapatın.

## 4. Otomatik test

```sh
node --test test/signaling.test.js
```

Windows’ta OpenSSL PATH’te değilse önce o terminalde:

```powershell
$env:OPENSSL_BIN = "C:\Program Files\Git\usr\bin\openssl.exe"
node --test test/signaling.test.js
```

macOS/Linux’ta farklı OpenSSL yolu gerekiyorsa:

```sh
OPENSSL_BIN=/tam/yol/openssl node --test test/signaling.test.js
```

Testler geçici CA üretir, rastgele loopback portunda gerçek WSS kullanır ve
geçici dosyaları/bağlantıları temizler. Fiziksel ağ testi yerine geçmez.

## 5. Gerçek S bilgisayarında LAN kurulumu

1. S’nin gerçek IPv4 adresini belirleyin ve sabitleyin; örnek adresi gerçek sanmayın.
2. S üzerinde, mevcut local klasörünü ezmeden yeni bir ortam oluşturun:

```sh
node scripts/setup-local.js --ip GERCEK_S_IP --out local/lan
```

3. `local/lan/server.local.json` içinde `host` değerini S’nin gerçek LAN IPv4 adresine
   ayarlayın. Script güvenli başlangıç için bunu otomatik LAN’a açmaz.
4. Demo kimlikleri yerine ekip cihazlarının kalıcı UUID/token eşleşmesini özel config’e
   girin. UUID küçük harf kanonik metin, token 64 hex olmalı. Yeni kimlikler varsa Zeynep’le eşleştirin.
5. Başlatın:

```sh
node src/index.js local/lan/server.local.json
```

6. İstemci URL’si `wss://GERCEK_S_IP:8443/signal`; istemci kendi rootCA.pem dosyasını
   `ca` seçeneğiyle yükler. `rejectUnauthorized` açık kalır. Port 8443 erişimi yalnızca
   test LAN’ı için izinlendirilir; sistem güvenliği bu modül tarafından otomatik değiştirilmez.
7. Gerçek IP sertifikada SAN olarak bulunduğunu ve iki gerçek cihazın kaydolduğunu doğrulayın.
   IP değişirse sertifika ve istemci ayarlarını birlikte yenileyin.

Demo.js aynı makinede kontrol denemesi içindir. Gerçek istemci bağlantı örneği ve
Zeynep’in yardımcı servis sözleşmesi INTEGRATION.md içindedir.

## Durum ve sınırlar

- Yerel WSS testleri ve CLI kontrol demosu geliştirme sırasında çalıştırılır;
  güncel sonuçlar SUNUM_NOTLARI.md içindeki doğrulama kaydında belirtilir.
- Gerçek çok cihazlı LAN, UDP köprüsü, WebRTC dosya akışı ve PCAP doğrulaması henüz bu modülde yapılmış sayılmaz.
- `src/protocol.js`, Ela’nın ortak kütüphanesi hazır olmadığı için S’ye özel adaptördür;
  shared/ alanına müdahale edilmedi. Ortak test verileriyle eşlenmesi gerekir.
- Ek kontrol hata kodları ve hedef yönlendirme tercihi INTEGRATION.md’de ekip incelemesine sunulmuştur.
- Kayıtlar bellektedir; S yeniden başlatılınca kaybolur. Kalıcı dosya parçaları S’nin sorumluluğu değildir.
- Kontrol kaydı 5 dakika hareketsizlikte silinir. P2P dosyası bu yüzden durdurulmaz;
  sonraki yeniden bağlantıda yeni FILE_OFFER/onay akışı gerekir.
- Tarayıcı/mobil oturum güven modeli ve HTTPS arayüz sunumu ayrıca entegre edilmelidir.

## Teknik kaynaklar

- [ws resmî kullanım belgeleri](https://github.com/websockets/ws)
- [Node.js TLS ve sertifika doğrulaması](https://nodejs.org/api/tls.html)
- Gereksinimler: `../docs/AI_CONTEXT.md`, `../docs/PROTOCOL.md` ve ekip proje önerisi.
