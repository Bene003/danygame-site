"""29/12 (Sam) : une case « Code promo » dans le panier Dany Game. Les codes vivent dans la variable Vercel
DG_CODES_LIVRAISON (séparés par des virgules) ; un code valable = livraison gratuite, quel que soit le montant.
Validation au SERVEUR seulement, usage unique (recherche Stripe des paiements réussis), frein contre les essais.
Les codes ci-dessous sont INVENTÉS pour les tests."""
import json
import unittest

from aide import js, lire
from test_chitchats_dg import SESSION, faux as faux_webhook, REESSAI

OUVERT = {"STRIPE_SECRET_KEY": "sk_x", "STRIPE_PUBLISHABLE_KEY": "pk_x", "STRIPE_TAXES": "1", "VENTE_OUVERTE": "true",
          "DG_CODES_LIVRAISON": " essai-aaaa , ESSAI-BBBB,,"}


def faux(recherche="libre", ouvertes="[]", completes="[]", liste="ok", expire="ok"):
    """Faux Stripe : la recherche des paiements (libre / pris / panne), la liste des sessions ouvertes / payées des
    2 dernières heures (liste = ok / panne), la fermeture d'une session (expire = ok / panne) et la création de session."""
    return r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET", corps: o.body || "" });
  var d = {}, st = 200;
  if (/payment_intents\/search/.test(url)) {
    if ("%s" === "panne") { st = 500; d = { error: { message: "panne" } }; }
    else d = { data: "%s" === "pris" ? [{ id: "pi_vieux" }] : [] };
  } else if (/checkout\/sessions\?/.test(url)) {
    if ("LISTE" === "panne") { st = 500; d = { error: { message: "panne" } }; }
    else d = { data: /status=open/.test(url) ? OUVERTES : COMPLETES, has_more: false };
  } else if (/checkout\/sessions\/cs_[^/]+\/expire$/.test(url)) {
    if ("EXPIRE" === "panne") { st = 400; d = { error: { message: "non" } }; } else d = { status: "expired" };
  } else if (/checkout\/sessions$/.test(url)) d = { client_secret: "cs_test_nouvelle1234_secret_y" };
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""".replace("OUVERTES", ouvertes).replace("COMPLETES", completes).replace("LISTE", liste).replace("EXPIRE", expire) % (recherche, recherche)


def appel(corps, env=OUVERT, recherche="libre", ip="1.2.3.4", n=1, methode="POST", **kw):
    """n appels de suite dans la MÊME fonction (le frein vit en mémoire) ; rend le dernier."""
    return js(f"""var h = require("./paiement.js"), r;
for (var i = 0; i < {n}; i++) {{ r = faux_res();
  var x = attendre(h({{ method: "{methode}", query: {{}}, headers: {{ host: "x", "x-forwarded-for": "{ip}" }}, body: {json.dumps(corps)} }}, r)); }}
