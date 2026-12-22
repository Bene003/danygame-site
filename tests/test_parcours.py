"""Essai complet du parcours, prêt pour le jour J : vente OUVERTE (configuration remplacée le temps du test) et faux
Stripe qui note chaque appel. Panier → POST /api/paiement → session Stripe → page merci → suivi de commande."""
import re
import unittest
from urllib.parse import parse_qs

from aide import js, lire

# 07/12 : la vente s'ouvre par la variable Vercel VENTE_OUVERTE (le fichier de réglages ne change plus)
CLES = {"STRIPE_SECRET_KEY": "sk_faux", "STRIPE_PUBLISHABLE_KEY": "pk_faux", "STRIPE_TAXES": "1", "VENTE_OUVERTE": "true"}
OUVERTE = lire("api/_config.js")

# Faux Stripe : il note (url, méthode, corps, en-têtes) et répond comme Stripe.
FAUX_STRIPE = r"""function (url, o) {
  o = o || {}; APPELS.push({ url: String(url), methode: o.method || "GET", corps: o.body || "", entetes: o.headers || {} });
  var d = {};
  if (/checkout\/sessions$/.test(url) && o.method === "POST") d = { id: "cs_test_a1b2c3d4e5f6g7h8", client_secret: "cs_test_secret_faux" };
  else if (/checkout\/sessions\/cs_test_/.test(url)) d = { id: "cs_test_a1b2c3d4e5f6g7h8", status: "complete", payment_status: "paid", created: 1796400000,
    amount_subtotal: 5685, metadata: { boutique: BOUTIQUE_SESSION, panier: "dragonsdeal-2.miss-cucaracha-1" }, payment_intent: { metadata: {} } };
  else if (/checkout\/sessions\?/.test(url)) d = { data: [{ id: "cs_test_a1b2c3d4e5f6g7h8", status: "complete", payment_status: "paid", created: 1796400000,
    metadata: { boutique: BOUTIQUE_SESSION, panier: "runner-100-1" }, payment_intent: { metadata: { chitchats: "123" } } }] };
  return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}"""


def parcours(code, boutique="danygame", env=CLES, config=OUVERTE, catalogue=None):
    r = {"_config.js": config}
    if catalogue:
        r["_catalogue.js"] = catalogue
    return js(f'var BOUTIQUE_SESSION = "{boutique}";\n' + code, env=env, remplacer=r, fetch=FAUX_STRIPE)


