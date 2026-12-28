"""28/12 (l'utilisateur, par Sam) : les listes « prochains jeux » de Dany Game (rien n'envoie d'annonce : on prépare
seulement les listes), le désabonnement en un clic, et les routes publiques branchées sur api/contact.js (aucune nouvelle
fonction Vercel).
1) « Acheteurs Dany Game (tacite) » : le webhook ajoute chaque achat payé et réel, DG_DERNIER_ACHAT = AAAA-MM-JJ ; fenêtre
   de 2 ans ; une panne de Brevo ne fait jamais échouer la vente ; le formulaire de contact n'ajoute personne.
2) « Nouveaux jeux (accord) » : case NON cochée, preuve (clé, texte, date et heure, page) ; NOUVEAUTES éteint = rien.
3) Désabonnement : lien signé (COURRIELS_CLE), retiré des 3 listes, STOP noté dans Brevo ; en-tête List-Unsubscribe.
Tout est faux ici (@x.ca, faux Brevo, faux Stripe)."""
import json
import unittest

from aide import js, lire
from faux_brevo import executer
import test_chitchats_dg as CC

T0 = 1802000000
ENV = {"NOUVEAUTES": "marche", "COURRIELS_CLE": "c" * 40, "COURRIELS_ESSAI": "essai@x.ca", "BREVO_API_KEY": "k", "BREVO_EXPEDITEUR": "envoi@x.ca"}
TEXTE = "Oui, prévenez-moi par courriel quand un nouveau jeu Dany Game sort."
OUI = {"courriel": "Joueur@X.ca", "accord": True, "texte": "dg-nj-28dec", "page": "/merci/"}
SOUS_NJ = "Pas plus d'un courriel par mois. Dany Game Collection. Vous pouvez retirer votre accord à tout moment, en un clic."
SOUS_PANIER = "Seulement pour ce rappel, jamais pour des pubs. Effacé après 30 jours. Dany Game Collection. Vous pouvez retirer votre accord à tout moment."


def inscrire(ops, env=None, **opt):
    code = """var L = require("./_listes.js"), S = [];
%s.forEach(function (o) { var r = attendre(L.inscrireNouveautes(Object.assign({ maintenant: o[1] || %d }, o[0]))); S.push(r.e ? { exception: r.e } : r.v); });
print(JSON.stringify({ sorties: S, contacts: C, envois: ENVOIS, listes: LISTES, appels: APPELS }));""" % (json.dumps([[o] if isinstance(o, dict) else o for o in ops]), T0)
    return executer(code, ENV if env is None else env, opt)


def route(methode, query, corps=None, env=None, ip="1.1.1.1", **opt):
    code = """var res = faux_res(); res.redirect = function (s, u) { res.statut = s; res.corps = { vers: u }; return res; };
var x = attendre(require("./contact.js")({ method: %s, query: %s, body: %s, headers: { "x-forwarded-for": %s } }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, contacts: C, envois: ENVOIS, appels: APPELS }));""" % (
        json.dumps(methode), json.dumps(query), json.dumps(corps or {}), json.dumps(ip))
    return executer(code, ENV if env is None else env, opt)


