from pathlib import Path
from .paths import safe_path
from .legacy import ImageFeatureExtractor, add_cached_features, global_match, imread_unicode, normalize_text_for_match

def match_books(references: list[dict], observations: list[dict], root: Path) -> dict:
    def row(item, index, reference=False):
        image = None
        if item.get('cropKey'):
            path = safe_path(root, item['cropKey'])
            if path.is_file():
                image = imread_unicode(path)
        text = (item.get('title') or item.get('ocrText', '')) if reference else item.get('ocrText', '')
        return {'slot_name': item['id'], 'order_index': index + 1,
                'text': text, 'match_text': text, 'ocr_conf': item.get('ocrConfidence', 0.8),
                'crop_img': image}
    refs = [row(r, i, True) for i, r in enumerate(references)]
    obs = [row(o, i) for i, o in enumerate(observations)]
    extractor = ImageFeatureExtractor()
    add_cached_features(refs, extractor, rotate=False)
    for item, ref in zip(references, refs):
        title, author = item.get('title') or '', item.get('author') or ''
        texts = [title, f'{title} {author}', f'{author} {title}', item.get('ocrText') or '']
        ref['normalized_texts'] = [normalize_text_for_match(text) for text in texts if text.strip()]
    add_cached_features(obs, extractor, rotate=True)
    matches, missing, new, _ = global_match(refs, obs, extractor, .42, .65)
    lookup = {r['slot_name']: r for r in refs}
    return {'matches': [{'bookId': m['reference_slot'], 'observationId': m['current_slot'],
                         'score': m['final_score'],
                         'ambiguous': m['ambiguous'] or m['final_score'] < .65 or lookup[m['reference_slot']]['crop_img'] is None}
                        for m in matches],
            'unmatchedBookIds': [r['slot_name'] for r in missing],
            'unmatchedObservationIds': [o['slot_name'] for o in new]}
