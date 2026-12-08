"""08/12 (URGENT) : /api/diag-commandes — TRI des commandes WooCommerce, en LECTURE SEULE, protégé par DIAG_CLE."""
import json
import unittest

from aide import js, lire

ENV = {"DIAG_CLE": "une-cle-assez-longue", "BREVO_API_KEY": "xkeysib-x", "CHITCHATS_CLIENT_ID": "123", "CHITCHATS_ACCESS_TOKEN": "tok"}
FAUX = r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET" });
  var d = {}, st = 200;
  if (/chitchats\.com.*\/shipments\?/.test(url)) d = [{ id: "S1", status: "ready", order_id: "4180", name: "Alex T", postal_code: "H7A1A1", carrier_tracking_code: "99", created_at: "2026-12-05", postage_fee: "9.10", postage_label_pdf_url: "x" }];
  else if (/statistics\/events\?limit=500&email=/.test(url)) d = { events: [{ event: "requests", subject: "Votre reçu", date: "2026-12-08" }, { event: "blocked", subject: "Votre reçu", date: "2026-12-08", reason: "bloqué par Hotmail" }] };
  else if (/api\.brevo\.com\/v3\/smtp\/statistics\/events/.test(url)) d = { events: [{ email: "c@example.com", subject: "Votre reçu", date: "2026-12-07", tags: ["dg-recu-manuel"] }] };
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}"""
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")


def appel(env=ENV, auth="Bearer une-cle-assez-longue", methode="GET", query="{}"):
    return js("""var res = faux_res();
var x = attendre(require("./diag-commandes.js")({ method: %s, headers: { authorization: %s }, query: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, appels: APPELS, entetes: res.entetes }))""" % (
        json.dumps(methode), json.dumps(auth), query), env, fetch=FAUX, remplacer={"_reessai.js": REESSAI})


class TestTri(unittest.TestCase):
    def test_lecture(self):
        r = appel()
        self.assertEqual(r["statut"], 200, r)
        self.assertEqual(r["corps"]["chitchats"][0]["commande"], "4180")
        self.assertEqual(r["corps"]["brevo"][0]["etiquettes"], ["dg-recu-manuel"])
        self.assertEqual({a["methode"] for a in r["appels"]}, {"GET"})        # lecture seule : jamais d'achat ni d'envoi
        self.assertEqual(r["entetes"]["Cache-Control"], "no-store")

    def test_boutique(self):
        r = appel(env=dict(ENV, COURRIEL_BOUTIQUE="daniel@example.com, info@novabellax7.com"), query='{ boutique: "1" }')
        b = r["corps"]["boutique"]
        self.assertEqual(sorted(b), ["daniel@example.com", "info@novabellax7.com"])
        self.assertEqual(b["daniel@example.com"]["compte"], {"requests": 1, "blocked": 1})
        self.assertEqual(b["daniel@example.com"]["derniers"][1]["raison"], "bloqué par Hotmail")
        self.assertEqual({a["methode"] for a in r["appels"]}, {"GET"})

    def test_protegee(self):
        self.assertEqual(appel(env={k: v for k, v in ENV.items() if k != "DIAG_CLE"})["statut"], 404)
        r = appel(auth="Bearer mauvaise-cle-longue")
        self.assertEqual((r["statut"], r["appels"]), (401, []))
        self.assertEqual(appel(methode="POST")["statut"], 405)


if __name__ == "__main__":
    unittest.main()
