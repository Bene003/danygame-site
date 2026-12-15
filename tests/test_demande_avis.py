"""15/12 (l'utilisateur) : la demande d'avis de Dany Game (courriel + page /avis/). Cinq étoiles, un texte vrai si le colis
n'est pas livré, l'adresse de l'entreprise, le STOP, et le robot reste éteint."""
import json
import unittest

from aide import js, lire
from test_diag_commandes import ENV, REESSAI

ADRESSE = "1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6"


def avis(articles, livre=True):
    return js('print(JSON.stringify(require("./_courriels.js").avis({ prenom: "Alex", site: "https://danygamecollection.com", livre: %s, articles: %s })))'
              % (json.dumps(livre), json.dumps(articles)))


class DemandeAvis(unittest.TestCase):
    def test_courriel(self):
        m = avis([{"id": "peluche-toby", "qte": 1}, {"id": "runner-100", "qte": 1}, {"id": "dragonsdeal", "qte": 1}])
        self.assertEqual(m["sujet"], "Votre avis sur RUNNER 100 et Dragons Deal ?")
        for k in range(1, 6):
            self.assertIn(f"/avis/?jeu=runner-100&utm_source=courriel&utm_campaign=avis&note={k}", m["texte"])
            self.assertIn(f"&amp;note={k}\"", m["html"])
        for t in (m["html"], m["texte"]):
            self.assertIn(ADRESSE, t)
            self.assertIn("STOP", t)
            self.assertNotRegex(t, r"(?i)cadeau|rabais")

    def test_texte_vrai(self):
        j = [{"id": "dragonsdeal", "qte": 1}]
        self.assertIn("est livré", avis(j)["texte"])
        self.assertNotIn("est livré", avis(j, False)["texte"])
        self.assertIn("Si votre colis est arrivé", avis(j, False)["texte"])
        self.assertIsNone(avis([{"id": "peluche-toby", "qte": 1}]))

    def test_page(self):
        h = lire("avis/index.html")
        self.assertIn('content="noindex"', h)
        for x in ("dragonsdeal", "runner-100", "miss-cucaracha", "poulet-bbq"):
            self.assertIn(f'<option value="{x}">', h)
        self.assertEqual(h.count("data-note="), 5)
        self.assertNotIn("/avis/", lire("sitemap.xml"))

    def test_envoi_vers_magivie(self):
        r = json.loads(lire("vercel.json"))["rewrites"]
        self.assertIn({"source": "/api/avis", "destination": "https://magivie-studio.onrender.com/enfant/api/avis"}, r)

    def test_eteint(self):
        self.assertIn("AVIS_ACTIF: false,", lire("api/_config.js"))
        r = robot(allume=False)
        self.assertEqual((r["bilan"], r["appels"]), ({"etat": "éteint"}, 0))


T, J = 1800000000, 86400


def vente(i, jours, panier, courriel, envoi=None, nom="Alex T", boutique="danygame", **pi):
    return {"id": "cs_live_" + i, "livemode": True, "created": T - jours * J, "payment_status": "paid", "metadata": {"boutique": boutique, "panier": panier},
            "customer_details": {"email": courriel, "name": nom},
            "payment_intent": dict({"id": "pi_" + i, "metadata": {"chitchats": envoi} if envoi else {}, "latest_charge": None}, **pi)}


VENTES = [vente("a", 6, "dragonsdeal-1.runner-100-2", "A@x.ca", "E1"), vente("a2", 8, "runner-100-1", "a@x.ca", "E1"),
          vente("b", 20, "dragonsdeal-1", "b@x.ca", "E2"), vente("c", 31, "poulet-bbq-1", "c@x.ca", "E2"),
          vente("pel", 8, "peluche-toby-1.dragonsdeal-1", "pel@x.ca", "E1"), vente("pop", 8, "toby-1", "pop@x.ca", "E1", boutique=""),
          vente("test", 8, "dragonsdeal-1", "t@x.ca", "E1", nom="Daniel Dube"), vente("remb", 8, "dragonsdeal-1", "r@x.ca", "E1", latest_charge={"refunded": True}),
          vente("fait", 8, "dragonsdeal-1", "f@x.ca", metadata={"chitchats": "E1", "avis_demande": "1"}),
          vente("stop", 8, "dragonsdeal-1", "stop@x.ca", "E1"), vente("deja", 8, "dragonsdeal-1", "deja@x.ca", "E1")]
