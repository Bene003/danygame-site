"""28/12 (l'utilisateur, par Sam) : « GARDER MON PANIER » sur Dany Game, comme popndance (approuvé le 21/12).
Sous « Continuer vers le paiement » : courriel + case NON cochée « Oui, rappelez-moi mon panier par courriel (2 rappels au
plus). ». Sans case cochée : rien n'est gardé. Liste Brevo à part « Paniers gardés Dany Game », preuve de l'accord (clé,
texte, date et heure, page). Interrupteur COURRIELS_PANIER (vide = éteint, essai, marche) + COURRIELS_CLE. Rappel 1 dès
1 h, rappel 2 environ 2 jours après, puis effacé ; tout effacé après 30 jours ; rien si achat ou désabonnement ; pas les
24, 25, 26 décembre ni le 1er janvier ; 40 nouvelles personnes par 24 h au plus. Tout est faux ici (@x.ca, faux Brevo)."""
import json
import re
import unittest

from aide import js, lire
from faux_brevo import executer

J = 86400
T0 = 1802000000                                        # février 2027, un jour ordinaire
ENV = {"COURRIELS_PANIER": "marche", "COURRIELS_CLE": "c" * 40, "COURRIELS_ESSAI": "essai@x.ca",
       "BREVO_API_KEY": "k", "BREVO_EXPEDITEUR": "envoi@x.ca"}
TEXTE = "Oui, rappelez-moi mon panier par courriel (2 rappels au plus)."
OUI = {"courriel": "Parent@X.ca", "accord": True, "texte": "dg-panier-28dec", "panier": "runner-100-1", "page": "/produit/runner-100/"}
LISTE = "Paniers gardés Dany Game"
CHAMPS = {"DG_PANIER", "DG_PANIER_DATE", "DG_PANIER_ACCORD", "DG_PANIER_RAPPELS"}


def faire(ops, env=None, **opt):
    code = """var G = require("./_garde.js"), S = [], OPS = %s;
OPS.forEach(function (op) {
  var p = op[0] === "garder" ? G.garder(Object.assign({ maintenant: op[2] || %d }, op[1]))
    : G.rappels(op[1], { achatDepuis: achatDepuis, dejaEnvoyes: op[2] || 0, pause: function () { return Promise.resolve(); } });
  var r = attendre(p); S.push(r.e ? { exception: r.e } : r.v); });
print(JSON.stringify({ sorties: S, envois: ENVOIS, contacts: C, crees: CREES, appels: APPELS, listes: LISTES }));""" % (json.dumps(ops), T0)
    return executer(code, ENV if env is None else env, opt)


def envois(r):
    return [(e["to"][0]["email"], e["subject"]) for e in r["envois"]]


def liste_id(r):
    return next(l["id"] for l in r["listes"] if l["name"] == LISTE)


