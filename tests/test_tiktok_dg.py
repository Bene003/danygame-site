"""29/12 (Sam) : TikTok sur Dany Game, comme Pop’nDance, PRÉPARÉ et ÉTEINT tant que TIKTOK_PIXEL_ID est vide.
- L'identifiant vient de la variable Vercel TIKTOK_PIXEL_ID, donné au navigateur par GET /api/paiement (jamais codé en dur).
- Navigateur (assets/pixel.js) : TikTok seulement après « Accepter » d'un bandeau qui nomme Meta ET TikTok ; un ancien
  accord donné pour Meta seul ne vaut pas pour TikTok (le bandeau revient) ; mêmes garde-fous et mêmes moments que Meta.
- Serveur (api/_pub.js) : l'achat à TikTok Events API v1.3, même event_id ; une erreur TikTok ne casse rien.
Les identifiants des essais sont inventés (« CTEST123 », « jeton-faux »)."""
import json
import unittest

from aide import js, lire
import test_chitchats_dg as CC

PIXEL = lire("assets/pixel.js")
LOTS = lire("assets/lots-jeux.js")
CAT = 'require("./_catalogue.js").CATALOGUE'
SANS_TT = "Témoins Meta pour mesurer nos publicités (données traitées hors Québec), seulement si vous acceptez."
AVEC_TT = "Témoins Meta et TikTok pour mesurer nos publicités (données traitées hors Québec), seulement si vous acceptez."

# Un faux navigateur minimal pour faire tourner assets/pixel.js dans JavaScriptCore : stockage, adresse, document,
# minuteries immédiates, et un faux fetch de /api/paiement?pub=1 qui répond { tiktok: … }.
NAVIGATEUR = r"""
var window = this, ST = %(stock)s, SS = {}, J = { scripts: [], bandeau: null, recharge: 0, demandes: [] }, ECOUTE = {};
function magasin(o) { return { getItem: function (k) { return k in o ? o[k] : null; }, setItem: function (k, v) { o[k] = String(v); },
  removeItem: function (k) { delete o[k]; } }; }
var localStorage = magasin(ST), sessionStorage = magasin(SS);
var location = { hostname: %(hote)s, search: %(recherche)s, pathname: %(chemin)s, reload: function () { J.recharge++; } };
function element(tag) { return { tagName: tag, dataset: {}, setAttribute: function () {}, addEventListener: function (t, f) { this["sur" + t] = f; },
  remove: function () { if (J.bandeau === this) J.bandeau = null; } }; }
var document = { readyState: "complete", head: { appendChild: function (s) { J.scripts.push(s.src); } },
  body: { appendChild: function (b) { J.bandeau = b; } }, querySelector: function (s) { return s === ".temoins" ? J.bandeau : null; },
  createElement: element, addEventListener: function (t, f) { ECOUTE[t] = f; } };
var addEventListener = function (t, f) { ECOUTE["fenetre-" + t] = f; };
var setTimeout = function (f, ms) { if (!(ms >= 1000)) f(); };      // le délai de secours (4 s) ne passe jamais ici
fetch = function (u) { J.demandes.push(String(u)); return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ tiktok: %(tiktok)s }); } }); };
window.DG_CATALOGUE = require("./_catalogue.js").CATALOGUE;
"""

FIN = r"""
drainMicrotasks();
%(actions)s
drainMicrotasks();
function liste(a) { return Array.prototype.slice.call(a); }
var fb = window.fbq ? window.fbq.queue.map(liste) : [];
var tt = window.ttq ? liste(window.ttq).filter(Array.isArray) : [];
print(JSON.stringify({ objet: window.TiktokAnalyticsObject || null, scripts: J.scripts, bandeau: J.bandeau ? J.bandeau.innerHTML : null, fb: fb, tt: tt, stock: ST,
  recharge: J.recharge, demandes: J.demandes }));
"""


def cliquer(choix):
    return 'J.bandeau.surclick({ target: { closest: function () { return { dataset: { t: "%s" } }; } } });' % choix


def page(stock=None, tiktok="CTEST123", hote="www.danygamecollection.com", chemin="/produit/runner-100/", recherche="", actions=""):
    nav = NAVIGATEUR % {"stock": json.dumps(stock or {}), "hote": json.dumps(hote), "recherche": json.dumps(recherche),
                        "chemin": json.dumps(chemin), "tiktok": json.dumps(tiktok)}
    return js(nav + LOTS + "\n" + PIXEL + FIN % {"actions": actions})


