"""07/12 (l'utilisateur) : « la même manière de payer que popndance : je peux payer depuis n'importe où, sans changer
de page, en deux étapes ». Le panier est un PANNEAU sur toutes les pages : 1. panier, 2. Stripe intégré, puis merci."""
import unittest

from aide import RACINE, js, lire

PAGES = ["index.html", "shop/index.html", "produit/dragonsdeal/index.html", "videohowtoplay1/index.html",
         "ou-trouver-nos-jeux/index.html", "faq/index.html", "contact/index.html", "panier/index.html", "suivi/index.html"]


class TestPanneau(unittest.TestCase):
    def setUp(self):
        self.p = lire("assets/panneau.js")

    def test_sur_toutes_les_pages(self):
        for f in PAGES:
            h = lire(f)
            self.assertIn("/assets/catalogue.js", h, f)
            self.assertIn("/assets/panneau.js", h, f)
            self.assertLess(h.index("/assets/site.js"), h.index("/assets/panneau.js"), f)   # DGPanier d'abord
        self.assertFalse((RACINE / "assets/panier.js").exists())             # l'ancienne page-panier est remplacée

    def test_icone_et_ajout_ouvrent_le_panneau(self):
        self.assertIn('document.querySelectorAll("a.sac").forEach', self.p)
        self.assertIn("e.preventDefault(); ouvrir(1);", self.p)
        self.assertIn("window.DGPanneau.ouvrir(1)", lire("assets/site.js"))
        self.assertIn("if (/^\\/panier\\/?$/.test(location.pathname) || location.hash === \"#panier\") ouvrir(1);", self.p)
        self.assertIn("data-ouvrir-panier", lire("panier/index.html"))       # adresse de secours

    def test_deux_etapes_dans_le_panneau(self):
        for t in ('<i>1</i>Panier', '<i>2</i>Paiement', "← Panier", "Continuer vers le paiement →", "Plus que <b>",
                  "window.DGReco.pel5(CAT, PEL, art,", "initEmbeddedCheckout", 'co.mount("#pnPay")'):
            self.assertIn(t, self.p, t)

    def test_fermeture(self):
        self.assertIn('if (b.classList.contains("pn-x")) return fermer();', self.p)
        self.assertIn('voile.addEventListener("click", fermer);', self.p)
        self.assertIn('if (e.key === "Escape") return fermer();', self.p)
        self.assertIn("if (d > 110) fermer();", self.p)                       # glisser vers le bas (téléphone)

    def test_fin_dans_le_panneau(self):
        self.assertIn("onComplete: function () { fini(secret); }", self.p)
        self.assertIn("Merci pour votre commande!", self.p)
        self.assertIn("P.garder({})", self.p)                                # panier vidé
        p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"dragonsdeal",qte:1}], "https://x", false)))')
        self.assertEqual(p["redirect_on_completion"], "if_required")        # pas de changement de page
        self.assertEqual(p["return_url"], "https://x/merci/?session_id={CHECKOUT_SESSION_ID}")   # seulement si exigé

    def test_styles(self):
        c = lire("assets/site.css")
        for t in (".pn { position: fixed;", ".pn.ouvert { transform: none; box-shadow: ", ".pn-voile.ouvert", "@media (max-width: 760px)",
                  "height: 92dvh", ".pn-go {"):
            self.assertIn(t, c, t)


if __name__ == "__main__":
    unittest.main()
