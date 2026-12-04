# LocalDrop v1 ortak sözleşmesi

Kaynak gereksinimlerinin ayrıntılı özeti [AI_CONTEXT.md](AI_CONTEXT.md) bölüm 6'da yer alır.
Bu dosya henüz kodlanmış bir API tanımı değildir. Ela doğrulama kütüphanesini geliştirirken
ekiple birlikte kesin mesaj/arayüz örneklerini burada tutacaktır.

## Sabit başlangıç gereksinimleri

- UTF-8 JSON: v, type, messageId, deviceId, transferId, payload.
- v=1; dosya sınırı 100 MiB; boş dosya reddedilir.
- CHUNK: 36 bayt başlık, en fazla 32768 bayt veri; unsigned big-endian alanlar.
- ACK kalıcı IndexedDB işleminden sonra; 32 parça / 500 ms, son parçada hemen.
- nextIndex ilk eksik kalıcı parçadır; hash eşleşmesi ve COMPLETE olmadan başarı gösterilmez.
- P2P dosya baytları S üzerinden geçmez. Keşif listesi UDP'den gelir.

## İlk gün netleştirilecekler

- ACCEPT/REJECT gibi yanıtlarda hedef yönlendirme: payload hedefi mi transfer kaydı mı?
- Köprü gönderme/alma, cihaz listesi ve aktarım durum/ilerleme olaylarının arayüzleri.
- Sayfa yeniden açılınca transferId/meta veri eşleştirmesi ve yeniden onay/bağlantı akışı.
- RESUME_REQUEST/STATE sırası, zaman aşımı, iptal ve kaynak temizliği.
- Ortak hash modülünün veri/çağrı arayüzü ve tüm dosyanın doğru SHA-256 hesabı.
- HTTP son kalıcı alım onayı ve ölçüm kayıtlarının ortak alanları.

Kararlar tüm ilgili modül sahipleriyle paylaşılmalı; protokol tek taraflı değiştirilmemeli.
