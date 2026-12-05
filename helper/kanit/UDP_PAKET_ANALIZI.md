# UDP keşif paketlerinin Wireshark analizi

**Hazırlayan:** Zeynep Uz  
**Kayıt dosyası:** `udp-kesif.pcapng` (bu klasörde)  
**Tarih:** 5 Aralık 2026  
**Araç:** Wireshark 5.0.0, macOS, arayüz `en0` (Wi-Fi)

## Deney düzeni

- Tek bilgisayar (Zeynep'in MacBook Air'i), Wi-Fi'a bağlı. IP: `192.168.123.138/24`.
- Yakalama sırasında `node helper/src/discovery-demo.js --name "Zeynep Mac"` yaklaşık 37 sn çalıştırıldı, sonra Ctrl + C ile kapatıldı.
- Görüntüleme filtresi: `udp.port == 45890`
- Deneme programı her çalıştırmada rastgele bir deviceId üretir. Bu kayıttaki deviceId (`98d27ed2-…`) cihazın kalıcı deviceId'si değildir.

## Sonuç özeti

| Ölçüt | Gözlenen | Beklenen (protokol) |
|---|---|---|
| Toplam LocalDrop paketi | 20 (19 HELLO + 1 GOODBYE) | — |
| HELLO aralığı (Delta) | 1,997 – 2,003 sn | 2 sn |
| Kaynak | `192.168.123.138:45890` | Seçilen arayüzün adresi |
| Hedef | `192.168.123.255:45890` | Arayüzün broadcast adresi, UDP 45890 |
| Ethernet hedefi | `ff:ff:ff:ff:ff:ff` (Broadcast) | Yerel ağdaki tüm cihazlar |
| HELLO boyutu | 294 bayt çerçeve, 252 bayt veri | UDP kontrol mesajı ≤ 1 KiB |
| GOODBYE | Son HELLO'dan 0,93 sn sonra, 254 bayt veri | Kapanışta gönderilir |

## Bir HELLO paketinin katmanları

Wireshark'ta bir HELLO çerçevesi (294 bayt) şu katmanlardan oluşur:

| Katman | Boyut | Önemli alanlar |
|---|---|---|
| Ethernet II | 14 bayt | Kaynak MAC `22:d5:90:9d:79:d7`, hedef `ff:ff:ff:ff:ff:ff`, tür `0x0800` (IPv4) |
| IPv4 | 20 bayt | Kaynak `192.168.123.138`, hedef `192.168.123.255`, protokol 17 (UDP), TTL 64, toplam uzunluk 280 |
| UDP | 8 bayt | Kaynak port 45890, hedef port 45890, uzunluk 260 (8 + 252) |
| Veri (JSON) | 252 bayt | LocalDrop HELLO mesajı |

14 + 20 + 8 + 252 = 294 bayt, Wireshark'ın gösterdiği çerçeve boyutuyla aynıdır.

### Veri kısmı (JSON)

```json
{
  "v": 1,
  "type": "HELLO",
  "messageId": "<her pakette yeni UUID>",
  "deviceId": "98d27ed2-b034-41cb-b2d0-3eff27296cca",
  "transferId": null,
  "payload": {
    "app": "LocalDrop",
    "displayName": "Zeynep Mac",
    "signallingId": "98d27ed2-b034-41cb-b2d0-3eff27296cca"
  }
}
```

GOODBYE paketi aynı yapıdadır; yalnızca `"type": "GOODBYE"` olur. "GOODBYE" kelimesi "HELLO"dan 2 karakter uzun olduğu için GOODBYE paketinin verisi 254 bayttır.

## Yorum

1. **Broadcast:** Paket IP katmanında alt ağın broadcast adresine (`.255`), Ethernet katmanında `ff:ff:ff:ff:ff:ff` adresine gider. Böylece aynı yerel ağdaki tüm cihazlar paketi alır; merkezi bir sunucu gerekmez.
2. **UDP seçimi:** Keşif mesajı küçük ve düzenli tekrarlanır. Bir paket kaybolsa bile 2 sn sonra yenisi gelir. Bu yüzden bağlantı kurmayan, hafif UDP uygundur; TCP broadcast'i zaten desteklemez.
3. **Zamanlama:** Delta değerleri 2 sn'ye çok yakındır (en fazla ±3 ms sapma). Alıcı 6 sn HELLO duymazsa eşi listeden çıkarır; bu da en az 2 HELLO'nun art arda kaybına tolerans sağlar.
4. **Hızlı ayrılma:** GOODBYE sayesinde düzgün kapanan cihaz, zaman aşımı beklenmeden hemen listeden çıkarılır.
5. **IP adresinin kaynağı:** Mesajın içinde IP alanı yoktur. Alıcı, eşin IP'sini IP başlığındaki kaynak adresinden alır; böylece bir cihaz mesajın içine sahte bir IP yazamaz.
6. **Güvenlik notu:** HELLO şifresiz ve kimlik doğrulamasızdır; ağdaki herkes görebilir. Bu yüzden içinde gizli bilgi (deviceToken gibi) bulunmaz. Gerçek kimlik doğrulaması sinyalleşme sunucusunda (WSS + token) yapılır.

## Sınırlar / yapılacaklar

- Bu kayıt tek bilgisayardan alındı; yalnızca gönderimi gösterir. Başka bir bilgisayarın paketi alıp listeye eklediği iki bilgisayarlı testte ayrıca gösterilecek.
- Katılma (≤ 4 sn) ve ayrılma (≤ 8 sn) süreleri iki/üç bilgisayarlı testte ölçülecek.
