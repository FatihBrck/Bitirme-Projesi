import os
import sys
from pathlib import Path

ROOT = Path(os.environ.get('LEGACY_ROOT', Path(__file__).resolve().parents[4] / 'KitapTespit-Değişim'))
sys.path.insert(0, str(ROOT))
from common import build_yolo, build_paddle_ocr, detect_and_ocr_slots, validate_ocr_slots, imread_unicode
from features import ImageFeatureExtractor, add_cached_features, normalize_text_for_match
from search import global_match
