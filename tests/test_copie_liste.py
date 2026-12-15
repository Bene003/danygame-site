"""15/12 : la copie de secours des commandes. Sans la signature du Mac, la route n'existe pas et rien n'est lu."""
import json
import re
import unittest

from aide import js, lire


class CopieListe(unittest.TestCase):
    def test_sans_signature_rien(self):
        for methode, corps in (("GET", {}), ("POST", {}), ("POST", {"moment": "1797000000"}), ("POST", {"moment": "1797000000", "signature": "A" * 512}),
                               ("POST", {"moment": "abc", "signature": "A" * 512}), ("POST", {"moment": "1796000000", "signature": "A" * 512})):
            r = js("""Date.now = function () { return 1797000000000; }; var res = faux_res();
                attendre(require("./copie-liste.js")({ method: %s, headers: {}, query: {}, body: %s }, res));
                print(JSON.stringify({ s: res.statut, c: res.corps, n: APPELS.length }))""" % (json.dumps(methode), json.dumps(corps)))
            self.assertEqual(r, {"s": 404, "c": {"erreur": "introuvable"}, "n": 0})

    def test_seulement_une_cle_publique(self):
        s = lire("api/copie-liste.js")
        self.assertIn("BEGIN PUBLIC KEY", s)
        self.assertNotIn("PRIVATE", s)
        self.assertEqual(len(re.findall(r"console\.", s)), 1)                         # l'erreur nettoyée, jamais une commande
        self.assertNotIn("copie-liste", lire("vercel.json").split('"crons"')[1])

    def test_etats_des_ventes(self):
        def etat(**k):
            return js("print(JSON.stringify(require('./copie-liste.js').vente(%s)))" % json.dumps(dict({
                "id": "cs_live_AAAAAAA1", "created": 1796500000, "livemode": True, "amount_subtotal": 1895, "metadata": {"boutique": "danygame"},
                "customer_details": {"name": "Alex T", "email": "a@x.ca"}, "payment_intent": {"metadata": {"chitchats": "E1"}},
                "line_items": {"data": [{"quantity": 2, "description": "RUNNER 100"}]}}, **k)))
        v = etat()
        self.assertEqual((v["numero"], v["etat"], v["envoi"], v["articles"], v["valeur"]), ("DG-AAAAAAA1", "Payée", "E1", "2 x RUNNER 100", "18.95"))
        self.assertEqual(etat(customer_details={"name": "Daniel Dubé"})["etat"], "Test")
        self.assertEqual(etat(payment_intent={"latest_charge": {"refunded": True}})["etat"], "Remboursée")


if __name__ == "__main__":
    unittest.main()
