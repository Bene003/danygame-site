"""22/12 (Superviseur, QG 1729) : campagne de pubs des jeux sur danygame.
- « Acheter maintenant » : le même ajout que « Ajouter au panier », puis le panneau s'ouvre à l'étape Paiement (1 toucher).
- La pub (utm) gardée jusqu'au paiement : 7 jours dans le navigateur, puis jointe à la commande Stripe (metadata).
- Le pixel Meta PRÉPARÉ et ÉTEINT, un seul réglage ; la valeur de chaque événement, lots de jeux compris."""
import json
import unittest

from aide import js, lire

PIXEL = lire("assets/pixel.js")
LOTS = lire("assets/lots-jeux.js")
CAT = 'require("./_catalogue.js").CATALOGUE'


def meta(e, x):
    return js(LOTS + "\n" + PIXEL + "\nprint(JSON.stringify(DGPixel.pourMeta(%s, %s, %s, DGLotsJeux)))" % (json.dumps(e), json.dumps(x), CAT))


def params(pub):
    return js('print(JSON.stringify(require("./paiement.js").parametres([{id:"runner-100",qte:1}], "https://x", true, false, %s)))' % json.dumps(pub))


class Valeurs(unittest.TestCase):
    def test_fiche(self):
        n, d = meta("produit", {"id": "runner-100"})
        self.assertEqual(n, "ViewContent")
        self.assertEqual((d["value"], d["currency"], d["content_ids"], d["content_category"]), (24.95, "CAD", ["runner-100"], "jeu"))

    def test_panier_lots_compris(self):
        for nb, v in ((1, 24.95), (2, 39.95), (3, 64.9), (4, 74.95)):
            n, d = meta("panier", {"id": "runner-100", "nb": nb})
            self.assertEqual((n, d["value"], d["num_items"]), ("AddToCart", v, nb), nb)

    def test_peluche(self):
        n, d = meta("panier", {"id": "peluche-toby", "nb": 2})
        self.assertEqual((d["value"], d["content_category"]), (39.98, "peluche"))

    def test_paiement_et_achat(self):
        n, d = meta("paiement", {"nb": 4, "montant": 74.95})
        self.assertEqual((n, d["value"], d["num_items"]), ("InitiateCheckout", 74.95, 4))
        r = meta("achat", {"nb": 2, "montant": 39.95, "cmd": "abc123"})
        self.assertEqual((r[0], r[1]["value"], r[2]["eventID"]), ("Purchase", 39.95, "achat-abc123"))

    def test_rien_sans_valeur(self):
        self.assertIsNone(meta("achat", {"nb": 0, "montant": 0}))
        self.assertIsNone(meta("panier", {"id": "inconnu", "nb": 1}))
        self.assertIsNone(meta("vue", {}))


class Pixel(unittest.TestCase):
    def test_eteint_un_seul_reglage(self):
        self.assertEqual(PIXEL.count('var PIXEL_ID = "";'), 1)               # éteint tant que l'utilisateur n'a pas choisi
        self.assertIn('if (!/^\\d{10,20}$/.test(PIXEL_ID) || test || (h !== "danygamecollection.com"', PIXEL)
        self.assertNotIn("fbq", lire("assets/suivi.js"))

    def test_sur_toutes_les_pages_apres_panneau(self):
        h = lire("produit/runner-100/index.html")
        self.assertLess(h.index("/assets/panneau.js"), h.index("/assets/pixel.js"))
        self.assertIn("/assets/pixel.js", lire("index.html"))

    def test_achat_porte_la_commande(self):
        for f in ("assets/merci.js", "assets/panneau.js"):
            self.assertIn('montant: d.valeur || 0, cmd: id.slice(-12) }', lire(f), f)


class Provenance(unittest.TestCase):
    def test_metadata_stripe(self):
        p = params({"utm_source": "facebook", "utm_campaign": "jeux-noel", "utm_content": "runner-video-1"})
        self.assertEqual((p["metadata[utm_source]"], p["metadata[utm_campaign]"], p["metadata[utm_content]"]),
                         ("facebook", "jeux-noel", "runner-video-1"))

    def test_rien_de_douteux(self):
        p = params({"utm_content": "Runner Noël <1>", "utm_campaign": "x" * 90, "utm_source": "<>", "courriel": "a@b.c"})
        self.assertEqual(p["metadata[utm_content]"], "Runner-Noel-1")
        self.assertNotIn("metadata[utm_source]", p)
        self.assertEqual(len(p["metadata[utm_campaign]"]), 60)
        self.assertFalse([k for k in p if "courriel" in k])
        self.assertFalse([k for k in params(None) if "utm" in k])

    def test_navigateur(self):
        s = lire("assets/suivi.js")
        self.assertIn('ecrireL("dg-pub", JSON.stringify({ u: src, t: Date.now() }));', s)
        self.assertIn("Date.now() - pub.t < 7 * 864e5", s)
        self.assertIn("src.retour = 1;", s)
        self.assertIn("pub: window.dgProvenance ? window.dgProvenance() : {}", lire("assets/panneau.js"))


class AcheterMaintenant(unittest.TestCase):
    def test_bouton(self):
        h = lire("produit/runner-100/index.html")
        self.assertIn('<button class="btn sombre acheter-vite" type="button" data-acheter>Acheter maintenant</button>', h)
        self.assertNotIn("data-acheter", lire("produit/poulet-bbq/index.html"))          # en rupture : pas d'achat
        s = lire("assets/site.js")
        self.assertIn("window.DGPanneau.ouvrir(1); window.DGPanneau.payer();", s)
        self.assertIn("var ajout = ajouterLot();", s)
        self.assertIn("payer: payer,", lire("assets/panneau.js"))


class PouletBBQ(unittest.TestCase):
    def test_3_jetons(self):                                               # le règlement (fr et en) dit 3 (Lucas, QG 1728)
        h = lire("produit/poulet-bbq/index.html")
        self.assertIn("3 jetons Super Chef", h)
        self.assertNotIn("5 jetons", h)
        self.assertNotIn("5 jetons", lire("videohowtoplay4/index.html"))


if __name__ == "__main__":
    unittest.main()
