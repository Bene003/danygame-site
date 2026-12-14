"""14/12 (rebranding Pop’nDance) : le reçu Pop’nDance envoyé par Dany Game (peluches seulement) a le logo et les couleurs
de la charte, comme novabella-site/api/_recu.js. Le reçu Dany Game, lui, ne change pas."""
import re
import unittest

from aide import js
from test_delai_courriels import C

ANCIENNES = re.compile(r"#(3b2a1d|6e5a48|9a8775|f5f0ea|f1e4cc|fbf6ef|fff7e0|fbd3e0|c23b6c|ba6a23|e9588a|f2a516|7cc6a7)", re.I)


def recu(fichier, lang="fr"):
    return js('print(JSON.stringify(require("./%s").construire({ commande: %s, lang: "%s", site: "https://www.popndance.com", entreprise: { nom: "R", adresse: "T" } })))' % (fichier, C, lang))["html"]


class TestCharteRecuPopndance(unittest.TestCase):
    def test_logo_et_couleurs(self):
        for lang in ("fr", "en", "es"):
            h = recu("_recu_popndance.js", lang)
            self.assertIn('src="https://www.popndance.com/ressources/courriel/logo-popndance.png"', h)
            self.assertIn("background:#0010FF", h)
            self.assertIn("background:#FFE800;color:#0A0F3C", h)
            self.assertIsNone(ANCIENNES.search(h), lang)
            self.assertRegex(h, r'background:#D9DEFF"><img src="https://www.popndance.com/ressources/courriel/peluche-toby.png"')

    def test_recu_dany_game_inchange(self):
        h = recu("_recu.js")
        self.assertNotIn("#0010FF", h)
        self.assertNotIn("logo-popndance", h)


if __name__ == "__main__":
    unittest.main()
