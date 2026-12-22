"""Panier → paiement : prix du catalogue seulement, rupture refusée, quantités bornées, marque boutique=danygame,
et AUCUNE session Stripe tant que la vente n'est pas ouverte."""
import json
import re
import unittest

from aide import js, lire

CLES = {"STRIPE_SECRET_KEY": "sk_x", "STRIPE_PUBLISHABLE_KEY": "pk_x", "STRIPE_TAXES": "1"}


class TestConfig(unittest.TestCase):
    def test_vente_fermee_et_a_confirmer(self):
        c = lire("api/_config.js")
        # 07/12 : réglée dans Vercel (VENTE_OUVERTE=true ou 1) ; sans la variable, la vente est FERMÉE
        self.assertIn("VENTE_OUVERTE: venteOuverte(),", c)
        for env, attendu in (({}, False), ({"VENTE_OUVERTE": "false"}, False), ({"VENTE_OUVERTE": "0"}, False),
                             ({"VENTE_OUVERTE": "true"}, True), ({"VENTE_OUVERTE": " 1 "}, True), ({"VENTE_OUVERTE": "TRUE"}, True)):
            self.assertEqual(js('print(JSON.stringify(require("./_config.js").VENTE_OUVERTE))', env), attendu, env)
        self.assertIn("À AJUSTER", c)                                       # 07/12 : les poids du colis Chit Chats
        self.assertEqual(js('print(JSON.stringify(require("./_config.js")))')["BOUTIQUE"], "danygame")

    def test_catalogue(self):
        cat = js('print(JSON.stringify(require("./_catalogue.js").CATALOGUE))')
        jeux = {k: v for k, v in cat.items() if v.get("type") != "peluche"}
        self.assertEqual(sorted(jeux), ["dragonsdeal", "miss-cucaracha", "poulet-bbq", "runner-100"])
        self.assertTrue(all(v["prix"] == 2495 for v in jeux.values()))   # 22/12 : 24,95 $
        self.assertEqual([k for k, v in cat.items() if not v["stock"]], ["poulet-bbq"])   # 08/12 : seul Poulet BBQ en rupture


class TestLivraison(unittest.TestCase):
    """04/12 : 5,99 $ par commande, gratuite dès 30 $ d'achat (sous-total avant taxes), comme Pop’nDance."""
    def test_seuil(self):
        # 22/12 (l'utilisateur, QG 1806) : danygame passe à 35 $ (popndance reste à 30 $)
        r = js('var L = require("./_livraison.js"); print(JSON.stringify([L.frais(3499), L.frais(3500), L.frais(3995), L.frais(2495), L.LIVRAISON]))')
        self.assertEqual(r[:4], [599, 0, 0, 599])                       # 34,99 $ → 5,99 $ ; 35,00 $ → 0 ; lot de 2 (39,95 $) → 0
        self.assertEqual(r[4]["prix"], 599)
        self.assertEqual(r[4]["gratuit_des"], 3500)
        self.assertNotIn("zone", r[4])                                   # partout au Canada : plus de réglage Québec

    def test_stripe(self):
        un = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"dragonsdeal",qte:1}], "https://x", true)))')
        deux = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"dragonsdeal",qte:1},{id:"runner-100",qte:1}], "https://x", true)))')
        k = "shipping_options[0][shipping_rate_data][fixed_amount][amount]"
        self.assertEqual(un[k], "599")                                   # 24,95 $ → 5,99 $
        self.assertEqual(deux[k], "0")                                   # 2 jeux → gratuite
        self.assertEqual(deux["shipping_options[0][shipping_rate_data][display_name]"], "Livraison gratuite")
        self.assertEqual(un["shipping_options[0][shipping_rate_data][display_name]"], "Livraison standard (gratuite dès 35 $)")
        self.assertEqual(un["shipping_options[0][shipping_rate_data][tax_behavior]"], "exclusive")

    def test_textes_du_site(self):
        from aide import RACINE
        for f in list(RACINE.glob("*/index.html")) + list(RACINE.glob("produit/*/index.html")) + [RACINE / "index.html"]:
            h = f.read_text(encoding="utf-8")
            for vieux in ("Livraison gratuite pour le Québec", "Livraison gratuite au Québec", "livraison est incluse", "Incluse<",
                          "uniquement au Québec", "exclusivement sur la province"):
                self.assertNotIn(vieux, h, f"{f.relative_to(RACINE)} : {vieux}")
        self.assertIn("Livraison partout au Canada · 5,99 $, gratuite dès 35 $ d’achat", lire("produit/dragonsdeal/index.html"))
        self.assertIn("Nous livrons partout au Canada", lire("faq/index.html"))
        self.assertIn("Livraison partout au Canada", lire("index.html"))
        self.assertNotIn("horsQuebec", lire("api/stripe-webhook.js") + lire("api/_recu_boutique.js"))
        self.assertIn("gratuite dès 35 $ d’achat</b> (avant taxes)", lire("faq/index.html"))
        p = lire("assets/panneau.js")
        self.assertIn("var port = total >= LIV.gratuit_des ? 0 : LIV.prix", p)
        self.assertIn('window.DG_LIVRAISON = {"prix": 599, "gratuit_des": 3500', lire("assets/catalogue.js"))


