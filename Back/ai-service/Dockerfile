FROM python:3.10-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY KitapTespit-Değişim/ ./KitapTespit-Değişim/
COPY Back/ai-service/requirements.txt ./Back/ai-service/requirements.txt
RUN python -m venv /opt/raf-venv
ENV PATH=/opt/raf-venv/bin:$PATH
RUN python -m pip install --no-cache-dir 'torch==2.14.1+cpu' 'torchvision==0.29.2+cpu' --index-url https://download.pytorch.org/whl/cpu \
    && python -m pip install --no-cache-dir --only-binary=:all: -r Back/ai-service/requirements.txt \
    && (python -c 'import cv2; assert hasattr(cv2, "ximgproc")' \
        || python -m pip install --no-cache-dir --force-reinstall --no-deps --only-binary=:all: opencv-contrib-python==4.10.0.84) \
    && python -m pip check
COPY Back/ai-service/app/ ./Back/ai-service/app/
WORKDIR /app/Back/ai-service
ENV LEGACY_ROOT=/app/KitapTespit-Değişim MEDIA_ROOT=/data/media PADDLE_PDX_CACHE_HOME=/data/cache/paddlex YOLO_CONFIG_DIR=/data/cache/yolo PADDLE_PDX_MODEL_SOURCE=bos PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True OMP_NUM_THREADS=4 MKL_NUM_THREADS=4 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8100
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8100"]
