# Raf

Raf fotoğraflarından kitapları tespit eden, kitap sırtlarını OCR ile okuyan ve kitapların konumunu saklayan yerel uygulama. macOS ve Windows’ta çalışır. Kayıt, giriş, tarama ve inceleme aynı tarayıcı adresinde yapılır.

## Gereksinimler

| Bilgisayar | Sistem | Önceden kurulması gereken |
| --- | --- | --- |
| Windows (Intel veya AMD) | 64 bit Windows 10 (1803) veya üstü | Yok |
| Mac (Apple Silicon) | macOS 15 veya üstü | [Homebrew](https://brew.sh/) |
| Mac (Intel) | Docker Desktop’ın desteklediği bir macOS sürümü | [Docker Desktop](https://www.docker.com/products/docker-desktop/) |

ARM işlemcili Windows bilgisayarlar desteklenmez. İlk açılış internet bağlantısı gerektirir.

## Başlatma

Önce depoyu bilgisayarına indir:

```bash
git clone https://github.com/FatihBrck/bitirme-mac.git
```

Windows’ta Git yerine GitHub’daki **Code → Download ZIP** seçeneğini de kullanabilirsin. Klasörü `C:\Raf` gibi kısa bir yola koy; 90 karakterden uzun yollar kabul edilmez.

### Windows

**Raf-Baslat.bat** dosyasına çift tıkla. Windows “bilgisayarınızı korudu” derse **Ek bilgi → Yine de çalıştır**’ı seç. Yönetici izni yalnızca Microsoft Visual C++ bileşeni eksikse istenir.

### macOS

Intel Mac’te önce Docker Desktop’ı aç. Ardından Finder’da **Raf-Baslat.command** dosyasına çift tıkla. İstersen Terminal’de proje klasöründen de başlatabilirsin:

```bash
./Raf-Baslat.command
```

### Açıldıktan sonra

Başlatıcı bağımlılıkları kurar, OCR modellerini indirir ve hazır olduğunda [Raf’ı](http://127.0.0.1:3100/) tarayıcıda açar. İlk kurulum internet hızına göre uzun sürebilir. Sonraki açılışlar kurulu bağımlılıkları yeniden kullanır.

Yerel bir hesap oluşturup JPEG, PNG veya WebP biçiminde, en fazla 20 MB’lık raf fotoğrafları yükleyebilirsin.

Durdurmak için başlatıcının penceresinde **Ctrl+C**’ye bas. Windows’ta pencereyi kapatman da yeterlidir.

## Kitap bilgisi önerileri (isteğe bağlı)

Başlık, yazar ve tür önerileri için bir OpenAI API anahtarı gerekir:

1. Proje klasöründeki `.env.example` dosyasını `.env` adıyla kopyala.
2. `.env` içindeki `RAF_OPENAI_API_KEY` değerini doldur.
3. Başlatıcıyı kapatıp yeniden aç.

Anahtar boşsa fotoğraf işleme ve OCR yerelde çalışmaya devam eder. Anahtar etkinken öneriler için OCR metinleri OpenAI’ye gönderilir, fotoğraflar gönderilmez.

## Kurulum ve veriler nerede?

| | Windows | Mac (Apple Silicon) | Mac (Intel) |
| --- | --- | --- | --- |
| Node.js 24, Python 3.10, MongoDB 8 | `.raf\tools` | Homebrew | Docker imajları |
| Python paketleri | `.venv` | `.venv` | Docker imajı |
| Veritabanı ve fotoğraflar | `.raf` | `.raf` | Docker volume’ları |
| OCR modelleri | `.raf` | `.raf` | Docker volume’u |
| Günlükler | `.raf\logs` | `.raf/logs` | `docker compose logs` |

- `.raf` klasörünü silersen kayıtlı kitapların ve fotoğrafların da silinir.
- Windows’ta bilgisayarında kurulu Node.js, Python ve MongoDB sürümlerine dokunulmaz.
- Windows’ta klasör yolunda Türkçe harf varsa OCR modelleri `C:\ProgramData\Raf` altına indirilir.
- Intel Mac’te Docker kullanılır, çünkü PaddlePaddle bu Mac’ler için gereken paketi yayımlamıyor.

## Sorun giderme

| Sorun | Çözüm |
| --- | --- |
| “Port … kullanımda” | Açık kalmış başka bir Raf penceresi varsa kapat. Raf 3100, 8100 ve 27131 portlarını kullanır; Intel Mac’te yalnızca 3100. |
| macOS’te “Permission denied” veya erişim izni uyarısı | Terminal’de proje klasöründen `bash Raf-Baslat.command` komutunu çalıştır. |
| “Docker Desktop henüz çalışmıyor” | Docker Desktop’ı aç, hazır olmasını bekle ve yeniden dene. |
| “Klasör yolu çok uzun” | Projeyi `C:\Raf` gibi kısa bir yola taşı. |
| “Bir servis durdu” veya “OCR hazır değil” | Yukarıdaki tabloda belirtilen günlüklere bak. |
