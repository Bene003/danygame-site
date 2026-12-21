"""07/12 (l'utilisateur) : l'étiquette Chit Chats pour Dany Game, comme Pop’nDance : UN envoi pour le colis (jeux +
peluches), étiquette jointe au reçu boutique, « Étiquette prête » si elle arrive plus tard ; CHITCHATS_ACHAT=manuel
crée l'envoi SANS acheter l'étiquette ; COURRIEL_BOUTIQUE accepte plusieurs adresses."""
import json
import unittest

from aide import js, lire

SESSION = """{ id: "cs_live_abcdefgh12345678", created: 1796400000, amount_subtotal: 3894, amount_total: 4477, status: "complete", payment_status: "paid",
  customer_details: { name: "Alex Tremblay", email: "client@example.com", phone: "5145550000" },
  shipping_details: { name: "Alex Tremblay", address: { line1: "1 rue Test", city: "Laval", state: "QC", postal_code: "H7A 1A1", country: "CA" } },
  line_items: { data: [
    { description: "Dragons Deal", quantity: 1, amount_subtotal: 1895, amount_tax: 284, price: { product: { metadata: { id: "dragonsdeal" } } } },
    { description: "Peluche Toby", quantity: 1, amount_subtotal: 1999, amount_tax: 299, price: { product: { metadata: { id: "peluche-toby", type: "peluche" } } } }] },
  total_details: { amount_shipping: 0, amount_tax: 583, breakdown: { taxes: [{ amount: 583, rate: { display_name: "TPS+TVQ", percentage: 14.975 } }] } },
  payment_intent: { id: "pi_1", metadata: MARQUES }, metadata: { boutique: "danygame" } }"""

ENV = {"STRIPE_SECRET_KEY": "sk_x", "BREVO_API_KEY": "xkeysib-x", "BREVO_EXPEDITEUR": "info@novabellax7.com",
       "COURRIEL_BOUTIQUE": "daniel@example.com, info@novabellax7.com", "CHITCHATS_CLIENT_ID": "123", "CHITCHATS_ACCESS_TOKEN": "tok"}


def faux(marques="{}", cc_echoue=False, etiquette=True, deja=False, session=None, ticket_ko=False):
    """Faux réseau : Stripe (session), Brevo (accepte), Chit Chats (crée l'envoi 777 ; achat → étiquette prête)."""
    session = (session or SESSION).replace("MARQUES", marques)
    return r"""function (url, o) {
  o = o || {}; url = String(url); if (typeof ACHETE === "undefined") ACHETE = %s; APPELS.push({ url: url, methode: o.method || "GET", corps: o.body || "" });
  var d = {}, st = 200, h = {};
  if (/checkout\/sessions\/cs_/.test(url)) d = %s;
  else if (/api\.brevo\.com/.test(url)) { if (%s && /dg-ticket/.test(o.body || "")) { st = 400; d = { message: "refusé" }; } else { st = 201; d = { messageId: "m" }; } }
  else if (/chitchats\.com/.test(url)) {
    if (%s) { st = 503; d = { error: "indisponible" }; }
    else if (/\/shipments$/.test(url) && o.method === "POST") { st = 201; d = { shipment: { id: "777", status: "pending" } }; h.location = "/shipments/777"; }
    else if (/\/shipments\/777\/refresh/.test(url)) d = { shipment: { id: "777", rates: [{ postage_type: "chit_chats_canada_tracked", postage_description: "Chit Chats Canada Tracked", payment_amount: "9.10", tracking_type_description: "Tracked" }] } };
    else if (/\/shipments\/777\/buy/.test(url)) { d = {}; ACHETE = true; }
    else if (/\/shipments\/777$/.test(url)) d = ACHETE ? { shipment: { id: "777", status: %s, postage_label_pdf_url: %s, carrier_tracking_code: %s, rates: [] } }
      : { shipment: { id: "777", status: "pending", rates: [] } };
  }
  return Promise.resolve({ ok: st < 300, status: st, headers: { get: function (k) { return h[String(k).toLowerCase()] || null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(JSON.stringify(d)); } });
}""" % ("true" if deja else "false", session, "true" if ticket_ko else "false", "true" if cc_echoue else "false", '"ready"' if etiquette else '"pending"',
        '"https://chitchats.com/label/777.pdf"' if etiquette else "null", '"8888"' if etiquette else "null")


# Les pauses de Chit Chats (attendre 1 s entre deux lectures) deviennent immédiates : le moteur de test ne fait pas
# avancer les minuteries.
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")


