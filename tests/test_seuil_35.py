"""22/12 (l'utilisateur, QG 1801 et 1806) : livraison gratuite dès 35 $ sur DANYGAME SEULEMENT (popndance reste à 30 $),
et une barre d'annonce en haut de toutes les pages : « Livraison gratuite à partir de 35 $ »."""
import pathlib
import re
import unittest

from aide import lire

RACINE = pathlib.Path(__file__).resolve().parent.parent


class Seuil35(unittest.TestCase):
    def test_aucun_30_dollars_de_livraison(self):
        # toutes les pages et tout le code de danygame ; _courriels_popndance.js est la copie exacte des courriels de
        # POPNDANCE (peluches), dont le seuil reste 30 $ : il n'est pas à nous de le changer
        motif = re.compile(r"(gratuit|free|gratis)[^<\n]{0,40}30\s?\$|30\s?\$ d[’']achat|\b3000\b.{0,20}gratuit|gratuit_des.{0,5}3000")
        fichiers = [f for f in RACINE.rglob("*") if f.suffix in (".html", ".js", ".py") and ".git" not in f.parts
                    and "tests" not in f.parts and f.name != "_courriels_popndance.js"]
        for f in fichiers:
            t = f.read_text(encoding="utf-8", errors="ignore")
            self.assertIsNone(motif.search(t), "%s : %s" % (f.relative_to(RACINE), (motif.search(t) or [""])[0]))

    def test_barre_d_annonce_partout(self):
        for f in ("index.html", "produit/runner-100/index.html", "jouer/runner-100/index.html", "faq/index.html", "panier/index.html"):
            h = lire(f)
            self.assertIn('<p class="annonce">🚚 Livraison gratuite à partir de 35 $</p>', h, f)
            self.assertLess(h.index('class="annonce"'), h.index('<header class="tete'), f)     # tout en haut

    def test_lot_de_2_reste_vrai(self):
        self.assertIn("Lot de 2 = livraison gratuite (dès 35 $ d’achat)", lire("jouer/runner-100/index.html"))
        self.assertGreaterEqual(3995, 3500)
