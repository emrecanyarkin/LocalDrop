# Ekip ve GitHub çalışma düzeni

## Görev sahipleri

| Kişi | Branch | Klasör |
|---|---|---|
| Emrecan Yarkın | `emrecan/signaling` | `signaling/` |
| Zeynep Uz | `zeynep/discovery-helper` | `helper/` |
| Yaren Deniz Gündoğan | `yaren/sender` | `sender/` |
| Selinay Arslan | `selinay/receiver` | `receiver/` |
| Ela Dolunay | `ela/protocol-ui` | `shared/`, `ui/` |
| Çelik Fındıkçıoğlu | `celik/http-tests` | `http-reference/`, `experiments/` |

## Kurallar

- Repo ve entegrasyon koordinasyonu Emrecan'da; her kişi kendi modülünün kod/test/README ve rapor bölümünden sorumlu.
- Branch'ler ortak başlangıç main commit'inden oluşturulacak. Bu dosya branch'lerin açıldığını göstermez.
- Kendi hesabınızla küçük commit'ler yapın; çalışan parçalar için main hedefli Pull Request açın.
- En az bir arkadaş incelemeli; katkı geçmişini koruyan normal merge önerilir.
- Ortak protokolü tek başınıza değiştirmeyin. shared/ değişikliklerini Ela, kök config/bağımlılık düzenini Emrecan koordine eder.
- Branch farklı olsa da aynı dosyadaki değişiklikler çakışabilir; dosya sahibiyle birlikte çözün.
- Fetch, pull, push, merge ve branch oluşturma farklı işlemlerdir; ne yaptığınızı bilerek uygulayın.
- Tamamlandı: kod çalışıyor, ilgili senaryolar denendi, README var ve başka bir arkadaş çalıştırdı.
- Başka modül hazır değilse sahte veri/test adaptörüyle başlayın; gerçek ağ testini ayrıca yapın.
- En az iki fiziksel bilgisayarda deneyin; yalnızca localhost sonucu yeterli değildir.
- Son gün ilk kez entegrasyon yapmayın. Herkes raporda ve demoda kendi katkısını açıklar.

## GitHub Desktop kısa akış

1. Repoyu clone edin. main'den size ait branch'i seçin/oluşturun.
2. Dosyaları düzenleyin → kendi branch'inize commit → push.
3. Hedefi main olan PR açın, deneme adımlarını yazın.
4. İnceleme ve merge sonrasında yeni ortak kodu almak için main'i güncelleyin ve kendi branch'inize birleştirin.
5. Yeni görevler için güncel main'den yeni branch açılabilir.

## 4–8 Aralık hedefleri

- 4 Aralık: ortak sözleşme, repo, minimum S/protokol ve paralel geliştirme.
- 5 Aralık: keşif + yardımcı + S, teklif/onay, gerçek WebRTC denemesi.
- 6 Aralık: en geç küçük dosya + kalıcı ACK + SHA-256; ilk ölçümler ve devam entegrasyonu.
- 7 Aralık: kesinti/hata testleri, ağ deneyleri, rapor ve demo hazırlığı.
- 8 Aralık: teslim saatinden önce temiz kurulum, son kontrol ve teslim.

Bu takvim hedef niteliğindedir; bitmiş iş veya süre garantisi değildir. Mobil mod ek hedeftir.
