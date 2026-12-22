"""08/12 (l'utilisateur) : POULET BBQ EN RUPTURE DE STOCK — badge « Rupture de stock — retour en janvier » sur la fiche
et les cartes, bouton grisé, retiré des recommandations (fiche et panier), refusé au paiement avec un message clair,
et UN seul réglage pour le remettre en vente (contenu.py : « stock »)."""
import json
import re
import unittest

from aide import RACINE, js, lire

ENV = {"STRIPE_SECRET_KEY": "sk_faux", "STRIPE_PUBLISHABLE_KEY": "pk_faux", "STRIPE_TAXES": "1", "VENTE_OUVERTE": "true"}


def page(chemin):
    return (RACINE / chemin.strip("/") / "index.html").read_text(encoding="utf-8") if chemin != "/" else (RACINE / "index.html").read_text(encoding="utf-8")


class TestRupture(unittest.TestCase):
    def test_un_seul_reglage(self):
        c = lire("outils/contenu.py")
        self.assertIn('"nom": "Poulet BBQ", "court": "Poulet BBQ", "prix": 1895, "stock": False, "retour": "en janvier",', c)
        self.assertIn("REMETTRE EN VENTE : « stock »: True", c)

    def test_fiche_badge_et_bouton_grise(self):
        h = page("/produit/poulet-bbq/")
        self.assertIn('<p class="rupture-f" role="status"><b>Rupture de stock — retour en janvier</b></p>', h)
        self.assertIn('<button class="btn" type="button" disabled aria-disabled="true">Ajouter au panier</button>', h)
        self.assertNotIn('data-produit="poulet-bbq"', h)                    # pas de formulaire d'achat
        self.assertNotIn('class="fp"', h)                                   # ni de bloc de recommandations après ajout

    def test_cartes(self):
        for p in ("/", "/shop/", "/produit/runner-100/"):
            with self.subTest(p=p):
                carte = re.search(r'<article class="carte" data-jeu="poulet-bbq".*?</article>', page(p), re.S).group(0)
                self.assertIn('<span class="rupture">Rupture de stock — retour en janvier</span>', carte)

    def test_pas_dans_les_recommandations(self):
        r = js("var window = this;\n" + lire("assets/reco.js") + "\n" + lire("assets/catalogue.js") +
               "\nprint(JSON.stringify([DGReco.ordre(window.DG_CATALOGUE, {}), DGReco.ordre(window.DG_CATALOGUE, {}, 'runner-100')]))")
        for o in r:
            self.assertNotIn("poulet-bbq", o)
            self.assertIn("dragonsdeal", o)

    def test_paiement_refuse_avec_message(self):
        r = js("""var res = faux_res();
var x = attendre(require("./paiement.js")({ method: "POST", headers: { host: "danygamecollection.com" },
  body: { articles: [{ id: "runner-100", qte: 1 }, { id: "poulet-bbq", qte: 1 }] } }, res));
print(JSON.stringify({ statut: res.statut, corps: res.corps, appels: APPELS.length }))""", ENV)
        self.assertEqual(r["statut"], 400)
        self.assertEqual(r["corps"]["erreur"], "rupture")
        self.assertEqual(r["corps"]["message"], "Poulet BBQ : rupture de stock — retour en janvier. Retirez-le du panier pour payer le reste.")
        self.assertEqual(r["appels"], 0)                                     # aucune session Stripe créée
        p = lire("assets/panneau.js")
        self.assertIn('e.erreur === "rupture" && e.message ? esc(e.message)', p)   # le message s'affiche dans le panneau
        self.assertIn('(e.erreur === "bientot" || e.erreur === "rupture")', p)    # pas de nouvel essai inutile

    def test_vieux_panier_nettoye(self):
        self.assertIn('retire.push(CAT[k].nom + " (" + (CAT[k].rupture || "rupture de stock")', lire("assets/panneau.js"))
        cat = json.loads(re.search(r"window.DG_CATALOGUE = (\{.*?\});", lire("assets/catalogue.js"), re.S).group(1))
        self.assertEqual(cat["poulet-bbq"]["rupture"], "Rupture de stock — retour en janvier")
        self.assertNotIn("rupture", cat["runner-100"])

    def test_version_suit_le_stock(self):
        self.assertIn('h.update((pathlib.Path(RACINE) / "outils" / "contenu.py").read_bytes())', lire("outils/construire.py"))


if __name__ == "__main__":
    unittest.main()
