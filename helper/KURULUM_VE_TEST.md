# Helper kurulum ve okul testi yönergesi

Bu yönerge, okul testinde helper'ı test bilgisayarlarına kurmak, sunucuya (S) kaydolmak ve UDP keşfini denemek içindir.

- **Branch:** `zeynep/discovery-helper`
- **Commit:** Zeynep'in grupta paylaştığı commit (GitHub Desktop → History'de en üstteki commit bu olmalı)
- Gerekenler: Node.js 22 veya üstü, GitHub Desktop, VS Code (ya da herhangi bir terminal)

---

## A. Testten ÖNCE (evde yapın, 10 dk)

### 1. Node.js kontrolü
Terminalde:
```bash
node -v
```
`v22...` veya üstü görünmeli. Görünmüyorsa nodejs.org'dan **LTS** sürümünü kurun, terminali kapatıp yeniden açın.

### 2. Projeyi indirip helper branch'ine geçin
GitHub Desktop'ta:
1. Önce kendi branch'inizdeki değişiklikleri **commit** edin (kaydedilmemiş iş kalmasın).
2. **Fetch origin**'e basın.
3. **Current Branch** → listeden **zeynep/discovery-helper**'ı seçin.

> Test bitince **Current Branch**'ten kendi branch'inize geri dönün.

