# helper

**Sorumlu:** Zeynep Uz  
**Branch:** `zeynep/discovery-helper`

## Kapsam

UDP keşfi, localhost sunucusu, Origin/tabToken kontrollü köprü; daha sonra mobil HTTPS katılımı.

## Durum

| Parça | Durum |
|---|---|
| UDP keşfi (HELLO/GOODBYE, arayüz seçimi, zaman aşımı, eş listesi) | İlk sürüm yazıldı; birim testleri geçiyor. İki fiziksel bilgisayarda henüz denenmedi. |
| localhost sunucusu ve `/bridge` iskeleti | Henüz yok |
| WSS köprüsü (S bağlantısı) | Henüz yok; Emrecan'ın WSS/CA/kayıt bilgilerini bekliyor |
| Mobil HTTPS/QR | Ek hedef; sonra |

## Gereksinim

- Node.js 22 veya üstü (ek paket gerekmez; yalnızca Node'un kendi modülleri kullanılıyor)

## Dosyalar

| Dosya | Açıklama |
|---|---|
| `src/discovery-utils.js` | Mesaj oluşturma/çözme, broadcast hesabı, arayüz seçimi (ağsız, saf fonksiyonlar) |
| `src/discovery.js` | `Discovery` sınıfı: UDP soketi, HELLO zamanlayıcısı, eş listesi, zaman aşımı |
| `src/discovery-demo.js` | Terminalden deneme programı |
| `test/discovery.test.js` | Birim testleri |

## Çalıştırma (proje kök klasöründe)

```bash
# Testler
node --test "helper/test/*.test.js"

# Ağ arayüzlerini listele
node helper/src/discovery-demo.js --list

# Keşfi başlat (Ctrl + C ile GOODBYE gönderip kapanır)
node helper/src/discovery-demo.js --name "Zeynep Mac"
node helper/src/discovery-demo.js --name "Zeynep Mac" --iface en0
```

## Davranış

- Seçilen IPv4 arayüzünün broadcast adresine, UDP `45890` portuna 2 saniyede bir `HELLO`.
- 6 saniye HELLO gelmeyen eş listeden çıkar; `GOODBYE` gelirse hemen çıkar. Süreler yapılandırılabilir.
- Eşin IP'si mesajın içinden değil, UDP kaynak adresinden alınır.
- Yalnızca seçilen arayüzün alt ağından gelen paketler kabul edilir; kendi yayınımız yok sayılır.
- Mesaj ortak JSON zarfını kullanır: `v=1`, `messageId`, `deviceId`, `transferId=null`, `payload: { app: "LocalDrop", displayName, signallingId }`. En fazla 1 KiB.

## Diğer modüller için arayüz (öneri, ekipçe henüz kararlaştırılmadı)

```js
const { Discovery } = require('./helper/src/discovery');
const d = new Discovery({ deviceId, displayName, interfaceName: 'en0' });
d.on('peers-changed', (peers) => { /* PEER_LIST payload'ı: [{ deviceId, displayName, ip, lastSeenMs }] */ });
d.on('peer-joined', (peer) => {});
d.on('peer-left', (peer, reason) => {}); // reason: 'goodbye' | 'timeout'
await d.start();
d.getPeers();
await d.stop();
```

## Geçici kısımlar / açık noktalar

- Mesaj doğrulaması geçici olarak burada yazıldı; Ela'nın `shared/` doğrulayıcısı main'e gelince ona geçilecek.
- Deneme programında `deviceId` her çalıştırmada rastgele. Gerçek sistemde S'ye kayıtlı kalıcı `deviceId` kullanılacak (REGISTERED sonrası).
- UUID'ler küçük harfli kanonik biçimde kabul ediliyor; ortak protokolde netleştirilmeli.

## Test sonuçları

- Birim testleri: 9/9 geçti (macOS, Node 26).
- **Yapılacak:** en az 3 eşle fiziksel LAN denemesi; katılma ≤ 4 sn, ayrılma ≤ 8 sn ölçümü; Wireshark'ta UDP paket açıklaması.

Ortak gereksinimler: [Proje bağlamı](../docs/AI_CONTEXT.md).

