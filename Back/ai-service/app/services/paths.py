from pathlib import Path

def safe_path(root: Path, key: str) -> Path:
    if not key or Path(key).is_absolute():
        raise ValueError('Göreli dosya anahtarı gerekli.')
    base = root.resolve()
    resolved = (base / key).resolve()
    if not resolved.is_relative_to(base) or resolved == base:
        raise ValueError('Dosya yolu izin verilen alanın dışında.')
    return resolved