class Nouveautes(unittest.TestCase):
    def test_sans_case_cochee_rien(self):
        for accord in (False, None, "oui", 1):
            r = inscrire([dict(OUI, accord=accord)])
            self.assertEqual((r["sorties"][0]["ok"], r["contacts"]), (False, {}), accord)

    def test_la_preuve(self):
        r = inscrire([OUI])
        c = r["contacts"]["joueur@x.ca"]
        cle, quand, page, texte = c["attributes"]["DG_NJ_ACCORD"].split("|")
        self.assertEqual((cle, page, texte), ("dg-nj-28dec", "/merci/", TEXTE))
        self.assertRegex(quand, r"^2027-02-07T\d\d:\d\d:\d\dZ$")
        self.assertEqual(set(c["attributes"]), {"DG_NJ_DATE", "DG_NJ_ACCORD"})
        self.assertEqual([l["name"] for l in r["listes"]], ["Nouveaux jeux (accord)"])
        self.assertEqual(r["envois"], [])                                            # aucune annonce, aucun courriel

    def test_eteint_par_defaut(self):
        for m in (None, "", "oui", "arret"):
            env = {k: v for k, v in ENV.items() if k != "NOUVEAUTES"}
            if m is not None:
                env["NOUVEAUTES"] = m
            r = inscrire([OUI], env=env)
            self.assertEqual((r["sorties"][0]["ok"], r["contacts"], r["appels"]), (False, {}, []), m)
        r = inscrire([OUI], env=dict(ENV, COURRIELS_CLE=""))
        self.assertEqual(r["contacts"], {})

    def test_essai(self):
        r = inscrire([OUI, dict(OUI, courriel="essai@x.ca")], env=dict(ENV, NOUVEAUTES="essai"))
        self.assertEqual([s["ok"] for s in r["sorties"]], [False, True])
        self.assertEqual(list(r["contacts"]), ["essai@x.ca"])

    def test_stop_dany_game_reste_desabonne(self):
        r = inscrire([OUI], contacts={"joueur@x.ca": {"attributes": {"DG_STOP": "2027-01-02T10:00:00Z"}, "listIds": []}})
        self.assertTrue(r["sorties"][0]["ok"])
        self.assertEqual(r["contacts"]["joueur@x.ca"]["attributes"], {"DG_STOP": "2027-01-02T10:00:00Z"})

    def test_desabonne_reste_desabonne(self):
        r = inscrire([OUI], contacts={"joueur@x.ca": {"emailBlacklisted": True, "attributes": {}, "listIds": []}})
        self.assertTrue(r["sorties"][0]["ok"])
        self.assertEqual(r["contacts"]["joueur@x.ca"]["attributes"], {})

    def test_robots(self):
        r = inscrire([dict(OUI, site_web="x")])
        self.assertEqual((r["sorties"][0]["ok"], r["contacts"]), (True, {}))
        r = inscrire([dict(OUI, courriel="p%d@x.ca" % i) for i in range(42)])
        self.assertEqual([s["ok"] for s in r["sorties"]], [True] * 40 + [False] * 2)

    def test_textes_exacts(self):
        self.assertIn(TEXTE, lire("api/_listes.js"))
        for f in ("assets/courriels.js", "outils/construire.py"):
            self.assertIn(TEXTE, lire(f), f)
            self.assertIn(SOUS_NJ, lire(f), f)
        self.assertIn(SOUS_PANIER, lire("assets/panneau.js"))


