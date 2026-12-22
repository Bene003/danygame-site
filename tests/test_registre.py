"""08/12 (Sara) : le REGISTRE DES COMMANDES (Google Sheet) — api/_registre.js, api/registre.js, api/_registre_client.js.
Sans réseau : JavaScriptCore, un faux fetch (Stripe, Google, Chit Chats) et un faux crypto (signature)."""
import json
import unittest

from aide import js, lire

CLE = "cle-du-registre-assez-longue-123"
ENV = {"REGISTRE_CLE": CLE, "CRON_SECRET": "secret-du-cron-0123", "STRIPE_SECRET_KEY": "sk_test_x",
       "REGISTRE_FEUILLE_ID": "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
       "GOOGLE_SERVICE_ACCOUNT_JSON": json.dumps({"client_email": "registre@projet.iam.gserviceaccount.com", "private_key": "CLE-PRIVEE"}),
       "CHITCHATS_CLIENT_ID": "1", "CHITCHATS_ACCESS_TOKEN": "t"}
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")
# un faux « crypto » : la signature est un texte connu (le test vérifie ce qui est signé) ; pas de timingSafeEqual
CRYPTO = r"""var __req = require; var SIGNES = [];
require = function (n) { if (n === "crypto") return { randomUUID: function () { return "id"; },
  createSign: function () { var d = ""; return { update: function (x) { d += x; return this; }, sign: function (k) { SIGNES.push([d, k]); return "c2lnbmF0dXJl+/=="; } }; } };
  return __req(n); };
"""
T0 = 1796749560                                    # le 08/12/2026 à 12 h 06, heure de Toronto


def session(**champs):
    s = {"id": "cs_live_a1B2c3D4e5F6g7H8", "status": "complete", "payment_status": "paid", "created": T0, "livemode": True,
         "metadata": {}, "amount_subtotal": 3898, "amount_total": 4880, "total_details": {"amount_tax": 583, "amount_shipping": 399},
         "customer_details": {"name": "Julie Tremblay", "email": "julie@example.com", "phone": "514-555-0101",
                              "address": {"line1": "12 rue des Lilas", "city": "Laval", "state": "QC", "postal_code": "h7a 1a1", "country": "CA"}},
         "line_items": {"data": [{"description": "Toby", "quantity": 1, "amount_total": 1999}, {"description": "RUNNER 100", "quantity": 2, "amount_total": 3790}]},
         "payment_intent": {"metadata": {"recu_envoye": str(T0), "chitchats": "S123"}, "latest_charge": {"amount": 4880, "amount_refunded": 0, "refunded": False}}}
    s.update(champs)
    return s


def ligne(s, passe=False):
    return js(CRYPTO + """var R = require("./_registre.js");
print(JSON.stringify(R.ligneSession(%s, { passe: %s })))""" % (json.dumps(s), "true" if passe else "false"))


def valeur(l, col):
    cols = js('print(JSON.stringify(require("./_registre.js").COLONNES))')
    return l["valeurs"][cols.index(col)]


