# Raf'ı Windows'ta kurar ve açar. Raf-Baslat.bat dosyasına çift tıklayarak çalıştır.
# Node.js, Python ve MongoDB sisteme kurulmaz; hepsi proje içindeki .raf klasöründe kalır.
# Dosya, Windows PowerShell 5.1 Türkçe karakterleri doğru okusun diye UTF-8 BOM ile kayıtlıdır.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$root = $PSScriptRoot
$url = 'http://127.0.0.1:3100'
$aiUrl = 'http://127.0.0.1:8100'
$runtime = Join-Path $root '.raf'
$tools = Join-Path $runtime 'tools'
$logs = Join-Path $runtime 'logs'
$venv = Join-Path $root '.venv'
$curl = Join-Path $env:SystemRoot 'System32\curl.exe'
$utf8 = New-Object Text.UTF8Encoding($false)
$services = New-Object Collections.ArrayList

$nodeVersion = '24.24.0'
$nodeHash = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
$pythonVersion = '3.10.11'
$pythonHash = '7c6f99b160a36a7e09492dfcff2b0a3a60bb5229ca44cdcc3ecb32871a6144d0'
$mongoVersion = '8.0.40'
$mongoZip = "https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-$mongoVersion.zip"

function Say($text) { Write-Host $text -ForegroundColor Cyan }

function Assert-Native($message) {
    if ($LASTEXITCODE -ne 0) { throw "$message (kod $LASTEXITCODE)" }
}

function Assert-Hash($path, $expected) {
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $expected) {
        Remove-Item -LiteralPath $path -Force
        throw "İndirilen dosya doğrulanamadı: $(Split-Path $path -Leaf). İnternet bağlantını kontrol edip yeniden dene."
    }
}

function Get-Download($address, $path, $range) {
    $options = @('--fail', '--location', '--retry', '3', '--progress-bar', '--output', $path)
    if ($range) { $options += @('--range', $range) }
    & $curl @options $address
    Assert-Native "İndirilemedi: $address"
}

# Arşivi önce geçici klasöre açar; yarıda kesilen kurulum tamamlanmış sayılmaz.
function Install-Archive($name, $address, $hash, $inner, $target) {
    if (Test-Path -LiteralPath $target) { return }
    Say "$name indiriliyor..."
    $archive = Join-Path $tools 'indirme.zip'
    $staging = Join-Path $tools 'acilan'
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
    Get-Download $address $archive
    Assert-Hash $archive $hash
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $staging)
    Move-Item -LiteralPath (Join-Path $staging $inner) -Destination $target
    Remove-Item -LiteralPath $archive -Force
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
}

# MongoDB arşivi 810 MB'tır ve çoğu hata ayıklama verisidir. Yalnızca gereken dosyanın
# bayt aralığı indirilir, açılır ve özeti doğrulanır.
function Install-MongoFile($range, $hash, $target) {
    if (Test-Path -LiteralPath $target) { return }
    $packed = "$target.indirme"
    $unpacked = "$target.acilan"
    Get-Download $mongoZip $packed $range
    $source = [IO.File]::OpenRead($packed)
    try {
        $deflate = New-Object IO.Compression.DeflateStream($source, [IO.Compression.CompressionMode]::Decompress)
        $output = [IO.File]::Create($unpacked)
        try { $deflate.CopyTo($output) } finally { $output.Dispose(); $deflate.Dispose() }
    } finally { $source.Dispose() }
    Assert-Hash $unpacked $hash
    Remove-Item -LiteralPath $packed -Force
    Move-Item -LiteralPath $unpacked -Destination $target
}

function Install-VisualCpp {
    $system = Join-Path $env:SystemRoot 'System32'
    $missing = @('msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll') |
        Where-Object { -not (Test-Path -LiteralPath (Join-Path $system $_)) }
    if (-not $missing) { return }
    Say 'Microsoft Visual C++ bileşeni kuruluyor. Windows izin isterse Evet de.'
    $setup = Join-Path $tools 'vc_redist.x64.exe'
    Install-MongoFile '785069339-810140357' '37ed59a66699c0e5a7ebeef7352d7c1c2ed5ede7212950a1b0a8ee289af4a95b' $setup
    $process = Start-Process -FilePath $setup -ArgumentList '/install', '/passive', '/norestart' -Verb RunAs -Wait -PassThru
    # 1638: daha yeni sürüm kurulu, 3010: kuruldu, yeniden başlatma öneriliyor.
    if ($process.ExitCode -notin 0, 1638, 3010) { throw "Visual C++ bileşeni kurulamadı (kod $($process.ExitCode))." }
    Remove-Item -LiteralPath $setup -Force
}

function Test-Stamp($path, $value) {
    (Test-Path -LiteralPath $path) -and ([IO.File]::ReadAllText($path) -eq $value)
}