def tiktok_charge(r):
    return [s for s in r["scripts"] if "analytics.tiktok.com" in s]


def meta_charge(r):
    return [s for s in r["scripts"] if "connect.facebook.net" in s]


ACCORD_TT = {"dg-temoins": "oui", "dg-temoins-tiktok": "oui"}


class Navigateur(unittest.TestCase):
    def test_sans_tiktok_rien_ne_change(self):
        r = page(tiktok=None)
        self.assertIn(SANS_TT, r["bandeau"])
        self.assertNotIn("TikTok", r["bandeau"])
        self.assertEqual(r["scripts"], [])                                  # rien avant « Accepter »
        r = page(tiktok=None, actions=cliquer("oui"))
        self.assertEqual(len(meta_charge(r)), 1)
        self.assertEqual(tiktok_charge(r), [])
        self.assertEqual(r["tt"], [])
        r = page(stock={"dg-temoins": "oui"}, tiktok=None)                 # l'accord d'avant suffit, sans TikTok
        self.assertIsNone(r["bandeau"])
        self.assertEqual(len(meta_charge(r)), 1)

    def test_bandeau_nomme_meta_et_tiktok(self):
        r = page()
        self.assertIn(AVEC_TT, r["bandeau"])
        self.assertIn('href="/politique-de-confidentialite/"', r["bandeau"])
        self.assertEqual(r["scripts"], [])
        self.assertEqual(r["tt"], [])

    def test_accepter_charge_les_deux(self):
        r = page(actions=cliquer("oui"))
        self.assertEqual(len(meta_charge(r)), 1)
        self.assertEqual(tiktok_charge(r), ["https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=CTEST123&lib=ttq"])
        self.assertEqual(r["stock"], ACCORD_TT)
        self.assertIn(["page"], r["tt"])
        vue = [c for c in r["tt"] if c[0] == "track"]
        self.assertEqual(vue[0][1], "ViewContent")
        self.assertEqual((vue[0][2]["value"], vue[0][2]["currency"], vue[0][2]["content_id"]), (24.95, "CAD", "runner-100"))

    def test_chargeur_nomme_ttq(self):
        # 29/12 en ligne : sans window.TiktokAnalyticsObject, events.js plante (« setting '_env' ») et rien ne part.
        self.assertEqual(page(actions=cliquer("oui"))["objet"], "ttq")
        self.assertIsNone(page()["objet"])          # rien avant « Accepter »

    def test_refuser_rien_ne_se_charge(self):
        r = page(actions=cliquer("non"))
        self.assertEqual(r["scripts"], [])
        self.assertEqual(r["tt"], [])
        self.assertEqual(r["stock"], {"dg-temoins": "non"})
        r = page(stock={"dg-temoins": "non"})                               # un refus reste un refus
        self.assertIsNone(r["bandeau"])
        self.assertEqual(r["scripts"], [])

    def test_ancien_accord_meta_seul_redemande(self):
        r = page(stock={"dg-temoins": "oui"})
        self.assertIn(AVEC_TT, r["bandeau"])                               # le bandeau revient, avec TikTok
        self.assertEqual(tiktok_charge(r), [])                              # TikTok attend le nouvel accord
        self.assertEqual(r["tt"], [])
        r = page(stock={"dg-temoins": "oui"}, actions=cliquer("oui"))
        self.assertEqual(len(tiktok_charge(r)), 1)
        self.assertEqual(len(meta_charge(r)), 1)                            # Meta n'est pas chargé deux fois
        self.assertEqual([c[1] for c in r["tt"] if c[0] == "track"], ["ViewContent"])
        r = page(stock={"dg-temoins": "oui"}, actions=cliquer("non"))
        self.assertEqual(r["stock"], {"dg-temoins": "non"})
        self.assertEqual(r["recharge"], 1)                                  # la page repart sans aucun pixel

    def test_accord_avec_tiktok_garde(self):
        r = page(stock=ACCORD_TT)
        self.assertIsNone(r["bandeau"])
        self.assertEqual(len(tiktok_charge(r)), 1)
        self.assertEqual(len(meta_charge(r)), 1)

    def test_garde_fous(self):
        for k in ({"recherche": "?session_id=cs_live_x"}, {"recherche": "?test=1"}, {"hote": "danygame-site.vercel.app"},
                  {"hote": "localhost"}):
            r = page(stock=ACCORD_TT, **k)
            self.assertEqual(r["scripts"], [], k)
            self.assertEqual(r["tt"], [], k)
        self.assertEqual(page(stock=ACCORD_TT, hote="danygame-site.vercel.app")["demandes"], [])   # aperçu : pas même la question

    def test_identifiant_venu_du_serveur(self):
        r = page(stock=ACCORD_TT)
        self.assertEqual(r["demandes"], ["/api/paiement?pub=1"])
        self.assertNotIn("CTEST123", PIXEL)
        for faux in ("<script>", "C" * 80, 12345):                            # un identifiant douteux = TikTok éteint
            r = page(stock=ACCORD_TT, tiktok=faux)
            self.assertEqual(tiktok_charge(r), [], faux)

    def test_evenements_et_event_id(self):
        actions = ('window.dgSuivi("panier", { id: "runner-100", nb: 2 }); window.dgSuivi("panier", { id: "runner-100", nb: 4 });'
                   'window.dgSuivi("paiement", { nb: 4, montant: 74.95 }); window.dgSuivi("achat", { nb: 4, montant: 74.95, cmd: "abc123" });')
        r = page(stock=ACCORD_TT, actions=actions)
        t = [c for c in r["tt"] if c[0] == "track"]
        self.assertEqual([c[1] for c in t], ["ViewContent", "AddToCart", "AddToCart", "InitiateCheckout", "CompletePayment"])
        self.assertEqual([c[2]["value"] for c in t[1:]], [39.95, 74.95, 74.95, 74.95])        # prix des lots
        self.assertTrue(all(c[2]["currency"] == "CAD" for c in t))
        self.assertEqual(t[4][3], {"event_id": "achat-abc123"})
        m = [c for c in r["fb"] if c[0] == "track" and c[1] == "Purchase"]
        self.assertEqual(m[0][3], {"eventID": "achat-abc123"})                                  # le même que Meta
        texte = json.dumps(r["tt"])
        self.assertNotIn("identify", texte)                                                     # aucune donnée personnelle
        self.assertNotIn("ttq.identify", PIXEL)

    def test_fonction_pure(self):
        r = js(LOTS + "\n" + PIXEL + "\nprint(JSON.stringify([DGPixel.pourTiktok('panier', {id: 'runner-100', nb: 2}, %s, DGLotsJeux),"
               " DGPixel.pourTiktok('vue', {}), DGPixel.texte(true), DGPixel.texte(false)]))" % CAT)
        self.assertEqual(r[0][0], "AddToCart")
        self.assertEqual(r[0][1]["contents"], [{"content_id": "runner-100", "quantity": 2}])
        self.assertIsNone(r[1])
        self.assertIn(AVEC_TT, r[2])
        self.assertIn(SANS_TT, r[3])


