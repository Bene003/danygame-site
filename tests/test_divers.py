"""Magasins (Google Sheet en CSV), formulaire de contact, vercel.json (redirections des anciennes adresses, cache)."""
import json
import unittest

from aide import RACINE, js, lire


class TestMagasins(unittest.TestCase):
    def test_csv(self):
        csv = ('\uFEFFNom,Adresse,Ville,Latitude,Longitude,Description,Jeux\n'
               '"Dépanneur ""Chez Lou""",1 rue A,Laval,"45,55",-73.7,"Ouvert 7j, 24h","Miss Cucaracha, Dragons Deal"\r\n'
               'Sans coordonnées,2 rue B,Laval,,,x,\n'
               ',3 rue C,Laval,45,-73,,\n'
               'Mauvais,4 rue D,Laval,999,-73,,\n')
        r = js(f'print(JSON.stringify(require("./magasins.js").magasins({json.dumps(csv)})))')
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0]["nom"], 'Dépanneur "Chez Lou"')
        self.assertEqual(r[0]["lat"], 45.55)
        self.assertEqual(r[0]["description"], "Ouvert 7j, 24h")
        self.assertEqual(r[0]["jeux"], ["Miss Cucaracha", "Dragons Deal"])

    def test_meme_source_que_wordpress(self):
        self.assertIn("2PACX-1vROVyW6BWWGu2fRJ2kusIPqhVI_FFWJZ3x0PJkAMSkyJVwz1o5UZyBjUsFuVlLN5YZMaM9idi4y5WHN", lire("api/magasins.js"))
        self.assertIn("s-maxage=3600", lire("api/magasins.js"))


class TestContact(unittest.TestCase):
    def v(self, d):
        return js(f'print(JSON.stringify(require("./contact.js").valider({json.dumps(d)})))')

    def test_valider(self):
        self.assertEqual(self.v({"nom": " Lou\nX ", "courriel": "a@b.ca", "message": "Allo"}), {"nom": "Lou X", "courriel": "a@b.ca", "message": "Allo"})
        self.assertIsNone(self.v({"nom": "Lou", "courriel": "pas-un-courriel", "message": "Allo"}))
        self.assertIsNone(self.v({"nom": "", "courriel": "a@b.ca", "message": "Allo"}))
        self.assertIsNone(self.v({"nom": "Lou", "courriel": "a@b.ca", "message": "   "}))

    def test_robot_et_inactif(self):
        r = js("""var r = faux_res(); attendre(require("./contact.js")({ method: "POST", body: { site: "spam", nom: "a" } }, r));
var r2 = faux_res(); attendre(require("./contact.js")({ method: "POST", body: { nom: "Lou", courriel: "a@b.ca", message: "Allo" } }, r2));
print(JSON.stringify([r.statut, r.corps, r2.statut, APPELS]))""")
        self.assertEqual(r, [200, {"ok": True}, 503, []])


class TestVercel(unittest.TestCase):
    def setUp(self):
        self.v = json.loads(lire("vercel.json"))
        self.r = {x["source"]: x for x in self.v["redirects"]}

    def test_redirections(self):
        self.assertNotIn("trailingSlash", self.v)               # sinon /api/… est redirigé et les POST cassent
        self.assertEqual(self.r["/cart/"]["destination"], "/panier/")
        fin = self.v["redirects"][-1]
        self.assertEqual(fin["destination"], "/:chemin/")
        self.assertIn("(?!api", fin["source"])
        for src, dest in [("/cart", "/panier/"), ("/cart(/.*)?", "/panier/"), ("/product/:slug", "/produit/:slug/"),
                          ("/feed(/.*)?", "/"), ("/author(/.*)?", "/"), ("/category(/.*)?", "/"), ("/product-category(/.*)?", "/shop/"),
                          ("/produit/popndance-peluches-qui-dansent-et-chantent", "https://www.popndance.com/"),
                          ("/wp-content/uploads/2026/03/POULET-REGLEMENTS.pdf", "/fichiers/poulet-reglements.pdf")]:
            self.assertEqual(self.r[src]["destination"], dest, src)
        for x in self.v["redirects"]:
            # une redirection sur la query bouclait (/?p=12 → /?p=12) ; seule la condition sur l'HÔTE est permise (bascule 301)
            self.assertTrue(all(h.get("type") == "host" for h in x.get("has", [])), x)
            d = x["destination"]
            if d.startswith("/fichiers/"):
                self.assertTrue((RACINE / d.lstrip("/")).exists(), d)

    def test_cache_long_des_fichiers(self):
        h = {x["source"]: x["headers"] for x in self.v["headers"]}
        self.assertIn("immutable", h["/(img|media|fonts|fichiers)/(.*)"][0]["value"])
        self.assertIn("immutable", h["/assets/(.*)"][0]["value"])

    def test_outils_et_tests_non_publies(self):
        ign = lire(".vercelignore")
        for x in ("outils/", "tests/", "docs/"):
            self.assertIn(x, ign)

    def test_aucun_secret_ni_courriel_en_dur_dans_api(self):
        import re
        for p in (RACINE / "api").glob("*.js"):
            t = p.read_text(encoding="utf-8")
            self.assertNotRegex(t, r"sk_(live|test)_[A-Za-z0-9]{8,}", p.name)
            self.assertNotRegex(t, r"xkeysib-", p.name)
            self.assertNotRegex(t, r"@gmail\.com", p.name)


if __name__ == "__main__":
    unittest.main()
