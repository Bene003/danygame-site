"""07/12 : l'achat test est passé sans aucun courriel. Le traitement d'une vente est rejouable (sans nouveau paiement)
et un diagnostic PROTÉGÉ (DIAG_CLE) montre ce qui se passe, sans aucune donnée personnelle ni clé."""
import base64
import unittest

from aide import js, lire

SESSION = """{ id: "cs_live_abcdefgh12345678", created: 1796400000, amount_subtotal: 1895, amount_total: 2578, status: "complete", payment_status: "paid",
  customer_details: { name: "Alex Tremblay", email: "client@example.com" },
  shipping_details: { name: "Alex Tremblay", address: { line1: "1 rue Test", city: "Laval", state: "QC", postal_code: "H7A 1A1", country: "CA" } },
  line_items: { data: [{ description: "Dragons Deal", quantity: 1, amount_subtotal: 1895, amount_tax: 284, price: { product: { metadata: { id: "dragonsdeal" } } } }] },
  total_details: { amount_shipping: 399, amount_tax: 284, breakdown: { taxes: [{ amount: 284, rate: { display_name: "TPS+TVQ", percentage: 14.975 } }] } },
  payment_intent: { id: "pi_1", metadata: {} }, metadata: { boutique: "danygame" } }"""

ENV = {"STRIPE_SECRET_KEY": "sk_x", "BREVO_API_KEY": "xkeysib-x", "BREVO_EXPEDITEUR": "info@novabellax7.com",
       "COURRIEL_BOUTIQUE": "boutique@example.com"}


def faux(brevo_statut=201):
    return r"""function (url, o) {
  o = o || {}; APPELS.push({ url: String(url), corps: o.body || "" });
  var d = {}, st = 200;
  if (/checkout\/sessions\/cs_/.test(url)) d = %s;
  if (/api\.brevo\.com/.test(url)) { st = %d; d = st < 300 ? { messageId: "m" } : { message: "sender client@example.com not valid" }; }
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""" % (SESSION, brevo_statut)


class TestRejouer(unittest.TestCase):
    def test_traiter_envoie_et_rend_les_etapes(self):
        r = js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", ENV, fetch=faux())
        self.assertIsNone(r["e"])
        self.assertEqual(r["r"]["numero"], "DG-12345678")
        self.assertEqual(r["r"]["etapes"], ["reçu client envoyé DG-12345678", "reçu boutique envoyé DG-12345678",
                                            "registre : REGISTRE_CLE absente"])      # 08/12 : registre, sans clé = rien
        brevo = [a for a in r["appels"] if "brevo" in a["url"]]
        self.assertEqual(len(brevo), 2)
        marques = [a["corps"] for a in r["appels"] if "payment_intents/pi_1" in a["url"]]
        self.assertTrue(any("recu_envoye" in m for m in marques))     # marque posée APRÈS un envoi réussi
        self.assertNotIn("client@example.com", " ".join(r["r"]["etapes"]))

    def test_marque_jamais_posee_si_brevo_refuse(self):
        r = js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ e: x.e || null, appels: APPELS }))""", ENV, fetch=faux(400))
        self.assertIn("Brevo 400", r["e"])                              # l'erreur remonte : Stripe réessaiera (500)
        self.assertFalse([a for a in r["appels"] if "payment_intents/pi_1" in a["url"]])

    def test_forcer_ignore_les_marques(self):
        deja = SESSION.replace('payment_intent: { id: "pi_1", metadata: {} }', 'payment_intent: { id: "pi_1", metadata: { recu_envoye: "1", recu_boutique: "1" } }')
        f = faux().replace(SESSION, deja)
        r = js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify(x.v))""", ENV, fetch=f)
        self.assertEqual(r["etapes"], ["reçus déjà envoyés (marques posées)", "registre : REGISTRE_CLE absente"])   # rien n'est renvoyé
        r = js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678", { forcer: true }));
print(JSON.stringify(x.v))""", ENV, fetch=f)
        self.assertEqual(r["etapes"][:3], ["renvoi forcé (marques ignorées)", "reçu client envoyé DG-12345678", "reçu boutique envoyé DG-12345678"])

    def test_erreur_sans_courriel(self):
        self.assertEqual(js('print(JSON.stringify(require("./stripe-webhook.js").propre("sender client@example.com not valid")))'),
                         "sender [courriel] not valid")

    def test_reponse_lisible_dans_stripe(self):
        t = lire("api/stripe-webhook.js")
        self.assertIn("return res.json({ ok: true, numero: r.numero, etapes: r.etapes });", t)
        self.assertIn('if (!c.courriel) etapes.push("pas de courriel client dans la session : pas de reçu client");', t)


class TestDiag(unittest.TestCase):
    def appel(self, env, auth=None, methode="GET", corps="{}"):
        h = '{ host: "danygame-site.vercel.app"' + (', authorization: "%s"' % auth if auth else "") + " }"
        return js("""var r = faux_res(); attendre(require("./diag-webhook.js")({ method: "%s", headers: %s, body: %s }, r));
print(JSON.stringify({ statut: r.statut, corps: r.corps, appels: APPELS.length }))""" % (methode, h, corps), env)

    def test_ferme_sans_cle(self):
        self.assertEqual(self.appel({})["statut"], 404)                     # DIAG_CLE absente : la page n'existe pas
        self.assertEqual(self.appel({"DIAG_CLE": "court"})["statut"], 404)

    def test_mot_de_passe(self):
        env = {"DIAG_CLE": "une-cle-assez-longue"}
        r = self.appel(env)
        self.assertEqual((r["statut"], r["appels"]), (401, 0))
        r = self.appel(env, "Basic " + base64.b64encode(b"x:mauvaise").decode())
        self.assertEqual((r["statut"], r["appels"]), (401, 0))
        r = self.appel(env, "Basic " + base64.b64encode(b"eben:une-cle-assez-longue").decode())
        self.assertEqual(r["statut"], 200)
        self.assertIn("reglages", r["corps"])

    def test_rejouer_refuse_un_identifiant_bizarre(self):
        env = {"DIAG_CLE": "une-cle-assez-longue"}
        r = self.appel(env, "Bearer une-cle-assez-longue", "POST", '{ rejouer: "../../v1/charges" }')
        self.assertEqual((r["statut"], r["appels"]), (400, 0))


if __name__ == "__main__":
    unittest.main()