def paiement(query, env):
    return js("""var h = require("./paiement.js"), r = faux_res();
var x = attendre(h({ method: "GET", query: %s, headers: { host: "x" } }, r));
print(JSON.stringify({ statut: r.statut, corps: r.corps, entetes: r.entetes, appels: APPELS, erreur: x.e || null }))""" % json.dumps(query), env)


class RoutePaiement(unittest.TestCase):
    def test_champ_tiktok(self):
        self.assertEqual(paiement({}, {"TIKTOK_PIXEL_ID": "CTEST123"})["corps"]["tiktok"], "CTEST123")
        for env in ({}, {"TIKTOK_PIXEL_ID": " "}, {"TIKTOK_PIXEL_ID": "<b>x</b>"}):     # éteint : la réponse d'avant, sans le champ
            self.assertNotIn("tiktok", paiement({}, env)["corps"], env)

    def test_question_courte_sans_appel(self):
        r = paiement({"pub": "1"}, {"TIKTOK_PIXEL_ID": "CTEST123", "STRIPE_SECRET_KEY": "sk_x", "STRIPE_PUBLISHABLE_KEY": "pk_x"})
        self.assertEqual(r["corps"], {"tiktok": "CTEST123"})                # rien d'autre (ni clé Stripe, ni état)
        self.assertEqual(r["appels"], [])
        self.assertEqual(paiement({"pub": "1"}, {})["corps"], {"tiktok": None})

    def test_accord_tiktok_joint_a_la_commande(self):
        p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"runner-100",qte:1}], "https://x", true, false, '
               '{temoins: "oui", tiktok: "oui"}, {headers: {}})))')
        self.assertEqual((p["metadata[pub]"], p["metadata[pub_tt]"]), ("oui", "oui"))
        for pub in ({"temoins": "non", "tiktok": "oui"}, {"tiktok": "oui"}, {"temoins": "oui"}):
            p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"runner-100",qte:1}], "https://x", true, false, %s, {headers: {}})))'
                   % json.dumps(pub))
            self.assertNotIn("metadata[pub_tt]", p, pub)
        self.assertIn('if (lireL("dg-temoins-tiktok") === "oui") o.tiktok = "oui";', lire("assets/suivi.js"))


