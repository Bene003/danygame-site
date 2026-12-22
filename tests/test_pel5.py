"""22/12 (l'utilisateur, QG 1710 ; style d'Edith 1711) : les 5 PELUCHES BIEN VISIBLES sur danygame.
Panier : une rangée juste sous les articles (avant la ligne de lot), « + » qui ajoute en un toucher, « ✓ » si déjà prise.
Fiche d'un jeu : la même rangée sous « Ajouter au panier ». Rien d'ajouté d'avance ; une peluche en rupture n'est pas montrée."""
import json
import re
import unittest

from aide import js, lire

RECO = lire("assets/reco.js")
CAT = 'require("./_catalogue.js").CATALOGUE'


def pel5(art, cat=CAT, pel="null"):
    return js("var window={};" + RECO.replace("typeof window !== \"undefined\" ? window : this", "window") +
              '\nprint(JSON.stringify(window.DGReco.pel5(%s, %s, %s, "<p class=\\"pel5-t\\">T</p>")))' % (cat, pel, json.dumps(art)))


class Rangee(unittest.TestCase):
    def test_les_5_avec_prix_et_plus(self):
        h = pel5({})
        self.assertEqual(h.count('<li class="pel5-c">'), 5)
        self.assertEqual(h.count("19,99 $"), 5)
        self.assertEqual(h.count(">+</button>"), 5)
        for k in ("toby", "bongo", "leon", "bamboo", "missbella"):
            self.assertIn('data-reco-ajout="peluche-%s"' % k, h)
        self.assertIn("Elle prend vie dans l’appli. Tout part dans le même colis.", h)
        self.assertNotIn("runner-100", h)                                 # seulement les peluches

    def test_deja_prise(self):
        h = pel5({"peluche-toby": 1})
        self.assertEqual(h.count('<li class="pel5-c pris">'), 1)
        self.assertEqual(h.count(">✓</button>"), 1)

    def test_rupture_pas_montree(self):
        cat = 'Object.assign({}, %s, {"peluche-leon": Object.assign({}, %s["peluche-leon"], {stock: false})})' % (CAT, CAT)
        h = pel5({}, cat)
        self.assertEqual(h.count("<li"), 4)
        self.assertNotIn("peluche-leon", h)

    def test_prix_du_serveur(self):
        self.assertEqual(pel5({}, CAT, "{prix: 1799}").count("17,99 $"), 5)


class Places(unittest.TestCase):
    def test_panier_sous_les_articles(self):
        p = lire("assets/panneau.js")
        i = p.index("window.DGReco.pel5(CAT, PEL, art,")
        self.assertLess(i, p.index("lotsJeux(nj) + encore(nj);"))
        self.assertIn("Ajoute une peluche Pop’nDance", p)
        self.assertIn("if (b.dataset.recoAjout) return ajouter(b.dataset.recoAjout, false);", p)   # le « + » ajoute

    def test_fiche(self):
        h = lire("produit/runner-100/index.html")
        self.assertIn("<h2>Avec une peluche Pop’nDance ?</h2>", h)
        self.assertLess(h.index('<p class="ajoute"'), h.index('<section class="pel5"'))
        bloc = h[h.index('<section class="pel5"'):h.index("</section>", h.index('<section class="pel5"'))]
        self.assertEqual(bloc.count('class="pel5-plus"'), 5)
        self.assertNotIn("pris", bloc)                                    # rien de pris d'avance
        s = lire("assets/site.js")
        self.assertIn('var b = e.target.closest && e.target.closest(".pel5-plus");', s)
        self.assertIn("b.textContent = pris ? \"✓\" : \"+\";", s)
        for f in ("produit/dragonsdeal/index.html", "produit/miss-cucaracha/index.html"):
            self.assertIn('<section class="pel5"', lire(f))
        self.assertNotIn('<section class="pel5"', lire("produit/poulet-bbq/index.html"))   # jeu en rupture : pas de bouton d'achat

    def test_style_edith(self):
        c = lire("assets/site.css")
        self.assertIn(".pel5-l { list-style: none;", c)
        self.assertIn(".pel5-c.pris .pel5-plus", c)


if __name__ == "__main__":
    unittest.main()