class TestLigne(unittest.TestCase):
    def test_vente_popndance(self):
        l = ligne(session())
        self.assertEqual(l["cle"], "cs_live_a1B2c3D4e5F6g7H8")
        self.assertEqual(len(l["valeurs"]), 26)
        attendu = {"N° commande": "NB-E5F6G7H8", "Date": "2026-12-08 12:06", "Site": "Pop’nDance", "Statut": "Payée",
                   "Traitement": "En traitement", "Prénom": "Julie", "Nom": "Tremblay", "Ville": "Laval", "Province": "QC",
                   "Code postal": "H7A 1A1", "Articles": "Toby x1 ; RUNNER 100 x2", "Nb articles": 3, "Sous-total": 38.98,
                   "Taxes": 5.83, "Livraison ($)": 3.99, "Total": 48.8, "Reçu envoyé": "Oui 2026-12-08", "Expédié": "Non",
                   "Livraison": "Non livré", "Envoi Chit Chats": "S123"}
        for col, v in attendu.items():
            self.assertEqual(valeur(l, col), v, col)
        self.assertEqual(len(l["articles"]), 2)
        self.assertEqual(l["articles"][1][4:7], ["RUNNER 100", 2, 37.9])

    def test_dany_game_et_remboursement(self):
        l = ligne(session(metadata={"boutique": "danygame"}, payment_intent={"metadata": {}, "latest_charge": {"amount": 4880, "amount_refunded": 4880, "refunded": True}}))
        self.assertEqual((valeur(l, "N° commande"), valeur(l, "Site"), valeur(l, "Statut"), valeur(l, "Reçu envoyé")),
                         ("DG-E5F6G7H8", "Dany Game", "Remboursée", "Non"))

    def test_traitement_du_passe_leon(self):
        self.assertEqual(valeur(ligne(session(), passe=True), "Traitement"), "Traité")
        avec_leon = session(line_items={"data": [{"description": "Léon", "quantity": 1, "amount_total": 1999}]})
        self.assertEqual(valeur(ligne(avec_leon, passe=True), "Traitement"), "En traitement")
        self.assertEqual(valeur(ligne(avec_leon), "Traitement"), "En traitement")         # une nouvelle vente : toujours

    def test_cahier_numerique(self):
        # 22/12 (Superviseur 1700) : le cahier de popndance (metadata.type=numerique) est marqué, pour ne pas l'emballer
        cahier = {"description": "Cahier de coloriages Pop’nDance (PDF)", "quantity": 1, "amount_total": 299,
                  "price": {"product": {"name": "x", "metadata": {"id": "cahier", "type": "numerique"}}}}
        jeu = {"description": "RUNNER 100", "quantity": 1, "amount_total": 2495, "price": {"product": {"metadata": {"id": "runner-100"}}}}
        l = ligne(session(line_items={"data": [jeu, cahier]}))
        self.assertEqual(valeur(l, "Articles"), "RUNNER 100 x1 ; Cahier de coloriages Pop’nDance (PDF) (numérique) x1")

    def test_daniel_dube_test(self):
        for nom in ("Daniel Dubé", "DANIEL DUBE", "daniel dube"):
            l = ligne(session(customer_details={"name": nom, "email": "d@example.com", "address": {}}), passe=True)
            self.assertEqual((valeur(l, "Statut"), valeur(l, "Traitement"), valeur(l, "Livraison")), ("Test", "Test", ""), nom)
        self.assertEqual(valeur(ligne(session(livemode=False)), "Statut"), "Test")         # mode test de Stripe aussi

    def test_injection_de_formule(self):
        l = ligne(session(customer_details={"name": "=HYPERLINK(\"x\") Bob", "email": "+1@x.com", "phone": "-5", "address": {"city": "@Laval"}}))
        for col in ("Prénom", "Courriel", "Téléphone", "Ville"):
            self.assertTrue(str(valeur(l, col)).startswith("'"), col)

    def test_woocommerce(self):
        r = js("""var R = require("./_registre.js");
var a = R.ligneWC({ commande: "4183", date: "2026-12-06 10:15", prenom: "Ann", nom: "Roy", courriel: "a@example.com", ville: "Gatineau",
  province: "QC", code_postal: "j8y 1a1", articles: [{ nom: "Léon", qte: 1, montant: 1999 }], sous_total: 1999, taxes: 300, livraison: 0, total: 2299,
  recu: "2026-12-08", envoi: "S9" });
var b = R.ligneWC({ commande: "4173", prenom: "Daniel", nom: "Dubé", articles: [{ nom: "RUNNER 100", qte: 2, montant: 3790 }], total: 4358 });
print(JSON.stringify([a, b, R.COLONNES]))""")
        a, b, cols = r
        v = lambda l, c: l["valeurs"][cols.index(c)]
        self.assertEqual((a["cle"], v(a, "Site"), v(a, "Traitement"), v(a, "Total"), v(a, "Reçu envoyé"), v(a, "Code postal")),
                         ("WC-4183", "WooCommerce", "En traitement", 22.99, "Oui 2026-12-08", "J8Y 1A1"))
        self.assertEqual((b["cle"], v(b, "Statut"), v(b, "Traitement")), ("WC-4173", "Test", "Test"))