class Acheteurs(unittest.TestCase):
    def session(self, **x):
        s = {"id": "cs_live_a", "created": 1798732800, "payment_status": "paid", "livemode": True,      # 31/12/2026 à 7 h (Montréal : 31/12)
             "customer_details": {"email": "Client@X.ca", "name": "Alex T"}, "payment_intent": {"id": "pi_a", "latest_charge": None}, "metadata": {"boutique": "danygame"}}
        s.update(x)
        return s

    def ajouter(self, s, env=None, **opt):
        code = """var L = require("./_listes.js"), R = require("./_registre.js"); var r = attendre(L.ajouterAcheteur(%s, R));
print(JSON.stringify({ r: r.v, e: r.e || null, contacts: C, listes: LISTES, appels: APPELS }));""" % json.dumps(s)
        return executer(code, dict(ENV, LISTE_ACHETEURS="marche") if env is None else env, opt)

    def test_ajoute_avec_la_date(self):
        r = self.ajouter(self.session())
        self.assertEqual(r["r"], "ajouté")
        self.assertEqual(r["contacts"]["client@x.ca"]["attributes"], {"DG_DERNIER_ACHAT": "2026-12-31"})
        self.assertEqual([l["name"] for l in r["listes"]], ["Acheteurs Dany Game (tacite)"])

    def test_pas_les_tests_ni_les_remboursements(self):
        for s in (self.session(livemode=False), self.session(payment_status="unpaid"),
                  self.session(customer_details={"email": "d@x.ca", "name": "Daniel Dubé"}),
                  self.session(payment_intent={"id": "pi", "latest_charge": {"refunded": True}}), self.session(customer_details={"name": "Sans courriel"})):
            r = self.ajouter(s)
            self.assertEqual(r["contacts"], {}, s)

    def test_desabonne_pas_rajoute_par_un_nouvel_achat(self):
        for x in ({"attributes": {"DG_STOP": "2027-01-02T10:00:00Z"}, "listIds": []}, {"emailBlacklisted": True, "attributes": {}, "listIds": []}):
            r = self.ajouter(self.session(), contacts={"client@x.ca": dict(x)})
            self.assertEqual((r["r"], r["contacts"]["client@x.ca"]["attributes"], r["contacts"]["client@x.ca"]["listIds"]), ("désabonné", x["attributes"], []))

    def test_eteint_par_defaut(self):
        r = self.ajouter(self.session(), env={k: v for k, v in ENV.items()})
        self.assertEqual((r["r"], r["appels"]), ("éteint", []))

    def test_brevo_en_panne_jamais_d_erreur(self):
        r = self.ajouter(self.session(), panne=True)
        self.assertIsNone(r["e"])
        self.assertEqual(r["r"], "Brevo 500")

    def test_fenetre_de_2_ans(self):
        code = """var L = require("./_listes.js"), t = Date.UTC(2027, 0, 15) / 1000;
print(JSON.stringify([L.dansFenetre("2026-12-31", t), L.dansFenetre("2025-01-16", t), L.dansFenetre("2025-01-15", t), L.dansFenetre("2024-06-01", t),
  L.dansFenetre("", t), L.dansFenetre("n'importe", t), L.dansFenetre("2027-03-01", t)]))"""
        self.assertEqual(js(code), [True, True, False, False, False, False, False])

    def test_branche_dans_le_webhook(self):
        w = lire("api/stripe-webhook.js")
        i = w.index("await ajouterAuRegistre(")
        self.assertLess(i, w.index("listes.ajouterAcheteur(s, R)"))
        self.assertIn('etapes.push("liste acheteurs : " + acheteur)', w)

    def vente(self, env, panne=False):
        f = CC.faux()
        if panne:
            f = """(function () { var f = %s; return function (u, o) { if (/brevo\\.com\\/v3\\/contacts/.test(String(u))) return Promise.reject(new Error("réseau"));
  return f(u, o); }; })()""" % f
        return js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", env, fetch=f, remplacer={"_reessai.js": CC.REESSAI})

    def test_la_vente_ne_tombe_jamais(self):
        env = dict(CC.ENV, LISTE_ACHETEURS="marche")
        for panne in (False, True):
            r = self.vente(env, panne)
            self.assertIsNone(r["e"], panne)
            self.assertTrue(any(e.startswith("liste acheteurs : ") for e in r["r"]["etapes"]), r["r"]["etapes"])
            self.assertTrue(any("reçu client envoyé" in e for e in r["r"]["etapes"]))
        r = self.vente(CC.ENV)
        self.assertFalse(any("brevo.com/v3/contacts" in a["url"] for a in r["appels"]))   # éteint : aucun appel

    def test_le_contact_n_ajoute_personne(self):
        self.assertNotIn("_listes", lire("api/contact.js").split("// ---- le message du formulaire de contact")[1])
        r = route("POST", {}, {"nom": "A", "courriel": "a@x.ca", "message": "allo"}, env=dict(ENV, LISTE_ACHETEURS="marche"))
        self.assertFalse(any("contacts" in a and "smtp" not in a for a in r["appels"]), r["appels"])


