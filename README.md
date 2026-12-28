# Raf

Raf fotoğraflarından kitap tespit eden, OCR ile kitap sırtlarını okuyan ve kitapların konumunu saklayan yerel uygulama. Kayıt, giriş, tarama ve inceleme aynı tarayıcı adresinde çalışır.

## macOS’te başlatma

1. Depoyu Mac’e klonla.
2. Apple Silicon ve macOS 15 veya üstünde [Homebrew](https://brew.sh/) kurulu olmalı. Intel Mac’te [Docker Desktop](https://www.docker.com/products/docker-desktop/) kurup aç.
3. Finder’da **Raf-Baslat.command** dosyasına çift tıkla. Terminal’den `./Raf-Baslat.command` da çalışır.

İlk açılış internet bağlantısı gerektirir. Başlatıcı bağımlılıkları kurar, OCR modellerini indirip hazır olduklarını kontrol eder ve [Raf’ı](http://127.0.0.1:3100/) açar. Yerel bir test hesabı oluşturup raf fotoğrafı yükleyebilirsin. Test bittikten sonra başlatıcının Terminal penceresinde **Ctrl+C** ile servisleri kapatabilirsin.

Apple Silicon’da başlatıcı Homebrew üzerinden Node.js 24, Python 3.10 ve MongoDB 8’i kurar. Python paketleri `.venv`, fotoğraflar, veritabanı, model önbelleği ve günlükler `.raf` altında kalır. Intel Mac’te Python sanal ortamı Docker imajında oluşturulur, veritabanı ve dosyalar Docker volume’larında saklanır. Bu yol PaddlePaddle’ın macOS Intel için gereken yerel paketi yayımlamaması nedeniyle kullanılır.

## Windows’ta başlatma

1. Depoyu klonla veya ZIP olarak indirip bir klasöre çıkar. Yol kısa olsun, örneğin `C:\Raf`.
2. **Raf-Baslat.bat** dosyasına çift tıkla. Windows “bilgisayarınızı korudu” derse **Ek bilgi → Yine de çalıştır**’ı seç.

Intel veya AMD işlemcili 64 bit Windows 10 (1803) ya da üstü gerekir. Başlatıcı Node.js 24, Python 3.10 ve MongoDB 8’i `.raf` klasörüne indirir; bilgisayarında kurulu sürümlere dokunmaz. Yönetici izni yalnızca Microsoft Visual C++ bileşeni eksikse istenir. İlk açılış internet bağlantısı gerektirir, sonraki açılışlar kurulumu atlar. Durdurmak için pencerede **Ctrl+C**’ye bas veya pencereyi kapat. Günlükler `.raf\logs` altındadır. Klasör yolunda Türkçe harf varsa OCR modelleri `C:\ProgramData\Raf` altına indirilir.

## Kitap bilgisi önerileri

Başlık, yazar ve tür önerilerini etkinleştirmek için `.env.example` dosyasını `.env` olarak kopyalayıp `RAF_OPENAI_API_KEY` değerini doldur ve başlatıcıyı yeniden aç. Anahtar boşsa fotoğraf işleme ve OCR yerelde çalışmaya devam eder. Anahtar etkin olduğunda öneriler için OCR metinleri OpenAI’ye gönderilir.
