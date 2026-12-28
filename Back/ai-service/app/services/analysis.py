import os
import sys
import threading
import uuid
from pathlib import Path
from .paths import safe_path
from .legacy import ROOT, build_yolo, build_paddle_ocr, detect_and_ocr_slots, validate_ocr_slots

_models = None
_lock = threading.Lock()

def models():
    global _models
    if _models is None:
        yolo = build_yolo(os.environ.get('BOOK_OBB_MODEL', str(ROOT / 'best.pt')))
        ocr = build_paddle_ocr('cpu', 4, 'off' if sys.platform == 'darwin' else 'auto')
        _models = (yolo, ocr)
    return _models

def analyze_image(root: Path, job_id: str, image_key: str, output_prefix: str) -> dict:
    image = safe_path(root, image_key)
    if not image.is_file():
        raise ValueError('Raf fotoğrafı bulunamadı.')
    # A generation per attempt avoids overwriting a previous attempt's crops.
    generation = str(uuid.uuid4())
    output = safe_path(root, output_prefix + '/' + generation)
    output.mkdir(parents=True, exist_ok=True)
    with _lock:
        yolo, ocr = models()
        _, slots, timings = detect_and_ocr_slots(
            yolo, ocr, image, output, yolo_device='cpu', imgsz=1280, conf=.60,
            ocr_batch_size=4, ocr_min_side=1400, ocr_max_side=2400, relative_crop_base=root,
        )
        if slots:
            validate_ocr_slots(slots, origin='Web raf fotoğrafı')
    return {'observations': [{'id': f'{job_id}:{i+1}', 'position': i + 1,
                              'ocrText': s.get('text', ''), 'ocrConfidence': s.get('ocr_conf', 0),
                              'cropKey': s['slot_crop_file'], 'quadPoints': s['quad_points']}
                             for i, s in enumerate(slots)], 'timings': timings}
