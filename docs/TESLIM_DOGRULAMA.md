# Teslim adayı doğrulaması - 8 Aralık 2026

## Kaynak ve Git işlemleri

Kaynak: `test/okul`, `b26af57ff14c28c896adf8bda804785149f6155a`.
Kontrol sırasında yerel HEAD ve GitHub branch ucu aynıydı. Çalışma alanında commit
edilmemiş uygulama değişikliği yoktu. `git ls-remote` ile uzak ref'ler okundu;
fetch/pull yapılmadı. main başlangıcı `c54517ab99fb785b5262254f2a9f0cdb63a99aeb` idi.

Ayrı teslim worktree'sinde yerel main, `git merge --ff-only test/okul` ile ilerletildi.
Çakışma çıkmadı; uygulama dosyaları değiştirilmedi. Kök README, config örneği ve
bu doğrulama belgesi teslim hazırlığı için eklendi/güncellendi. Yerel commit,
GitHub'a push ve uzaktaki main'in güncellenmesi anlamına gelmez.

Diğer ekip branch'leri birleştirilmedi. `yaren/sender` 9568004 ve
`ela/protocol-ui` cf3f8bb bu tabanda yoktur. Bu nedenle daha yeni ekip raporlarındaki
sender 54/shared 57 test sonucu veya gerçek kalan parçadan devam davranışı bu
pakete doğrudan atfedilmemelidir. Bu paketin sender testi 44, shared kontrolü 50'dir.

## Otomatik kontroller

Kaynak sürümde: 121 Node testi + 50 shared kontrolü başarılı; başarısız/atlanan yok.
Yerel main birleştirmesinden sonra aynı komutlar tekrar çalıştırıldı: 121/121
Node testi ve 50/50 shared kontrolü geçti; başarısız ve atlanan yok.
Sonuçlar docs/test-results/ altında tutulur.

Ek olarak izole headless Chrome ile iki localhost origin üzerinde gerçek S,
helper, WebRTC ve IndexedDB kullanıldı. Ret halinde DataChannel açılmadı;
32.769 bayt A→B ve 1 MiB B→A aktarımının indirilen içeriği birebir eşleşti.
Sayfa yenilenince kayıt korundu, Sil sonrasında geri gelmedi; yakalanan
JavaScript hatası yoktu. Bu tarayıcı kontrolünde eş listesi simüledir.
Fiziksel LAN, iki gerçek bilgisayar veya RESUME kanıtı değildir.

| Modül | Kontrol sayısı | Kapsam |
|---|---:|---|
| Helper | 30 | UDP yardımcıları/keşif, localhost bridge ve origin/tab-token |
| Shared | 50 | Protokol, CHUNK ve hash |
| Sender | 44 | Gönderici/parçalama/oturum; sahte bağlantılı senaryolar dahil |
| Receiver | 21 | Alıcı/kalıcılık mantığı ve benzetilmiş oturumlar |
| Signaling | 25 | Gerçek loopback TLS/WSS, kayıt, yetki, CANCEL/ERROR, oturum |
| Ortak kontrol | 1 | Gerçek S/helper köprüsü; eş listesi ve RTC simüle |

Bu testler kendi geçici CA ve cihaz kayıtlarıyla çalışır. Gerçek yerel sırlar
kullanılmaz ve gerçek sunucu durdurulmaz. Kurulum komutları kök README'dedir.

## Fiziksel deneylerin ayrımı

7 Aralık'taki iki MacBook/hotspot aktarımı ve Emrecan'ın signaling PCAP/Terminal
kanıtları önceki raporlardadır. Kullanıcının paylaştığı birleşik ekip raporunda
başka üyelerin ve daha yeni sürümlerin deneyleri de bulunur. Bu hazırlık sırasında
fiziksel iki/üç cihaz, hotspot, Wi-Fi kesintisi, %30/%70 devam veya PCAP deneyi
**yeniden yapılmadı**. Bunların sonuçları otomatik kontrollerle aynı sayılmadı.

## Gizli dosyaların korunması

Gerçek S config'i, cihaz tokenları, sunucu sertifikası/anahtarı, kök CA ve helper
config/CA dosyaları mevcut konumlarında tutulur. Git tarafından takip edilmedikleri
kontrol edilir. Önce/sonra içerik parmak izleri yalnız yerel denetim için karşılaştırılır;
parmak izi envanteri veya gerçek dosyalar teslim ZIP'ine girmez.

ZIP takip edilen kaynak dosyalarından oluşturulur. `.git`, `node_modules`, özel
anahtar, gerçek `.local.json`, gerçek CA/sertifika ve kişisel config içermez.
Arşiv yeniden açılarak dosya yolları, CRC, gerçek token/özel anahtar ve kaynak
bütünlüğü açısından denetlenir. Başka makinede sertifika ve cihaz kaydının ayrı
hazırlanması gerekir; ZIP hazır çalışan kimlik içermez.

## Onay sınırı

Push ve GitHub main güncellemesi kullanıcı onayı bekler. ÖYS yüklemesi yapılmaz.