class Desabonnement(unittest.TestCase):
    LISTES = [{"id": 7, "name": "Paniers gardés Dany Game"}, {"id": 8, "name": "Acheteurs Dany Game (tacite)"}, {"id": 9, "name": "Nouveaux jeux (accord)"}, {"id": 3, "name": "Nouvelles FR"}]
    QUI = {"a@x.ca": {"attributes": {"DG_PANIER": "runner-100-1"}, "listIds": [7, 8, 9, 3]}}

    def test_un_clic_retire_des_listes_dany_game_et_note_stop(self):
        r = route("POST", {"action": "stop", "jeton": "Jstop_a_40x.ca"}, env=dict(ENV, NOUVEAUTES=""), contacts=self.QUI, listes=self.LISTES)
        self.assertEqual((r["statut"], r["corps"]), (200, {"ok": True}))
        c = r["contacts"]["a@x.ca"]
        # 28/12 (l'utilisateur) : un STOP Dany Game SEULEMENT : pas de STOP général dans Brevo (popndance continue)
        self.assertFalse(c.get("emailBlacklisted"))
        self.assertRegex(c["attributes"]["DG_STOP"], r"^2\d{3}-\d\d-\d\dT")
        self.assertIn(3, c["listIds"])                                              # les listes de popndance ne sont pas touchées
        self.assertFalse({7, 8, 9} & set(c["listIds"]))
        self.assertEqual(c["attributes"]["DG_PANIER"], "")

    def test_lien_invente_ou_sans_cle(self):
        r = route("POST", {"action": "stop", "jeton": "faux"}, contacts=self.QUI, listes=self.LISTES)
        self.assertEqual((r["statut"], r["contacts"]["a@x.ca"].get("emailBlacklisted")), (400, None))
        r = route("POST", {"action": "stop", "jeton": "Jstop_a_40x.ca"}, env=dict(ENV, COURRIELS_CLE=""), contacts=self.QUI, listes=self.LISTES)
        self.assertEqual(r["statut"], 400)

    def test_get_ouvre_seulement_la_page(self):
        r = route("GET", {"action": "stop", "jeton": "Jstop_a_40x.ca"}, contacts=self.QUI, listes=self.LISTES)
        self.assertEqual((r["statut"], r["corps"]["vers"]), (303, "/desabonnement/?jeton=Jstop_a_40x.ca"))
        self.assertNotIn("emailBlacklisted", r["contacts"]["a@x.ca"])               # les antivirus ouvrent les liens

    def test_la_reponse_ne_dit_rien_de_personnel(self):
        r = route("POST", {"action": "stop", "jeton": "Jstop_a_40x.ca"}, contacts=self.QUI, listes=self.LISTES, panne=True)
        self.assertEqual(r["statut"], 502)
        self.assertNotIn("@", json.dumps(r["corps"]))

    def test_entete_list_unsubscribe(self):
        h = js('print(JSON.stringify(require("./_envois.js").enteteDesabonnement("ABC")))')
        self.assertEqual(h, {"List-Unsubscribe": "<https://www.danygamecollection.com/api/contact?action=stop&jeton=ABC>",
                             "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"})

    def test_la_page(self):
        h = lire("desabonnement/index.html")
        self.assertIn('content="noindex"', h)
        self.assertIn("/assets/desabonnement.js", h)
        a = lire("assets/desabonnement.js")
        self.assertIn('"/api/contact?action=stop&jeton="', a)
        self.assertIn('method: "POST"', a)
        self.assertNotIn("/desabonnement/", lire("sitemap.xml"))

    def test_le_jeton_ne_s_expire_pas(self):
        """Lucas (28/12) : le lien doit marcher au moins 60 jours. Aucune date dans le jeton, aucune vérification d'âge."""
        j = lire("api/_jeton.js")
        self.assertIn('createCipheriv("aes-256-gcm"', j)
        self.assertIn("COURRIELS_CLE", j)
        self.assertIn("secret().length >= 32", j)
        self.assertNotRegex(j, r"Date\.now|expir[ea](?!tion :)|maintenant")
        self.assertIn('"courriels-danygame:"', j)                                  # pas la clé des liens de popndance


