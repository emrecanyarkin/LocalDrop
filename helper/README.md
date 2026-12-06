# helper

**Sorumlu:** Zeynep Uz  
**Branch:** `zeynep/discovery-helper`

## Kapsam

UDP keşfi, localhost sunucusu, Origin/tabToken kontrollü köprü; daha sonra mobil HTTPS katılımı.

## Durum

| Parça | Durum |
|---|---|
| UDP keşfi (HELLO/GOODBYE, arayüz seçimi, zaman aşımı, eş listesi) | Yazıldı, birim testleri geçiyor. **İki fiziksel bilgisayarda henüz denenmedi.** |
| localhost sunucusu (`http://127.0.0.1:8787/`) ve test sayfası | Yazıldı, testleri geçiyor |
| `/bridge`: Origin + tabToken kontrolü, LOCAL_HELLO → LOCAL_READY, PEER_LIST | Yazıldı, testleri geçiyor |
| S istemcisi: WSS + rootCA doğrulaması, REGISTER/REGISTERED, yeniden bağlanma | Emrecan gerçek S ile tek bilgisayarda denedi (9009ac3): çalıştı. **İki fiziksel bilgisayarda henüz denenmedi.** |
| Sayfa ↔ S mesaj iletimi (FILE_OFFER, ACCEPT, REJECT, SDP, ICE, CANCEL, ERROR) | Emrecan'ın denemesinde REGISTER → FILE_OFFER → ACCEPT → SDP/ICE → CANCEL akışı geçti (tek bilgisayar) |
| Mobil HTTPS/QR | Ek hedef; sonra |

## Gereksinim

- Node.js 22 veya üstü.
- `ws` paketi (8.23.1, Emrecan'ın S'siyle aynı sürüm). İlk kurulumda proje kök klasöründe bir kez:
  ```bash
  npm install --prefix helper
  ```
  `helper/node_modules/` repoya eklenmez.

## Dosyalar

| Dosya | Açıklama |
|---|---|
| `src/discovery-utils.js` | UDP mesaj oluşturma/çözme, broadcast hesabı, arayüz seçimi |
| `src/discovery.js` | `Discovery`: UDP soketi, HELLO zamanlayıcısı, eş listesi, zaman aşımı |
| `src/discovery-demo.js` | Yalnızca UDP keşfini terminalde deneme programı |
| `src/messages.js` | Ortak JSON zarfı oluşturma ve zarf kontrolü |
| `src/signal-client.js` | S'ye WSS bağlantısı, REGISTER, yeniden bağlanma |
| `src/bridge-server.js` | localhost HTTP sunucusu, `/tab-token`, `/bridge` köprüsü |
| `src/main.js` | Yardımcı servisin ana programı (hepsini birlikte çalıştırır) |
| `src/make-config.js` | `config.local.json` oluşturur (kalıcı deviceId ile) |
| `src/set-server.js` | `config.local.json` içindeki sunucu adresini günceller (örn. `node helper/src/set-server.js 172.20.10.5`) |
| `public/index.html` | Köprüyü ve eş listesini gösteren test sayfası |
| `config.example.json` | Yapılandırma örneği (gizli bilgi içermez) |
| `package.json`, `package-lock.json` | `ws` bağımlılığı ve `"type": "commonjs"` (kök klasöre ES Modules ayarı eklense bile helper bozulmaz) |
| `test/*.test.js` | Birim ve entegrasyon testleri |
| `KURULUM_VE_TEST.md` | Test bilgisayarlarına kurulum ve okul testi yönergesi |
| `kanit/` | Wireshark kaydı (`udp-kesif.pcapng`) ve paket analizi |

## Çalıştırma (proje kök klasöründe)

```bash
# 0) Bağımlılığı kur (bir kez)
npm install --prefix helper

# Testler
node --test "helper/test/*.test.js"

# 1) Yapılandırma oluştur (bir kez). deviceId kalıcıdır.
node helper/src/make-config.js --name "Zeynep Mac"

# 2) Yardımcı servisi başlat (Ctrl + C ile kapanır)
node helper/src/main.js --config helper/config.local.json

# 3) Tarayıcıda aç
#    http://127.0.0.1:8787/

# Yalnızca UDP keşfini denemek için:
node helper/src/discovery-demo.js --list
node helper/src/discovery-demo.js --name "Zeynep Mac" [--iface en0]
```

### Yapılandırma (`helper/config.local.json`)

