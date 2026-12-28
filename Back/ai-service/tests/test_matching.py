import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.matching import match_books


class ManualBooks(unittest.TestCase):
    """Elle eklenen kitapların görseli yoktur; metinleriyle eşleşebilmelidir."""

    def match(self, observations):
        references = [
            {'id': 'madonna', 'title': 'Kürk Mantolu Madonna', 'author': 'Sabahattin Ali'},
            {'id': 'ceza', 'title': 'Suç ve Ceza', 'author': 'Dostoyevski'},
        ]
        rows = [{'id': str(i), 'ocrText': text, 'ocrConfidence': .9} for i, text in enumerate(observations)]
        with tempfile.TemporaryDirectory() as root:
            return match_books(references, rows, Path(root))['matches']

    def test_matches_by_title_and_author_in_any_order(self):
        matches = self.match(['DOSTOYEVSKI SUC VE CEZA', 'KURK MANTOLU MADONNA SABAHATTIN AL1'])
        self.assertEqual({m['observationId']: m['bookId'] for m in matches}, {'0': 'ceza', '1': 'madonna'})
        self.assertTrue(all(m['ambiguous'] for m in matches))

    def test_unrelated_books_stay_new(self):
        self.assertEqual(self.match(['GEORGE ORWELL BIN DOKUZ YUZ SEKSEN DORT', 'VICTOR HUGO SEFILLER']), [])


if __name__ == '__main__':
    unittest.main()
