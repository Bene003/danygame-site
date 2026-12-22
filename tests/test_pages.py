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


# La description courte de chaque jeu (short_description de la Store API WooCommerce, relevée le 04/12/2026),
# en texte brut : la fiche doit la reprendre MOT POUR MOT sous le titre (le nom du jeu y est en gras).
COURTES = {
    "dragonsdeal": "Devenez le plus riche magnat de Dragons Deal, un jeu de conquête où stratégie et chance dictent votre ascension. Entre prises de risques audacieuses pour enchaîner les acquisitions et défense acharnée de vos secteurs face aux rivaux, soyez le premier à amasser 2 000 000 $ pour dominer la table !",
    "poulet-bbq": "Dans Poulet BBQ, survivez à la chaleur du grill en répondant aux demandes de température avec mémoire et précision. Si vous ne pouvez plus suivre le rythme, flippez le poulet avec agilité pour rester en jeu ! Accumulez 3 jetons Super Chef pour devenir le Maître du Grill dans ce jeu familial rapide et plein de rebondissements.",
    "runner-100": "Lancez-vous dans le duel mathématique de Runner 100, où dés bleus et rouges dictent votre progression vers la victoire. Entre bonus stratégiques, duels directs et retournements de situation grâce au dé vert, gérez chaque risque avec précision pour être le premier à atteindre 100 points dans ce jeu de course ultra-tendu !",
    "miss-cucaracha": "Plongez dans l’univers coloré de Miss Cucaracha, un jeu familial où neuf animaux aux pouvoirs uniques s’affrontent. Alliez ruse et audace pour activer leurs capacités spéciales, déjouer les retournements de situation et être le premier à atteindre 1000 points !",
}


class TestDescriptionCourte(unittest.TestCase):
    def test_chaque_fiche_a_sa_description_courte(self):
        import html as _h
        for slug, texte in COURTES.items():
            h = page(f"/produit/{slug}/")
            m = re.search(r'<hr class="filet"><p class="intro">(.*?)</p>', h, re.S)
            self.assertIsNotNone(m, slug)
            self.assertEqual(_h.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip(), texte, slug)
            self.assertRegex(m.group(1), r"<b>[^<]+</b>")                          # le nom du jeu en gras
            i = h.index('class="intro"')
            self.assertLess(h.index("<h1>"), i)                                    # sous le titre…
            self.assertLess(i, h.index('class="px grand"'))                        # …au-dessus du prix
        self.assertIn("De 3 à 10 joueurs", page("/produit/miss-cucaracha/"))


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
                self.assertIn(f'<link rel="canonical" href="https://www.danygamecollection.com{a}">', h)
                self.assertIn('lang="fr-CA"', h)
                self.assertIn("/img/logo-164.webp", h)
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
        # 05/12 (« mets tout en vente ») : les 4 jeux en vente ; 08/12 : Poulet BBQ en rupture (retour en janvier)
        for slug, stock in [("dragonsdeal", True), ("miss-cucaracha", True), ("runner-100", True), ("poulet-bbq", False)]:
            h = page(f"/produit/{slug}/")
            ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h).group(1))
            with self.subTest(slug=slug):
                self.assertEqual(ld["offers"]["price"], "24.95")       # 22/12 : nouveau prix des jeux
                self.assertEqual(ld["offers"]["priceCurrency"], "CAD")
                self.assertEqual(ld["offers"]["availability"].endswith("InStock"), stock)
                self.assertIn("24,95 $", h)
                self.assertNotIn("18,95", h)                                 # aucun ancien prix barré
                self.assertEqual('data-produit="' + slug + '"' in h, stock)     # pas de bouton d'achat en rupture
                self.assertNotIn("Bientôt de retour", h)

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
        # 22/12 : le pixel de Meta est déclaré, seulement avec l'accord du bandeau « Témoins » (assets/pixel.js)
        self.assertIn("Aucun autre outil de mesure d’un tiers (comme Google Analytics) n’est utilisé.", h)
        self.assertIn("Témoins publicitaires de Meta (Facebook, Instagram) : seulement avec votre accord.", h)
        self.assertIn("rien n’est chargé ni transmis à Meta", h)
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
            if f.name not in ("catalogue.js", "lots-jeux.js"):
                h.update(f.name.encode() + f.read_bytes())
        h.update((RACINE / "api" / "_lots_jeux.js").read_bytes())      # 22/12 : lots-jeux.js en est la copie
        h.update((RACINE / "outils" / "contenu.py").read_bytes())      # 08/12 : le stock change aussi la version
        v = h.hexdigest()[:10]
        for a in ADRESSES:
            self.assertEqual(set(_re.findall(r"\?v=([0-9a-z]+)", page(a))), {v}, a)

    def test_plan_du_site(self):
        s = lire("sitemap.xml")
        for a in ADRESSES:
            self.assertIn(f"<loc>https://www.danygamecollection.com{a}</loc>", s)
        self.assertIn("Disallow: /panier/", lire("robots.txt"))


if __name__ == "__main__":
    unittest.main()
