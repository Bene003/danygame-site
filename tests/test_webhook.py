"""Webhook Stripe Dany Game : seulement les sessions boutique=danygame ; reçus au nom de Dany Game Collection ;
21/12 : le ticket (api/_ticket.js) à info@ seulement, une seule fois ; s'il rate, Stripe renvoie."""
import re
import unittest

from aide import js, lire


class TestPourNous(unittest.TestCase):
    def test_cas(self):
        r = js("""var w = require("./stripe-webhook.js");
print(JSON.stringify([w.pourNous({metadata:{boutique:"danygame"}}), w.pourNous({metadata:{boutique:" DanyGame "}}),
  w.pourNous({metadata:{}}), w.pourNous({metadata:{boutique:"popndance"}}), w.pourNous(null), w.pourNous({})]))""")
        self.assertEqual(r, [True, True, False, False, False, False])

    def test_ignore_avant_tout_appel(self):
        t = lire("api/stripe-webhook.js")
        t = t[t.index("module.exports = async (req, res) =>"):]          # le gestionnaire du webhook
        i = t.index("if (!pourNous(objet)) {")
        self.assertLess(t.index("signatureValide(brut"), i)
        self.assertLess(i, t.index("await traiter(objet.id)"))          # 07/12 : le traitement est une fonction (rejouable)
        self.assertNotIn("await brevo(", t)                               # aucun envoi dans le gestionnaire lui-même
        self.assertIn('if (!pourNous(s)) return { ignore: "autre boutique" };', lire("api/stripe-webhook.js"))   # revérifié sur la session relue chez Stripe

    def test_marques_une_seule_fois(self):
        t = lire("api/stripe-webhook.js")
        # 05/12 : une marque par reçu (Dany Game : recu_envoye / recu_boutique ; Pop’nDance : les mêmes + « _nb »)
        self.assertIn('if (!fait["recu_envoye" + k] && c.courriel)', t)
        self.assertIn('if (!fait["recu_boutique" + k]) {', t)
        self.assertIn('noter("recu_boutique" + k', t)
        self.assertIn('const k = pop ? "_nb" : "";', t)
        self.assertIn('console.log("recu envoyé", part.commande.numero)', t)    # jamais le courriel du client dans les journaux
        self.assertNotRegex(t, r"console\.(log|error)\([^)]*c\.(courriel|nom|adresse)")
        self.assertNotIn("novabellax7", t)
        # le nom « Pop’nDance » n'est l'expéditeur QUE du reçu des peluches (05/12 : reçus séparés)
        self.assertIn('const nom = pop ? "Pop’nDance" : "Dany Game Collection";', t)
        self.assertEqual(t.count('Pop’nDance"'), 1)


SESSION = """{ id: "cs_live_abcdefgh12345678", created: 1796400000, amount_subtotal: 3790, amount_total: 4358,
  customer_details: { name: "Alex Tremblay", email: "client@example.com" },
  shipping_details: { name: "Alex Tremblay", address: { line1: "1 rue Test", city: "Laval", state: "QC", postal_code: "H7A 1A1", country: "CA" } },
  line_items: { data: [{ description: "Dragons Deal", quantity: 2, amount_subtotal: 3790, price: { product: { metadata: { id: "dragonsdeal" } } } }] },
  total_details: { amount_shipping: 0, amount_tax: 568, breakdown: { taxes: [{ amount: 190, rate: { display_name: "TPS", percentage: 5 } }, { amount: 378, rate: { display_name: "TVQ", percentage: 9.975 } }] } },
  metadata: { boutique: "danygame" } }"""


class TestRecus(unittest.TestCase):
    def test_commande_et_recu_client(self):
        r = js(f"""var w = require("./stripe-webhook.js"), R = require("./_recu.js");
var c = w.commande({SESSION});
var recu = R.construire({{ commande: c, site: "https://danygamecollection.com", entreprise: {{ nom: "Ready Go Game", adresse: "Terrebonne", tps: "123", tvq: "456" }} }});
print(JSON.stringify({{ c: c, sujet: recu.sujet, html: recu.html, texte: recu.texte }}))""")
        c = r["c"]
        self.assertEqual(c["numero"], "DG-12345678")
        self.assertEqual(c["province"], "QC")
        self.assertEqual([t["nom"] for t in c["taxes"]], ["TPS 5 %", "TVQ 9,975 %"])
        self.assertEqual(r["sujet"], "Votre reçu Dany Game Collection · commande DG-12345678")
        for t in (r["html"], r["texte"]):
            self.assertIn("43,58 $", t)
            self.assertIn("Dragons Deal", t)
            self.assertNotIn("Pop’n", t)
            self.assertNotIn("Pop'n", t)
        self.assertIn("https://danygamecollection.com/img/logo-240.png", r["html"])
        self.assertIn("Merci Alex!", r["html"])

    def test_ticket(self):
        r = js(f"""var w = require("./stripe-webhook.js"), R = require("./_recu.js"), B = require("./_recu_boutique.js"), T = require("./_ticket.js");
var c = w.commande({SESSION}); var recu = R.construire({{ commande: c, site: "https://x", entreprise: {{ nom: "R", adresse: "T" }} }});
var b = T.ticket({{ boutique: "danygame", commande: c, colis: c.articles.map(function (x) {{ return {{ qte: x.qte, nom: x.nom, genre: "jeu" }}; }}),
  recu: recu, paiement: "pi_1", recuStripe: "https://pay.stripe.com/r", quand: 1796400000 }});
print(JSON.stringify({{ dest: B.BOUTIQUE(), sujet: b.sujet, html: b.html, texte: b.texte }}))""", env={"COURRIEL_BOUTIQUE": "boutique@example.com"})
        self.assertEqual(r["dest"], "info@novabellax7.com")                 # 21/12 : la variable n'est plus lue
        self.assertEqual(r["sujet"], "🧾 DG-12345678 · Dany Game · 2 jeux · 43,58 $")
        self.assertIn("LIVRER À :", r["texte"])
        self.assertIn("  [ ] 2 × Dragons Deal (jeu)", r["texte"])
        self.assertIn("1 rue Test", r["texte"])
        self.assertNotIn("HORS Québec", r["texte"])                  # livraison partout au Canada (04/12)
        self.assertIn("https://dashboard.stripe.com/payments/pi_1", r["html"])
        self.assertIn("client@example.com", r["texte"])          # seulement dans ce courriel interne

    def test_sans_courriel_boutique_info_quand_meme(self):
        self.assertEqual(js('print(JSON.stringify(require("./_recu_boutique.js").BOUTIQUE()))'), "info@novabellax7.com")


if __name__ == "__main__":
    unittest.main()