class TestSuivi(unittest.TestCase):
    def etat(self, envoi, maintenant=T0):
        return js("""print(JSON.stringify(require("./_registre.js").suiviColis(%s, %d)))""" % (json.dumps(envoi), maintenant))

    def test_regles(self):
        jours = lambda n: "2026-12-%02dT15:00:00Z" % n
        self.assertEqual(self.etat({"status": "ready"}), {"expedie": "Non", "livraison": "Non livré", "note": ""})
        self.assertEqual(self.etat({"status": "in_transit", "tracking_events": [{"created_at": jours(7), "title": "In transit"}]}),
                         {"expedie": "Oui 2026-12-07", "livraison": "Non livré", "note": ""})
        self.assertEqual(self.etat({"status": "delivered", "tracking_events": [{"created_at": jours(5), "title": "Received"}, {"created_at": jours(7), "title": "Delivered"}]}),
                         {"expedie": "Oui 2026-12-05", "livraison": "Livré", "note": ""})
        r = self.etat({"status": "in_transit", "tracking_events": [{"created_at": jours(1), "title": "Item returned to sender"}]})
        self.assertEqual((r["livraison"], r["note"]), ("Problème", "Retour à l'expéditeur"))
        r = self.etat({"status": "in_transit", "tracking_events": [{"created_at": jours(1), "title": "Address incomplete, cannot be delivered"}]})
        self.assertEqual((r["livraison"], r["note"]), ("Problème", "Adresse introuvable"))
        r = self.etat({"status": "in_transit", "tracking_events": [{"created_at": jours(1), "title": "In transit"}]}, T0 + 86400 * 2)
        self.assertEqual((r["livraison"], r["note"]), ("Problème", "Aucun mouvement depuis le 2026-12-01"))


class TestGoogle(unittest.TestCase):
    def test_jwt(self):
        r = js(CRYPTO + """var R = require("./_registre.js");
var j = R.jwt({ client_email: "registre@projet.iam.gserviceaccount.com", private_key: "CLE" }, 1000);
var p = j.split(".");
function dec(x) { x = x.replace(/-/g, "+").replace(/_/g, "/"); while (x.length % 4) x += "="; return JSON.parse(decodeURIComponent(escape(atob(x)))); }
print(JSON.stringify({ n: p.length, h: dec(p[0]), c: dec(p[1]), sig: p[2], signe: SIGNES[0][0] === p[0] + "." + p[1], cle: SIGNES[0][1] }))""")
        self.assertEqual(r["n"], 3)
        self.assertEqual(r["h"], {"alg": "RS256", "typ": "JWT"})
        self.assertEqual(r["c"], {"iss": "registre@projet.iam.gserviceaccount.com", "scope": "https://www.googleapis.com/auth/spreadsheets",
                                  "aud": "https://oauth2.googleapis.com/token", "iat": 1000, "exp": 4600})
        self.assertEqual((r["sig"], r["signe"], r["cle"]), ("c2lnbmF0dXJl-_", True, "CLE"))

    FAUX = r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET", corps: o.body ? String(o.body) : "" });
  var d = {}, st = 200;
  if (/oauth2\.googleapis\.com\/token/.test(url)) d = { access_token: "jeton-google", expires_in: 3600 };
  else if (/fields=sheets\.properties/.test(url)) d = { sheets: [{ properties: { sheetId: 0, title: "Commandes" } }, { properties: { sheetId: 7, title: "Articles" } }, { properties: { sheetId: 8, title: "Recherche" } }] };
  else if (/\/values\/.*Y3%3AY/.test(url)) d = { values: [["cs_live_ancienne", "cs_live_a1B2c3D4e5F6g7H8"]] };
  else if (/sheets\.googleapis\.com/.test(url)) d = {};
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}"""

    def ecrire(self, s):
        return js(CRYPTO + """var R = require("./_registre.js");
