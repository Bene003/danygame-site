"""Statistiques anonymes (assets/suivi.js) et courriel de suivi de commande (prêt mais inactif)."""
import re
import unittest

from aide import RACINE, js, lire


class TestStatistiques(unittest.TestCase):
    def setUp(self):
        self.t = lire("assets/suivi.js")

    def test_sans_temoin_ni_donnee_personnelle(self):
        self.assertNotIn("document.cookie", self.t)
        self.assertIn('dom: "danygame"', self.t)
        self.assertIn('"https://magivie-studio.onrender.com/api/suivi-site"', self.t)
        code = re.sub(r"/\*.*?\*/|//[^\n]*", "", self.t, flags=re.S)       # le code, sans les commentaires
        self.assertNotRegex(code, r"courriel|email|nom:")

    def test_seulement_sur_nos_adresses_et_apercu_en_essai(self):
        self.assertIn(r'/(^|\.)danygamecollection\.com$/.test(h) || h === "danygame-site.vercel.app"', self.t)
        self.assertIn('if (test || h !== "danygamecollection.com" && h !== "www.danygamecollection.com") c.test = 1;', self.t)

    def test_branche_partout(self):
        for f in ("index.html", "shop/index.html", "produit/dragonsdeal/index.html", "panier/index.html", "merci/index.html", "suivi/index.html"):
            h = lire(f)
            self.assertLess(h.index("/assets/suivi.js"), h.index("/assets/site.js"), f)
        self.assertIn('window.dgSuivi("panier", { id: id, nb: ajout })', lire("assets/site.js"))
        self.assertIn('window.dgSuivi("paiement"', lire("assets/panneau.js"))
        self.assertIn('window.dgSuivi("achat"', lire("assets/merci.js"))
        self.assertIn('localStorage.setItem("dg-achat-"', lire("assets/merci.js"))   # un achat compté une fois

    def test_declare_dans_la_politique(self):
        self.assertIn("nous comptons les visites de façon anonyme", lire("politique-de-confidentialite/index.html"))


class TestSuiviCommande(unittest.TestCase):
    def test_page(self):
        h = lire("suivi/index.html")
        self.assertIn("data-suivi-form", h)
        self.assertIn('<meta name="robots" content="noindex">', h)
        self.assertIn("/assets/commande.js", h)

    def test_inactif_si_coupe(self):
        # 07/12 : Chit Chats est actif (étiquette comme Pop’nDance) ; si on le recoupe, aucun courriel de suivi ne part
        self.assertIn("CHITCHATS_ACTIF: true,", lire("api/_config.js"))
        coupe = lire("api/_config.js").replace("CHITCHATS_ACTIF: true,", "CHITCHATS_ACTIF: false,")
        r = js("""var w = require("./stripe-webhook.js"), n = [];
var x = attendre(w.envoyerSuivi({ c: { courriel: "a@b.ca", session: "cs_x", numero: "DG-1", prenom: "A" }, numero: "123", fait: {},
  noter: function (k) { n.push(k); return Promise.resolve(); } }));
print(JSON.stringify([x.v, n, APPELS]))""", remplacer={"_config.js": coupe})
        self.assertEqual(r, ["inactif", [], []])

    def test_actif_une_seule_fois(self):
        config = lire("api/_config.js")
        code = """var w = require("./stripe-webhook.js"), n = [];
var c = { courriel: "a@b.ca", session: "cs_test_x", numero: "DG-ABCD1234", prenom: "Lou" };
var a = attendre(w.envoyerSuivi({ c: c, numero: "1234567890", fait: {}, noter: function (k) { n.push(k); return Promise.resolve(); } }));
var b = attendre(w.envoyerSuivi({ c: c, numero: "1234567890", fait: { suivi_envoye: "1" }, noter: function () {} }));
print(JSON.stringify([a.v, b.v, n, APPELS]))"""
        r = js(code, env={"BREVO_EXPEDITEUR": "exp@example.com", "COURRIEL_BOUTIQUE": "boutique@example.com", "BREVO_API_KEY": "k"},
               remplacer={"_config.js": config})
        self.assertEqual(r[:3], ["envoyé", "déjà envoyé", ["suivi_envoye"]])
        self.assertEqual(r[3], ["https://api.brevo.com/v3/smtp/email"])

    def test_courriel(self):
        r = js("""var m = require("./_courriels.js").suivi({ prenom: "Lou", commande: "DG-ABCD1234", numero: "1234567890",
  lien: "https://danygamecollection.com/suivi/?s=cs_x", site: "https://danygamecollection.com" });
print(JSON.stringify(m))""")
        self.assertEqual(r["sujet"], "Votre jeu est en route · DG-ABCD1234 📦")
        for t in (r["html"], r["texte"]):
            self.assertIn("1234567890", t)
            self.assertIn("https://danygamecollection.com/suivi/?s=cs_x", t)
            self.assertNotIn("Pop’n", t)

    def test_recu_lien_de_suivi(self):
        r = js("""var w = require("./stripe-webhook.js"), R = require("./_recu.js");
var c = w.commande({ id: "cs_live_abcdefgh12345678", created: 1796400000, customer_details: { name: "A B", email: "a@b.ca" }, metadata: {} });
print(JSON.stringify(R.construire({ commande: c, site: "https://danygamecollection.com", entreprise: { nom: "R", adresse: "T" } }).html))""")
        self.assertIn("https://danygamecollection.com/suivi/?s=cs_live_abcdefgh12345678", r)


if __name__ == "__main__":
    unittest.main()
