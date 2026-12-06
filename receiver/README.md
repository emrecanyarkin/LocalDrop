# receiver – Alıcı modülü

**Sorumlu:** Selinay Arslan
**Branch:** `selinay/receiver`

## Ne yapar?

Gönderen bilgisayardan WebRTC DataChannel ile gelen dosya parçalarını alır ve şunları yapar:

1. Her parçayı Ela'nın `decodeChunk` aracıyla çözer; aktarım kimliğini, parça numarasını ve uzunluğunu kontrol eder.
2. Parçayı tarayıcının kalıcı deposu **IndexedDB**'ye yazar. Sayfa kapansa bile kayıt silinmez.
3. Yazma bittikten **sonra** göndericiye `ACK { nextIndex }` gönderir. Kural: her 32 parçada bir, 500 ms'de bir ya da son parçada hemen.
4. Bağlantı koparsa durumu `PAUSED` olur. O ana kadar gelen parçalar diskte kalır.
5. Aynı dosya yeniden teklif edilince eski kaydı bulur. `RESUME_STATE { nextIndex }` ile kalınan yeri bildirir.
6. `FILE_END` gelince tüm dosyanın SHA-256 özetini hesaplar. Eşleşirse `COMPLETE { size, sha256 }`, eşleşmezse `ERROR HASH_MISMATCH` gönderir.
7. Kullanıcı tamamlanan dosyayı "Kaydet" ile bilgisayarına indirir.

## Dosyalar

| Dosya | Görevi |
|---|---|
| `storage.js` | IndexedDB katmanı (parça kaydı, ilk eksik parça, dosyayı birleştirme). Testler için bellek içi sürümü de var. |
| `receiver-core.js` | Alıcı mantığı: doğrulama, ACK politikası, devam, SHA-256, COMPLETE/ERROR. Ağdan bağımsız. |
| `receiver-session.js` | Helper köprüsü ve WebRTC: FILE_OFFER → ACCEPT/REJECT → SDP_ANSWER/ICE → DataChannel. |
| `index.html` | Uçtan uca deneme sayfası. Alma: bu modül; gönderme: Yaren'in `sender/` modülü. |
| `manual-test.html` | Ağsız elle test: sahte gönderici, gerçek IndexedDB, kesinti/devam/hata senaryoları. |
| `serve.cjs` | `manual-test.html` için bağımlılıksız yerel sunucu. |
| `test/receiver.test.cjs` | Çekirdek testleri (18 test). |
| `test/session.test.cjs` | Yaren'in gerçek göndericisiyle tam akış testi (3 test). |

## Çalıştırma

Gerekenler: Node.js 22+, Ela'nın `shared/` dosyaları. Uçtan uca testler için Yaren'in `sender/` dosyaları da gerekir. Bunlar bu branch'te yoksa ilgili testler hata vermez, **atlanır**.

### Otomatik testler

Repo kök klasöründe:

```bash
node --test receiver/test/receiver.test.cjs receiver/test/session.test.cjs
```

### Elle test (ağ gerekmez)

```bash
node receiver/serve.cjs
```

Tarayıcıda `http://127.0.0.1:8000/receiver/manual-test.html` adresini aç. Önerilen sıra:
1. **B) %30'da kes**
2. **E) Sayfayı yenile**: yarım kayıt yeniden görünmeli.
3. **D) Devam et**: kalınan parçadan devam etmeli ve SHA-256 eşleşmeli.

### İki bilgisayarlı gerçek test

Zeynep'in helper'ı çalışırken (`helper/KURULUM_VE_TEST.md`) her iki bilgisayarda şu adresi aç:

```
http://127.0.0.1:8787/receiver/
```

Bir tarafta dosya seç ve "Gönder" de. Diğer tarafta "Kabul" de. Bunun için aynı branch'te `shared/`, `sender/`, `helper/` ve `receiver/` birlikte bulunmalı (main birleşince).

## Dış arayüz

```js
// Tarayıcı
const storage  = await LocalDropReceiverStorage.openIndexedDBStorage();
const receiver = new LocalDropReceiver(helper, storage, event => { /* event.state */ });
helper.onReady = () => receiver.start();
receiver.accept(transferId);          // OFFER olayından sonra
receiver.reject(transferId, "neden");
receiver.cancel();
const blob = await receiver.getBlob(fileKey, mime);
```

Olaylar (`event.state`): `OFFER`, `OFFER_WITHDRAWN`, `ACCEPTED`, `REJECTED`, `READY` (`resumed`, `nextIndex`), `SDP_ANSWER_SENT`, `CHANNEL_OPEN`, `RESUME_STATE_SENT`, `PROGRESS` (`nextIndex`, `totalChunks`, `percentage`), `ACK_SENT`, `ICE_PAIR`, `VERIFYING`, `COMPLETE` (`fileKey`, `fileName`, `mime`, `receiveMs`, `hashMs`), `PAUSED`, `ERROR` (`code`, `reason`), `CANCELLED`, `CONNECTION_STATE`.