class Routes(unittest.TestCase):
    PANIER = {"courriel": "p@x.ca", "accord": True, "texte": "dg-panier-28dec", "panier": "runner-100-1", "page": "/shop/"}

    def test_etat(self):
        env = dict(ENV, COURRIELS_PANIER="essai", NOUVEAUTES="marche")
        self.assertEqual(route("GET", {"action": "etat"}, env=env)["corps"], {"garde": False, "nouveautes": True})
        self.assertEqual(route("GET", {"action": "etat", "garde": "1"}, env=env)["corps"], {"garde": True, "nouveautes": True})
        self.assertEqual(route("GET", {"action": "etat"}, env={})["corps"], {"garde": False, "nouveautes": False})

    def test_garde_et_nouveautes(self):
        env = dict(ENV, COURRIELS_PANIER="marche")
        r = route("POST", {"action": "garde"}, self.PANIER, env=env)
        self.assertEqual((r["statut"], r["corps"]), (200, {"ok": True}))
        self.assertIn("p@x.ca", r["contacts"])
        r = route("POST", {"action": "nouveautes"}, OUI, env=env)
        self.assertEqual((r["statut"], r["corps"]), (200, {"ok": True}))
        r = route("POST", {"action": "nouveautes"}, dict(OUI, accord=False), env=env)
        self.assertEqual((r["statut"], r["corps"]), (400, {"ok": False}))                 # jamais la raison
        r = route("POST", {"action": "garde"}, self.PANIER, env={})
        self.assertEqual((r["statut"], r["contacts"]), (400, {}))

    def test_trois_demandes_par_heure_et_par_ip(self):
        code = """var res, S = [], H = 0; Date.now = function () { return H; };
function appel(ip) { res = faux_res(); attendre(require("./contact.js")({ method: "POST", query: { action: "nouveautes" }, body: { courriel: "a@x.ca" }, headers: { "x-forwarded-for": ip } }, res)); return res.statut; }
S.push(appel("1.1.1.1"), appel("1.1.1.1"), appel("1.1.1.1"), appel("1.1.1.1"), appel("2.2.2.2")); H = 3601000; S.push(appel("1.1.1.1"));
print(JSON.stringify(S));"""
        self.assertEqual(executer(code, {}, {}), [400, 400, 400, 429, 400, 400])
        self.assertNotRegex(lire("api/contact.js"), r"console\.(log|error)\([^)]*ip")

    def test_le_formulaire_de_contact_marche_comme_avant(self):
        r = route("POST", {}, {"nom": "A", "courriel": "a@x.ca", "message": "allo"}, env=ENV)
        self.assertEqual((r["statut"], r["corps"]), (200, {"ok": True}))
        self.assertEqual(r["envois"][0]["subject"], "✉️ Message du site · A")


class Pages(unittest.TestCase):
    def test_pied_de_page(self):
        for f in ("index.html", "shop/index.html", "faq/index.html"):
            h = lire(f)
            self.assertIn('<form class="dg-nj" data-nj="pied" hidden', h, f)
            self.assertIn("/assets/courriels.js", h, f)
            self.assertNotRegex(h.split('data-nj="pied"')[1].split("</form>")[0], r"checked", f)

    def test_merci(self):
        h = lire("merci/index.html")
        self.assertIn('data-nj="merci" hidden', h)

    def test_confidentialite(self):
        p = lire("politique-de-confidentialite/index.html")
        for t in ("Garder mon panier", "30 jours", "Nouveaux jeux", "2 ans", "désabonner"):
            self.assertIn(t, p, t)
        self.assertNotIn("il ne nous est pas transmis avant que vous ne passiez au paiement.", p)   # n'est plus vrai tel quel

    def test_panneau(self):
        p = lire("assets/panneau.js")
        self.assertIn('new URLSearchParams(location.search).get("panier")', p)       # le lien du rappel rouvre le panier
        self.assertIn('apercu("garde")', lire("assets/courriels.js"))            # ?garde=essai : le lien seulement pour l'essai
        self.assertIn('Q.get(nom) === "essai"', lire("assets/courriels.js"))
        self.assertIn("Garder mon panier par courriel", p)
        self.assertIn('id="pnGardeOui"', p)
        corps = p.split("function gardeForm")[1].split("\n  }")[0]
        self.assertEqual(corps.count("checked"), 2)                                   # cochées seulement par le client
        self.assertIn('(gardeCase ? " " + "checked" : "")', corps)
        self.assertIn('(njCase ? " " + "checked" : "")', corps)
        i = p.index('"Continuer vers le paiement →"')
        self.assertLess(i, p.index("+ garde() +", i))                                 # sous le bouton de paiement
        self.assertIn('"/api/contact?action=garde"', p)
        self.assertIn('DGCourriels.html("panneau-merci")', p)
        self.assertIn('corps.insertAdjacentHTML("afterbegin", gardeForm());', p)
        c = lire("assets/courriels.js")
        self.assertIn('"/api/contact?action=nouveautes"', c)
        self.assertIn('"/api/contact?action=etat"', c)
        self.assertLess(lire("index.html").index("/assets/courriels.js"), lire("index.html").index("/assets/panneau.js"))


if __name__ == "__main__":
    unittest.main()