SESSION = {"id": "cs_live_abcdefghijklmnop123456", "created": 1766400000, "amount_subtotal": 3995, "currency": "cad",
           "metadata": {"boutique": "danygame", "pub": "oui", "pub_tt": "oui", "ip": "1.2.3.4", "ua": "Navigateur"},
           "customer_details": {"email": "Client@Exemple.ca", "phone": "+1 514 555 0000", "name": "Prenom Nom", "address": {"country": "CA"}},
           "line_items": {"data": [{"quantity": 1, "price": {"unit_amount": 1998, "product": {"metadata": {"id": "runner-100"}}}},
                                   {"quantity": 1, "price": {"unit_amount": 1997, "product": {"metadata": {"id": "dragonsdeal"}}}}]}}
ENV_TT = {"TIKTOK_PIXEL_ID": "CTEST123", "TIKTOK_EVENTS_TOKEN": "jeton-faux"}


def envoi_tt(session, env, reponse='{"code":0,"message":"OK"}', panne=False):
    faux = """function (u, o) { ENVOIS.push({ u: u, entetes: o.headers, corps: JSON.parse(o.body) });
  if (%s) return Promise.reject(new Error("réseau"));
  return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(%s); } }); }""" % (
        "true" if panne else "false", json.dumps(reponse))
    return js("var ENVOIS = [];\nrequire('./_pub.js').envoyerTiktok(%s, 'danygame').then(function (r) { print(JSON.stringify({ r: r, envois: ENVOIS })); });"
              % json.dumps(session), env=env, fetch=faux)


class Serveur(unittest.TestCase):
    def test_eteint_sans_variables(self):
        for env in ({}, {"TIKTOK_PIXEL_ID": "CTEST123"}, {"TIKTOK_EVENTS_TOKEN": "jeton-faux"}):
            d = envoi_tt(SESSION, env)
            self.assertEqual((d["r"], d["envois"]), ("tiktok: non branché", []), env)

    def test_achat_envoye(self):
        d = envoi_tt(SESSION, dict(ENV_TT, TIKTOK_TEST_CODE="TEST999"))
        self.assertEqual(d["r"], "tiktok: ok")
        e = d["envois"][0]
        self.assertEqual(e["u"], "https://business-api.tiktok.com/open_api/v1.3/event/track/")
        self.assertEqual(e["entetes"]["Access-Token"], "jeton-faux")
        c = e["corps"]
        self.assertEqual((c["event_source"], c["event_source_id"], c["test_event_code"]), ("web", "CTEST123", "TEST999"))
        x = c["data"][0]
        self.assertEqual((x["event"], x["event_id"]), ("CompletePayment", "achat-" + SESSION["id"][-12:]))   # comme le navigateur
        self.assertEqual((x["properties"]["value"], x["properties"]["currency"]), (39.95, "CAD"))
        self.assertEqual([a["content_id"] for a in x["properties"]["contents"]], ["runner-100", "dragonsdeal"])
        texte = json.dumps(x["user"])
        self.assertNotIn("Exemple", texte)                                   # haché, jamais en clair
        self.assertNotIn("514", texte)
        self.assertNotIn("1188225317049441", json.dumps(d))
        self.assertNotIn("test_event_code", envoi_tt(SESSION, ENV_TT)["envois"][0]["corps"])

    def test_sans_accord_tiktok_ou_autre_boutique(self):
        for meta in ({"boutique": "danygame"}, {"boutique": "danygame", "pub": "oui"}, {"boutique": "danygame", "pub_tt": "oui"}):
            d = envoi_tt(dict(SESSION, metadata=meta), ENV_TT)
            self.assertEqual((d["r"], d["envois"]), ("tiktok: témoins refusés", []), meta)
        d = envoi_tt(dict(SESSION, metadata={"boutique": "popndance", "pub": "oui", "pub_tt": "oui"}), ENV_TT)
        self.assertEqual(d["r"], "tiktok: autre boutique")

    def test_erreur_ne_leve_jamais(self):
        self.assertTrue(envoi_tt(SESSION, ENV_TT, reponse='{"code":40001,"message":"jeton invalide"}')["r"].startswith("tiktok: "))
        self.assertNotEqual(envoi_tt(SESSION, ENV_TT, reponse='{"code":40001,"message":"x"}')["r"], "tiktok: ok")
        self.assertNotEqual(envoi_tt(SESSION, ENV_TT, panne=True)["r"], "tiktok: ok")
        self.assertTrue(envoi_tt(SESSION, ENV_TT, panne=True)["r"].startswith("tiktok: "))