### 3. Bağımlılığı kurun ve testleri çalıştırın
Proje kök klasöründe (VS Code → Terminal → New Terminal):
```bash
npm install --prefix helper
node --test "helper/test/*.test.js"
```
Sonda `fail 0` görünmeli. (Windows'ta openssl yoksa 4 sertifika testi "skipped" görünebilir; sorun değil.)

### 4. Emrecan'ın gönderdiği paketi yerleştirin
Emrecan size **özelden** bir paket gönderecek (`config.local.json` + `rootCA.pem`).

| Dosya | Koyulacağı yer |
|---|---|
| `config.local.json` | `helper/config.local.json` |
| `rootCA.pem` | `helper/certs/rootCA.pem` (`certs` klasörü yoksa oluşturun) |

Mac/Linux'ta, paket İndirilenler'de bir klasöre açıldıysa (klasör adını kendinize göre değiştirin):
```bash
mkdir -p helper/certs
cp ~/Downloads/PAKET_KLASORU/helper/config.local.json helper/
cp ~/Downloads/PAKET_KLASORU/helper/certs/rootCA.pem helper/certs/
```
Windows'ta dosyaları Gezgin ile sürükleyip bırakmak yeterli.

> ⚠️ **deviceToken gizlidir.** `config.local.json`'u gruba, GitHub'a veya yapay zekâya göndermeyin. `helper/.gitignore` bu dosyayı ve `certs/` klasörünü zaten GitHub'a göndermiyor; yine de commit ekranında görünmediğini kontrol edin.

Emrecan'dan paket gelmediyse yalnızca UDP keşfini denemek için:
```bash
node helper/src/make-config.js --name "Bilgisayarın adı"
```

---

## B. Okulda, hotspot'a bağlandıktan sonra

### 5. Sunucu adresini girin
Emrecan sunucunun yeni IP'sini paylaşınca (örnek: `172.20.10.5`):
```bash
node helper/src/set-server.js 172.20.10.5
```
Yalnızca adres değişir; token, deviceId ve CA aynı kalır.

### 6. Helper'ı başlatın
```bash
node helper/src/main.js --config helper/config.local.json
```
Beklenen çıktı:
```
LocalDrop yardımcı servisi çalışıyor
  UDP keşfi: en0 172.20.10.x -> 172.20.10.15:45890      (Windows'ta "Wi-Fi")
  Arayüz: http://127.0.0.1:8787/
S'ye kayıt tamam (sessionId ...)                          <- sunucuya kayıt başarılı
+ eş: Diğer bilgisayarın adı (172.20.10.y)                <- UDP keşfi çalışıyor
```
Terminali kapatmayın; helper açık kalmalı. Durdurmak için **Ctrl + C**.

### 7. Tarayıcıda açın
```
http://127.0.0.1:8787/
```
"Köprü durumu: bağlı" ve "Ağdaki LocalDrop cihazları" tablosunda diğer bilgisayar(lar) görünmeli.

Diğer modüllerin sayfaları da aynı adresten açılır (köprüye bağlanabilmeleri için **mutlaka** bu adreslerden açın, dosyaya çift tıklamayın):

| Sayfa | Adres |
|---|---|
| Helper test sayfası | `http://127.0.0.1:8787/` |
| Ela'nın arayüzü (`ui/`) | `http://127.0.0.1:8787/ui/` |
| `sender/`, `receiver/`, `shared/` dosyaları | `http://127.0.0.1:8787/sender/...` vb. |

---

## C. Yapılacak testler ve sonuç tablosu

En az 2, mümkünse 3–4 bilgisayar aynı hotspot'ta, hepsinde helper açık.

| # | Test | Nasıl | Beklenen | Sonuç (saatle) |
|---|---|---|---|---|
| 1 | Sunucu kaydı | Her bilgisayarda helper'ı başlat | Her birinde "S'ye kayıt tamam" | |
| 2 | Keşif: katılma | B'de helper'ı başlat, A'da süreyi tut | A'da B en geç **4 sn** içinde görünür | |
| 3 | Keşif: düzgün ayrılma | B'de Ctrl + C | A'da B **hemen** silinir (GOODBYE) | |
| 4 | Keşif: kopma | B'nin Wi-Fi'ını kapat | A'da B en geç **8 sn** içinde silinir (zaman aşımı) | |
| 5 | En az 3 eş | 3+ bilgisayarda helper açık | Her biri diğerlerinin hepsini görür | |
| 6 | Kontrol yolu | Ela/Yaren'in sayfasından FILE_OFFER → ACCEPT → SDP/ICE | Mesajlar karşı tarafa ulaşır | |
| 7 | Yetkisiz cihaz | (Emrecan) yanlış token'lı config ile başlat | Kayıt olmaz, UNAUTHORIZED | |

İsteğe bağlı: bir bilgisayarda Wireshark açıp `udp.port == 45890` ile **diğer** bilgisayarın HELLO paketlerini yakalayın (alım kanıtı). Kaydı `helper/kanit/` içine koyun.

---

## D. Sorun çıkarsa

| Belirti | Olası sebep | Ne yapılır |
|---|---|---|
| `ENETUNREACH` / `EHOSTUNREACH` / `ETIMEDOUT` | Sunucuyla aynı ağda değilsiniz ya da adres yanlış | Hotspot'a bağlı mısınız? `set-server.js` ile doğru IP'yi girdiniz mi? Emrecan'ın sunucusu açık mı? |
| `ECONNREFUSED` | Sunucu kapalı / port yanlış | Emrecan sunucuyu başlattı mı? Port 8443 mü? |
| `ERR_TLS_CERT_ALTNAME_INVALID` veya `IP: ... is not in the cert's list` | Sunucu sertifikası yeni IP için hazırlanmamış | Emrecan yeni IP'ye uygun sertifika üretmeli. **Sertifika doğrulamasını kapatmayın.** |
| `unable to verify` / `self signed` | `rootCA.pem` yanlış yerde veya eski | `helper/certs/rootCA.pem` yerinde mi? `caFile` = `certs/rootCA.pem` mi? |
| `S hatası: UNAUTHORIZED` | deviceId–token eşleşmesi yanlış | Doğru `config.local.json` mu? Emrecan'a sorun. |
| `EADDRINUSE ... 8787` | Helper zaten başka bir terminalde açık | Diğer terminalde Ctrl + C, sonra yeniden başlatın. |
| Diğer bilgisayar listede hiç görünmüyor | Yanlış arayüz, güvenlik duvarı veya hotspot cihazlar arası trafiği engelliyor | Aşağıdaki kontroller |

**Diğer bilgisayar görünmüyorsa:**
1. Helper'ın başlangıç çıktısındaki `UDP keşfi:` satırında **hotspot IP'si** (iPhone'da genelde `172.20.10.x`) yazmalı. Yazmıyorsa:
   ```bash
   node helper/src/discovery-demo.js --list
   ```
   ile doğru arayüz adını bulun, `helper/config.local.json` içinde `"interfaceName": "en0"` (Windows'ta genelde `"Wi-Fi"`) yapın.
2. **Mac:** Sistem Ayarları → Gizlilik ve Güvenlik → **Yerel Ağ** → Visual Studio Code / Terminal açık olmalı. Güvenlik duvarı sorarsa **İzin Ver**.
3. **Windows:** İlk çalıştırmada çıkan Windows Güvenlik Duvarı penceresinde **Özel ağlar**'a izin verin. Hotspot ağı "Ortak (Public)" olarak görünüyorsa Ayarlar → Ağ ve İnternet → Wi-Fi → bağlı ağ → **Özel ağ** yapın (Ortak ağda gelen UDP paketleri engellenir).
4. Hepsi doğruysa hotspot cihazlar arası iletişimi engelliyor olabilir → başka bir ağ (başka telefonun hotspot'u veya ev modemi) deneyin. Emrecan'ın sertifikası yeni IP için yeniden üretilmeli.

---

## E. Test bittikten sonra
1. Sonuç tablosunu doldurun ve Zeynep'e gönderin (rapora ve `helper/README.md`'ye eklenecek).
2. GitHub Desktop'ta **Current Branch** → kendi branch'inize dönün.
3. `config.local.json`'u kimseyle paylaşmayın.