def traiter(env=None, **kw):
    return js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", env or ENV, fetch=faux(**kw),
              remplacer={"_reessai.js": REESSAI})


def envois(r, motif):
    return [a for a in r["appels"] if motif in a["url"]]


class TestColis(unittest.TestCase):
    def test_mesures(self):
        r = js("""var C = require("./_colis.js"); print(JSON.stringify([
  C.mesures([{ id: "dragonsdeal", qte: 1 }]), C.mesures([{ id: "dragonsdeal", qte: 2 }]),
  C.mesures([{ id: "peluche-toby", qte: 1 }]), C.mesures([{ id: "dragonsdeal", qte: 1 }, { id: "peluche-toby", qte: 2 }])]))""")
        self.assertEqual([(m["poids_g"], m["taille_cm"]) for m in r], [
            (200, [31, 25, 1.9]),                    # 1 jeu : 150 g + 50 g d'emballage
            (350, [31, 25, 3.8]),                    # 2 jeux empilés
            (110, [15, 11, 11]),                     # 1 peluche : la boîte de Pop’nDance
            (320, [31, 25, 11])])                    # 08/12 : un seul colis normal, la plus grande mesure de chaque côté


class TestEtiquette(unittest.TestCase):
    def test_vente_cree_un_envoi_et_joint_l_etiquette(self):
        r = traiter()
        self.assertIsNone(r["e"])
        cc = [a for a in envois(r, "chitchats.com") if a["methode"] == "POST"]
        self.assertEqual(len(cc), 1)                                         # UN envoi pour tout le colis
        corps = json.loads(cc[0]["corps"])
        self.assertEqual((corps["weight"], corps["size_x"], corps["size_y"], corps["size_z"]), (260, 31, 25, 11))
        self.assertEqual(corps["order_id"], "DG-12345678")
        self.assertTrue(corps["description"].startswith("Dany Game Collection : 1 × Dragons Deal, 1 × Peluche Toby"))
        self.assertEqual(corps["postage_type"], "unknown")                   # créé sans tarif : l'achat se fait à part
        self.assertTrue(envois(r, "/shipments/777/buy"))                     # mode automatique : étiquette achetée
        brevo = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com")]
        boutique = [b for b in brevo if "dg-ticket" in b["tags"]]
        self.assertEqual(len(boutique), 1)
        self.assertEqual([t["email"] for t in boutique[0]["to"]], ["info@novabellax7.com"])   # 21/12 : info@ seulement
        self.assertEqual(boutique[0]["sender"]["email"], "info@novabellax7.com")
        self.assertEqual(boutique[0]["attachment"], [{"url": "https://chitchats.com/label/777.pdf", "name": "etiquette-DG-12345678.pdf"}])
        self.assertIn("Étiquette Chit Chats jointe", boutique[0]["textContent"])
        self.assertTrue(boutique[0]["subject"].startswith("🧾 DG-12345678 · Dany Game · 1 jeu + 1 peluche · "))
        self.assertFalse([b for b in brevo if "dg-ticket-nb" in b["tags"] or "nb-recu" in str(b["tags"])])   # 08/12 : UN seul reçu
        clients = [b for b in brevo if "dg-recu" in b["tags"]]
        self.assertEqual(len(clients), 1)
        self.assertIn("Peluche Toby", clients[0]["textContent"])             # le reçu Dany Game liste aussi la peluche
        self.assertIn("Dragons Deal", clients[0]["textContent"])
        marques = " ".join(a["corps"] for a in envois(r, "payment_intents/pi_1"))
        for m in ("chitchats", "chitchats_etiquette", "etiquette_envoyee", "suivi_envoye"):
            self.assertIn("metadata%5B" + m + "%5D", marques, m)
        self.assertIn("Chit Chats : étiquette prête (Chit Chats Canada Tracked)", r["r"]["etapes"])

    def test_manuel_ne_paie_rien(self):
        r = traiter(dict(ENV, CHITCHATS_ACHAT="manuel"))
        self.assertTrue([a for a in envois(r, "chitchats.com") if a["methode"] == "POST"])   # l'envoi est créé
        self.assertFalse(envois(r, "/buy"))                                  # mais l'étiquette n'est PAS achetée
        self.assertFalse(envois(r, "/refresh"))
        b = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com") if "dg-ticket\"" in a["corps"]][0]
        self.assertNotIn("attachment", b)
        self.assertIn("choisis le tarif et paie l'étiquette dans Chit Chats", b["textContent"])

    def test_une_seule_fois(self):
        r = traiter(marques='{ recu_envoye: "1", recu_boutique: "1", recu_envoye_nb: "1", recu_boutique_nb: "1", chitchats: "777", chitchats_etiquette: "x", etiquette_envoyee: "1", suivi_envoye: "1" }')
        self.assertFalse([a for a in envois(r, "chitchats.com") if a["methode"] in ("POST", "PATCH")])
        self.assertFalse(envois(r, "api.brevo.com"))

    def test_etiquette_arrivee_plus_tard(self):
        """Reçus déjà partis sans étiquette ; au nouvel essai, l'étiquette est prête : « 🖨️ Étiquette prête » jointe."""
        r = traiter(marques='{ recu_envoye: "1", recu_boutique: "1", recu_envoye_nb: "1", recu_boutique_nb: "1", chitchats: "777" }', deja=True)
        brevo = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com")]
        pret = [b for b in brevo if "dg-etiquette" in b["tags"]]
        self.assertEqual(len(pret), 1)
        self.assertEqual(pret[0]["subject"], "🖨️ Étiquette prête · DG-12345678 · Dany Game")
        self.assertEqual(pret[0]["attachment"][0]["url"], "https://chitchats.com/label/777.pdf")
        self.assertFalse([a for a in envois(r, "chitchats.com") if a["methode"] == "POST"])   # pas de 2e envoi

    def test_chitchats_en_panne_reessai(self):
        r = traiter(cc_echoue=True)
        self.assertTrue(r["r"]["erreurCC"])                                  # le webhook répondra 500 : Stripe renverra
        self.assertTrue([a for a in envois(r, "api.brevo.com") if "dg-recu\"" in a["corps"]])   # le reçu client part quand même
        self.assertIn("if (r.erreurCC || r.erreurTicket) return res.status(500)", lire("api/stripe-webhook.js"))

    def test_sans_cles_chitchats_rien(self):
        env = {k: v for k, v in ENV.items() if not k.startswith("CHITCHATS")}
        r = traiter(env)
        self.assertFalse(envois(r, "chitchats.com"))