| Alan | Açıklama |
|---|---|
| `deviceId` | Kalıcı UUID v4; `make-config.js` üretir. S'de kayıtlı olmalı. |
| `displayName` | 1–64 karakter |
| `interfaceName` | Boşsa en uygun IPv4 arayüzü seçilir: Wi-Fi/Ethernet öne alınır, sanal/VPN arayüzleri (VirtualBox, Hyper-V vEthernet, utun, docker...) sona atılır. Mac'te genelde `en0`, Windows'ta `Wi-Fi`. |
| `port` | Varsayılan 8787 |
| `signallingUrl` | Örn. `wss://S_IP:8443/signal`. **Yalnızca `wss://` kabul edilir**; `ws://` verilirse program başlamaz (token şifresiz gitmesin diye). Boşsa S'ye bağlanılmaz. |
| `deviceToken` | 64 hex, Emrecan'dan gelir. **Gizli: paylaşma, repoya ekleme.** |
| `caFile` | `rootCA.pem` yolu, config dosyasına göre (örn. `certs/rootCA.pem`). Özel anahtar değildir; Emrecan'dan gelir. |
| `staticDir` | Boşsa `helper/public`. Ela'nın arayüzü hazır olunca `../ui` yapılabilir. |

`config.local.json`, `certs/` ve `node_modules/`, `helper/.gitignore` ile repodan dışarıda tutulur.

## Davranış

### UDP keşfi
- Seçilen IPv4 arayüzünün broadcast adresine, UDP `45890` portuna 2 saniyede bir `HELLO`.
- 6 saniye HELLO gelmeyen eş listeden çıkar; `GOODBYE` gelirse hemen çıkar.
- Eşin IP'si UDP kaynak adresinden alınır; yalnızca seçilen arayüzün alt ağı kabul edilir.
- Mesaj: `v=1`, `messageId`, `deviceId`, `transferId=null`, `payload: { app: "LocalDrop", displayName, signallingId }`, en fazla 1 KiB.

### Yerel sunucu ve köprü
- Diğer modüllerin tarayıcı kodu da aynı kökenden sunulur, böylece `/bridge`'e bağlanabilirler: `/ui/` → `ui/`, `/shared/` → `shared/`, `/sender/` → `sender/`, `/receiver/` → `receiver/`. Kök (`/`) helper test sayfasıdır. Gizli dosyalar (`.` ile başlayan) ve `node_modules` sunulmaz.
- Yalnızca `127.0.0.1`'e bağlanır. `Host` başlığı `127.0.0.1:8787` veya `localhost:8787` değilse 403 (DNS rebinding koruması).
- `/bridge` için `Origin` yalnızca `http://127.0.0.1:8787` veya `http://localhost:8787` olabilir.
- Sayfa `GET /tab-token` ile token alır: 60 sn geçerli, **tek kullanımlık**, `Cache-Control: no-store`, CORS başlığı yok. Tarayıcı `Sec-Fetch-Site` gönderiyorsa yalnızca `same-origin` kabul edilir.
- İlk mesaj 5 sn içinde geçerli `LOCAL_HELLO` olmalı; değilse bağlantı 1008 ile kapanır. Kontrol edilenler: `v=1`, `messageId` UUID, `transferId=null`, `payload` nesne, `tabToken` 64 hex ve geçerli. `deviceId` yalnızca bu mesajda `null` olabilir (sayfa kendi kimliğini henüz bilmiyor); `null` değilse bu cihazın deviceId'si olmalı.
- Sonra `LOCAL_READY { ownDeviceId }` ve `PEER_LIST { peers }` gönderilir. Eş listesi değiştikçe yeni `PEER_LIST`.
- Sayfadan gelen `FILE_OFFER, ACCEPT, REJECT, SDP_OFFER, SDP_ANSWER, ICE, CANCEL, ERROR` mesajları zarf kontrolünden sonra S'ye iletilir. `deviceId` bu cihazınki değilse `UNAUTHORIZED`. S'den gelen mesajlar bağlı sayfalara iletilir.
- Boyut sınırları: kontrol mesajları 16 KiB, SDP 128 KiB.

### S istemcisi
- Yalnızca `wss://` adresine bağlanır; `ws://` reddedilir. Bağlantı `caFile` ile doğrulanır, sertifika doğrulaması kapatılmaz.
- Bağlanınca `REGISTER { displayName, deviceToken }`; `REGISTERED.registeredDeviceId` kendi deviceId ile eşleşmezse bağlantı kapatılır.
- S her 10 sn'de WebSocket ping çerçevesi gönderir (JSON ping yok); `ws` istemcisi otomatik pong verir. S, 30 sn pong gelmezse oturumu temizler. Kopmada 1, 2, 4, 8, 10 sn aralıklarla yeniden bağlanır.
- `deviceToken` log'a yazılmaz.

## Diğer modüller için arayüz (öneri, ekipçe henüz kararlaştırılmadı)

Tarayıcı tarafı (Ela'nın arayüzü, Yaren'in gönderici kodu):