print(JSON.stringify({{ statut: r.statut, corps: r.corps, appels: APPELS, erreur: x.e || null }}))""", env, fetch=faux(recherche, **kw),
              remplacer={"_reessai.js": REESSAI})


def session(r):
    """Les paramètres envoyés à Stripe pour créer la session (le dernier POST checkout/sessions)."""
    from urllib.parse import parse_qsl
    a = [x for x in r["appels"] if x["url"].endswith("checkout/sessions")]
    return dict(parse_qsl(a[-1]["corps"])) if a else None


PORT = "shipping_options[0][shipping_rate_data][fixed_amount][amount]"
NOM_PORT = "shipping_options[0][shipping_rate_data][display_name]"


class TestCodes(unittest.TestCase):
    def test_lecture_de_la_variable(self):
        r = js('print(JSON.stringify(require("./paiement.js").codesLivraison()))', OUVERT)
        self.assertEqual(r, ["ESSAI-AAAA", "ESSAI-BBBB"])
        self.assertEqual(js('print(JSON.stringify(require("./paiement.js").codesLivraison()))', {}), [])

    def test_get_dit_si_la_case_existe_sans_jamais_donner_les_codes(self):
        r = appel(None, methode="GET")
        self.assertTrue(r["corps"]["code_promo"])
        self.assertNotIn("ESSAI", json.dumps(r["corps"]).upper())
        sans = dict(OUVERT); del sans["DG_CODES_LIVRAISON"]
        self.assertNotIn("code_promo", appel(None, sans, methode="GET")["corps"])   # sans variable : pas de case

    def test_verifier_un_bon_code(self):
        r = appel({"action": "code", "code": "  essai-aaaa "})
        self.assertEqual(r["corps"], {"ok": True, "message": "Code appliqué : livraison gratuite"})
        a = [x for x in r["appels"] if "payment_intents/search" in x["url"]]
        self.assertEqual(len(a), 1)
        from urllib.parse import parse_qs, urlsplit
        self.assertEqual(parse_qs(urlsplit(a[0]["url"]).query)["query"], ["metadata['code']:'ESSAI-AAAA' AND status:'succeeded'"])
        self.assertFalse([x for x in r["appels"] if x["url"].endswith("checkout/sessions")])   # aucune session créée

    def test_code_inconnu_deja_pris_ou_stripe_muet(self):
        for corps, recherche in (({"action": "code", "code": "FAUX-CODE"}, "libre"), ({"action": "code", "code": "ESSAI-AAAA"}, "pris"),
                                 ({"action": "code", "code": "ESSAI-AAAA"}, "panne"), ({"action": "code", "code": "x'or'1"}, "libre"),
                                 ({"action": "code", "code": ""}, "libre"), ({"action": "code", "code": 12}, "libre")):
            r = appel(corps, recherche=recherche)
            self.assertEqual(r["statut"], 200, corps)
            self.assertEqual(r["corps"], {"ok": False, "message": "Code non valide"}, (corps, recherche))
        # un code inconnu n'interroge même pas Stripe
        self.assertFalse([x for x in appel({"action": "code", "code": "FAUX-CODE"})["appels"] if "search" in x["url"]])

    def test_sans_variable_aucun_code(self):
        sans = dict(OUVERT); del sans["DG_CODES_LIVRAISON"]
        self.assertEqual(appel({"action": "code", "code": "ESSAI-AAAA"}, sans)["corps"], {"ok": False, "message": "Code non valide"})

    def test_vente_fermee(self):
        ferme = dict(OUVERT); del ferme["VENTE_OUVERTE"]
        r = appel({"action": "code", "code": "ESSAI-AAAA"}, ferme)
        self.assertEqual((r["statut"], r["appels"]), (503, []))

    def test_frein_5_essais_rates(self):
        r = appel({"action": "code", "code": "FAUX-CODE"}, n=5)
        self.assertEqual(r["corps"]["message"], "Code non valide")
        # 6e essai (même le bon code) : refusé sans rien demander à Stripe
        r = js(f"""var h = require("./paiement.js"), r, x;
