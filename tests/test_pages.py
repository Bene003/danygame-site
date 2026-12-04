"""Les pages générées : mêmes adresses que le WordPress, balises de base, aucune dépendance à WordPress."""
import json
import re
import subprocess
import sys
import unittest

from aide import RACINE, lire

ADRESSES = ["/", "/shop/", "/produit/dragonsdeal/", "/produit/miss-cucaracha/", "/produit/poulet-bbq/", "/produit/runner-100/",
            "/videohowtoplay1/", "/videohowtoplay2/", "/videohowtoplay3/", "/videohowtoplay4/", "/faq/", "/contact/",
            "/ou-trouver-nos-jeux/", "/condition-dutilisation/", "/politique-de-confidentialite/", "/politique-de-retour/"]


def page(a):
    return lire(("" if a == "/" else a.strip("/") + "/") + "index.html")


class TestConstruction(unittest.TestCase):
    def test_generation_a_jour(self):
        """Les fichiers commités sont ceux que produit outils/construire.py (personne n'a modifié un HTML à la main)."""
        avant = {a: page(a) for a in ADRESSES}
        r = subprocess.run([sys.executable, str(RACINE / "outils" / "construire.py")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        for a in ADRESSES:
            self.assertEqual(avant[a], page(a), f"{a} : relancer outils/construire.py")


class TestPages(unittest.TestCase):
    def test_toutes_les_adresses(self):
        for a in ADRESSES:
            h = page(a)
            with self.subTest(a=a):
                self.assertRegex(h, r"<title>[^<]+</title>")
                self.assertRegex(h, r'<meta name="description" content="[^"]{20,}">')
                self.assertIn(f'<link rel="canonical" href="https://danygamecollection.com{a}">', h)
                self.assertIn('lang="fr-CA"', h)
                self.assertIn("/img/logo-240.png", h)
                self.assertIn('href="/panier/"', h)
                self.assertIn("Fièrement Québécois!", h)
                self.assertNotIn("wp-content", h)
                self.assertNotIn("<iframe", h)                    # YouTube seulement au clic
                self.assertNotIn("noindex", h)
                for src in re.findall(r'(?:src|href)="(/[^"?#]+)', h):
                    if src.startswith("/api/") or src.endswith("/"):
                        continue
                    self.assertTrue((RACINE / src.lstrip("/")).exists(), f"{a} : fichier manquant {src}")

    def test_produits(self):
        for slug, stock in [("dragonsdeal", True), ("miss-cucaracha", True), ("runner-100", True), ("poulet-bbq", False)]:
            h = page(f"/produit/{slug}/")
            ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h).group(1))
            with self.subTest(slug=slug):
                self.assertEqual(ld["offers"]["price"], "18.95")
                self.assertEqual(ld["offers"]["priceCurrency"], "CAD")
                self.assertEqual(ld["offers"]["availability"].endswith("InStock"), stock)
                self.assertIn("18,95 $", h)
                self.assertEqual('data-produit="' + slug + '"' in h, stock)     # pas de bouton d'achat en rupture
                if not stock:
                    self.assertIn("Bientôt de retour", h)

    def test_videos_youtube(self):
        h = page("/videohowtoplay1/")
        self.assertEqual(len(re.findall(r'data-yt="[A-Za-z0-9_-]{11}"', h)), 7)
        self.assertIn("Bientôt disponible", page("/videohowtoplay3/"))
        self.assertEqual(len(re.findall(r'data-yt=', page("/videohowtoplay2/"))), 3)
        self.assertEqual(len(re.findall(r'data-yt=', page("/videohowtoplay4/"))), 3)

    def test_reglements_en_local(self):
        h = page("/produit/dragonsdeal/")
        self.assertIn('href="/fichiers/dragons-regles-v15-sept-final-v2.pdf"', h)

    def test_popndance_encart_sans_vente(self):
        h = page("/")
        self.assertIn('href="https://www.popndance.com/"', h)
        self.assertNotIn("19,99", h)

    def test_confidentialite_a_jour(self):
        h = page("/politique-de-confidentialite/")
        for x in ("<b>Google Analytics", "WooCommerce", "PayPal"):     # plus parmi les fournisseurs
            self.assertNotIn(x, h)
        self.assertIn("ni aucun outil de mesure d’audience d’un tiers (comme Google Analytics)", h)
        self.assertIn("Aucun témoin (cookie)", h)
        self.assertIn("nous comptons les visites de façon anonyme", h)      # les statistiques maison sont déclarées
        self.assertIn("<b>Stripe :</b>", h)
        c = page("/condition-dutilisation/")
        self.assertNotIn("WooCommerce", c)
        self.assertIn("comme Stripe pour le paiement", c)

    def test_panier_et_merci_non_indexes(self):
        for f in ("panier/index.html", "merci/index.html", "404.html"):
            self.assertIn('<meta name="robots" content="noindex">', lire(f))

    def test_version_des_fichiers_suit_leur_contenu(self):
        import hashlib, re as _re
        h = hashlib.sha256()
        for f in sorted((RACINE / "assets").glob("*")):
            if f.name != "catalogue.js":
                h.update(f.name.encode() + f.read_bytes())
        v = h.hexdigest()[:10]
        for a in ADRESSES:
            self.assertEqual(set(_re.findall(r"\?v=([0-9a-z]+)", page(a))), {v}, a)

    def test_plan_du_site(self):
        s = lire("sitemap.xml")
        for a in ADRESSES:
            self.assertIn(f"<loc>https://danygamecollection.com{a}</loc>", s)
        self.assertIn("Disallow: /panier/", lire("robots.txt"))


if __name__ == "__main__":
    unittest.main()
