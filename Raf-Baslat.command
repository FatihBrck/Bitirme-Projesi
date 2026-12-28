#!/bin/bash
set -eo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
cd "$root"
url=http://127.0.0.1:3100

fail() { printf '%s\n' "$*" >&2; exit 1; }

[[ "$(uname -s)" == Darwin ]] || fail 'Bu başlatıcı macOS içindir.'
if [[ "$(uname -m)" == x86_64 && "$(sysctl -in hw.optional.arm64 2>/dev/null || true)" == 1 ]]; then
    exec arch -arm64 /bin/bash "$root/Raf-Baslat.command"
fi

wait_for_url() {
    local address="$1" deadline=$((SECONDS + 90))
    until curl --fail --silent --max-time 3 "$address" >/dev/null; do
        ((SECONDS < deadline)) || fail "Servis yanıt vermiyor: $address"
        sleep 1
    done
}

if [[ "$(uname -m)" == x86_64 ]]; then
    command -v docker >/dev/null || fail 'Intel Mac için Docker Desktop kurup açın: https://www.docker.com/products/docker-desktop/'
    docker info >/dev/null 2>&1 || fail 'Docker Desktop henüz çalışmıyor. Başlatıp tekrar deneyin.'
    docker compose version >/dev/null
    trap 'docker compose stop' EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    docker compose up --build --wait --wait-timeout 120
    printf 'OCR modelleri hazırlanıyor. İlk açılışta indirme yapılabilir.\n'
    docker compose exec -T ai-service python -c 'from urllib.request import urlopen; urlopen("http://127.0.0.1:8100/ready", timeout=900).read()'
    wait_for_url "$url/api/health"
    printf 'Raf hazır. %s\nDurdurmak için Ctrl+C.\n' "$url"
    open "$url"
    docker compose logs --follow api worker ai-service
    exit
fi

[[ "$(uname -m)" == arm64 ]] || fail 'Bu işlemci mimarisi desteklenmiyor.'
[[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 15 ]] || fail 'Apple Silicon kurulumu macOS 15 veya üstünü gerektirir.'
brew=/opt/homebrew/bin/brew
[[ -x "$brew" ]] || fail 'Önce Apple Silicon için Homebrew kurun: https://brew.sh/'

for port in 3100 8100 27131; do
    if nc -z -w 1 127.0.0.1 "$port"; then
        fail "Port $port kullanımda. O servisi durdurup tekrar deneyin."
    fi
done

for formula in node@24 python@3.10; do
    "$brew" list --versions "$formula" >/dev/null || "$brew" install "$formula"
done
if ! "$brew" list --versions mongodb/brew/mongodb-community@8.0 >/dev/null; then
    "$brew" tap mongodb/brew
    if "$brew" help trust >/dev/null 2>&1; then
        "$brew" trust mongodb/brew
    fi
    "$brew" install mongodb/brew/mongodb-community@8.0
fi

node_prefix="$("$brew" --prefix node@24)"
export PATH="$node_prefix/bin:$PATH"
base_python="$("$brew" --prefix python@3.10)/bin/python3.10"
mongod="$("$brew" --prefix mongodb/brew/mongodb-community@8.0)/bin/mongod"
venv="$root/.venv"
runtime="$root/.raf"
mkdir -p "$runtime/logs" "$runtime/database" "$runtime/media"

export MONGO_URI=mongodb://127.0.0.1:27131/raf_mac
export APP_ORIGIN="$url" PORT=3100 BIND_HOST=127.0.0.1 NODE_ENV=development
export AI_SERVICE_URL=http://127.0.0.1:8100 MEDIA_ROOT="$runtime/media" STATIC_ROOT="$root/App/dist"
export LEGACY_ROOT="$root/KitapTespit-Değişim" BOOK_OBB_MODEL="$root/KitapTespit-Değişim/best.pt"
export PADDLE_PDX_CACHE_HOME="$runtime/paddlex" PADDLE_HOME="$runtime/paddle"
export PADDLE_PDX_MODEL_SOURCE=bos PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True
export YOLO_CONFIG_DIR="$runtime/yolo" HF_HOME="$runtime/huggingface" MPLCONFIGDIR="$runtime/matplotlib"
export OMP_NUM_THREADS=4 OPENBLAS_NUM_THREADS=4 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