class TestTicketRate(unittest.TestCase):
    """21/12 (Lucas) : si l'envoi du ticket rate, la commande n'est JAMAIS perdue : le registre s'écrit quand même, le
    webhook répond 500 pour que Stripe renvoie, et la marque n'est pas posée (seul le ticket repartira)."""
    def test_registre_quand_meme_et_reessai(self):
        r = traiter(dict(ENV, REGISTRE_CLE="r"), ticket_ko=True)
        self.assertIsNone(r["e"])
        self.assertTrue(r["r"]["erreurTicket"])
        self.assertEqual(len([a for a in r["appels"] if "/api/registre" in a["url"]]), 1)
        marques = " ".join(a["corps"] for a in envois(r, "payment_intents/pi_1"))
        self.assertNotIn("metadata%5Brecu_boutique%5D", marques)
        self.assertIn("metadata%5Brecu_envoye%5D", marques)                  # le reçu du client est parti, une fois
        self.assertIn("ticket NON envoyé DG-12345678", " ".join(r["r"]["etapes"]))

    def test_renvoi_ne_refait_que_le_ticket(self):
        r = traiter(marques='{ recu_envoye: "1", chitchats: "777", chitchats_etiquette: "x", suivi_envoye: "1" }', deja=True)
        brevo = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com")]
        self.assertEqual([b["tags"] for b in brevo], [["dg-ticket"]])
        self.assertEqual(brevo[0]["to"], [{"email": "info@novabellax7.com"}])


class TestMixteUnSeulTicket(unittest.TestCase):
    """21/12 (Lucas, 1659) : même si les reçus se séparent un jour (RECUS_SEPARES), une commande mixte = UN ticket."""
    def test_reçus_separes_un_seul_ticket(self):
        partage = lire("api/_partage.js").replace("const RECUS_SEPARES = false;", "const RECUS_SEPARES = true;")
        r = js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", dict(ENV, REGISTRE_CLE="r"), fetch=faux(),
               remplacer={"_reessai.js": REESSAI, "_partage.js": partage})
        self.assertIsNone(r["e"])
        brevo = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com")]
        tickets = [b for b in brevo if "dg-ticket" in b["tags"] or "dg-ticket-nb" in b["tags"]]
        self.assertEqual(len(tickets), 1, [b["subject"] for b in tickets])
        self.assertTrue(tickets[0]["subject"].startswith("🧾 DG-12345678 · Dany Game · 1 jeu + 1 peluche"))
        self.assertEqual(len([b for b in brevo if b["tags"][0] in ("dg-recu", "dg-recu-nb")]), 2)   # les 2 reçus clients, eux
        marques = " ".join(a["corps"] for a in envois(r, "payment_intents/pi_1"))
        self.assertIn("metadata%5Brecu_boutique_nb%5D", marques)              # la part peluches est marquée faite
        self.assertEqual(len([a for a in r["appels"] if "/api/registre" in a["url"]]), 1)