```js
const { tabToken } = await (await fetch('/tab-token')).json();
const ws = new WebSocket(`ws://${location.host}/bridge`);
ws.onopen = () => ws.send(JSON.stringify({
  v: 1, type: 'LOCAL_HELLO', messageId: crypto.randomUUID(),
  deviceId: null, transferId: null, payload: { tabToken },
}));
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  // LOCAL_READY -> msg.payload.ownDeviceId
  // PEER_LIST   -> msg.payload.peers: [{ deviceId, displayName, ip, lastSeenMs }]
  // diğerleri   -> S üzerinden karşı cihazdan gelen mesajlar
};
// S'ye mesaj: deviceId = ownDeviceId olmalı
ws.send(JSON.stringify({ v: 1, type: 'SDP_OFFER', messageId, deviceId: ownDeviceId, transferId, payload: { toDeviceId, sdp } }));
```

Node tarafı:

```js
const { Discovery } = require('./helper/src/discovery');
const d = new Discovery({ deviceId, displayName, interfaceName: 'en0' });
d.on('peers-changed', (peers) => {});
d.on('peer-left', (peer, reason) => {}); // 'goodbye' | 'timeout'
await d.start();
```

## Ekipçe netleştirilmesi gerekenler

1. **tabToken yöntemi** (AI_CONTEXT açık nokta 4): Buradaki `/tab-token` yöntemi öneridir.
2. **LOCAL_HELLO'da deviceId:** Sayfa kendi deviceId'sini LOCAL_READY'den önce bilmiyor. Şu an LOCAL_HELLO'da `deviceId: null` kabul ediliyor (bilinçli başlangıç istisnası). Ekip sözleşmesine yazılmalı.
3. **`SIGNAL_UNAVAILABLE` hata kodu:** S'ye bağlı değilken sayfaya dönen kod. Protokolde yok, öneri.
4. **Mesaj doğrulaması:** Yalnızca zarf kontrol ediliyor. Ela'nın `shared/` doğrulayıcısı gelince payload kontrolü ona bırakılacak.
5. **UUID biçimi:** Küçük harfli kanonik UUID kabul ediliyor.

## Test sonuçları

- Birim + entegrasyon testleri: 30/30 geçti (Node 22, Linux). 28 testlik sürüm macOS'ta (Node 26) geçti; Emrecan 24 testlik sürümü doğruladı.
  - Yeni: `ui/`, `shared/` gibi klasörlerin sunulması, gizli dosya/`node_modules` engeli; Windows sanal arayüzlerini atlayan otomatik arayüz seçimi.
  - Host/Origin/token kontrolleri, token tekrar kullanımı, LOCAL_HELLO zaman aşımı, klasör dışına çıkma denemesi.
  - Sahte WSS sunucusuyla: rootCA ile kayıt, güvenilmeyen sertifikanın reddi, yanlış token.
  - `ws://` sinyalleşme adresinin reddi; LOCAL_HELLO'da eksik/hatalı ortak alanların reddi; ikili mesajın reddi.
  - S'nin WebSocket ping'ine pong verilmesi.
- Emrecan'ın denemesi (9009ac3, tek bilgisayar, gerçek S): iki helper köprüsü S'ye bağlandı; REGISTER → FILE_OFFER → ACCEPT → SDP/ICE → CANCEL akışı geçti.
- **Yapılacak:**
  - En az 3 eşle fiziksel LAN denemesi; katılma ≤ 4 sn, ayrılma ≤ 8 sn ölçümü (yönerge: `KURULUM_VE_TEST.md`).
- Wireshark (5 Aralık, tek bilgisayar): 19 HELLO + 1 GOODBYE yakalandı, HELLO aralığı 2,00 sn ±3 ms. Ayrıntı: `kanit/UDP_PAKET_ANALIZI.md`.
    - İki fiziksel bilgisayarda gerçek S ile REGISTER ve mesaj iletimi.

## İki bilgisayarla UDP testi

1. İki bilgisayar **aynı Wi-Fi**'a bağlı olsun.
2. İkisinde de repo clone edilmiş ve `zeynep/discovery-helper` branch'i seçili olsun (GitHub Desktop → Current Branch).
3. İkisinde de proje klasöründe terminal açıp:
   ```bash
   node helper/src/discovery-demo.js --name "Bilgisayarın adı"
   ```
4. Birkaç saniye içinde her iki ekranda `+ KATILDI` satırı görünmeli.
5. Birinde Ctrl + C'ye basın: diğerinde hemen `AYRILDI ... GOODBYE geldi` çıkmalı.
6. Birinin Wi-Fi'ını kapatın: diğerinde 6–8 sn içinde `AYRILDI ... zaman aşımı` çıkmalı.
7. Sonuçları (saatlerle) bu README'nin "Test sonuçları" bölümüne yazın.

Görünmezse: `--list` ile doğru arayüzü bulup `--iface en0` gibi verin; Mac güvenlik duvarı "gelen bağlantılara izin ver" diye sorarsa izin verin; okul/kampüs Wi-Fi'ı cihazlar arası trafiği engelliyor olabilir (telefondan hotspot açıp deneyin).

Ortak gereksinimler: [Proje bağlamı](../docs/AI_CONTEXT.md).