class Accord(unittest.TestCase):
    def test_sans_case_cochee_rien(self):
        for accord in (False, None, "oui", 1):
            r = faire([["garder", dict(OUI, accord=accord)], ["rappels", T0 + J]])
            self.assertEqual((r["sorties"][0]["ok"], r["contacts"], r["envois"]), (False, {}, []), accord)

    def test_texte_d_accord_inconnu(self):
        r = faire([["garder", dict(OUI, texte="autre")]])
        self.assertEqual((r["sorties"][0]["ok"], r["contacts"]), (False, {}))

    def test_la_preuve_est_gardee(self):
        r = faire([["garder", OUI]])
        a = r["contacts"]["parent@x.ca"]["attributes"]
        self.assertEqual(set(a), CHAMPS)                                             # rien d'autre (ni nom, ni IP)
        self.assertEqual((a["DG_PANIER"], a["DG_PANIER_DATE"], a["DG_PANIER_RAPPELS"]), ("runner-100-1", str(T0), ""))
        cle, quand, page, texte = a["DG_PANIER_ACCORD"].split("|")
        self.assertEqual((cle, page, texte), ("dg-panier-28dec", "/produit/runner-100/", TEXTE))
        self.assertRegex(quand, r"^2027-02-07T\d\d:\d\d:\d\dZ$")                    # la date ET l'heure
        self.assertEqual(r["contacts"]["parent@x.ca"]["listIds"], [liste_id(r)])
        self.assertEqual(r["envois"], [])                                            # la demande seule n'envoie rien

    def test_le_texte_montre_est_dans_le_code(self):
        self.assertIn(TEXTE, lire("api/_garde.js"))
        self.assertIn(TEXTE, lire("assets/panneau.js"))

    def test_page_nettoyee(self):
        r = faire([["garder", dict(OUI, page="javascript:alert(1)<x>")]])
        self.assertEqual(r["contacts"]["parent@x.ca"]["attributes"]["DG_PANIER_ACCORD"].split("|")[2], "?")

    def test_piege_a_robots(self):
        r = faire([["garder", dict(OUI, site_web="http://spam")]])
        self.assertEqual((r["sorties"][0]["ok"], r["contacts"]), (True, {}))

    def test_panier_et_courriel_verifies(self):
        for mauvais in ({"courriel": "pas-un-courriel"}, {"panier": ""}, {"panier": "inconnu-3"}, {"panier": "poulet-bbq-1"}):
            r = faire([["garder", dict(OUI, **mauvais)]])
            self.assertEqual((r["sorties"][0]["ok"], r["contacts"]), (False, {}), mauvais)
        r = faire([["garder", dict(OUI, panier="runner-100-99.peluche-toby-2.inconnu-1")]])
        self.assertEqual(r["contacts"]["parent@x.ca"]["attributes"]["DG_PANIER"], "runner-100-10.peluche-toby-2")

    def test_stop_dany_game_rien(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]], contacts={"parent@x.ca": {"attributes": {"DG_STOP": "2027-01-02T10:00:00Z"}, "listIds": []}})
        self.assertTrue(r["sorties"][0]["ok"])
        self.assertEqual((r["contacts"]["parent@x.ca"]["attributes"], r["envois"]), ({"DG_STOP": "2027-01-02T10:00:00Z"}, []))

    def test_stop_dany_game_apres_la_demande(self):
        r = faire([["garder", OUI]])
        c = r["contacts"]
        c["parent@x.ca"]["attributes"]["DG_STOP"] = "2027-01-02T10:00:00Z"
        r = faire([["rappels", T0 + J]], contacts=c, listes=r["listes"], attributs=sorted(CHAMPS))
        self.assertEqual(r["envois"], [])

    def test_desabonne_rien(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]], contacts={"parent@x.ca": {"emailBlacklisted": True, "attributes": {}, "listIds": []}})
        self.assertTrue(r["sorties"][0]["ok"])                                       # on ne dit pas qui est désabonné
        self.assertEqual((r["contacts"]["parent@x.ca"]["attributes"], r["envois"]), ({}, []))