class TestJourJ(unittest.TestCase):
    def test_panier_vers_stripe(self):
        r = parcours("""var r = faux_res();
var x = attendre(require("./paiement.js")({ method: "POST", headers: { host: "danygamecollection.com" },
  body: { articles: [{ id: "dragonsdeal", qte: 2, prix: 1 }, { id: "miss-cucaracha", qte: 1 }] } }, r));
print(JSON.stringify({ statut: r.statut, corps: r.corps, appels: APPELS, e: x.e || null }))""")
        self.assertIsNone(r["e"])
        self.assertEqual(r["statut"], 200)
        self.assertEqual(r["corps"], {"clientSecret": "cs_test_secret_faux", "cle": "pk_faux"})
        self.assertEqual(len(r["appels"]), 1)                       # une seule session créée
        a = r["appels"][0]
        self.assertEqual(a["url"], "https://api.stripe.com/v1/checkout/sessions")
        self.assertEqual(a["methode"], "POST")
        self.assertEqual(a["entetes"]["Authorization"], "Bearer sk_faux")
        self.assertIn("Idempotency-Key", a["entetes"])
        p = {k: v[0] for k, v in parse_qs(a["corps"]).items()}
        self.assertEqual(p["metadata[boutique]"], "danygame")
        self.assertEqual(p["metadata[panier]"], "dragonsdeal-2.miss-cucaracha-1")
        self.assertEqual(p["line_items[0][price_data][unit_amount]"], "1998")     # 22/12 : lot de 2 (19,98 + 19,97) ; le prix du navigateur (1) est ignoré
        self.assertEqual(p["line_items[0][quantity]"], "1")
        self.assertEqual(p["line_items[2][price_data][unit_amount]"], "2495")    # Miss Cucaracha, hors lot
        self.assertEqual(p["automatic_tax[enabled]"], "true")
        self.assertEqual(p["ui_mode"], "embedded_page")
        self.assertEqual(p["return_url"], "https://danygamecollection.com/merci/?session_id={CHECKOUT_SESSION_ID}")

    def test_rupture_refusee_sans_appel(self):
        r = parcours("""var r = faux_res();
attendre(require("./paiement.js")({ method: "POST", headers: { host: "x" }, body: { articles: [{ id: "poulet-bbq", qte: 1 }] } }, r));
print(JSON.stringify({ statut: r.statut, corps: r.corps, n: APPELS.length }))""", catalogue=lire("api/_catalogue.js").replace(
            '"stock": true,\n    "image": "/img/poulet', '"stock": false,\n    "image": "/img/poulet'))
        self.assertEqual((r["statut"], r["corps"]["erreur"], r["n"]), (400, "rupture", 0))

    def test_get_dit_ouvert(self):
        r = parcours("""var r = faux_res(); attendre(require("./paiement.js")({ method: "GET", query: {}, headers: {} }, r));
print(JSON.stringify(r.corps))""")
        self.assertEqual({k: v for k, v in r.items() if k != "etat"}, {"ouvert": True, "cle": "pk_faux", "peluche": {"prix": 1999}})
        self.assertTrue(r["etat"]["vente_ouverte"])

    def test_ouverte_mais_sans_cles(self):
        r = parcours("""var r = faux_res(); attendre(require("./paiement.js")({ method: "POST", headers: {}, body: {} }, r));
print(JSON.stringify([r.statut, APPELS.length]))""", env={})
        self.assertEqual(r, [503, 0])

    def test_page_merci(self):
        r = parcours("""var r = faux_res(); attendre(require("./paiement.js")({ method: "GET", query: { session_id: "cs_test_a1b2c3d4e5f6g7h8" }, headers: {} }, r));
print(JSON.stringify(r.corps))""")
        self.assertEqual(r, {"statut": "complete", "numero": "DG-E5F6G7H8", "nb": 3, "valeur": 56.85})

    def test_merci_refuse_une_session_popndance(self):
        r = parcours("""var r = faux_res(); attendre(require("./paiement.js")({ method: "GET", query: { session_id: "cs_test_a1b2c3d4e5f6g7h8" }, headers: {} }, r));
print(JSON.stringify(r.statut))""", boutique="")
        self.assertEqual(r, 404)

    def test_suivi_lien_direct_et_formulaire(self):
        r = parcours("""var h = require("./suivi.js"), r = faux_res(), r2 = faux_res(), r3 = faux_res();
attendre(h({ method: "GET", query: { s: "cs_test_a1b2c3d4e5f6g7h8" } }, r));
attendre(h({ method: "POST", body: { commande: "dg-e5f6g7h8", courriel: "client@example.com" } }, r2));
attendre(h({ method: "POST", body: { commande: "DG-AAAAAAAA", courriel: "client@example.com" } }, r3));
print(JSON.stringify([r.statut, r.corps, r2.statut, r2.corps, r3.statut, APPELS.map(function (a) { return a.url.indexOf("chitchats") >= 0; })]))""")
        self.assertEqual(r[0], 200)
        self.assertEqual(r[1]["commande"], "DG-E5F6G7H8")
        self.assertEqual(r[1]["articles"], [{"nom": "Dragons Deal", "qte": 2}, {"nom": "Miss Cucaracha", "qte": 1}])
        self.assertEqual(r[1]["etape"], "preparation")
        self.assertEqual(r[2], 200)
        self.assertEqual(r[3]["articles"], [{"nom": "RUNNER 100", "qte": 1}])
        self.assertEqual(r[3]["etape"], "preparation")                    # Chit Chats inactif : rien n'est lu chez eux
        self.assertEqual(r[4], 404)
        self.assertNotIn(True, r[5])
        self.assertNotIn("courriel", str(r[1]))                          # ni adresse ni courriel dans la réponse

    def test_suivi_refuse_une_session_popndance(self):
        r = parcours("""var r = faux_res(); attendre(require("./suivi.js")({ method: "GET", query: { s: "cs_test_a1b2c3d4e5f6g7h8" } }, r));
print(JSON.stringify(r.statut))""", boutique="")
        self.assertEqual(r, 404)


class TestNavigateur(unittest.TestCase):
    """Le code du navigateur appelle bien ces adresses dans cet ordre."""
    def test_panier_puis_merci(self):
        p, m = lire("assets/panneau.js"), lire("assets/merci.js")
        self.assertIn('fetch("/api/paiement", { method: "POST"', p)
        self.assertIn('return { id: k, qte: art[k] }', p)
        self.assertIn('fetch("/api/paiement?session_id=" + encodeURIComponent(id))', m)
        self.assertIn('d.statut === "complete" && window.DGPanier', m)          # le panier n'est vidé qu'une fois payé
        # 07/12 : le paiement se termine DANS le panneau (onComplete) : merci et panier vidé sans changer de page
        self.assertIn("onComplete: function () { fini(secret); }", p)
        self.assertIn("demonter(); P.garder({}); etape = 3; rendre();", p)
        self.assertIn('String(secret || "").split("_secret_")[0]', p)


if __name__ == "__main__":
    unittest.main()