Ela arayüzde bu olayları kullanabilir. Yaren'in `LocalDropSender` olay biçimiyle aynı kalıptadır: `{ state, ...ayrıntılar }`.

## DataChannel'da kullanılan mesajlar

| Mesaj | Yön | payload |
|---|---|---|
| CHUNK (ikili) | gönderici → alıcı | Ela'nın 36 baytlık başlığı + veri |
| `RESUME_STATE` | alıcı → gönderici | `{ nextIndex }` (kanal açılınca ve RESUME_REQUEST'e cevap olarak) |
| `ACK` | alıcı → gönderici | `{ nextIndex }` |
| `FILE_END` | gönderici → alıcı | `{}` |
| `RESUME_REQUEST` | gönderici → alıcı | `{ size, sha256 }` |
| `COMPLETE` | alıcı → gönderici | `{ size, sha256 }` |
| `ERROR` / `CANCEL` | iki yön | `{ code, reason }` |

## Ekiple netleştirilmesi gerekenler (öneri, karar değil)

1. **Devam eşleştirmesi:** Alıcı parçaları `sha256 + size` anahtarıyla saklıyor, `transferId` ile değil. Böylece göndericinin ürettiği yeni `transferId` ile gelen aynı dosya tanınıyor. Tamamlanmış bir dosya tekrar gelirse baştan alınıyor; bu, ölçüm tekrarlarının gerçek olması için.
2. **Gönderici tarafında devam (Yaren):** Şu anki `LocalDropSender.send()` her zaman 0. parçadan başlıyor ve `RESUME_STATE` mesajını okumuyor. Alıcı bu durumda da doğru tamamlıyor: zaten kayıtlı parçaları yeniden yazmıyor, son ACK'yi yine gönderiyor. Ama kayıtlı parçalar ağdan tekrar geçiyor. Gerçek "kalınan yerden gönderme" için gönderici `RESUME_STATE.nextIndex` değerinden başlamalı. Bu değişiklik Yaren'in kararı.
3. **Yeni hata kodları (Ela ile ortak listeye):** `INCOMPLETE_TRANSFER` (eksik parçayla FILE_END), `STORAGE_ERROR`, `INTERNAL_ERROR`. Mevcut kodlar: `INVALID_FRAME`, `HASH_MISMATCH`, `RESUME_MISMATCH`, `STORAGE_QUOTA`.
4. ACK/RESUME/COMPLETE payload alanları `shared/protocol.js`'de henüz doğrulanmıyor. Yukarıdaki tablo Ela'ya öneri olarak iletilebilir.

## Test sonuçları

Tarih: 7 Aralık 2026. Aşağıdakiler **aynı bilgisayarda** yapıldı; **iki fiziksel bilgisayarla LAN testi henüz yapılmadı.**

| Test | Ortam | Sonuç |
|---|---|---|
| 18 çekirdek testi (ACK politikası, %30/%70 devam, bozuk/sıra dışı parça, hash, kota, iptal…) | Node.js 22, bellek içi depo | 18/18 geçti |
| Yaren'in gerçek `LocalDropSender` koduyla tam akış (teklif, ret, başka cihaz) | Node.js 22, sahte ağ | 3/3 geçti |
| 100 MiB, Yaren'in göndericisiyle | Node.js 22, bellek içi depo | COMPLETE |
| `manual-test.html`: %30'da kes → sayfayı yenile → devam | Chrome, gerçek IndexedDB | Kalınan parçadan devam etti, SHA-256 eşleşti |
| `manual-test.html`: 100 MiB, %30'da kes → devam | Chrome, gerçek IndexedDB | 960/3200 parçadan devam, COMPLETE |
| `index.html`: 19 MiB, iki ayrı Chrome profili | Gerçek WebRTC, helper yerine geçici sahte köprü | COMPLETE, indirilen dosya bayt bayt aynı, ICE çifti host–host |
| `index.html`: 57 MiB, gönderici sekmesi ~%48'de kapatıldı, yeniden teklif | Gerçek WebRTC, sahte köprü | 885/1832 parçadan devam, COMPLETE, bayt bayt aynı |

Notlar:
- Son iki satırdaki köprü geçici bir test aracıdır. Gerçek helper + S ile test henüz yapılmadı.
- Sekme aniden kapandığında WebRTC'nin kopmayı fark etmesi yaklaşık 20 saniye sürdü (tarayıcı davranışı).

**Yapılacaklar:** iki fiziksel bilgisayarda gerçek helper + S ile test; sayfa yenileme + gerçek ağ ile devam; kota aşımının gerçek tarayıcıda denenmesi; Çelik'in ölçümleri için alım süreleri (`receiveMs`) CSV'ye aktarılabilir.

Ortak gereksinimler: [Proje bağlamı](../docs/AI_CONTEXT.md).
