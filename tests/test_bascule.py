"""Bascule du domaine (07/12) : APRÈS la propagation DNS, l'adresse Vercel envoie (301) vers www.danygamecollection.com (adresse principale chez Vercel),
sauf /api/… (webhook Stripe, diagnostic). Seulement quand l'hôte est *.vercel.app : jamais de boucle sur le domaine."""
import json
import re
import unittest

from aide import RACINE


class TestBascule(unittest.TestCase):
    def test_redirection_vercel_vers_domaine(self):
        d = json.loads((RACINE / "vercel.json").read_text(encoding="utf-8"))
        r = d["redirects"][0]                                               # en premier : avant toutes les autres
        self.assertEqual(r["destination"], "https://www.danygamecollection.com/:chemin")
        self.assertTrue(r["permanent"])
        self.assertEqual(r["has"], [{"type": "host", "value": ".*\\.vercel\\.app"}])
        motif = re.compile("^/" + r["source"][len("/:chemin("):-1] + "$")
        for chemin, attendu in (("/", True), ("/produit/dragonsdeal/", True), ("/panier/", True),
                                ("/api/stripe-webhook", False), ("/api/paiement", False), ("/api/diag-webhook", False)):
            self.assertEqual(bool(motif.match(chemin)), attendu, chemin)
        self.assertNotRegex("danygamecollection.com", r["has"][0]["value"] + "$")   # pas de boucle sur le vrai domaine


if __name__ == "__main__":
    unittest.main()
