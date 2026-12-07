"""07/12 (l'utilisateur via le superviseur) : reçu de paiement d'une commande de l'ancienne boutique WooCommerce
(RUNNER 100 × 2, livraison gratuite, 43,58 $). Route protégée par DIAG_CLE, cette commande seulement, aucun paiement ni
étiquette, une seule fois (étiquette Brevo vérifiée avant l'envoi)."""
import json
import unittest

from aide import js, lire

# Les pauses entre deux essais deviennent immédiates (le moteur de test ne fait pas avancer les minuteries).
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")

ENV = {"DIAG_CLE": "une-cle-assez-longue", "BREVO_API_KEY": "xkeysib-x", "BREVO_EXPEDITEUR": "info@novabellax7.com",
       "COURRIEL_BOUTIQUE": "daniel@example.com, info@novabellax7.com", "NUMERO_TPS": "123", "NUMERO_TVQ": "456"}
CLIENTE = {"cle": "wc-2026-12-04-runner100x2", "prenom": "Alex", "nom": "Alex Tremblay", "courriel": "client@example.com",
           "adresse": ["Alex Tremblay", "1 rue Test", "Laval QC H7A 1A1", "Canada"]}


def faux(deja=False, statut_evenements=200):
    return r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET", corps: o.body || "" });
  var d = {}, st = 200;
  if (/statistics\/events/.test(url)) { st = %d; d = { events: %s }; }
  else if (/smtp\/email/.test(url)) { st = 201; d = { messageId: "m" }; }
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""" % (statut_evenements, '[{ event: "requests" }]' if deja else "[]")


def appel(corps, env=ENV, auth="Bearer une-cle-assez-longue", methode="POST", **kw):
    return js("""var res = faux_res();
var x = attendre(require("./recu-manuel.js")({ method: %s, headers: { authorization: %s }, body: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, appels: APPELS }))""" % (
        json.dumps(methode), json.dumps(auth), json.dumps(json.dumps(corps))), env, fetch=faux(**kw), remplacer={"_reessai.js": REESSAI})


def envois(r):
    return [json.loads(a["corps"]) for a in r["appels"] if "smtp/email" in a["url"]]


class TestRecuManuel(unittest.TestCase):
    def test_calcul_exact(self):
        m = js('var R = require("./recu-manuel.js"); print(JSON.stringify(R.montants(R.COMMANDES["wc-2026-12-04-runner100x2"])))')
        self.assertEqual((m["sous_total"], [t["montant"] for t in m["taxes"]], m["total"]), (3790, [190, 378], 4358))

    def test_envoie_une_fois_avec_copies(self):
        r = appel(CLIENTE)
        self.assertEqual(r["statut"], 200, r)
        e = envois(r)
        self.assertEqual(len(e), 1)
        self.assertEqual(e[0]["to"], [{"email": "client@example.com", "name": "Alex Tremblay"}])
        self.assertEqual([b["email"] for b in e[0]["bcc"]], ["daniel@example.com", "info@novabellax7.com"])
        self.assertEqual(e[0]["sender"]["email"], "info@novabellax7.com")
        self.assertIn("dg-recu-manuel-wc-2026-12-04-runner100x2", e[0]["tags"])
        self.assertEqual(e[0]["subject"], "Votre reçu Dany Game Collection · commande du 4 décembre 2026")
        for t in ("43,58 $", "37,90 $", "1,90 $", "3,78 $", "Gratuite", "TPS 123"):
            self.assertIn(t, e[0]["htmlContent"], t)
        self.assertFalse([a for a in r["appels"] if "stripe.com" in a["url"] or "chitchats" in a["url"]])   # ni paiement ni étiquette

    def test_numero_woocommerce(self):
        r = appel(dict(CLIENTE, numero="4177"))
        e = envois(r)[0]
        self.assertEqual(e["subject"], "Votre reçu Dany Game Collection · commande 4177")
        self.assertIn(">Commande 4177</div>", e["htmlContent"])
        self.assertIn('<img src="https://danygame-site.vercel.app/img/courriel/runner-100.png"', e["htmlContent"])   # photo du produit

    def test_jamais_deux_fois(self):
        r = appel(CLIENTE, deja=True)
        self.assertEqual((r["statut"], r["corps"]["erreur"]), (409, "déjà envoyé"))
        self.assertFalse(envois(r))

    def test_brevo_muet_rien_ne_part(self):
        r = appel(CLIENTE, statut_evenements=500)
        self.assertEqual(r["statut"], 500)
        self.assertFalse(envois(r))

    def test_essai_n_envoie_rien(self):
        r = appel(dict(CLIENTE, essai=True))
        self.assertEqual((r["statut"], r["corps"]["total"]), (200, 4358))
        self.assertEqual(r["appels"], [])

    def test_protegee(self):
        self.assertEqual(appel(CLIENTE, env={k: v for k, v in ENV.items() if k != "DIAG_CLE"})["statut"], 404)
        r = appel(CLIENTE, auth="Bearer mauvaise-cle-longue")
        self.assertEqual((r["statut"], r["appels"]), (401, []))
        self.assertEqual(appel(CLIENTE, methode="GET")["statut"], 405)

    def test_cette_commande_seulement(self):
        r = appel(dict(CLIENTE, cle="autre-commande"))
        self.assertEqual((r["statut"], r["appels"]), (400, []))
        r = appel(dict(CLIENTE, courriel="pas-une-adresse"))
        self.assertEqual((r["statut"], r["appels"]), (400, []))


if __name__ == "__main__":
    unittest.main()