# Un catalogue d'essai avec un jeu en rupture : le mécanisme reste testé même quand tout est en vente.
RUPTURE = lire("api/_catalogue.js").replace('"stock": true,\n    "image": "/img/poulet', '"stock": false,\n    "image": "/img/poulet')


class TestNettoyer(unittest.TestCase):
    def n(self, articles, catalogue=None):
        return js(f'print(JSON.stringify(require("./paiement.js").nettoyer({articles})))',
                  remplacer={"_catalogue.js": catalogue} if catalogue else None)

    def test_rupture_refusee(self):
        self.assertIn('"stock": false', RUPTURE)
        r = self.n('[{"id":"poulet-bbq","qte":1}]', RUPTURE)
        self.assertEqual((r["erreur"], r["id"]), ("rupture", "poulet-bbq"))
        self.assertTrue(r["message"].startswith("Poulet BBQ : rupture de stock"))          # 08/12 : message clair
        self.assertEqual(self.n('[{"id":"runner-100","qte":1}]'), {"articles": [{"id": "runner-100", "qte": 1}]})

    def test_cas(self):
        self.assertEqual(self.n('[{"id":"dragonsdeal","qte":2,"prix":1}]'), {"articles": [{"id": "dragonsdeal", "qte": 2}]})
        self.assertEqual(self.n('[{"id":"runner-100","qte":99}]'), {"articles": [{"id": "runner-100", "qte": 10}]})
        self.assertEqual(self.n('[{"id":"runner-100","qte":0},{"id":"x","qte":1},{"id":"runner-100","qte":1.5}]'), {"erreur": "panier vide"})
        self.assertEqual(self.n('[{"id":"__proto__","qte":1},{"id":"toString","qte":1}]'), {"erreur": "panier vide"})
        self.assertEqual(self.n('[{"id":"miss-cucaracha","qte":1},{"id":"miss-cucaracha","qte":3}]'), {"articles": [{"id": "miss-cucaracha", "qte": 1}]})
        self.assertEqual(self.n('"pas un tableau"'), {"erreur": "panier vide"})


class TestParametres(unittest.TestCase):
    def test_session(self):
        p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"dragonsdeal",qte:2},{id:"runner-100",qte:1}], "https://x.vercel.app", true)))')
        self.assertEqual(p["metadata[boutique]"], "danygame")
        self.assertEqual(p["payment_intent_data[metadata][boutique]"], "danygame")
        self.assertEqual(p["metadata[panier]"], "dragonsdeal-2.runner-100-1")
        # 22/12 : 3 jeux = un lot de 2 (Dragons Deal ×2 : 39,95 $ ne se coupe pas en deux, d'où 19,98 + 19,97) + 1 jeu
        self.assertEqual(p["line_items[0][price_data][unit_amount]"], "1998")
        self.assertEqual(p["line_items[1][price_data][unit_amount]"], "1997")
        self.assertEqual(p["line_items[2][price_data][unit_amount]"], "2495")
        self.assertEqual(p["line_items[0][quantity]"], "1")
        self.assertEqual(p["line_items[0][price_data][currency]"], "cad")
        self.assertEqual(p["automatic_tax[enabled]"], "true")
        self.assertEqual(p["return_url"], "https://x.vercel.app/merci/?session_id={CHECKOUT_SESSION_ID}")
        self.assertEqual(p["shipping_address_collection[allowed_countries][0]"], "CA")
        self.assertEqual(p["shipping_options[0][shipping_rate_data][fixed_amount][amount]"], "0")
        self.assertNotIn("Pop", " ".join(p.values()))

    def test_sans_taxes(self):
        p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"dragonsdeal",qte:1}], "https://x", false)))')
        self.assertNotIn("automatic_tax[enabled]", p)


