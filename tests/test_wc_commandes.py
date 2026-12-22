"""08/12 (étape 2 du tri) : /api/wc-commandes — reçus des commandes WooCommerce (une fois chacun, au cent près), envois
Chit Chats préparés SANS achat, achat seulement sous le prix montré, puis le courriel de suivi. Protégé par DIAG_CLE."""
import json
import unittest

from aide import js, lire

ENV = {"DIAG_CLE": "une-cle-assez-longue", "BREVO_API_KEY": "xkeysib-x", "BREVO_EXPEDITEUR": "info@novabellax7.com",
       "COURRIEL_BOUTIQUE": "daniel@example.com, info@novabellax7.com", "CHITCHATS_CLIENT_ID": "123", "CHITCHATS_ACCESS_TOKEN": "tok"}
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")


def commande(numero="4196", produits=(("RUNNER 100", 2),), total=4358):
    return {"numero": numero, "date": "2026-12-07 15:42:55", "prenom": "Alex", "nom": "Exemple", "courriel": "client@example.com",
            "telephone": "5145550000", "adresse": {"line1": "1 rue Test", "city": "Laval", "state": "QC", "postal_code": "H7A1A1"},
            "produits": [{"nom": n, "qte": q} for n, q in produits], "total": total}


def faux(deja=False, existe=False, prix="12.40", achete=False):
    return r"""function (url, o) {
  o = o || {}; url = String(url); APPELS.push({ url: url, methode: o.method || "GET", corps: o.body || "" });
  if (typeof ACHAT === "undefined") ACHAT = %s;
  if (typeof LISTE_EN_PLUS === "undefined") LISTE_EN_PLUS = [{ id: "A1", order_id: "WC-4195", postage_label_pdf_url: "https://cc/1.pdf" },
    { id: "A2", order_id: "WC-4170", postage_label_pdf_url: "https://cc/2.pdf" }, { id: "A3", order_id: "WC-4100" }, { id: "A4", order_id: "NB-X", postage_label_pdf_url: "https://cc/3.pdf" }];
  var d = {}, st = 200, h = {};
  var envoi = function () { return { id: "S9", order_id: "WC-4196", status: ACHAT ? "ready" : "pending",
    rates: [{ postage_type: "chit_chats_canada_tracked", postage_description: "Chit Chats Canada Tracked", payment_amount: "%s", tracking_type_description: "Tracked" }],
    postage_label_pdf_url: ACHAT ? "https://chitchats.com/l.pdf" : null, carrier_tracking_code: ACHAT ? "7777" : null, payment_amount: "%s" }; };
  if (/statistics\/events/.test(url)) d = { events: %s };
  else if (/smtp\/email/.test(url)) { st = 201; d = { messageId: "m" }; }
  else if (/\/shipments\?/.test(url)) d = %s.concat(LISTE_EN_PLUS);
  else if (/\/shipments$/.test(url) && o.method === "POST") { st = 201; d = { shipment: { id: "S9" } }; h.location = "/shipments/S9"; }
  else if (/\/shipments\/S9\/buy/.test(url)) { ACHAT = true; d = {}; }
  else if (/\/shipments\/S9/.test(url)) d = { shipment: envoi() };
  else st = 599;
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""" % ("true" if achete else "false", prix, prix, '[{ event: "requests" }]' if deja else "[]",
        '[{ id: "S9", order_id: "WC-4196" }]' if existe else "[]")


def appel(corps, **kw):
    r = js("""var res = faux_res();
var x = attendre(require("./wc-commandes.js")({ method: "POST", headers: { authorization: "Bearer une-cle-assez-longue" }, body: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, e: x.e || null, appels: APPELS }))""" % json.dumps(json.dumps(corps)),
           ENV, fetch=faux(**kw), remplacer={"_reessai.js": REESSAI})
    return r


def brevo(r):
    return [json.loads(a["corps"]) for a in r["appels"] if "smtp/email" in a["url"]]