AVEC_ACCORD = CC.SESSION.replace('metadata: { boutique: "danygame" } }',
                                 'metadata: { boutique: "danygame", pub: "oui", pub_tt: "oui", ip: "1.2.3.4", ua: "Nav" } }')
assert AVEC_ACCORD != CC.SESSION


def vente(env, panne=False):
    f = CC.faux(session=AVEC_ACCORD)
    f = """(function () { var f = %s; return function (u, o) { if (/business-api\\.tiktok\\.com/.test(String(u))) {
  if (%s) return Promise.reject(new Error("réseau"));
  APPELS.push({ url: String(u), methode: "POST", corps: o.body });
  return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve('{"code":0}'); } }); }
  return f(u, o); }; })()""" % (f, "true" if panne else "false")
    return js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", env, fetch=f, remplacer={"_reessai.js": CC.REESSAI})


class Webhook(unittest.TestCase):
    def test_une_panne_tiktok_ne_casse_rien(self):
        r = vente(dict(CC.ENV, META_CAPI_TOKEN="jeton-faux", **ENV_TT), panne=True)
        self.assertIsNone(r["e"])
        et = r["r"]["etapes"]
        self.assertTrue(any("reçu client envoyé" in e for e in et), et)
        self.assertIn("meta: ok", et)                                       # Meta part quand même
        self.assertTrue(any(e.startswith("tiktok: ") and e != "tiktok: ok" for e in et), et)
        self.assertFalse(any("pub_tiktok" in a["corps"] for a in r["appels"]))   # pas de marque : réessayé au prochain envoi

    def test_envoye_une_fois(self):
        r = vente(dict(CC.ENV, **ENV_TT))
        self.assertIn("tiktok: ok", r["r"]["etapes"])
        self.assertTrue(any("payment_intents/pi_1" in a["url"] and "pub_tiktok" in a["corps"] for a in r["appels"]))
        w = lire("api/stripe-webhook.js")
        self.assertIn("if (!fait.pub_tiktok) {", w)

    def test_sans_variable_aucun_appel(self):
        r = vente(CC.ENV)
        self.assertFalse(any("tiktok" in a["url"] for a in r["appels"]))
        self.assertFalse(any(e.startswith("tiktok") for e in r["r"]["etapes"]))


class Politique(unittest.TestCase):
    def test_tiktok_nomme(self):
        h = lire("politique-de-confidentialite/index.html")
        self.assertIn("Témoins publicitaires de TikTok : seulement avec votre accord.", h)
        self.assertIn("ces données sont traitées par TikTok, hors Québec", h)
        self.assertIn("<b>TikTok :</b> seulement si vous avez accepté les témoins publicitaires", h)
        self.assertIn("Aucun autre outil de mesure d’un tiers (comme Google Analytics) n’est utilisé.", h)


if __name__ == "__main__":
    unittest.main()
