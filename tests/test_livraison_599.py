"""15/12 (l'utilisateur) : la livraison passe de 3,99 $ à 5,99 $, toujours GRATUITE dès 30 $. Aucun ancien prix visible, et le
serveur facture 599. Une commande déjà payée garde SES 3,99 $ : le reçu lit le montant payé, jamais la constante."""
import json
import re
import unittest

from aide import RACINE, js, lire
from test_recus_separes import JEU, commande

ANCIEN = re.compile(r"(?<![\d.,])3[.,]99(?!\d)")


class Livraison599(unittest.TestCase):
    def test_aucun_ancien_prix(self):
        fichiers = [p for p in RACINE.rglob("*.html") if "node_modules" not in p.parts]
        fichiers += [p for d in ("assets", "outils", "api") for p in (RACINE / d).iterdir() if p.suffix in (".js", ".py")]
        self.assertGreater(len(fichiers), 40)
        for p in fichiers:
            self.assertIsNone(ANCIEN.search(p.read_text(encoding="utf-8")), p.relative_to(RACINE))

    def test_nouveau_prix_affiche(self):
        self.assertEqual(lire("faq/index.html").count("5,99 $ par commande"), 2)          # la page et les données pour Google
        for x in ("dragonsdeal", "runner-100", "poulet-bbq", "miss-cucaracha"):
            self.assertIn("5,99 $, gratuite dès 35 $", lire(f"produit/{x}/index.html"), x)

    def test_le_serveur_facture_599(self):
        def port(articles):
            p = js('print(JSON.stringify(require("./paiement.js").parametres(%s, "https://x", true)))' % articles)
            return p["shipping_options[0][shipping_rate_data][fixed_amount][amount]"]
        self.assertEqual(port('[{id:"peluche-toby",qte:1}]'), "599")                       # 19,99 + 5,99 = 25,98 $ avant taxes
        self.assertEqual(port('[{id:"dragonsdeal",qte:1}]'), "599")
        self.assertEqual(port('[{id:"peluche-toby",qte:2}]'), "0")

    def test_le_panier_affiche_le_prix_du_serveur(self):
        for f in ("api/_livraison.js", "assets/catalogue.js"):
            self.assertIn('{"prix": 599, "gratuit_des": 3500}', lire(f), f)
        self.assertIn("{ prix: 599, gratuit_des: 3500 }", lire("assets/panneau.js"))

    def test_ancienne_commande_garde_ses_399(self):
        c = commande([JEU], livraison=399)
        for f in ("_recu.js", "_recu_popndance.js"):
            t = js('print(JSON.stringify(JSON.stringify(require("./%s").construire({ commande: %s, lang: "fr", site: "https://x", entreprise: { nom: "R", adresse: "T" } }))))'
                   % (f, json.dumps(c, ensure_ascii=False)))
            self.assertIn("3,99", t, f)
            self.assertNotIn("5,99", t, f)


if __name__ == "__main__":
    unittest.main()