class TestRecus(unittest.TestCase):
    def test_totaux_ligne_par_ligne(self):
        m = js('var W = require("./wc-commandes.js"); print(JSON.stringify([W.montants([{nom:"RUNNER 100",qte:1}]).total, '
               'W.montants([{nom:"RUNNER 100",qte:2}]).total, W.montants([{nom:"Dragons Deal",qte:1},{nom:"RUNNER 100",qte:1},{nom:"Miss Cucaracha",qte:1}]).total]))')
        self.assertEqual(m, [2179, 4358, 6537])                               # les totaux exacts du fichier WooCommerce

    def test_recu_une_fois(self):
        r = appel({"action": "recu", "commande": commande()})
        self.assertEqual((r["statut"], r["corps"]["etat"]), (200, "envoyé"), r)
        e = brevo(r)[0]
        self.assertEqual(e["subject"], "Votre reçu Dany Game Collection · commande 4196")
        self.assertIn("dg-recu-wc-4196", e["tags"])
        self.assertEqual([b["email"] for b in e["bcc"]], ["daniel@example.com", "info@novabellax7.com"])
        self.assertIn("43,58 $", e["htmlContent"])
        self.assertIn("img/courriel/runner-100.png", e["htmlContent"])
        r = appel({"action": "recu", "commande": commande()}, deja=True)
        self.assertEqual(r["corps"]["etat"], "déjà envoyé")
        self.assertFalse(brevo(r))

    def test_copie_seulement_a_info(self):
        r = appel({"action": "copie", "commande": commande(numero="4193", produits=(("RUNNER 100", 1),), total=2179)})
        self.assertEqual(r["corps"]["etat"], "copie envoyée à info@novabellax7.com", r)
        e = brevo(r)
        self.assertEqual((len(e), e[0]["to"]), (1, [{"email": "info@novabellax7.com"}]))
        self.assertNotIn("bcc", e[0])
        self.assertIn("21,79 $", e[0]["htmlContent"])

    def test_refus(self):
        r = appel({"action": "recu", "commande": commande(total=4359)})
        self.assertEqual((r["statut"], r["appels"]), (400, []))                # total faux : rien ne part
        for n in ("4177", "4173"):
            r = appel({"action": "recu", "commande": commande(numero=n)})
            self.assertEqual((r["statut"], r["appels"]), (409, []), n)       # pas de reçu : déjà envoyé (4177), test (4173)
        self.assertEqual(appel({"action": "preparer", "commande": commande(numero="4173")})["statut"], 409)
        r = appel({"action": "preparer", "commande": commande(numero="4177")})
        self.assertEqual(r["corps"]["etat"], "envoi créé, PAS acheté")        # 4177 : son étiquette, oui


class TestEtiquettes(unittest.TestCase):
    def test_envoyer_les_etiquettes(self):
        r = appel({"action": "envoyer_etiquettes"})
        self.assertEqual((r["corps"]["etat"], r["corps"]["etiquettes"]), ("envoyé", 2), r)
        e = brevo(r)[0]
        self.assertEqual([t["email"] for t in e["to"]], ["daniel@example.com", "info@novabellax7.com"])
        self.assertEqual(e["attachment"], [{"url": "https://cc/1.pdf", "name": "etiquette-WC-4195.pdf"}, {"url": "https://cc/2.pdf", "name": "etiquette-WC-4170.pdf"}])
        self.assertIn("WC-4170 : https://cc/2.pdf", e["textContent"])         # les liens aussi, si les pièces jointes manquent
        self.assertFalse([a for a in r["appels"] if "/buy" in a["url"]])      # aucun achat

    def test_preparer_sans_acheter(self):
        r = appel({"action": "preparer", "commande": commande()})
        self.assertEqual(r["corps"]["etat"], "envoi créé, PAS acheté", r)
        self.assertEqual(r["corps"]["prix"], 12.4)
        self.assertFalse([a for a in r["appels"] if "/buy" in a["url"]])
        post = [json.loads(a["corps"]) for a in r["appels"] if a["methode"] == "POST" and "chitchats" in a["url"]][0]
        self.assertEqual((post["order_id"], post["weight"], post["size_x"], post["size_y"], post["size_z"]), ("WC-4196", 350, 31, 25, 3.8))
        r = appel({"action": "preparer", "commande": commande()}, existe=True)
        self.assertFalse([a for a in r["appels"] if a["methode"] == "POST" and "chitchats" in a["url"]])   # jamais un 2e envoi
        for n in ("4194", "4187"):
            self.assertEqual(appel({"action": "preparer", "commande": commande(numero=n)})["corps"]["etat"], "étiquette déjà faite (exclue)")

    def test_acheter_sous_le_prix_montre(self):
        r = appel({"action": "acheter", "commande": commande(), "id": "S9", "prix_max": 12.00})
        self.assertEqual(r["corps"]["etat"], "refusé : le tarif a changé")
        self.assertFalse([a for a in r["appels"] if "/buy" in a["url"]])
        r = appel({"action": "acheter", "commande": commande(), "id": "S9", "prix_max": 12.40})
        self.assertEqual(r["corps"]["etat"], "étiquette achetée", r)
        self.assertEqual(r["corps"]["suivi"]["etat"], "suivi envoyé")
        e = brevo(r)[0]
        self.assertIn("dg-suivi-wc-4196", e["tags"])
        self.assertIn("7777", e["textContent"])


