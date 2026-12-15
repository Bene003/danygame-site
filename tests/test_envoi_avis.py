"""15/12 : l'envoi unique des demandes d'avis. ESSAI par défaut, jamais deux fois, rien de personnel en réponse."""
import json
import unittest

from aide import js
from test_demande_avis import J, T, vente
from test_diag_commandes import ENV, REESSAI


def v(num, jours, panier, courriel, envoi="E1", **k):
    s = vente(num, jours, panier, courriel, envoi, **k)
    s["id"] = "cs_live_xxxx" + num
    return s


VENTES = [v("AAAAAAA1", 8, "toby-1", "a@x.ca", boutique=""), v("AAAAAAA2", 8, "dragonsdeal-1", "b@x.ca"),
          v("AAAAAAA3", 8, "peluche-leon-1.dragonsdeal-1", "c@x.ca"), v("AAAAAAA4", 8, "toby-1", "d@x.ca", "E2", boutique=""),
          v("AAAAAAA5", 3, "toby-1", "e@x.ca", boutique=""), v("AAAAAAA6", 8, "toby-1", "f@x.ca", nom="Daniel Dubé", boutique=""),
          v("AAAAAAA7", 8, "toby-1", "stop@x.ca", boutique=""), v("AAAAAAA8", 8, "toby-1", "deja@x.ca", boutique="")]
VENTES.append(v("AAAAAAA9", 8, "toby-1", "en@x.ca", boutique=""))
VENTES[-1]["metadata"]["langue"] = "en"
ENVOIS = [{"id": "E1", "status": "delivered"}, {"id": "E2", "status": "in_transit"},
          {"id": "E3", "status": "delivered", "order_id": "WC-4180", "to_email": "wc@x.ca", "to_name": "Zoe T", "description": "1 Dany Game Collection : 1 x RUNNER 100"},
          {"id": "E4", "status": "delivered", "order_id": "WC-4178", "to_email": "A@x.ca", "to_name": "Alex T", "description": "1 x Miss Cucaracha"},
          {"id": "E6", "status": "delivered", "order_id": "WC-4177", "to_email": "manuel@x.ca", "to_name": "Lou T", "description": "2 x RUNNER 100"},
          {"id": "E5", "status": "delivered", "order_id": "WC-4190", "to_email": "m@videotro.ca", "to_name": "Max T"}]
TOUS = ["NB-AAAAAAA1", "DG-AAAAAAA2", "DG-AAAAAAA3", "NB-AAAAAAA4", "NB-AAAAAAA5", "NB-AAAAAAA6", "NB-AAAAAAA7", "NB-AAAAAAA8", "WC-4180", "WC-4178", "WC-4190", "WC-4177", "NB-ZZZZZZZZ", "NB-AAAAAAA9"]


def appel(corps, auth="Bearer une-cle-assez-longue", panne=False, refus=0):
    faux = """function (url, o) { o = o || {}; url = String(url); var d = {}, st = 200, post = o.method === "POST";
      if (/api\\.stripe/.test(url) && post) MARQUES.push(url.split("/").pop());
      else if (/api\\.stripe/.test(url)) d = { data: %s, has_more: false };
      else if (/chitchats/.test(url)) d = %s;
      else if (/smtp\\/email/.test(url)) { ENVOIS.push(JSON.parse(o.body)); if (ENVOIS.length === 2 && %s) st = REFUS; }
      else if (/tags=avis/.test(url)) { if (%s) st = 400; LUS++; d = { events: [{ event: "requests", email: "Deja@x.ca" }] }; }
      else if (/contacts\\/stop/.test(url)) d = { emailBlacklisted: true };
      else st = 404;
      return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } }, json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } }); }""" % (
        json.dumps(VENTES), json.dumps(ENVOIS), json.dumps(refus), json.dumps(panne))
    return js("""Date.now = function () { return %d; }; var LUS = 0, REFUS = %d, MARQUES = [], ENVOIS = [], res = faux_res();
var r = attendre(require("./wc-commandes.js")({ method: "POST", headers: { authorization: %s }, body: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: r.e || null, marques: MARQUES, lus: LUS, envois: ENVOIS.map(function (m) { return { a: m.to[0].email, de: m.sender.name, s: m.subject, t: m.textContent, tags: m.tags }; }) }))""" % (
        T * 1000, refus, json.dumps(auth), json.dumps(corps)), dict(ENV, STRIPE_SECRET_KEY="sk_x", BREVO_EXPEDITEUR="info@x.ca"), fetch=faux, remplacer={"_reessai.js": REESSAI})


