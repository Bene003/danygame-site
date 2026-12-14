"""14/12 (l'utilisateur) : plus de surnoms de peluches (« le chercheur de trésors »…) sur Dany Game : la ligne dit
« Peluche Pop’nDance ». Les accents codés sont lus aussi."""
import html
import re
import unittest

from aide import RACINE

SURNOMS = re.compile(r"chercheur de tr[ée]sors?|la curieuse|\ble sage\b|le rythmé\b|\ble doux\b|ma[iî]tre du calme", re.I)


def lisible(t):
    return html.unescape(re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), t))


class TestSurnoms(unittest.TestCase):
    def test_aucun_surnom(self):
        fichiers = [f for d in ("*.html", "api/*.js", "assets/*.js", "outils/*.py", "**/index.html") for f in RACINE.glob(d)]
        self.assertGreater(len(fichiers), 30)
        for f in fichiers:
            self.assertIsNone(SURNOMS.search(lisible(f.read_text(encoding="utf-8"))), str(f))

    def test_la_boutique_dit_peluche(self):
        self.assertEqual((RACINE / "shop/index.html").read_text(encoding="utf-8").count('<p class="age">Peluche Pop’nDance</p>'), 5)


if __name__ == "__main__":
    unittest.main()