if __name__ == "__main__":
    unittest.main()


class TestEtiquetteDe(unittest.TestCase):
    """11/12 : renvoyer l'étiquette d'UNE cliente (trouvée par son nom) aux adresses de la boutique, sans rien acheter."""
    def test_renvoi_aux_seules_adresses_boutique(self):
        r = appel({"action": "etiquette_de", "nom": "Mirèille FORTIER"}, existe=False)
        self.assertEqual(r["statut"], 200)
        self.assertEqual(r["corps"]["etat"], "aucun envoi Chit Chats à ce nom")
        self.assertEqual(brevo(r), [])

    def test_avec_etiquette(self):
        f = faux().replace('LISTE_EN_PLUS = [', 'LISTE_EN_PLUS = [{ id: "F1", order_id: "NB-ABCD1234", name: "Mireille Fortier", status: "ready", postage_label_pdf_url: "https://cc/f.pdf", carrier_tracking_code: "8888", tracking_url: "https://suivi/8888" }, ', 1)
        r = js("""var res = faux_res();
var x = attendre(require("./wc-commandes.js")({ method: "POST", headers: { authorization: "Bearer une-cle-assez-longue" }, body: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, appels: APPELS }))""" % json.dumps(json.dumps({"action": "etiquette_de", "nom": "fortier mireille"})),
               ENV, fetch=f, remplacer={"_reessai.js": REESSAI})
        self.assertEqual(r["corps"]["etat"], "envoyé aux adresses de la boutique")
        self.assertEqual(r["corps"]["envois"], [{"commande": "NB-ABCD1234", "statut": "ready", "etiquette": True}])
        m = brevo(r)
        self.assertEqual(len(m), 1)
        self.assertEqual(sorted(d["email"] for d in m[0]["to"]), ["daniel@example.com", "info@novabellax7.com"])
        self.assertEqual(m[0]["attachment"], [{"url": "https://cc/f.pdf", "name": "etiquette-NB-ABCD1234.pdf"}])
        self.assertIn("8888", m[0]["textContent"])
        self.assertFalse(any("/buy" in a["url"] or a["methode"] in ("POST", "PATCH") and "chitchats" in a["url"] for a in r["appels"]))
        self.assertNotIn("Mireille", json.dumps(r["corps"]))

    def test_sans_etiquette_rien_achete(self):
        f = faux().replace('LISTE_EN_PLUS = [', 'LISTE_EN_PLUS = [{ id: "F2", order_id: "DG-X", name: "Mireille Fortier", status: "pending" }, ', 1)
        r = js("""var res = faux_res();
var x = attendre(require("./wc-commandes.js")({ method: "POST", headers: { authorization: "Bearer une-cle-assez-longue" }, body: %s }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, appels: APPELS }))""" % json.dumps(json.dumps({"action": "etiquette_de", "nom": "Mireille Fortier"})),
               ENV, fetch=f, remplacer={"_reessai.js": REESSAI})
        self.assertTrue(r["corps"]["etat"].startswith("AUCUNE étiquette"))
        self.assertEqual(brevo(r), [])
        self.assertFalse(any("/buy" in a["url"] for a in r["appels"]))
