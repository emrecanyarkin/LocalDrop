# Yapılandırma örnekleri

- `server.example.json`: S config'inin şeması; yer tutucularla doğrudan çalışmaz.
- `../helper/config.example.json`: istemci config örneği; gerçek kimlik/token/CA içermez.
- Sertifika yolları S config'inin bulunduğu klasöre, helper caFile yolu helper
  config'inin bulunduğu klasöre göre çözülür.

Başka bilgisayarda yeni ortam ve cihaz kaydı hazırlığı kök README'de açıklanır.
Mevcut çalışan kurulumda config/CA/anahtar üretme veya bunların üzerine yazma.
`*.local.json`, `signaling/local/`, `helper/certs/` ve özel anahtarlar Git dışındadır.
Güven kökü rootCA.pem istemcilere verilebilir; CA özel anahtarı istemcilere verilmez.