function Install-NodePackages($folder, $options) {
    $location = Join-Path $root $folder
    $stamp = Join-Path $location 'node_modules\.raf-deps'
    $value = (Get-FileHash -LiteralPath (Join-Path $location 'package-lock.json')).Hash + " $nodeVersion"
    if (Test-Stamp $stamp $value) { return }
    Say "$folder bağımlılıkları kuruluyor..."
    Push-Location -LiteralPath $location
    try { & $npm ci --no-audit --no-fund $options; Assert-Native 'Node.js bağımlılıkları kurulamadı' } finally { Pop-Location }
    [IO.File]::WriteAllText($stamp, $value, $utf8)
}

function Test-Port($port) {
    $client = New-Object Net.Sockets.TcpClient
    try { $client.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $client.Dispose() }
}

function Start-RafService($name, $file, $arguments) {
    # Start-Process bağımsız değişkenleri kendisi tırnaklamaz.
    $quoted = $arguments | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }
    $process = Start-Process -FilePath $file -ArgumentList $quoted -WorkingDirectory $root -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $logs "$name.log") -RedirectStandardError (Join-Path $logs "$name-hata.log")
    [void]$services.Add([pscustomobject]@{ Name = $name; Process = $process })
}

function Assert-Services {
    foreach ($service in $services) {
        if ($service.Process.HasExited) { throw "$($service.Name) servisi durdu. Günlükler: $logs" }
    }
}

function Wait-Url($address) {
    $deadline = (Get-Date).AddSeconds(120)
    while ($true) {
        & $curl --fail --silent --noproxy '*' --max-time 3 --output NUL $address
        if ($LASTEXITCODE -eq 0) { return }
        Assert-Services
        if ((Get-Date) -gt $deadline) { throw "Servis yanıt vermiyor: $address. Günlükler: $logs" }
        Start-Sleep -Seconds 1
    }
}

