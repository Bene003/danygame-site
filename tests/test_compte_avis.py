"""15/12 : le compte des clients à qui demander un avis (/api/diag-commandes?avis=1). LECTURE SEULE, des nombres seulement."""
import json
import unittest

from aide import js
from test_diag_commandes import ENV, REESSAI

T = 1797300000
J = 86400


def vente(i, courriel, boutique, panier, jours, envoi=None, demande=False, nom="Alex T", rembourse=False, **plus):
    m = {}
    if envoi:
        m["chitchats"] = envoi
    if demande:
        m["avis_demande"] = "1"
    if i in (1, 2):
        m["chitchats_etiquette"] = "1"                                       # 1 : étiquette sans numéro envoyé ; 2 : envoyé
    if i == 2:
        m["suivi_envoye"] = "1"
    return dict({"id": f"cs_live_{i}", "livemode": True, "payment_status": "paid", "created": T - jours * J,
                 "customer_details": {"email": courriel, "name": nom}, "metadata": {"boutique": boutique, "panier": panier},
                 "payment_intent": {"metadata": m, "latest_charge": {"amount": 100, "amount_refunded": 100 if rembourse else 0, "refunded": rembourse}}}, **plus)


SESSIONS = [
    vente(1, "a@example.com", "", "toby-1", 8, "E1"),
    vente(2, "A@example.com ", "danygame", "dragonsdeal-1", 6, "E2"),            # la même personne, sur l'autre site
    vente(3, "b@example.com", "", "bongo-2", 15, "E1", demande=True),            # déjà demandé (marque Stripe)
    vente(4, "c@example.com", "", "toby-1.runner-100-1", 9),                     # pas d'envoi connu
    vente(5, "d@example.com", "danygame", "peluche-toby-1", 7, "E1"),            # bloquée chez Brevo
    vente(6, "e@example.com", "", "toby-1", 4, "E1"),                            # trop récent
    vente(7, "f@example.com", "", "toby-1", 10, "E1", rembourse=True),
    vente(8, "g@example.com", "", "toby-1", 10, "E1", nom="Daniel Dubé"),
    vente(9, "h@example.com", "", "leon-1", 30, "E1"),                           # plus de 21 jours, jamais demandé
    vente(10, "i@example.com", "", "leon-1", 10, "E1", payment_status="unpaid"),
    vente(11, "j@example.com", "", "leon-1", 16, "E1"),                          # déjà demandé (Brevo seulement)
]
ENVOIS = [{"id": "E1", "status": "delivered", "order_id": "NB-1"}, {"id": "E2", "status": "in_transit", "order_id": "DG-2"},
          {"id": "E3", "status": "delivered", "order_id": "WC-4180"}]
AVIS = [{"event": e, "email": "j@example.com", "messageId": "m1", "date": "2026-12-14T15:00:01Z", "tags": ["avis"]} for e in ("requests", "delivered", "opened", "opened", "clicks")]
WC = [{"event": "requests", "email": "info@novabellax7.com", "tags": ["dg-recu-wc", "dg-recu-wc-4180"]},      # notre copie cachée
      {"event": "requests", "email": "k@example.com", "tags": ["dg-recu-wc", "dg-recu-wc-4180"]},
      {"event": "requests", "email": "z@example.com", "tag": '["dg-recu-wc","dg-recu-wc-4173"]'},
      {"event": "requests", "email": "l@example.com", "tag": '["dg-recu-wc","dg-recu-wc-4181"]'}]       # 4173 : un test

FAUX = """function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET" });
  var d = {}, st = 200;
  if (/stripe\\.com.*checkout\\/sessions/.test(url)) d = { data: %s, has_more: false };
  else if (/chitchats\\.com.*\\/shipments\\?/.test(url)) d = %s;
  else if (/tags=avis/.test(url)) d = { events: %s };
  else if (/tags=dg-recu-wc/.test(url)) d = { events: %s };
  else if (/tags=relance2/.test(url)) d = { events: [{ event: "requests", email: "x@example.com", date: "2026-12-13T15:00:00Z" }] };
  else if (/blockedContacts/.test(url)) d = { contacts: [{ email: "d@example.com" }] };
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""" % tuple(json.dumps(x) for x in (SESSIONS, ENVOIS, AVIS, WC))


def appel(auth="Bearer une-cle-assez-longue"):
    return js("""Date.now = function () { return %d; };
var res = faux_res();
var x = attendre(require("./diag-commandes.js")({ method: "GET", headers: { authorization: %s }, query: { avis: "1" } }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, appels: APPELS }))""" % (T * 1000, json.dumps(auth)),
              dict(ENV, STRIPE_SECRET_KEY="sk_x"), fetch=FAUX, remplacer={"_reessai.js": REESSAI})


class CompteAvis(unittest.TestCase):
    def test_les_nombres(self):
        r = appel()
        self.assertEqual((r["statut"], r["e"]), (200, None), r["corps"])
        c = r["corps"]
        self.assertEqual(c["ecartes"], {"tests": 1, "remboursees": 1, "sans_courriel": 0, "moins_de_5_jours": 1})
        e = c["ensemble"]
        # a (2 sites = 1 seul courriel), b, c, d, h, j, k, l (étiquettes Brevo en un seul texte)
        self.assertEqual((e["commandes"], e["clients"], e["deja_demande"], e["stop_ou_bloques"], e["a_ecrire"]), (9, 8, 2, 1, 5))
        self.assertEqual((e["a_ecrire_dont_livres"], e["a_ecrire_dont_pas_livres"]), (3, 2))
        self.assertEqual((c["popndance"]["clients"], c["danygame"]["clients"], c["danygame"]["dont_ancienne_boutique"]), (5, 4, 2))
        self.assertEqual(c["numero_de_suivi_jamais_envoye"], {"popndance": 1, "danygame": 0})
        self.assertEqual(c["popndance"]["par_genre"]["mixte"]["commandes"], 1)
        self.assertEqual({k: v["commandes"] for k, v in c["danygame"]["par_genre"].items()}, {"peluches": 1, "jeux": 3})
        d = c["demandes_avis"]
        self.assertEqual((d["envoyees"], d["remises"], d["ouvertes"], d["cliquees"]), (1, 1, 1, 1))
        self.assertEqual(c["plus_de_21_jours_jamais_demandes"], 1)
        self.assertTrue(c["stripe_complet"])

    def test_rien_de_personnel_et_lecture_seule(self):
        r = appel()
        t = json.dumps(r["corps"])
        for interdit in ("@", "Alex", "cs_live", "NB-", "DG-", "WC-"):
            self.assertNotIn(interdit, t)
        self.assertEqual({a["methode"] for a in r["appels"]}, {"GET"})

    def test_protegee(self):
        r = appel("Bearer mauvaise-cle-longue")
        self.assertEqual((r["statut"], r["appels"]), (401, []))


if __name__ == "__main__":
    unittest.main()