ENVOIS = [{"id": "E1", "status": "delivered"}, {"id": "E2", "status": "in_transit"}, {"id": "E3", "status": "delivered", "order_id": "WC-4180"}, {"id": "E4", "status": "ready", "order_id": "WC-4181"}]
WC = [{"email": "info@novabellax7.com", "tag": '["dg-recu-wc","dg-recu-wc-4180"]'}, {"email": "wc@x.ca", "tag": '["dg-recu-wc","dg-recu-wc-4180"]'}, {"email": "wc2@x.ca", "tag": '["dg-recu-wc","dg-recu-wc-4181"]'}]


def robot(allume=True, panne=False):
    faux = """function (url, o) { o = o || {}; url = String(url); var d = {}, st = 200; N++;
      if (/api\\.stripe/.test(url) && o.method === "POST") MARQUES.push(/payment_intents\\/(\\w+)/.exec(url)[1]);
      else if (/api\\.stripe/.test(url)) d = { data: %s, has_more: false };
      else if (/chitchats/.test(url)) d = %s;
      else if (/smtp\\/email/.test(url)) ENVOIS.push(JSON.parse(o.body));
      else if (/tags=dg-suivi-wc/.test(url)) d = { events: [] };
      else if (/tags=dg-recu-wc/.test(url)) d = { events: %s };
      else if (/tags=avis/.test(url)) { if (%s) st = 400; d = { events: /deja/.test(url) ? [{ event: "requests" }] : [] }; }
      else if (/contacts\\/stop/.test(url)) d = { emailBlacklisted: true };
      else st = 404;
      return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } }, json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } }); }""" % (
        json.dumps(VENTES), json.dumps(ENVOIS), json.dumps(WC), json.dumps(panne))
    cfg = lire("api/_config.js").replace("AVIS_ACTIF: false", "AVIS_ACTIF: true") if allume else lire("api/_config.js")
    return js("""var N = 0, MARQUES = [], ENVOIS = []; var r = attendre(require("./_demande_avis.js").demandesAvis(%d));
print(JSON.stringify({ bilan: r.v, e: r.e || null, appels: N, marques: MARQUES, envois: ENVOIS.map(function (m) { return { a: m.to[0].email, t: m.textContent, s: m.subject, tags: m.tags }; }) }))""" % T,
              dict(ENV, STRIPE_SECRET_KEY="sk_x", BREVO_EXPEDITEUR="info@x.ca"), fetch=faux, remplacer={"_reessai.js": REESSAI, "_config.js": cfg})


class Robot(unittest.TestCase):
    def test_livres_d_abord_une_fois_par_personne(self):
        r = robot()
        self.assertIsNone(r["e"])
        self.assertEqual([e["a"] for e in r["envois"]], ["a@x.ca", "c@x.ca", "wc@x.ca"])
        self.assertEqual(r["bilan"], {"envoyees": 3, "deja": 2, "stop": 1, "pas_livrees": 2, "erreurs": 0})
        self.assertEqual(r["marques"], ["pi_a", "pi_c"])
        self.assertIn("Votre colis est livré", r["envois"][0]["t"])
        self.assertNotIn("est livré", r["envois"][1]["t"])                        # 31 jours, jamais confirmé livré
        self.assertEqual(r["envois"][2]["s"], "Votre avis sur votre jeu ?")
        self.assertNotIn("jeu=", r["envois"][2]["t"])
        self.assertIn("avis", r["envois"][0]["tags"])

    def test_brevo_en_panne_rien_ne_part(self):
        r = robot(panne=True)
        self.assertEqual((r["envois"], r["marques"]), ([], []))


if __name__ == "__main__":
    unittest.main()