function un(code, ip) {{ r = faux_res(); x = attendre(h({{ method: "POST", query: {{}}, headers: {{ host: "x", "x-forwarded-for": ip }}, body: {{ action: "code", code: code }} }}, r)); return r.corps; }}
for (var i = 0; i < 5; i++) un("FAUX-" + i, "9.9.9.9");
var bloque = un("ESSAI-AAAA", "9.9.9.9"), n = APPELS.length, autre = un("ESSAI-AAAA", "8.8.8.8");
print(JSON.stringify({{ bloque: bloque, recherches_bloque: n, autre: autre }}))""", OUVERT, fetch=faux(), remplacer={"_reessai.js": REESSAI})
        self.assertFalse(r["bloque"]["ok"])
        self.assertEqual(r["recherches_bloque"], 0)
        self.assertEqual(r["autre"], {"ok": True, "message": "Code appliqué : livraison gratuite"})   # une autre IP passe

    def test_comparaison_sans_raccourci(self):
        p = lire("api/paiement.js")
        self.assertIn("pareil(", p)                       # comparaison à temps constant (empreintes, sans sortie hâtive)
        self.assertNotIn("codesLivraison().includes(", p)
        self.assertNotIn("indexOf(code", p)


class TestSession(unittest.TestCase):
    ARTICLES = [{"id": "dragonsdeal", "qte": 1}]          # 24,95 $ : 5,99 $ de port sans code

    def test_sans_code_comme_avant(self):
        r = appel({"articles": self.ARTICLES})
        p = session(r)
        self.assertEqual(p[PORT], "599")
        self.assertEqual(p[NOM_PORT], "Livraison standard (gratuite dès 35 $)")
        self.assertNotIn("metadata[code]", p)
        self.assertNotIn("payment_intent_data[metadata][code]", p)
        self.assertFalse([x for x in r["appels"] if "search" in x["url"]])
        self.assertEqual(r["corps"], {"clientSecret": "cs_test_nouvelle1234_secret_y", "cle": "pk_x"})

    def test_avec_bon_code_port_gratuit(self):
        r = appel({"articles": self.ARTICLES, "code": "essai-bbbb"})
        p = session(r)
        self.assertEqual(p[PORT], "0")
        self.assertEqual(p[NOM_PORT], "Livraison gratuite (code promo)")
        self.assertEqual(p["metadata[code]"], "ESSAI-BBBB")
        self.assertEqual(p["payment_intent_data[metadata][code]"], "ESSAI-BBBB")
        self.assertEqual(p["line_items[0][price_data][unit_amount]"], "2495")          # le prix des jeux ne change pas
        self.assertEqual(r["corps"]["code"], True)
        # la vérification « déjà utilisé » se fait AVANT la création de la session
        urls = [x["url"] for x in r["appels"]]
        self.assertLess(next(i for i, u in enumerate(urls) if "search" in u), next(i for i, u in enumerate(urls) if u.endswith("checkout/sessions")))

    def test_code_refuse_paiement_au_prix_normal(self):
        for code, recherche in (("FAUX-CODE", "libre"), ("ESSAI-AAAA", "pris"), ("ESSAI-AAAA", "panne")):
            r = appel({"articles": self.ARTICLES, "code": code}, recherche=recherche)
            p = session(r)
            self.assertEqual(p[PORT], "599", (code, recherche))
            self.assertNotIn("metadata[code]", p)
            self.assertEqual(r["corps"]["code"], False)
            self.assertEqual(r["corps"]["clientSecret"], "cs_test_nouvelle1234_secret_y")

    def test_revérifié_a_la_creation_casse_et_espaces(self):
        """Le code est revérifié au moment de créer la session, même sans passer par « Appliquer » ; « Essai-Aaaa »
        entouré d'espaces = ESSAI-AAAA ; et s'il a été pris entre-temps, la session part au prix normal."""
        r = appel({"articles": self.ARTICLES, "code": "   Essai-Aaaa \t"})
        self.assertEqual(session(r)["metadata[code]"], "ESSAI-AAAA")
        urls = [x["url"] for x in r["appels"]]
        self.assertEqual(sum("payment_intents/search" in u for u in urls), 1)       # vérifié DANS cette requête
        self.assertEqual(sum("checkout/sessions?" in u for u in urls), 2)            # sessions ouvertes + payées
        r = appel({"articles": self.ARTICLES, "code": "essai-aaaa"}, recherche="pris")
        self.assertEqual((session(r)[PORT], r["corps"]["code"]), ("599", False))

    def test_session_ouverte_avec_le_meme_code(self):
        """Deux paiements en même temps : une session OUVERTE (moins de 2 h) qui porte déjà le code le bloque."""
        autre = '[{ id: "cs_test_autre12345678", metadata: { boutique: "danygame", code: "ESSAI-AAAA" } }, { id: "cs_test_rien1234567", metadata: {} }]'
        r = appel({"action": "code", "code": "ESSAI-AAAA"}, ouvertes=autre)
        self.assertEqual(r["corps"], {"ok": False, "message": "Code non valide"})
        r = appel({"articles": self.ARTICLES, "code": "ESSAI-AAAA"}, ouvertes=autre)
        self.assertEqual((session(r)[PORT], r["corps"]["code"]), ("599", False))
        liste = [x["url"] for x in r["appels"] if "checkout/sessions?" in x["url"]]
        self.assertTrue(any("status=open" in u and "created%5Bgte%5D=" in u for u in liste), liste)
        # une session ouverte avec un AUTRE code ne gêne pas
        r = appel({"action": "code", "code": "ESSAI-AAAA"}, ouvertes=autre.replace('code: "ESSAI-AAAA"', 'code: "ESSAI-BBBB"'))
        self.assertTrue(r["corps"]["ok"])
        # une session déjà PAYÉE (la recherche Stripe peut avoir une minute de retard) bloque aussi
        r = appel({"action": "code", "code": "ESSAI-AAAA"}, completes=autre)
        self.assertFalse(r["corps"]["ok"])
        # la liste ne répond pas : refusé (prix normal), le paiement continue
        r = appel({"articles": self.ARTICLES, "code": "ESSAI-AAAA"}, liste="panne")
        self.assertEqual((session(r)[PORT], r["corps"]["code"]), ("599", False))

    def test_retour_au_panier_puis_repayer(self):
        """← Panier puis repayer : SA session d'avant (remplace) est fermée par le serveur, et le code reste bon.
        Une autre session ouverte avec le code bloque toujours ; si la fermeture échoue, code refusé."""
        mienne = '[{ id: "cs_test_mienne12345678", metadata: { boutique: "danygame", code: "ESSAI-AAAA" } }]'
        r = appel({"articles": self.ARTICLES, "code": "ESSAI-AAAA", "remplace": "cs_test_mienne12345678"}, ouvertes=mienne)
        self.assertEqual((session(r)[PORT], r["corps"]["code"]), ("0", True))
        exp = [x for x in r["appels"] if x["url"].endswith("/expire")]
        self.assertEqual([(x["url"].split("/v1/")[1], x["methode"]) for x in exp], [("checkout/sessions/cs_test_mienne12345678/expire", "POST")])
        r = appel({"articles": self.ARTICLES, "code": "ESSAI-AAAA", "remplace": "cs_test_mienne12345678"}, ouvertes=mienne, expire="panne")
        self.assertEqual((session(r)[PORT], r["corps"]["code"]), ("599", False))
        r = appel({"articles": self.ARTICLES, "code": "ESSAI-AAAA", "remplace": "cs_test_pasmoi12345678"}, ouvertes=mienne)
        self.assertEqual(r["corps"]["code"], False)
        self.assertFalse([x for x in r["appels"] if x["url"].endswith("/expire")])     # jamais fermer celle d'un autre
        r = appel({"articles": self.ARTICLES, "code": "ESSAI-AAAA", "remplace": "pas-un-id"}, ouvertes=mienne)
        self.assertEqual(r["corps"]["code"], False)

    def test_parametres_avec_code(self):
        p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"dragonsdeal",qte:1}], "https://x", true, false, null, null, "ESSAI-AAAA")))')
        self.assertEqual((p[PORT], p[NOM_PORT], p["metadata[code]"]), ("0", "Livraison gratuite (code promo)", "ESSAI-AAAA"))
        self.assertEqual(p["shipping_options[0][shipping_rate_data][tax_behavior]"], "exclusive")


class TestRecuEtTicket(unittest.TestCase):
    SESS = SESSION.replace('metadata: { boutique: "danygame" } }', 'metadata: { boutique: "danygame", code: "ESSAI-AAAA" } }')

    def test_commande_porte_le_code(self):
        self.assertIn('code: "ESSAI-AAAA"', self.SESS)
        c = js(f'var MARQUES = {{}}; print(JSON.stringify(require("./stripe-webhook.js").commande({self.SESS})))')
        self.assertEqual(c["code_promo"], "ESSAI-AAAA")
        c = js(f'var MARQUES = {{}}; print(JSON.stringify(require("./stripe-webhook.js").commande({SESSION})))')
        self.assertNotIn("code_promo", c)                                         # sans code : rien de nouveau

    def test_recu_client(self):
        base = {"numero": "DG-1", "date": 1796400000, "articles": [{"id": "dragonsdeal", "nom": "Dragons Deal", "qte": 1, "total": 2495}],
                "sous_total": 2495, "livraison": 0, "taxes": [], "total": 2495}
        def recu(c):
            return js(f'print(JSON.stringify(require("./_recu.js").construire({{ commande: {json.dumps(c)}, site: "https://x", entreprise: {{ nom: "R", adresse: "T" }} }})))')
        avec = recu(dict(base, code_promo="ESSAI-AAAA"))
        self.assertIn("Livraison : gratuite (code promo)", avec["texte"])
        self.assertIn("Gratuite (code promo)", avec["html"])
        sans = recu(base)
        self.assertIn("Livraison : gratuite\n", sans["texte"])
        self.assertNotIn("code promo", sans["texte"] + sans["html"])

    def test_recu_popndance_peluches_seules(self):
        c = {"numero": "NB-1", "date": 1796400000, "articles": [{"id": "peluche-toby", "nom": "Toby", "qte": 1, "total": 1999}],
             "sous_total": 1999, "livraison": 0, "taxes": [], "total": 1999}
        def recu(x):
            return js(f'print(JSON.stringify(require("./_recu_popndance.js").construire({{ commande: {json.dumps(x)}, lang: "fr", site: "https://x", entreprise: {{ nom: "R", adresse: "T" }}, lienSuivi: "https://x/s" }})))')
        avec = recu(dict(c, code_promo="ESSAI-AAAA"))
        self.assertIn("Livraison : Gratuite (code promo)", avec["texte"])
        self.assertIn("Gratuite (code promo)", avec["html"])
        self.assertNotIn("code promo", recu(c)["texte"])

    def test_ticket_boutique_affiche_le_code(self):
        env = {"STRIPE_SECRET_KEY": "sk_x", "BREVO_API_KEY": "xkeysib-x", "BREVO_EXPEDITEUR": "info@novabellax7.com"}
        r = js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", env, fetch=faux_webhook(session=self.SESS),
               remplacer={"_reessai.js": REESSAI})
        brevo = [json.loads(a["corps"]) for a in r["appels"] if "api.brevo.com/v3/smtp" in a["url"]]
        ticket = [m for m in brevo if "dg-ticket" in m["tags"]][0]
        recu = [m for m in brevo if "dg-recu" in m["tags"]][0]
        self.assertIn("Livraison gratuite (code promo ESSAI-AAAA)", ticket["textContent"])
        self.assertIn("Livraison gratuite (code promo ESSAI-AAAA)", ticket["htmlContent"])
        self.assertIn("Livraison : gratuite (code promo)", recu["textContent"])
        self.assertNotIn("ESSAI-AAAA", recu["textContent"] + recu["htmlContent"])   # le client ne voit pas le code

    def test_ticket_partage_inchange(self):
        self.assertNotIn("code", lire("api/_ticket.js").lower().replace("encodeuricomponent", ""))   # _ticket.js reste identique


class TestPanneau(unittest.TestCase):
    def setUp(self):
        self.p = lire("assets/panneau.js")

    def test_case_et_bouton(self):
        for t in ('placeholder="Code promo"', ">Appliquer</button>", "pn-code-go", 'action: "code"', "infosCode",
                  "if (codeOk) port = 0;", "code: codeOk || undefined"):
            self.assertIn(t, self.p, t)
        # la case est juste au-dessus du bouton « Continuer vers le paiement »
        self.assertIn('codeCase() +\n      \'<button type="button" class="pn-go"\'', self.p)
        self.assertNotIn("DG_CODES_LIVRAISON", self.p)                  # le navigateur n'a jamais la liste
        r = js("var ok = true; try { new Function(%s); } catch (e) { ok = String(e); } print(JSON.stringify(ok))" % json.dumps(self.p))
        self.assertTrue(r is True, r)                                    # le fichier se lit (pas d'erreur de syntaxe)


if __name__ == "__main__":
    unittest.main()
