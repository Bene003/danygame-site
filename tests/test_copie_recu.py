"""08/12 (URGENT) : copie du reçu d'une cliente, envoyée SEULEMENT à info@novabellax7.com ; recherche par nom (dans le
corps, jamais dans l'adresse) ; protégé par DIAG_CLE."""
import json
import unittest

from aide import js, lire

ENV = {"DIAG_CLE": "une-cle-assez-longue", "STRIPE_SECRET_KEY": "sk_x", "BREVO_API_KEY": "xkeysib-x", "BREVO_EXPEDITEUR": "info@novabellax7.com"}
SESSION = """{ id: "cs_live_abcdefgh12345678", created: 1796500000, status: "complete", payment_status: "paid", amount_subtotal: 1999, amount_total: 2757,
  customer_details: { name: "Georgette Exemple", email: "g@example.com" }, metadata: { boutique: "", langue: "fr" },
  payment_intent: { id: "pi_1", metadata: { recu_envoye: "1796500100" } },
  shipping_details: { name: "Georgette Exemple", address: { line1: "1 rue", city: "Laval", state: "QC", postal_code: "H7A1A1", country: "CA" } },
  line_items: { data: [{ description: "Toby", quantity: 1, amount_subtotal: 1999, price: { product: { metadata: { id: "peluche-toby" } } } }] },
  total_details: { amount_shipping: 399, amount_tax: 359, breakdown: { taxes: [] } } }"""
FAUX = r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET", corps: o.body || "" });
  var d = {}, st = 200;
  if (/checkout\/sessions\/cs_/.test(url)) d = %s;
  else if (/checkout\/sessions/.test(url)) d = { data: [%s, { id: "cs_live_zzzzzzzzzz999", created: 1, status: "complete", payment_status: "paid", customer_details: { name: "Autre Personne" }, metadata: {} }], has_more: false };
  else if (/statistics\/events/.test(url)) d = { events: [{ event: "delivered", subject: "Ton reçu Pop’nDance", date: "2026-12-05" }] };
  else if (/smtp\/email/.test(url)) { st = 201; d = { messageId: "m" }; }
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""" % (SESSION, SESSION)
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")


def appel(corps, auth="Bearer une-cle-assez-longue"):
    return js("""var res = faux_res();
var x = attendre(require("./copie-recu.js")({ method: "POST", headers: { authorization: %s }, body: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, appels: APPELS }))""" % (json.dumps(auth), json.dumps(json.dumps(corps))),
              ENV, fetch=FAUX, remplacer={"_reessai.js": REESSAI})


class TestCopie(unittest.TestCase):
    def test_chercher(self):
        r = appel({"chercher": "géorgette  EXEMPLE"})
        v = r["corps"]["ventes"]
        self.assertEqual([(x["numero"], x["boutique"], x["recu_marque"]) for x in v], [("NB-12345678", "popndance", "1796500100")])
        self.assertEqual(v[0]["brevo"][0]["evenement"], "delivered")
        self.assertFalse([a for a in r["appels"] if "smtp/email" in a["url"]])          # chercher n'envoie rien

    def test_copie_seulement_a_info(self):
        r = appel({"copie": "cs_live_abcdefgh12345678"})
        self.assertEqual(r["corps"]["etat"], "copie envoyée à info@novabellax7.com", r)
        e = [json.loads(a["corps"]) for a in r["appels"] if "smtp/email" in a["url"]]
        self.assertEqual(len(e), 1)
        self.assertEqual(e[0]["to"], [{"email": "info@novabellax7.com"}])                 # jamais à la cliente
        self.assertNotIn("bcc", e[0])
        self.assertIn("NB-12345678", e[0]["subject"])
        self.assertIn("<html", r["corps"]["html"])

    def test_liste_depuis(self):
        r = appel({"depuis": "2026-12-09T12:18:00Z"})
        self.assertEqual(r["corps"]["depuis"], "2026-12-09T12:18:00.000Z")
        self.assertIsInstance(r["corps"]["ventes"], list)
        self.assertFalse([a for a in r["appels"] if "smtp/email" in a["url"]])          # rien n'est envoyé

    def test_diagnostic_etiquettes_lecture_seule(self):
        r = appel({"etiquettes_depuis": "2026-12-05T00:00:00Z"})
        v = r["corps"]["ventes"]
        self.assertEqual([(x["numero"], x["marques"]) for x in v], [("NB-12345678", {"recu_envoye": "oui"})])
        self.assertIsNone(v[0]["envoi"])
        self.assertFalse([a for a in r["appels"] if "smtp/email" in a["url"] or "/buy" in a["url"] or a["methode"] != "GET"])
        self.assertNotIn("Georgette", json.dumps(r["corps"]))                           # rien de personnel

    def test_protegee(self):
        r = appel({"chercher": "x"}, auth="Bearer mauvaise-cle-longue")
        self.assertEqual((r["statut"], r["appels"]), (401, []))


if __name__ == "__main__":
    unittest.main()