requirements=Back/ai-service/requirements.txt
python_stamp="$(shasum -a 256 < "$requirements") $("$base_python" --version)"
if [[ ! -x "$venv/bin/python" || ! -f "$runtime/python-deps" || "$(cat "$runtime/python-deps")" != "$python_stamp" ]]; then
    "$base_python" -m venv "$venv"
    "$venv/bin/python" -m pip install --upgrade pip
    "$venv/bin/python" -m pip install --only-binary=:all: -r "$requirements"
    # Ultralytics ve PaddleX aynı cv2 ad alanını paylaşır. Contrib modüllerini doğrula.
    if ! "$venv/bin/python" -c 'import cv2; assert hasattr(cv2, "ximgproc")'; then
        "$venv/bin/python" -m pip install --force-reinstall --no-deps --only-binary=:all: 'opencv-contrib-python==4.10.0.84'
    fi
    "$venv/bin/python" -m pip check
    printf '%s\n' "$python_stamp" > "$runtime/python-deps"
fi

install_node() (
    cd "$1"
    shift
    stamp="$(shasum -a 256 < package-lock.json) $(node --version)"
    if [[ ! -f node_modules/.raf-deps || "$(cat node_modules/.raf-deps)" != "$stamp" ]]; then
        npm ci --no-audit --no-fund "$@"
        printf '%s\n' "$stamp" > node_modules/.raf-deps
    fi
)
install_node App --include=dev
install_node Back/backend --omit=dev
npm --prefix App run build

pids=()
stop_native() {
    if ((${#pids[@]})); then
        kill "${pids[@]}" 2>/dev/null || true
        wait "${pids[@]}" 2>/dev/null || true
    fi
}
trap stop_native EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"$mongod" --bind_ip 127.0.0.1 --port 27131 --dbpath "$runtime/database" > "$runtime/logs/mongo.log" 2>&1 &
pids+=("$!")

api_key="$(node --env-file-if-exists=.env -e 'process.stdout.write(process.env.RAF_OPENAI_API_KEY || process.env.OPENAI_API_KEY || "")' 2>/dev/null)"
RAF_OPENAI_API_KEY="$api_key" "$venv/bin/python" -m uvicorn app.main:app --app-dir Back/ai-service --host 127.0.0.1 --port 8100 > "$runtime/logs/ocr.log" 2>&1 &
pids+=("$!")
unset api_key

node Back/backend/src/server.js > "$runtime/logs/api.log" 2>&1 &
pids+=("$!")
node Back/backend/src/worker.js > "$runtime/logs/worker.log" 2>&1 &
pids+=("$!")

wait_for_url "$url/api/health"
wait_for_url "$AI_SERVICE_URL/health"
printf 'OCR modelleri hazırlanıyor. İlk açılışta indirme yapılabilir.\n'
curl --fail --silent --show-error --max-time 900 "$AI_SERVICE_URL/ready" >/dev/null \
    || fail "OCR hazır değil. Günlük: $runtime/logs/ocr.log"
for pid in "${pids[@]}"; do
    kill -0 "$pid" 2>/dev/null || fail "Bir servis durdu. Günlükler: $runtime/logs"
done
printf 'Raf hazır. %s\nDurdurmak için Ctrl+C. Günlükler %s\n' "$url" "$runtime/logs"
open "$url"
while true; do
    sleep 2
    for pid in "${pids[@]}"; do
        kill -0 "$pid" 2>/dev/null || fail "Bir servis durdu. Günlükler: $runtime/logs"
    done
done
