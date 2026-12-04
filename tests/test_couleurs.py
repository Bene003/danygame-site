"""Retours de l'utilisateur du 04/12 : autocollant « Fièrement québécois », banderole, couleurs par jeu, peluches
Pop’nDance (sans vente ici), carte interactive des points de vente."""
import json
import re
import unittest

from aide import RACINE, js, lire


class TestAccueil(unittest.TestCase):
    def setUp(self):
        self.h = lire("index.html")

    def test_sticker_svg_propre(self):
        s = lire("img/sticker-fierement-quebecois.svg")
        self.assertIn("<title", s)
        self.assertNotIn("<image", s)                                 # dessiné, pas une capture collée
        self.assertIn("FIÈREMENT", s)
        self.assertIn("QUÉBÉCOIS", s)
        self.assertIn('id="lys"', s)
        self.assertIn('id="erable"', s)
        self.assertIn('class="sticker" src="/img/sticker-fierement-quebecois.svg" alt="Fièrement québécois"', self.h)
        i = self.h.index('id="t-jeux"')
        self.assertLess(i, self.h.index('class="sticker"'))           # posé sur la section « Nos jeux »

    def test_banderole(self):
        self.assertNotIn('class="atouts', self.h)
        self.assertIn('<div class="banderole" data-banderole>', self.h)
        for t in ("Livraison partout au Canada", "Gratuite dès 30 $ d’achat", "Livraison rapide", "Produits de qualité", "Paiements sécurisés", "Jeux pour toute la famille"):
            self.assertEqual(self.h.count(t), 2, t)                    # la liste et sa copie (défilement continu)
        self.assertIn('<ul aria-hidden="true">', self.h)
        b = self.h[self.h.index('<div class="banderole"'):self.h.index("</div>", self.h.index('<div class="banderole"'))]
        self.assertNotIn("Fièrement", b)                        # doublon de l'autocollant : retiré (04/12 soir)
        self.assertNotIn("--b:", b)                             # plus de pastilles de couleurs vives
        self.assertEqual(b.count("<svg"), 12)                   # 6 icônes fines (+ la copie)
        css = lire("assets/site.css")
        self.assertIn("font-variant: small-caps", css)
        self.assertIn("animation: defile 60s linear infinite", css)                  # lent, partout (« fait la tournée »)
        self.assertNotIn(".banderole.fixe", css)
        self.assertNotIn("fixe", lire("assets/site.js"))
        # juste en dessous de la section « Nos jeux »
        self.assertLess(self.h.index('id="t-jeux"'), self.h.index('<div class="banderole"'))
        self.assertLess(self.h.index('<div class="banderole"'), self.h.index('<section class="qui">'))
        self.assertRegex(css, r"@media \(prefers-reduced-motion: reduce\) \{\s*\.banderole \{[^}]*\}\s*\.banderole ul \{ animation: none;")

    def test_couleurs_par_jeu(self):
        for slug, c in (("dragonsdeal", "#e8521f"), ("runner-100", "#2f6fd6"), ("miss-cucaracha", "#f2b705"), ("poulet-bbq", "#f08a1c")):
            self.assertRegex(self.h, rf'data-jeu="{slug}" style="--c:{c};')
        self.assertIn('class="clair jeux-fond"', self.h)
        self.assertIn('class="achat-fond"', self.h)


class TestFicheBlanche(unittest.TestCase):
    def test_fond_blanc_et_couleur_du_jeu(self):
        for slug, c in (("dragonsdeal", "#e8521f"), ("runner-100", "#2f6fd6")):
            h = lire(f"produit/{slug}/index.html")
            self.assertIn(f'<div class="blanc fiche-page" style="--c:{c};', h)
            self.assertLess(h.index('class="blanc fiche-page"'), h.index('class="w desc"'))
            self.assertLess(h.index('class="w desc"'), h.index("D’autres jeux"))
        css = lire("assets/site.css")
        self.assertIn(".fiche-page .fiche-fond { background: #fff;", css)
        self.assertIn("border-top: 4px solid var(--c)", css)