class TestBoutiques(unittest.TestCase):
    def test_info_seulement_quoi_que_dise_la_variable(self):
        """21/12 (décision de l'utilisateur) : tout à info@, la variable COURRIEL_BOUTIQUE n'est plus lue."""
        r = js('var B = require("./_recu_boutique.js"); print(JSON.stringify([B.BOUTIQUES(), B.BOUTIQUE()]))',
               {"COURRIEL_BOUTIQUE": " a@x.ca ; b@y.com,pas-une-adresse, a@x.ca "})
        self.assertEqual(r, [["info@novabellax7.com"], "info@novabellax7.com"])


# 11/12 : DG-S7PWFEKW, 3 peluches seulement achetées sur Dany Game : l'étiquette était achetée, mais le courriel boutique
# avec le PDF ne partait jamais (le bon de la part « popndance » ne portait pas l'étiquette).
PELUCHES = SESSION.replace("""line_items: { data: [
    { description: "Dragons Deal", quantity: 1, amount_subtotal: 1895, amount_tax: 284, price: { product: { metadata: { id: "dragonsdeal" } } } },
    { description: "Peluche Toby", quantity: 1, amount_subtotal: 1999, amount_tax: 299, price: { product: { metadata: { id: "peluche-toby", type: "peluche" } } } }] },""",
    """line_items: { data: [
    { description: "Peluche Toby", quantity: 2, amount_subtotal: 3998, amount_tax: 598, price: { product: { metadata: { id: "peluche-toby", type: "peluche" } } } },
    { description: "Peluche Bongo", quantity: 1, amount_subtotal: 1999, amount_tax: 299, price: { product: { metadata: { id: "peluche-bongo", type: "peluche" } } } }] },""")
assert PELUCHES != SESSION


def traiter_peluches(**kw):
    return js("""var x = attendre(require("./stripe-webhook.js").traiter("cs_live_abcdefgh12345678"));
print(JSON.stringify({ r: x.v || null, e: x.e || null, appels: APPELS }))""", ENV, fetch=faux(session=PELUCHES, **kw),
              remplacer={"_reessai.js": REESSAI})


class TestPeluchesSeulement(unittest.TestCase):
    def test_bon_boutique_avec_l_etiquette(self):
        r = traiter_peluches()
        self.assertIsNone(r["e"])
        brevo = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com")]
        bons = [b for b in brevo if "dg-ticket-nb" in b["tags"]]
        self.assertEqual(len(bons), 1)
        self.assertEqual(bons[0]["attachment"], [{"url": "https://chitchats.com/label/777.pdf", "name": "etiquette-DG-12345678.pdf"}])
        self.assertIn("Étiquette Chit Chats jointe", bons[0]["textContent"])
        marques = " ".join(a["corps"] for a in envois(r, "payment_intents/pi_1"))
        self.assertIn("metadata%5Betiquette_envoyee%5D", marques)

    def test_etiquette_arrivee_plus_tard(self):
        """Le cas réel : reçus partis, étiquette achetée, marque etiquette_envoyee absente → « 🖨️ Étiquette prête »."""
        r = traiter_peluches(marques='{ recu_envoye_nb: "1", recu_boutique_nb: "1", chitchats: "777", chitchats_etiquette: "Select", suivi_envoye: "1" }', deja=True)
        pret = [json.loads(a["corps"]) for a in envois(r, "api.brevo.com") if "dg-etiquette" in a["corps"]]
        self.assertEqual(len(pret), 1)
        self.assertEqual(pret[0]["attachment"][0]["url"], "https://chitchats.com/label/777.pdf")
        self.assertEqual([t["email"] for t in pret[0]["to"]], ["info@novabellax7.com"])
        self.assertFalse([a for a in envois(r, "chitchats.com") if a["methode"] in ("POST", "PATCH")])   # rien acheté
        self.assertIn("metadata%5Betiquette_envoyee%5D", " ".join(a["corps"] for a in envois(r, "payment_intents/pi_1")))


if __name__ == "__main__":
    unittest.main()