class TestVenteFermee(unittest.TestCase):
    def appel(self, methode, env, query="{}"):
        return js(f"""var h = require("./paiement.js"), r = faux_res();
var x = attendre(h({{ method: "{methode}", query: {query}, headers: {{ host: "x" }}, body: {{ articles: [{{ id: "dragonsdeal", qte: 1 }}] }} }}, r));
print(JSON.stringify({{ statut: r.statut, corps: r.corps, appels: APPELS, erreur: x.e || null }}))""", env)

    def test_post_503_sans_appel_stripe(self):
        for env in ({}, CLES):
            r = self.appel("POST", env)
            self.assertEqual(r["statut"], 503)
            self.assertEqual(r["corps"], {"erreur": "bientot"})
            self.assertEqual(r["appels"], [])

    def test_get_dit_ferme_sans_cle(self):
        r = self.appel("GET", CLES)
        self.assertEqual({k: v for k, v in r["corps"].items() if k != "etat"},
                         {"ouvert": False, "cle": None, "peluche": {"prix": 1999}})   # 08/12 : 19,99 $ fixe

    def test_etat_sans_secret(self):
        """07/12 : /api/paiement dit ce que la fonction voit dans Vercel, en oui/non, sans jamais une valeur."""
        env = {"STRIPE_SECRET_KEY": "sk_live_SECRET123", "STRIPE_PUBLISHABLE_KEY": "pk_live_PUB", "STRIPE_TAXES": "1",
               "STRIPE_WEBHOOK_SECRET": "whsec_SECRET", "BREVO_API_KEY": "xkeysib-SECRET", "BREVO_EXPEDITEUR": "a@b.c",
               "COURRIEL_BOUTIQUE": "boutique@x.y", "NUMERO_TPS": "1", "NUMERO_TVQ": "2"}
        r = self.appel("GET", env)
        self.assertEqual(r["corps"]["etat"], {"vente_ouverte": False, "cles_stripe": True, "mode_stripe": "reel", "taxes": True,
                                              "webhook_secret": True, "brevo": True, "courriel_boutique": True, "numeros_taxes": True,
                                              "chitchats": False, "chitchats_achat": "automatique", "adresses_boutique": 1})
        texte = json.dumps(r["corps"])
        for secret in ("SECRET", "sk_live", "whsec", "xkeysib", "boutique@x.y", "a@b.c", "pk_live"):
            self.assertNotIn(secret, texte)                             # vente fermée : pas même la clé publique
        r = self.appel("GET", {})
        self.assertEqual(r["corps"]["etat"], {"vente_ouverte": False, "cles_stripe": False, "mode_stripe": None, "taxes": False,
                                              "webhook_secret": False, "brevo": False, "courriel_boutique": False, "numeros_taxes": False,
                                              "chitchats": False, "chitchats_achat": "automatique", "adresses_boutique": 0})

    def test_merci_refuse_un_identifiant_bizarre(self):
        r = self.appel("GET", CLES, '{ session_id: "../../v1/charges" }')
        self.assertEqual(r["statut"], 400)
        self.assertEqual(r["appels"], [])


class TestPanierNavigateur(unittest.TestCase):
    def test_panier_js(self):
        p = lire("assets/panneau.js")
        self.assertIn('fetch("/api/paiement"', p)
        self.assertIn("https://js.stripe.com/v3/", p)
        self.assertIn("initEmbeddedCheckout", p)
        self.assertIn('e.erreur === "bientot"', p)                       # vente fermée : message, pas de paiement


if __name__ == "__main__":
    unittest.main()