class TestVideoFiche(unittest.TestCase):
    def setUp(self):
        import sys
        sys.path.insert(0, str(RACINE / "outils"))
        import construire
        self.c = construire

    def test_rien_sans_video(self):
        for slug in ("dragonsdeal", "runner-100", "poulet-bbq", "miss-cucaracha"):
            self.assertNotIn("video-jeu", lire(f"produit/{slug}/index.html"))
        self.assertEqual(self.c.bloc_video({"nom": "X", "slug": "x", "video": None}), "")

    def test_fichier_heberge(self):
        h = self.c.bloc_video({"nom": "Dragons Deal", "slug": "dragonsdeal", "video": {"fichier": "hero"}})
        self.assertIn('data-v720="/media/hero-720.mp4"', h)
        self.assertIn('data-vgrand="/media/hero-1280.mp4"', h)           # la plus grande qui existe
        self.assertIn('<img src="/media/hero-poster.webp"', h)
        self.assertNotIn("<video", h)                                   # rien ne se charge avant le clic

    def test_fichier_manquant_bloque_la_construction(self):
        with self.assertRaises(SystemExit):
            self.c.bloc_video({"nom": "X", "slug": "x", "video": {"fichier": "jeu-absent"}})

    def test_youtube(self):
        h = self.c.bloc_video({"nom": "Poulet BBQ", "slug": "poulet-bbq", "video": {"youtube": "Fwuvk_Sjp-k"}})
        self.assertIn('data-yt="Fwuvk_Sjp-k"', h)
        self.assertNotIn("<iframe", h)

    def test_lecture_au_clic(self):
        js_site = lire("assets/site.js")
        self.assertIn('document.querySelectorAll(".vj[data-v720]")', js_site)
        self.assertIn("b.dataset.vgrand : b.dataset.v720", js_site)


class TestPeluches(unittest.TestCase):
    def test_boutique(self):
        h = lire("shop/index.html")
        for pid, nom in (("toby", "Toby"), ("bongo", "Bongo"), ("leon", "Leon"), ("bamboo", "Bamboo"), ("missbella", "Miss NovaBella")):
            self.assertIn(f'href="https://www.popndance.com/compagnon-{pid}.html"', h)
            self.assertIn(f"<h3>{nom}</h3>", h)
            self.assertTrue((RACINE / f"img/peluche-{pid}-480.webp").exists())
        self.assertEqual(h.count("19,99 $"), 5)
        self.assertEqual(h.count('<s class="px-avant"><span class="vh">Prix habituel : </span>24,95 $</s>'), 5)
        self.assertEqual(h.count("Voir sur Pop’nDance"), 5)
        seg = h[h.index('class="peluches"'):]
        self.assertNotIn("data-produit", seg)                         # aucune vente de peluches ici

    def test_pas_dans_le_catalogue_de_vente(self):
        cat = js('print(JSON.stringify(Object.keys(require("./_catalogue.js").CATALOGUE)))')
        self.assertFalse(any(k in cat for k in ("toby", "bongo", "leon", "bamboo", "missbella")))


class TestCarte(unittest.TestCase):
    def setUp(self):
        self.t = lire("assets/magasins.js")

    def test_libre_sans_cle_avec_attribution(self):
        # CARTO demande maintenant une clé (tuiles « API KEY REQUIRED ») : fond OpenFreeMap, libre et sans clé
        self.assertIn('var STYLE = "https://tiles.openfreemap.org/styles/positron";', self.t)   # clair, page blanche
        self.assertNotIn("cartocdn", self.t)
        self.assertIn("attributionControl: { compact: false }", self.t)   # « © OpenStreetMap » toujours visible
        self.assertNotRegex(self.t, r"key=|apikey|AIza")

    def test_bibliotheques_verifiees(self):
        urls = re.findall(r'CDN \+ "([^"]+)", "(sha384-[A-Za-z0-9+/=]{64})"', self.t)
        self.assertEqual([u for u, _ in urls], ["maplibre-gl/4.7.1/maplibre-gl.min.css", "maplibre-gl/4.7.1/maplibre-gl.min.js"])
        self.assertIn('e.integrity = f[2]; e.crossOrigin = "anonymous"', self.t)

    def test_chargee_au_defilement_et_synchronisee(self):
        self.assertIn("IntersectionObserver", self.t)
        self.assertIn("cluster: true", self.t)                                  # regroupement des points proches
        self.assertIn('carte.on("click", "points", function (e) { choisir(e.features[0].properties.i, true); });', self.t)
        self.assertIn("ouvrirBulle(m);", self.t)
        self.assertIn("centrerSurMoi", self.t)
        self.assertNotIn("maplibre", lire("ou-trouver-nos-jeux/index.html"))  # rien chargé d'avance
        self.assertIn("data-carte", lire("ou-trouver-nos-jeux/index.html"))
        self.assertIn('<div class="blanc">', lire("ou-trouver-nos-jeux/index.html"))

    def test_geocodage_de_secours(self):
        csv = "Nom,Adresse,Ville,Latitude,Longitude,Description,Jeux\nDep A,1 Rue X,Laval,,,,\nDep B,2 Rue Y,Laval,,,,\n"
        r = js(f'print(JSON.stringify(require("./magasins.js").magasins({json.dumps(csv)}, {{"1 rue x, laval": [45.5, -73.7]}})))')
        self.assertEqual([(m["nom"], m["lat"], m["lng"]) for m in r], [("Dep A", 45.5, -73.7)])
        self.assertEqual(json.loads(lire("api/_geocodage.json")), {})
        g = lire("outils/geocoder.py")
        self.assertIn("time.sleep(1.1)", g)
        self.assertIn('AGENT = "danygame-site-geocodeur/1.0"', g)


if __name__ == "__main__":
    unittest.main()
