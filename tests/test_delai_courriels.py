"""11/12 (l'utilisateur) : dans les courriels aux clients, une seule promesse « 3 à 7 jours ouvrables » et AUCUN nom de
transporteur (Postes Canada, Chit Chats…) : reçu Dany Game, reçu Pop’nDance (FR/EN/ES) et courriel de suivi."""
import json
import re
import unittest

from aide import js

INTERDIT = re.compile(r"Postes Canada|Canada Post|Chit ?Chats|Purolator|Correos|24 ?(à|to|a) ?48|2 à 5", re.I)
C = """{ numero: "DG-ABCD1234", session: "cs_live_x", date: 1796400000, prenom: "Lou", nom: "Lou", courriel: "a@b.ca",
  articles: [{ id: "runner-100", nom: "RUNNER 100", qte: 1, total: 1895 }, { id: "peluche-toby", nom: "Toby", qte: 1, total: 1999 }],
  sous_total: 3894, livraison: 0, taxes: [], total: 3894, adresse: ["Lou"] }"""
ATTENDU = {"fr": "3 à 7 jours ouvrables", "en": "3 to 7 business days", "es": "3 a 7 días hábiles"}


class TestDelaiCourriels(unittest.TestCase):
    def verifier(self, m, lang="fr"):
        for t in (m["html"], m["texte"]):
            self.assertIn(ATTENDU[lang], t)
            self.assertIsNone(INTERDIT.search(t), INTERDIT.search(t) and INTERDIT.search(t).group(0))

    def test_recu_dany_game(self):
        self.verifier(js('print(JSON.stringify(require("./_recu.js").construire({ commande: %s, site: "https://x", entreprise: { nom: "R", adresse: "T" } })))' % C))

    def test_recu_popndance_3_langues(self):
        for lang in ("fr", "en", "es"):
            self.verifier(js('print(JSON.stringify(require("./_recu_popndance.js").construire({ commande: %s, lang: "%s", site: "https://x", entreprise: { nom: "R", adresse: "T" } })))' % (C, lang)), lang)

    def test_courriel_de_suivi(self):
        m = js('print(JSON.stringify(require("./_courriels.js").suivi({ prenom: "Lou", commande: "DG-ABCD1234", numero: "1234", lien: "https://x/suivi/?s=cs", site: "https://x" })))')
        self.verifier(m)
        self.assertIn("Suivre mon colis", m["html"])



class TestSansTelephone(unittest.TestCase):
    """11/12 (l'utilisateur) : on ne parle ni de téléphone ni d'écran aux clients (mentions légales gardées)."""
    def test_recu_peluches(self):
        for lang, mot in (("fr", "dans l'appli"), ("en", "in the app"), ("es", "en la app")):
            m = js('print(JSON.stringify(require("./_recu_popndance.js").construire({ commande: %s, lang: "%s", site: "https://x", entreprise: { nom: "R", adresse: "T" } })))' % (C, lang))
            for t in (m["html"].replace("&#39;", "'"), m["texte"]):
                self.assertIn(mot, t)
                self.assertIsNone(re.search(r"t[ée]l[ée]phone|\bphone\b|tel[ée]fono|[ée]cran|screen|pantalla", t, re.I))

    def test_carte(self):
        from aide import lire
        t = lire("assets/magasins.js")
        self.assertNotIn("Votre appareil ne donne pas", t)
        self.assertIn("Votre position n'est pas disponible", t)


if __name__ == "__main__":
    unittest.main()
