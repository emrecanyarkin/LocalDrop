# Sinyalleşme entegrasyon sözleşmesi — ekip incelemesi gerekli

Bu belge Emrecan’ın modülünün mevcut davranışını açıklar. Ortak protokolü tek taraflı
değiştirmez; aşağıdaki uygulama tercihleri ekipçe kabul edilip ortak belgeye işlenmelidir.

## Zeynep’in yardımcı servisine

- WSS yolu `/signal`; önce REGISTER. UDP keşfi S’den alınmaz.
- Node `ws` istemcisi örneği (kendi cihaz yapılandırmanızdan okuyun):

```js
import { WebSocket } from 'ws';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const ws = new WebSocket('wss://GERCEK_S_IP:8443/signal', {
  ca: readFileSync('rootCA.pem'),
  rejectUnauthorized: true,
});
ws.on('error', error => console.error('WSS bağlantısı kurulamadı:', error.code));
ws.on('open', () => ws.send(JSON.stringify({
  v: 1, type: 'REGISTER', messageId: randomUUID(),
  deviceId: ownDeviceId, transferId: null,
  payload: { displayName, deviceToken },
})));
ws.on('message', bytes => {
  const message = JSON.parse(bytes.toString());
  // REGISTERED ile ownDeviceId doğrulanır; diğer kontrol mesajları tarayıcı köprüsüne iletilir.
});
```

Örnekteki ownDeviceId/displayName/deviceToken kendi özel yapılandırmanızdan gelmelidir.
Token tarayıcıya/UDP’ye/loga aktarılmaz. Yardımcıdaki `ws`, ping’e otomatik pong döndürür;
heartbeat için yeni JSON mesaj türü eklenmedi.

- REGISTERED payload: registeredDeviceId, sessionId, heartbeatMs=10000.
- REGISTER sonrası deviceId, doğrulanmış socket kimliğiyle aynı olmalı.
- Yeni doğrulanmış oturum eski socket’i 4001 SESSION_REPLACED ile kapatır.
- WSS kopması P2P DataChannel’ın otomatik olarak durduğu anlamına gelmez.
- Başka modülün yerel köprü API’si bu modülde uydurulmadı; ortak fonksiyon/olay adları birlikte belirlenecek.

## ACCEPT/REJECT hedefi: yeni alan eklenmedi

Kaynak sözleşmede ACCEPT payload boş; REJECT yalnızca isteğe bağlı reason içerir.
S, FILE_OFFER sırasında aşağıdaki geçici kontrol kaydını oluşturur:

```text
transferId -> { sender, receiver, state, touchedAt }
```

- FILE_OFFER hedefi payload.toDeviceId’den bulunur; hedef kayıtlı ve farklı cihaz olmalı.
- ACCEPT/REJECT hedefi transferId kaydındaki karşı taraftır. Alan eklemeye gerek yoktur.
- Yalnızca teklifin alıcısı, OFFERED durumunda ACCEPT/REJECT verebilir.
- ACCEPT sonrası SDP/ICE izinli. İlk SDP_OFFER gönderen, SDP_ANSWER alıcı tarafından üretilir.
- SDP/ICE içindeki toDeviceId aktarımın diğer tarafıyla eşleşmeli.
- Üçüncü cihaz aktarım kontrolünü kullanamaz.
- UUID ile ilgili aktarıma ait CANCEL/ERROR ve REJECT kayıt temizler; kopma veya oturum yenilenmesinde diğer eşe PEER_OFFLINE gider.
- COMPLETE/DataChannel mesajları S’ye gönderilmez. Bu yüzden S aktif dosya ilerlemesini/tamamlanmasını bilmez.
- Kayda yeni kontrol gelmezse 5 dakika sonunda sessizce silinir; 1000 eşzamanlı kontrol kaydı sınırı var.
- Yeniden bağlantıda kontrol kaydı yoksa yeniden FILE_OFFER ve ACCEPT gerekir.
  Alıcıdaki IndexedDB/transferId/hash eşleştirmesini Yaren ve Selinay ortak devam sözleşmesine göre yönetir.

## Ela’nın ortak protokol kütüphanesine

- `src/protocol.js` S’ye özel adaptördür; ortak shared/ kütüphanesi değildir.
- Ana zarf ve kaynak alanlar korundu. S gelen alanları/türleri sınırlar; dosya verisi alanı eklenemez.
- UUID metni küçük harf kanonik biçimde beklenir; mevcut istemci örneklerini bununla eşleştirin.
- WSS’de yalnızca REGISTER, FILE_OFFER, ACCEPT, REJECT, SDP_OFFER, SDP_ANSWER, ICE, CANCEL, ERROR.
- Dosya kontrolünde transferId UUID gerekir. CANCEL/ERROR için UUID veya null kabul edilir.
- UUID'li CANCEL/ERROR yalnızca mevcut aktarımın doğrulanmış katılımcısından kabul edilir;
  aynı aktarımın karşı tarafı kayıtlıysa ona iletilir. Bilinmeyen aktarım TRANSFER_NOT_FOUND,
  kimlik taklidi veya üçüncü cihaz müdahalesi UNAUTHORIZED olarak reddedilir.
- Null CANCEL/ERROR yalnızca kayıtlı socket'in kendi deviceId değeriyle kabul edilir;
  hiçbir eşe iletilmez, açık aktarımlar değişmez ve bildirim için yanıt üretilmez.
  Kayıt öncesi gönderim UNAUTHORIZED olur. Payload alanları ve boyut sınırları korunur.
- Bu davranış Ela'nın ortak doğrulayıcısıyla eşleştirilmiştir. Fiziksel testte ayrıca
  denenmelidir. S'nin kendi kayıt hataları da null ile dönebilir.
- 16 KiB kontrol; SDP zarfı dahil en fazla 128 KiB. İkili çerçeve ve DataChannel türleri reddedilir.
- ICE candidate için candidate zorunlu; sdpMid/sdpMLineIndex/usernameFragment isteğe bağlı veya null.
- Kaynakta açıkça verilmeyen ama burada kullanılan kontrol hata kodları:
  INVALID_STATE, TRANSFER_NOT_FOUND, SERVER_BUSY, RATE_LIMITED, INTERNAL_ERROR.
  Ela ile ortak hata listesinde kararlaştırılmalıdır.
- Rate limit: socket başına 10 saniyede 200 kontrol mesajı. Kayıtsız bağlantı ~10 saniyeden sonra süpürülür;
  tarama 10 saniyelik timer ile olduğundan gerçek kapanış en geç bir tarama aralığı kadar gecikebilir.
- Kimlik verisi veya tam SDP/dosya adı loglanmaz. Logda olay, tür, transferId ve oturum kimliği gibi metadata var.

## Gerçek entegrasyon kontrolü

1. İki fiziksel yardımcı REGISTERED almalı; yanlış token UNAUTHORIZED olmalı.
2. FILE_OFFER köprüden B tarayıcıya, ACCEPT A tarayıcıya ulaşmalı.
3. SDP/ICE değişmeli; Yaren gerçek DataChannel açmalı.
4. Dosya CHUNK/ACK S’ye uğramamalı; Wireshark ve getStats bunu ayrıca doğrulamalı.
5. REJECT halinde Yaren dosya göndermemeli. S’nin kontrol kaydı temizliği dosya gönderilmediğinin tek başına kanıtı değildir.
6. Kopma/iptal durumunu UI, gönderici ve alıcıyla birlikte doğrulayın.
