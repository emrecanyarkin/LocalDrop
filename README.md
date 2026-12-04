# LocalDrop

Group10 LocalDrop - Yerel ağda doğrudan, şifreli ve devam edebilir dosya paylaşımı.

## Mevcut durum

Bu repo ortak başlangıç iskeletidir. Henüz çalışan uygulama veya doğrulanmış test sonucu içermez.
Kurulum ve çalıştırma komutları modüller geliştirildikçe eklenecektir.

## Önce okunacaklar

- [Görev sahipleri ve çalışma düzeni](docs/TEAM.md)
- [Yapay zekâlar için ayrıntılı proje bağlamı](docs/AI_CONTEXT.md)
- [Ortak protokol ve modül arayüzleri](docs/PROTOCOL.md)

## Mimari

- `helper/`: UDP cihaz keşfi, localhost arayüz sunumu ve WSS köprüsü.
- `signaling/`: S bilgisayarında kimlik doğrulama ve kontrol mesajı yönlendirme.
- `sender/`: Tarayıcıda WebRTC bağlantısı ve gönderici.
- `receiver/`: Tarayıcıda IndexedDB, ACK ve devam.
- `shared/`: Node.js ve tarayıcı için ortak protokol/hash araçları.
- `ui/`: Web arayüzü.
- `http-reference/`: Karşılaştırma için sunuculu HTTP aktarımı.
- `experiments/`: Ölçüm araçları ve deney yönergeleri.
- `config/`: Gizli bilgi içermeyen yapılandırma örnekleri.
- `tests/fixtures/`: Ortak test mesajları ve küçük test verileri.

Ana dosya yolu A → B WebRTC DataChannel'dır. S yalnızca kontrol mesajlarını yönlendirir;
keşif listesini üretmez ve P2P modunda dosya baytlarını işlemez.

## İlk çalışma sırası

1. Ortak protokol/fonksiyon/olay sözleşmesini netleştirin.
2. Herkes kendi branch'inde bağımsız modülüne başlasın.
3. Önce keşif + kontrol yolu, sonra WebRTC ve küçük dosya + kalıcı ACK + hash birleştirilsin.
4. Devam, olumsuz testler, HTTP/P2P ölçümleri ve teslim kanıtları tamamlanmalı.

Hedef teslim: 8 Aralık 2026; kesin saat ayrıca teyit edilmelidir.
Özel anahtar, cihaz tokenı ve .env dosyalarını repoya eklemeyin.