class Interrupteur(unittest.TestCase):
    def test_eteint(self):
        for m in (None, "", "arret", "compte", "oui"):
            env = {k: v for k, v in ENV.items() if k != "COURRIELS_PANIER"}
            if m is not None:
                env["COURRIELS_PANIER"] = m
            r = faire([["garder", OUI], ["rappels", T0 + J]], env=env)
            self.assertEqual((r["sorties"][0]["ok"], r["contacts"], r["envois"], r["appels"]), (False, {}, [], []), m)

    def test_sans_cle_rien(self):
        for cle in ("", "court"):
            r = faire([["garder", OUI], ["rappels", T0 + J]], env=dict(ENV, COURRIELS_CLE=cle))
            self.assertEqual((r["sorties"][0]["ok"], r["contacts"], r["envois"]), (False, {}, []), cle)

    def test_essai_seulement_l_adresse_d_essai(self):
        env = dict(ENV, COURRIELS_PANIER="essai")
        r = faire([["garder", OUI], ["garder", dict(OUI, courriel="essai@x.ca")], ["rappels", T0 + J]], env=env)
        self.assertEqual((r["sorties"][0]["ok"], r["sorties"][1]["ok"]), (False, True))
        self.assertEqual(list(r["contacts"]), ["essai@x.ca"])
        self.assertEqual(envois(r), [("essai@x.ca", "[ESSAI] RUNNER 100 est encore dans votre panier")])

    def test_essai_ignore_les_autres_contacts_de_la_liste(self):
        env = dict(ENV, COURRIELS_PANIER="essai")
        autre = {"autre@x.ca": {"attributes": {"DG_PANIER": "runner-100-1", "DG_PANIER_DATE": str(T0), "DG_PANIER_RAPPELS": ""}, "listIds": [7]}}
        r = faire([["rappels", T0 + J]], env=env, contacts=autre, listes=[{"id": 7, "name": LISTE}])
        self.assertEqual(r["envois"], [])

    def test_essai_sans_adresse_rien(self):
        env = dict({k: v for k, v in ENV.items() if k != "COURRIELS_ESSAI"}, COURRIELS_PANIER="essai")
        r = faire([["garder", OUI], ["rappels", T0 + J]], env=env)
        self.assertEqual((r["contacts"], r["envois"]), ({}, []))

    def test_les_interrupteurs_sont_separes(self):
        r = faire([["garder", OUI]], env=dict({k: v for k, v in ENV.items() if k != "COURRIELS_PANIER"}, NOUVEAUTES="marche", LISTE_ACHETEURS="marche"))
        self.assertEqual(r["contacts"], {})