class EnvoiUnique(unittest.TestCase):
    def test_essai_par_defaut(self):
        for corps in ({"action": "avis", "numeros": TOUS}, {"action": "avis", "numeros": TOUS, "envoyer": "true"}):
            r = appel(corps)
            self.assertEqual((r["e"], r["envois"], r["marques"], r["corps"]["essai"]), (None, [], [], True))
        self.assertEqual(r["corps"]["etats"], {
            "NB-AAAAAAA1": "à envoyer (Pop’nDance : toby)", "DG-AAAAAAA2": "à envoyer (Dany Game Collection : dragonsdeal)", "DG-AAAAAAA3": "à envoyer (Pop’nDance : leon+dragonsdeal)",
            "NB-AAAAAAA4": "pas livrée", "NB-AAAAAAA5": "moins de 5 jours", "NB-AAAAAAA6": "écartée : test", "NB-AAAAAAA7": "STOP",
            "NB-AAAAAAA8": "déjà demandé", "WC-4180": "à envoyer (Dany Game Collection : runner-100)", "WC-4178": "même personne",
            "WC-4190": "à envoyer (Dany Game Collection : jeu inconnu)", "WC-4177": "à envoyer (Dany Game Collection : runner-100)", "NB-ZZZZZZZZ": "introuvable",
            "NB-AAAAAAA9": "en attente : modèle en pas encore approuvé"})
        t = json.dumps(r["corps"])
        for x in ("@", "Alex", "Zoe"):
            self.assertNotIn(x, t)

    def test_envoi(self):
        r = appel({"action": "avis", "numeros": TOUS, "envoyer": True})
        self.assertEqual([(e["a"], e["de"]) for e in r["envois"]], [("a@x.ca", "Pop’nDance"), ("b@x.ca", "Dany Game Collection"), ("c@x.ca", "Pop’nDance"), ("wc@x.ca", "Dany Game Collection"), ("m@videotron.ca", "Dany Game Collection"), ("manuel@x.ca", "Dany Game Collection")])
        self.assertEqual(r["marques"], ["pi_AAAAAAA1", "pi_AAAAAAA2", "pi_AAAAAAA3"])
        self.assertEqual(r["envois"][0]["s"], "Ton avis sur Toby ?")
        self.assertIn("/compagnon-leon.html", r["envois"][2]["t"])
        self.assertIn("Merci Zoe", r["envois"][3]["t"])
        self.assertIn("jeu=runner-100", r["envois"][3]["t"])
        for e in r["envois"]:
            self.assertEqual(e["tags"], ["avis", "avis-unique"])                      # les robots quotidiens cherchent « avis »

    def test_exemples_a_notre_boite_seulement(self):
        r = appel({"action": "avis", "exemple": True, "numeros": TOUS, "envoyer": True})
        self.assertEqual([(e["a"], e["de"], e["tags"]) for e in r["envois"]], [("info@novabellax7.com", "Pop’nDance", ["exemple-avis"]), ("info@novabellax7.com", "Dany Game Collection", ["exemple-avis"])])
        self.assertEqual(r["marques"], [])

    def test_brevo_en_panne_rien_ne_part(self):
        r = appel({"action": "avis", "numeros": TOUS, "envoyer": True}, panne=True)
        self.assertEqual((r["envois"], r["marques"]), ([], []))
        self.assertEqual(r["corps"], {"erreur": "Brevo 400 (historique des courriels)", "rien_parti": True})

    def test_une_seule_lecture_de_l_historique(self):
        """15/12, l'essai réel : Brevo n'accepte que 5 lectures par minute, et on en faisait une par cliente."""
        self.assertEqual(appel({"action": "avis", "numeros": TOUS})["lus"], 1)

    def test_panne_au_milieu_jamais_deux_fois(self):
        # 2e envoi : Brevo tombe (503). On ne sait pas s'il est parti : aucune nouvelle tentative, et on s'arrête là.
        r = appel({"action": "avis", "numeros": TOUS, "envoyer": True}, refus=503)
        self.assertEqual([e["a"] for e in r["envois"]], ["a@x.ca", "b@x.ca"])
        self.assertEqual(r["corps"]["etats"], {"NB-AAAAAAA1": "envoyé (Pop’nDance : toby)", "DG-AAAAAAA2": "INCERTAIN : Brevo 503"})
        self.assertEqual(r["marques"], ["pi_AAAAAAA1"])
        # refus net (400) : sûrement pas parti, on le dit et on continue
        r = appel({"action": "avis", "numeros": TOUS, "envoyer": True}, refus=400)
        self.assertEqual(r["corps"]["etats"]["DG-AAAAAAA2"], "pas envoyé : refusé par Brevo (400)")
        self.assertEqual(len(r["envois"]), 6)
        self.assertNotIn("pi_AAAAAAA2", r["marques"])

    def test_protege_et_borne(self):
        self.assertEqual(appel({"action": "avis", "numeros": TOUS}, auth="Bearer mauvaise-cle-longue")["statut"], 401)
        for mauvais in ([], ["a@x.ca"], ["WC-%d" % n for n in range(4000, 4016)]):
            self.assertIn("erreur", appel({"action": "avis", "numeros": mauvais, "envoyer": True})["corps"])


if __name__ == "__main__":
    unittest.main()