var x = attendre(R.ecrire(R.ligneSession(%s)));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""" % json.dumps(s), ENV, fetch=self.FAUX, remplacer={"_reessai.js": REESSAI})

    def test_nouvelle_ligne_en_haut_en_une_seule_requete(self):
        r = self.ecrire(session(id="cs_live_nouvelleVENTE0001"))
        self.assertIsNone(r["e"], r)
        self.assertEqual(r["r"], {"cle": "cs_live_nouvelleVENTE0001", "action": "ajoutée", "ligne": 3})
        batch = [a for a in r["appels"] if a["url"].endswith(":batchUpdate")]
        self.assertEqual(len(batch), 1)
        req = json.loads(batch[0]["corps"])["requests"]
        self.assertEqual(req[0]["insertDimension"]["range"], {"sheetId": 0, "dimension": "ROWS", "startIndex": 2, "endIndex": 3})
        self.assertEqual(req[1]["updateCells"]["start"], {"sheetId": 0, "rowIndex": 2, "columnIndex": 0})
        self.assertEqual(req[2]["appendCells"]["sheetId"], 7)                      # l'onglet Articles
        jeton = [a for a in r["appels"] if "oauth2" in a["url"]]
        self.assertEqual(len(jeton), 1)                                            # le jeton est gardé en cache

    def test_ligne_existante_mise_a_jour_sans_toucher_au_traitement(self):
        r = self.ecrire(session())                                                 # sa clé est déjà en ligne 4
        self.assertEqual(r["r"], {"cle": "cs_live_a1B2c3D4e5F6g7H8", "action": "mise à jour", "ligne": 4})
        maj = [a for a in r["appels"] if a["url"].endswith("/values:batchUpdate")]
        plages = [d["range"] for d in json.loads(maj[0]["corps"])["data"]]
        self.assertEqual(plages, ["'Commandes'!D4", "'Commandes'!T4", "'Commandes'!Z4"])   # Statut, Reçu, Envoi : jamais E (Traitement)
        self.assertFalse(any(a["url"].endswith(":batchUpdate") and "insertDimension" in a["corps"] for a in r["appels"]))

    def test_formules_en_virgules(self):
        f = js('print(JSON.stringify(require("./_registre.js").rechercheFormule()))')
        self.assertIn("FILTER(Commandes!A3:X", f)
        self.assertNotIn(";", f)


    def test_importer_wc_trouve_l_envoi_chitchats(self):
        f = TestGoogle.FAUX.replace('else if (/sheets\\.googleapis\\.com/.test(url)) d = {};',
            'else if (/sheets\\.googleapis\\.com/.test(url)) d = {};\n  else if (/chitchats\\.com.*\\/shipments\\?/.test(url)) d = [{ id: "SWC1", order_id: "WC-4196", status: "ready" }, { id: "SOLD", order_id: "4194", status: "in_transit" }, { id: "SX", order_id: "4195", status: "canceled" }];')
        r = js(CRYPTO + """var x = attendre(require("./registre.js").importerWC([
  { commande: "4196", articles: [{ nom: "RUNNER 100", qte: 2, montant: 3790 }], total: 4358 },
  { commande: "4194", articles: [{ nom: "RUNNER 100", qte: 1, montant: 1895 }], total: 2179 },
  { commande: "4195", articles: [{ nom: "RUNNER 100", qte: 1, montant: 1895 }], total: 2179 }]));