class Rappels(unittest.TestCase):
    def deux(self, **opt):
        return faire([["garder", OUI], ["rappels", T0 + 1800], ["rappels", T0 + J], ["rappels", T0 + 2 * J], ["rappels", T0 + 3 * J + 100],
                      ["rappels", T0 + 5 * J], ["rappels", T0 + 9 * J]], **opt)

    def test_deux_rappels_au_plus_puis_efface(self):
        r = self.deux()
        self.assertEqual(envois(r), [("parent@x.ca", "RUNNER 100 est encore dans votre panier"), ("parent@x.ca", "Dernier rappel pour votre panier")])
        c = r["contacts"]["parent@x.ca"]
        self.assertEqual(c["listIds"], [])                                           # effacé après le 2e rappel
        self.assertEqual({k: c["attributes"][k] for k in CHAMPS}, {k: "" for k in CHAMPS})

    def test_pas_avant_une_heure(self):
        r = faire([["garder", OUI], ["rappels", T0 + 1800]])
        self.assertEqual(r["envois"], [])

    def test_le_rappel_2_environ_2_jours_apres(self):
        r = faire([["garder", OUI], ["rappels", T0 + 3600], ["rappels", T0 + 3600 + J], ["rappels", T0 + 3600 + 2 * J]])
        self.assertEqual([e["subject"] for e in r["envois"]], ["RUNNER 100 est encore dans votre panier", "Dernier rappel pour votre panier"])
        self.assertEqual(len(faire([["garder", OUI], ["rappels", T0 + 3600], ["rappels", T0 + 3600 + J]])["envois"]), 1)

    def test_achete_entre_temps(self):
        r = self.deux(achats={"parent@x.ca": T0 + 3600})
        self.assertEqual(r["envois"], [])
        self.assertEqual(r["contacts"]["parent@x.ca"]["listIds"], [])

    def test_stripe_en_panne_on_attend(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]], stripe_panne=True)
        self.assertEqual((r["envois"], r["contacts"]["parent@x.ca"]["attributes"]["DG_PANIER_RAPPELS"]), ([], ""))

    def test_desabonne_apres_la_demande(self):
        r = faire([["garder", OUI]])
        c = r["contacts"]
        c["parent@x.ca"]["emailBlacklisted"] = True
        r = faire([["rappels", T0 + J]], contacts=c, listes=r["listes"], attributs=sorted(CHAMPS))
        self.assertEqual(r["envois"], [])
        self.assertEqual(r["contacts"]["parent@x.ca"]["listIds"], [])

    def test_efface_apres_30_jours(self):
        vieux = {"v@x.ca": {"attributes": {"DG_PANIER": "runner-100-1", "DG_PANIER_DATE": str(T0 - 31 * J), "DG_PANIER_RAPPELS": "1|T1|%d" % (T0 - 30 * J)}, "listIds": [7]}}
        r = faire([["rappels", T0]], contacts=vieux, listes=[{"id": 7, "name": LISTE}])
        self.assertEqual((r["envois"], r["contacts"]["v@x.ca"]["listIds"], r["contacts"]["v@x.ca"]["attributes"]["DG_PANIER"]), ([], [], ""))

    def test_jamais_deux_fois_meme_si_deux_taches(self):
        r = faire([["garder", OUI], ["rappels", T0 + J], ["rappels", T0 + J]])
        self.assertEqual(len(r["envois"]), 1)

    def test_une_autre_tache_a_pris_la_main(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]], course=True)
        self.assertEqual(r["envois"], [])

    def test_relu_juste_avant_d_ecrire(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]], bouge="1|AUTRE|%d" % (T0 + J))
        self.assertEqual(r["envois"], [])
        self.assertEqual(r["contacts"]["parent@x.ca"]["attributes"]["DG_PANIER_RAPPELS"], "1|AUTRE|%d" % (T0 + J))

    def test_plafond_du_jour(self):
        ops = [["garder", dict(OUI, courriel="p%d@x.ca" % i)] for i in range(30)] + [["rappels", T0 + J, 5]]
        r = faire(ops, aujourdhui=["a@x.ca", "b@x.ca", "c@x.ca"])
        self.assertEqual(len(r["envois"]), 20 - 3 - 5)

    def test_le_plafond_compte_seulement_dany_game(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]])
        self.assertTrue(any("tags=dg-suite" in a for a in r["appels"]), r["appels"])

    def test_refus_de_brevo(self):
        r = faire([["garder", OUI], ["rappels", T0 + J]], refus=429)
        self.assertEqual(r["contacts"]["parent@x.ca"]["attributes"]["DG_PANIER_RAPPELS"], "")    # réessayé plus tard
        r = faire([["garder", OUI], ["rappels", T0 + J]], refus=400)
        self.assertTrue(r["contacts"]["parent@x.ca"]["attributes"]["DG_PANIER_RAPPELS"].startswith("1|"))  # pas en boucle

    def test_jours_de_fete(self):
        # 25/12/2026 midi à Montréal, puis 24, 26/12 et 1/01/2027 ; le 27/12 ça repart
        noel = 1798218000
        for t in (noel - J, noel, noel + J, noel + 7 * J):
            self.assertEqual(faire([["garder", OUI, t - J], ["rappels", t]])["envois"], [], t)
        self.assertEqual(len(faire([["garder", OUI, noel + J], ["rappels", noel + 2 * J]])["envois"]), 1)

    def test_desabonnement_dans_chaque_rappel(self):
        r = self.deux()
        for e in r["envois"]:
            self.assertEqual(e["headers"]["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click")
            self.assertRegex(e["headers"]["List-Unsubscribe"], r"^<https://www\.danygamecollection\.com/api/contact\?action=stop&jeton=[^>]+>$")
            self.assertIn("https://www.danygamecollection.com/desabonnement/?jeton=", e["htmlContent"])
            self.assertNotIn("parent@x.ca", e["headers"]["List-Unsubscribe"])          # le courriel n'est jamais dans l'adresse en clair
            self.assertIn("dg-suite", e["tags"])

    def test_la_liste_et_les_champs_sont_crees_une_fois(self):
        r = faire([["garder", OUI], ["garder", dict(OUI, courriel="b@x.ca")]])
        self.assertEqual(sorted(r["crees"]), sorted(["liste:" + LISTE] + list(CHAMPS)))

    def test_le_lien_rouvre_le_panier(self):
        r = faire([["garder", dict(OUI, panier="runner-100-1.peluche-toby-2")], ["rappels", T0 + J]])
        h = r["envois"][0]["htmlContent"]
        self.assertIn("https://www.danygamecollection.com/?panier=runner-100-1.peluche-toby-2&amp;utm_source=courriel&amp;utm_campaign=relance#panier", h)


class Robots(unittest.TestCase):
    def test_plafond_des_nouveaux_par_jour(self):
        ops = [["garder", dict(OUI, courriel="p%d@x.ca" % i)] for i in range(45)]
        r = faire(ops)
        self.assertEqual([s["ok"] for s in r["sorties"]], [True] * 40 + [False] * 5)
        self.assertEqual(len(r["contacts"]), 40)

    def test_un_client_deja_garde_peut_changer_son_panier(self):
        ops = [["garder", dict(OUI, courriel="p%d@x.ca" % i)] for i in range(40)] + [["garder", dict(OUI, courriel="p3@x.ca", panier="dragonsdeal-2")]]
        r = faire(ops)
        self.assertTrue(r["sorties"][-1]["ok"])
        self.assertEqual(r["contacts"]["p3@x.ca"]["attributes"]["DG_PANIER"], "dragonsdeal-2")

    def test_le_plafond_lit_toute_la_liste(self):
        r = faire([["garder", dict(OUI, courriel="p%d@x.ca" % i)] for i in range(45)], page=7)
        self.assertEqual([s["ok"] for s in r["sorties"]], [True] * 40 + [False] * 5)

    def test_le_lendemain_on_peut_de_nouveau(self):
        ops = [["garder", dict(OUI, courriel="p%d@x.ca" % i)] for i in range(40)] + [["garder", dict(OUI, courriel="neuf@x.ca"), T0 + J + 1]]
        self.assertTrue(faire(ops)["sorties"][-1]["ok"])


def courriel(articles, n=1):
    return js("""print(JSON.stringify(require("./_courriels.js").panier({ articles: %s, site: "https://www.danygamecollection.com", n: %d,
      lienStop: "https://www.danygamecollection.com/desabonnement/?jeton=J" })))""" % (json.dumps(articles), n))


class Courriels(unittest.TestCase):
    ADRESSE = "Dany Game Collection · Ready Go Game (10985139 Canada Inc.), 1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6"

    def test_rappel_1(self):
        m = courriel([{"id": "runner-100", "qte": 1}])
        self.assertEqual(m["sujet"], "RUNNER 100 est encore dans votre panier")
        for t in ("Votre panier est gardé", "Vous nous avez demandé de vous le rappeler. Reprenez où vous étiez, quand vous voulez.",
                  "Reprendre mon panier", "24,95 $", "Livraison gratuite dès 35 $ d'achat", "Prix avant taxes."):
            self.assertIn(t, m["texte"], t)
        self.assertIn("Reprenez où vous étiez, quand vous voulez.", m["html"])

    def test_sujet_au_pluriel(self):
        self.assertEqual(courriel([{"id": "runner-100", "qte": 1}, {"id": "dragonsdeal", "qte": 1}])["sujet"], "RUNNER 100 et Dragons Deal sont encore dans votre panier")
        self.assertEqual(courriel([{"id": "runner-100", "qte": 1}, {"id": "dragonsdeal", "qte": 1}, {"id": "peluche-toby", "qte": 1}])["sujet"],
                         "RUNNER 100, Dragons Deal et Peluche Toby sont encore dans votre panier")

    def test_prix_des_lots_comme_le_panier(self):
        m = courriel([{"id": "runner-100", "qte": 1}, {"id": "dragonsdeal", "qte": 1}])
        self.assertIn("Lot de 2 jeux", m["texte"])
        self.assertRegex(m["texte"], r"RUNNER 100 : 19,9[78] \$")
        self.assertIn("39,95 $", m["texte"])                                        # le total du lot
        self.assertIn("Livraison gratuite.", m["texte"])                             # 39,95 $ ≥ 35 $
        m = courriel([{"id": "runner-100", "qte": 4}, {"id": "peluche-toby", "qte": 1}])
        self.assertIn("RUNNER 100 × 4 : 74,95 $", m["texte"])
        self.assertIn("Peluche Toby : 19,99 $", m["texte"])

    def test_rappel_2(self):
        m = courriel([{"id": "runner-100", "qte": 1}], 2)
        self.assertEqual(m["sujet"], "Dernier rappel pour votre panier")
        for t in ("Vous hésitez encore ?", "C'est normal de vouloir réfléchir. Voici ce qu'on nous demande souvent.",
                  "Expédié du Québec", "En 3 à 7 jours ouvrables, avec Postes Canada.", "Livraison gratuite dès 35 $", "Sinon 5,99 $.",
                  "Annulation possible", "Revoir mon panier", "C'est notre dernier rappel pour ce panier."):
            self.assertIn(t, m["texte"], t)

    def test_annulation_comme_la_faq(self):
        """Lucas (28/12) : le rappel 2 ne promet rien de plus que la FAQ (« remise au transporteur »)."""
        m = courriel([{"id": "runner-100", "qte": 1}], 2)
        self.assertIn("Tant que votre commande n'a pas encore été remise au transporteur.", m["texte"])
        self.assertIn("tant que celle-ci n’a pas encore été remise au transporteur", lire("outils/contenu.py"))

    def test_livraison_suit_le_reglage(self):
        L = json.loads(re.search(r"const LIVRAISON = (\{.*?\});", lire("api/_livraison.js")).group(1))
        self.assertEqual((L["prix"], L["gratuit_des"]), (599, 3500))               # sinon changer les textes du rappel 2

    def test_pied(self):
        for n in (1, 2):
            m = courriel([{"id": "runner-100", "qte": 1}], n)
            for t in (m["html"], m["texte"]):
                self.assertIn("Vous recevez ce courriel parce que vous nous avez demandé de garder votre panier.", t)
                self.assertIn("Me désabonner", t)
                self.assertIn("Une question ? Répondez simplement à ce courriel.", t)
                self.assertIn(self.ADRESSE, t)
                self.assertIn("/desabonnement/?jeton=J", t)
            self.assertIn("#0b0a09", m["html"])                                      # les couleurs de Dany Game
            self.assertNotRegex(m["texte"] + m["html"], r"(?i)\btu\b|\bton\b|\btes\b")  # vouvoiement

    def test_rien_si_vide(self):
        self.assertIsNone(courriel([]))


class Branchements(unittest.TestCase):
    def test_aucune_nouvelle_fonction_vercel(self):
        import pathlib
        api = pathlib.Path(__file__).resolve().parent.parent / "api"
        self.assertEqual(len([p for p in api.glob("*.js") if not p.name.startswith("_")]), 12)

    def test_la_tache_chaque_heure_de_jour(self):
        v = json.loads(lire("vercel.json"))
        crons = {c["path"]: c["schedule"] for c in v["crons"]}
        self.assertEqual(crons["/api/registre?action=rappels"], "0 13-23 * * *")      # 8 h à 18 h à Montréal (hiver)
        self.assertEqual(v["functions"]["api/registre.js"]["maxDuration"], 60)

    def test_la_tache_est_protegee(self):
        code = """var R = require("./registre.js"), S = [];
[["Bearer " + "s".repeat(20), "rappels"], ["Bearer faux", "rappels"], ["", "rappels"], ["Bearer " + "s".repeat(20), "remplir"]].forEach(function (x) {
  S.push(R.autorise({ headers: { authorization: x[0] } }, x[1])); });
print(JSON.stringify(S));"""
        self.assertEqual(js(code, {"CRON_SECRET": "s" * 20}), [True, False, False, False])

    def test_la_tache_rend_des_nombres(self):
        code = """var res = faux_res(); attendre(require("./registre.js")({ method: "GET", query: { action: "rappels" }, headers: { authorization: "Bearer " + "s".repeat(20) } }, res));
print(JSON.stringify(res.corps));"""
        self.assertEqual(executer(code, {"CRON_SECRET": "s" * 20}, {}), {"mode": "arret", "gardes": 0, "rappel1": 0, "rappel2": 0, "achete": 0, "efface": 0, "echecs": 0})


if __name__ == "__main__":
    unittest.main()