$failed = $false
try {
    if (-not [Environment]::Is64BitProcess -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
        throw 'Raf, Intel veya AMD işlemcili 64 bit Windows gerektirir.'
    }
    if (-not (Test-Path -LiteralPath $curl)) { throw 'Windows 10 (1803) veya daha yeni bir sürüm gerekli.' }
    # En uzun paket yolu yaklaşık 160 karakterdir; Windows sınırı 260'tır.
    if ($root.Length -gt 90) { throw "Klasör yolu çok uzun. Projeyi C:\Raf gibi kısa bir yere taşıyıp yeniden dene: $root" }
    foreach ($port in 3100, 8100, 27131) {
        if (Test-Port $port) { throw "Port $port kullanımda. Raf zaten açıksa önce onu kapat." }
    }

    [void](New-Item -ItemType Directory -Force -Path $tools, $logs, (Join-Path $runtime 'database'), (Join-Path $runtime 'media'))
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    $node = Join-Path $tools "node-$nodeVersion"
    $python = Join-Path $tools "python-$pythonVersion"
    $mongod = Join-Path $tools "mongod-$mongoVersion.exe"
    $npm = Join-Path $node 'npm.cmd'
    $venvPython = Join-Path $venv 'Scripts\python.exe'

    Install-VisualCpp
    Install-Archive 'Node.js' "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-win-x64.zip" $nodeHash "node-v$nodeVersion-win-x64" $node
    Install-Archive 'Python' "https://api.nuget.org/v3-flatcontainer/python/$pythonVersion/python.$pythonVersion.nupkg" $pythonHash 'tools' $python
    if (-not (Test-Path -LiteralPath $mongod)) { Say 'MongoDB indiriliyor...' }
    Install-MongoFile '37744-30054867' '5dbbe39532f8b6d7b97159b918c283ab0ddb86f09a2c836b10bab2b01fff7da0' $mongod

    $env:PATH = "$node;$env:PATH"
    $env:MONGO_URI = 'mongodb://127.0.0.1:27131/raf_mac'
    $env:APP_ORIGIN = $url; $env:PORT = '3100'; $env:BIND_HOST = '127.0.0.1'; $env:NODE_ENV = 'development'
    $env:AI_SERVICE_URL = $aiUrl
    $env:MEDIA_ROOT = Join-Path $runtime 'media'
    $env:STATIC_ROOT = Join-Path $root 'App\dist'
    $env:LEGACY_ROOT = Join-Path $root 'KitapTespit-Değişim'
    $env:BOOK_OBB_MODEL = Join-Path $env:LEGACY_ROOT 'best.pt'
    # PaddlePaddle, yolunda Türkçe harf bulunan modelleri açamaz (ör. C:\Users\Şükrü).
    $models = $runtime
    if ($runtime -match '[^\x00-\x7F]') { $models = Join-Path $env:ProgramData 'Raf' }
    $env:PADDLE_PDX_CACHE_HOME = Join-Path $models 'paddlex'
    $env:PADDLE_HOME = Join-Path $models 'paddle'
    $env:PADDLE_PDX_MODEL_SOURCE = 'bos'; $env:PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK = 'True'
    $env:YOLO_CONFIG_DIR = Join-Path $runtime 'yolo'
    $env:HF_HOME = Join-Path $runtime 'huggingface'
    $env:MPLCONFIGDIR = Join-Path $runtime 'matplotlib'
    $env:OMP_NUM_THREADS = '4'; $env:OPENBLAS_NUM_THREADS = '4'
    # PyTorch ve PaddlePaddle ayrı libiomp5md.dll taşır; izin verilmezse süreç açılırken kapanır.
    $env:KMP_DUPLICATE_LIB_OK = 'TRUE'
    # Günlüğe yazılan OCR metni Windows'un yerel kod sayfasında bulunmayabilir.
    $env:PYTHONUTF8 = '1'; $env:PYTHONDONTWRITEBYTECODE = '1'; $env:PYTHONUNBUFFERED = '1'
    $env:PYTHONHOME = $null; $env:PYTHONPATH = $null; $env:PIP_DISABLE_PIP_VERSION_CHECK = '1'

    $requirements = Join-Path $root 'Back\ai-service\requirements.txt'
    $pythonStamp = Join-Path $runtime 'python-deps'
    # Sanal ortam mutlak yol içerir; klasör taşınınca yeniden kurulur.
    $pythonValue = (Get-FileHash -LiteralPath $requirements).Hash + " $pythonVersion $root"
    if (-not (Test-Path -LiteralPath $venvPython) -or -not (Test-Stamp $pythonStamp $pythonValue)) {
        Say 'Python paketleri kuruluyor. İlk kurulum internet hızına göre uzun sürebilir...'
        & (Join-Path $python 'python.exe') -m venv --clear $venv; Assert-Native 'Python ortamı oluşturulamadı'
        & $venvPython -m pip install --only-binary=:all: -r $requirements; Assert-Native 'Python paketleri kurulamadı'
        # Ultralytics ve PaddleX aynı cv2 ad alanını paylaşır. Contrib modüllerini doğrula.
        & $venvPython -c "import cv2, sys; sys.exit(not hasattr(cv2, 'ximgproc'))"
        if ($LASTEXITCODE -ne 0) {
            & $venvPython -m pip install --force-reinstall --no-deps --only-binary=:all: 'opencv-contrib-python==4.10.0.84'
            Assert-Native 'OpenCV kurulamadı'
        }
        & $venvPython -m pip check; Assert-Native 'Python paketleri uyumsuz'
        [IO.File]::WriteAllText($pythonStamp, $pythonValue, $utf8)
    }

    Install-NodePackages 'App' '--include=dev'
    Install-NodePackages 'Back\backend' '--omit=dev'
    Say 'Arayüz hazırlanıyor...'
    Push-Location -LiteralPath (Join-Path $root 'App')
    try { & $npm run build -- --logLevel error; Assert-Native 'Arayüz derlenemedi' } finally { Pop-Location }

    Say 'Servisler açılıyor...'
    $nodeExe = Join-Path $node 'node.exe'
    Start-RafService 'mongo' $mongod @('--bind_ip', '127.0.0.1', '--port', '27131', '--dbpath', (Join-Path $runtime 'database'))

    # Anahtar yalnızca öneri servisine verilir.
    $readKey = @('-e', "process.stdout.write(process.env.RAF_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '')")
    if (Test-Path -LiteralPath (Join-Path $root '.env')) { $readKey = @('--env-file=.env') + $readKey }
    Push-Location -LiteralPath $root
    try { $apiKey = & $nodeExe @readKey } finally { Pop-Location }
    $env:RAF_OPENAI_API_KEY = $apiKey
    Start-RafService 'ocr' $venvPython @('-m', 'uvicorn', 'app.main:app', '--app-dir', 'Back/ai-service', '--host', '127.0.0.1', '--port', '8100')
    $env:RAF_OPENAI_API_KEY = $null; $apiKey = $null

    Start-RafService 'api' $nodeExe @('Back/backend/src/server.js')
    Start-RafService 'worker' $nodeExe @('Back/backend/src/worker.js')

    Wait-Url "$url/api/health"
    Wait-Url "$aiUrl/health"
    Say 'OCR modelleri hazırlanıyor. İlk açılışta indirme yapılabilir...'
    $answer = Join-Path $logs 'ocr-hazirlik.json'
    $status = & $curl --silent --noproxy '*' --max-time 900 --output $answer --write-out '%{http_code}' "$aiUrl/ready"
    Assert-Services
    if ($status -ne '200') { throw "OCR hazır değil. Ayrıntılar: $answer ve $logs\ocr-hata.log" }

    Write-Host "`nRaf hazır: $url" -ForegroundColor Green
    Write-Host "Durdurmak için Ctrl+C'ye bas veya bu pencereyi kapat. Günlükler: $logs"
    Start-Process $url
    while ($true) { Start-Sleep -Seconds 2; Assert-Services }
} catch {
    $failed = $true
    Write-Host "`nHATA: $($_.Exception.Message)" -ForegroundColor Red
} finally {
    # Ctrl+C servislere de ulaşır; MongoDB'nin düzgün kapanması için kısa süre tanı.
    foreach ($service in $services) {
        if ($service.Name -ne 'mongo' -and -not $service.Process.HasExited) { $service.Process | Stop-Process -Force -ErrorAction SilentlyContinue }
    }
    foreach ($service in $services) {
        if (-not $service.Process.WaitForExit(8000)) { $service.Process | Stop-Process -Force -ErrorAction SilentlyContinue }
    }
}
if ($failed) { exit 1 }