var corps = APPELS.filter(function (a) { return /:batchUpdate$/.test(a.url); }).map(function (a) { return a.corps; });
print(JSON.stringify({ v: x.v || null, e: x.e || null, corps: corps }))""", ENV, fetch=f, remplacer={"_reessai.js": REESSAI})
        self.assertIsNone(r["e"], r)
        self.assertEqual(r["v"]["fait"], ["WC-4194 ajoutée", "WC-4195 ajoutée", "WC-4196 ajoutée"])
        envois = [json.loads(c)["requests"][1]["updateCells"]["rows"][0]["values"][25]["userEnteredValue"]["stringValue"] for c in r["corps"]]
        self.assertEqual(envois, ["SOLD", "", "SWC1"])                         # 4195 : envoi annulé, ignoré


class TestRoute(unittest.TestCase):
    FAUX_STRIPE = r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET" });
  var d = {}, st = 200;
  if (/api\.stripe\.com\/v1\/checkout\/sessions\/cs_live_impayee/.test(url)) d = { id: "cs_live_impayee0000", status: "open", payment_status: "unpaid", metadata: {} };
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}"""

    def appel(self, auth, corps=None, query=None, methode="POST", env=ENV):
        return js(CRYPTO + """var res = faux_res();
var x = attendre(require("./registre.js")({ method: %s, headers: { authorization: %s }, body: %s, query: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, appels: APPELS, entetes: res.entetes }))""" % (
            json.dumps(methode), json.dumps(auth), json.dumps(corps or {}), json.dumps(query or {})), env,
            fetch=self.FAUX_STRIPE, remplacer={"_reessai.js": REESSAI})

    def test_protegee(self):
        for auth in ("", "Bearer mauvaise-cle-mauvaise-cle-12", "Bearer " + ENV["CRON_SECRET"], CLE):
            r = self.appel(auth, {"action": "installer"})
            self.assertEqual((r["statut"], r["corps"]), (404, {"erreur": "introuvable"}), auth)
            self.assertEqual(r["appels"], [])
        r = self.appel("Bearer " + CLE, {"action": "installer"}, env=dict(ENV, REGISTRE_CLE="courte"))   # clé trop courte : refusée
        self.assertEqual(r["statut"], 404)
        self.assertEqual(r["entetes"]["Cache-Control"], "no-store")

    def test_le_cron_ne_fait_que_le_suivi(self):
        self.assertEqual(self.appel("Bearer " + ENV["CRON_SECRET"], {"action": "remplir"})["statut"], 404)
        r = self.appel("Bearer " + ENV["CRON_SECRET"], query={"action": "suivi"}, methode="GET")
        self.assertNotEqual(r["statut"], 404)                                     # autorisé (Stripe est faux ici : 502)

    def test_ajouter_ne_croit_que_stripe(self):
        r = self.appel("Bearer " + CLE, {"action": "ajouter", "session_id": "pas-une-session", "nom": "=X"})
        self.assertEqual((r["statut"], r["corps"]), (200, {"ignore": "session_id invalide"}))
        self.assertEqual(r["appels"], [])
        r = self.appel("Bearer " + CLE, {"action": "ajouter", "session_id": "cs_live_impayee0000"})
        self.assertEqual(r["corps"], {"ignore": "pas une vente payée de nos boutiques"})
        self.assertTrue(all("sheets.googleapis" not in a["url"] for a in r["appels"]))


class TestClient(unittest.TestCase):
    def appel(self, commande, env, fetch=None):
        return js("""var x = attendre(require("./_registre_client.js").ajouterAuRegistre(%s));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""" % json.dumps(commande), env, fetch=fetch)

    def test_jamais_bloquant(self):
        self.assertEqual(self.appel({"session_id": "cs_live_x1234567890"}, {})["r"], {"ok": False, "raison": "REGISTRE_CLE absente"})
        self.assertEqual(self.appel({"session_id": "nimporte"}, ENV)["r"], {"ok": False, "raison": "session_id manquant"})
        panne = "function () { return Promise.reject(new Error('réseau')); }"
        r = self.appel({"session_id": "cs_live_x1234567890"}, ENV, panne)
        self.assertEqual((r["r"], r["e"]), ({"ok": False, "raison": "registre injoignable"}, None))
        refus = "function () { return Promise.resolve({ ok: false, status: 502, json: function () { return Promise.resolve({}); } }); }"
        self.assertEqual(self.appel({"session_id": "cs_live_x1234567890"}, ENV, refus)["r"], {"ok": False, "raison": "registre 502"})

    def test_envoie_seulement_le_session_id(self):
        f = r"""function (url, o) { APPELS.push({ url: String(url), methode: o.method, corps: o.body, auth: o.headers.Authorization });
  return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ numero: "NB-12345678", action: "ajoutée" }); } }); }"""
        r = self.appel({"session_id": "cs_live_x1234567890", "courriel": "julie@example.com", "total": 1}, ENV, f)
        self.assertEqual(r["r"], {"ok": True, "numero": "NB-12345678", "action": "ajoutée"})
        a = r["appels"][0]
        self.assertEqual((a["url"], a["methode"], a["auth"]), ("https://www.danygamecollection.com/api/registre", "POST", "Bearer " + CLE))
        self.assertEqual(json.loads(a["corps"]), {"action": "ajouter", "session_id": "cs_live_x1234567890"})


if __name__ == "__main__":
    unittest.main()
