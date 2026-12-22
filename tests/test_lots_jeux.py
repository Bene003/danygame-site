"""22/12 (l'utilisateur, QG 1692 ; Superviseur 1697 : « B ») : LOTS DE JEUX AUTOMATIQUES par quantité.
1 jeu = 24,95 $ · lot de 2 = 39,95 $ · lot de 4 = 74,95 $. Les jeux du panier se regroupent tout seuls (4 d'abord, puis 2),
les jeux se mélangent, le client a toujours le meilleur prix. Le prix d'un lot est réparti sur ses jeux au cent près : une
ligne Stripe par jeu, donc colis, ticket et registre ne changent pas. Le même fichier sert le serveur et le navigateur."""
import json
import re
import unittest

from aide import js, lire

LJ = 'var L = require("./_lots_jeux.js");'
JEUX = ["dragonsdeal", "runner-100", "miss-cucaracha"]


def params(articles, promo=False):
    return js('print(JSON.stringify(require("./paiement.js").parametres(%s, "https://x", true, %s)))' % (articles, "true" if promo else "false"))


def lignes(p):
    i, out = 0, []
    while f"line_items[{i}][quantity]" in p:
        out.append((p[f"line_items[{i}][price_data][product_data][metadata][id]"], int(p[f"line_items[{i}][quantity]"]),
                    int(p[f"line_items[{i}][price_data][unit_amount]"]), p[f"line_items[{i}][price_data][product_data][name]"]))
        i += 1
    return out


class Calcul(unittest.TestCase):
    def test_prix(self):
        self.assertEqual(js(LJ + "print(JSON.stringify(L.PRIX))"), {"1": 2495, "2": 3995, "4": 7495})

    def test_meilleur_prix(self):
        t = js(LJ + "var t=[];for(var n=0;n<=9;n++)t.push(L.total(n));print(JSON.stringify(t))")
        self.assertEqual(t, [0, 2495, 3995, 6490, 7495, 9990, 11490, 13985, 14990, 17485])
        g = js(LJ + "print(JSON.stringify([L.groupes(3),L.groupes(6),L.groupes(7)]))")
        self.assertEqual(g, [[2, 1], [4, 2], [4, 2, 1]])

    def test_lot_reparti_au_cent_pres(self):
        r = js(LJ + 'print(JSON.stringify(L.lignes(["dragonsdeal","runner-100"])))')
        self.assertEqual(r, [{"id": "dragonsdeal", "qte": 1, "prix": 1998, "lot": 2}, {"id": "runner-100", "qte": 1, "prix": 1997, "lot": 2}])
        r = js(LJ + 'print(JSON.stringify(L.lignes(["runner-100","runner-100","runner-100","runner-100"])))')
        self.assertEqual(r, [{"id": "runner-100", "qte": 3, "prix": 1874, "lot": 4}, {"id": "runner-100", "qte": 1, "prix": 1873, "lot": 4}])
        # un même jeu garde un seul prix quand c'est possible (A, A, B, C : 3 cents à répartir → A, A et B)
        r = js(LJ + 'print(JSON.stringify(L.lignes(["dragonsdeal","dragonsdeal","runner-100","miss-cucaracha"])))')
        self.assertEqual(r, [{"id": "dragonsdeal", "qte": 2, "prix": 1874, "lot": 4}, {"id": "runner-100", "qte": 1, "prix": 1874, "lot": 4},
                             {"id": "miss-cucaracha", "qte": 1, "prix": 1873, "lot": 4}])
        r = js(LJ + 'print(JSON.stringify(L.lignes(["miss-cucaracha","dragonsdeal"])))')
        self.assertEqual([l["prix"] for l in r], [1998, 1997])
        for n in range(1, 11):
            u = [JEUX[i % 3] for i in range(n)]
            r = js(LJ + "print(JSON.stringify([L.lignes(%s), L.total(%d)]))" % (u, n))
            self.assertEqual(sum(l["qte"] * l["prix"] for l in r[0]), r[1], n)
            self.assertEqual(sum(l["qte"] for l in r[0]), n, n)

    def test_encore(self):
        r = js(LJ + "print(JSON.stringify([0,1,2,3,4,5].map(L.manque)))")
        self.assertEqual(r, [None, {"jeux": 1, "lot": 2}, {"jeux": 2, "lot": 4}, {"jeux": 1, "lot": 4}, None, {"jeux": 1, "lot": 2}])

    def test_choix_sur_la_fiche(self):
        r = js(LJ + 'print(JSON.stringify([L.panierDuLot("runner-100",1,["dragonsdeal"]), L.panierDuLot("runner-100",2,[]),'
                    'L.panierDuLot("runner-100",2,["dragonsdeal","miss-cucaracha"]), L.panierDuLot("runner-100",4,["dragonsdeal","miss-cucaracha"]),'
                    'L.panierDuLot("runner-100",4,["runner-100"]), L.panierDuLot("runner-100",3,[])]))')
        self.assertEqual(r, [{"runner-100": 1}, {"runner-100": 2}, {"runner-100": 1, "dragonsdeal": 1},
                             {"runner-100": 2, "dragonsdeal": 1, "miss-cucaracha": 1}, {"runner-100": 4}, {"runner-100": 1}])


class Stripe(unittest.TestCase):
    def test_un_jeu(self):
        p = params('[{id:"runner-100",qte:1}]')
        self.assertEqual(lignes(p), [("runner-100", 1, 2495, "RUNNER 100")])
        self.assertEqual(p["shipping_options[0][shipping_rate_data][fixed_amount][amount]"], "599")

    def test_lot_de_2(self):
        p = params('[{id:"dragonsdeal",qte:1},{id:"runner-100",qte:1}]')
        self.assertEqual(lignes(p), [("dragonsdeal", 1, 1998, "Dragons Deal (lot de 2 jeux)"), ("runner-100", 1, 1997, "RUNNER 100 (lot de 2 jeux)")])
        self.assertEqual(p["line_items[0][price_data][product_data][description]"], "Lot de 2 jeux : 39,95 $ au lieu de 49,90 $")
        self.assertEqual(p["line_items[0][price_data][product_data][metadata][lot_jeux]"], "2")
        self.assertEqual(p["shipping_options[0][shipping_rate_data][fixed_amount][amount]"], "0")
        self.assertEqual(p["metadata[panier]"], "dragonsdeal-1.runner-100-1")           # le panier tel quel

    def test_lot_de_4_et_un_de_plus(self):
        p = params('[{id:"runner-100",qte:3},{id:"dragonsdeal",qte:2}]')
        l = lignes(p)
        self.assertEqual(sum(q * px for _, q, px, _ in l), 7495 + 2495)
        self.assertEqual({i: sum(q for j, q, _, _ in l if j == i) for i, _, _, _ in l}, {"runner-100": 3, "dragonsdeal": 2})   # le colis
        self.assertEqual(l[-1], ("dragonsdeal", 1, 2495, "Dragons Deal"))
        self.assertEqual(p["line_items[0][price_data][product_data][description]"], "Lot de 4 jeux : 74,95 $ au lieu de 99,80 $")

    def test_peluches_a_part(self):
        p = params('[{id:"runner-100",qte:1},{id:"peluche-toby",qte:2}]')
        self.assertEqual([(i, q, px) for i, q, px, _ in lignes(p)], [("runner-100", 1, 2495), ("peluche-toby", 2, 1999)])

    def test_prix_du_navigateur_ignore(self):
        p = params('[{id:"runner-100",qte:2,prix:1}]')
        self.assertEqual(sum(q * px for _, q, px, _ in lignes(p)), 3995)


class Navigateur(unittest.TestCase):
    def test_meme_fichier(self):
        self.assertIn(lire("api/_lots_jeux.js"), lire("assets/lots-jeux.js"))
        cat = js('print(JSON.stringify(require("./_catalogue.js").CATALOGUE))')
        self.assertEqual({v["prix"] for v in cat.values() if v.get("type") != "peluche"}, {js(LJ + "print(L.PRIX[1])")})

    def test_panier(self):
        p = lire("assets/panneau.js")
        self.assertIn("window.DGLotsJeux", p)
        self.assertIn("Lot de ", p)
        self.assertIn(" au lieu de ", p)
        self.assertIn("pour le lot de ", p)
        enc = re.search(r'function encore\(n\) \{.*?\n  \}', p, re.S).group(0)
        self.assertNotIn("argent(", enc)                                  # pas de prix total dans l'incitation
        for page in ("index.html", "produit/runner-100/index.html", "panier/index.html"):
            h = lire(page)
            self.assertLess(h.index("/assets/lots-jeux.js"), h.index("/assets/panneau.js"), page)

    def test_fiche(self):
        h = lire("produit/runner-100/index.html")
        self.assertIn('<div class="lots" role="group"', h)
        # 22/12 (l'utilisateur, QG 1779 et 1781) : 4 cartes, Lot de 2 choisi d'avance, le prix PAR JEU au lieu de « au lieu de »
        lots = h[h.index('<div class="lots"'):h.index("</div>", h.index('<div class="lots"'))]
        self.assertEqual(re.findall(r'data-lot="(\d)"', lots), ["1", "2", "3", "4"])
        self.assertIn('data-lot="2" aria-pressed="true"', lots)
        self.assertEqual(lots.count('aria-pressed="true"'), 1)
        self.assertIn('<span class="px">39,95 $</span><small>19,98 $ / jeu</small>', lots)     # 39,95 / 2 = 19,975
        self.assertIn('<span class="px">64,90 $</span><small>21,63 $ / jeu</small>', lots)     # le calcul du serveur : 2 + 1
        self.assertIn('<span class="px">74,95 $</span><small>18,74 $ / jeu</small>', lots)     # 74,95 / 4 = 18,7375
        self.assertNotIn("au lieu de", lots)
        self.assertIn('<p class="px grand" data-px-grand>39,95 $</p>', h)                    # le prix du lot choisi
        self.assertIn('<fieldset class="choix3">', h)                                          # ouvert : un lot est choisi
        self.assertIn('value="dragonsdeal"', h)
        self.assertNotIn('<input type="checkbox" value="runner-100"', h)    # pas le jeu de la fiche
        self.assertNotIn('value="poulet-bbq"', h)                         # en rupture : jamais proposé (Superviseur 1704)
        self.assertNotIn("checked", h[h.index('<fieldset class="choix3"'):h.index("</fieldset>")])   # rien de coché d'avance
        self.assertIn('<p class="lots-resume" role="status" hidden></p>', h)
        self.assertIn('"Ton lot de " + lot + " : "', lire("assets/site.js"))
        self.assertNotIn("18,95", h)


if __name__ == "__main__":
    unittest.main()


class LotDe3(unittest.TestCase):
    """22/12 (QG 1781) : le Lot de 3 au prix du calcul automatique du serveur, qui ne change pas."""

    def test_prix_du_serveur(self):
        self.assertEqual(js(LJ + "print(L.total(3))"), 6490)

    def test_ajout_de_3_jeux(self):
        s = lire("assets/site.js")
        self.assertIn("function lotDe(id, n, ch) {\n      var L = window.DGLotsJeux;", s)   # lu à l'appel (chargé après site.js)
        self.assertLess(lire("produit/runner-100/index.html").index("/assets/site.js"), lire("produit/runner-100/index.html").index("/assets/lots-jeux.js"))
        code = re.search(r"function lotDe\(id, n, ch\) \{.*?\n    \}", s, re.S).group(0)
        for ch, attendu in (([], {"runner-100": 3}), (["dragonsdeal"], {"runner-100": 2, "dragonsdeal": 1}),
                            (["dragonsdeal", "miss-cucaracha"], {"runner-100": 1, "dragonsdeal": 1, "miss-cucaracha": 1})):
            r = js(LJ + "var window = { DGLotsJeux: L }; " + code + " print(JSON.stringify(lotDe('runner-100', 3, " + json.dumps(ch) + ")))")
            self.assertEqual(r, attendu, ch)

    def test_grand_prix_par_total(self):
        s = lire("assets/site.js")
        self.assertIn("grand.textContent = (L.total(lot) / 100)", s)        # L.PRIX n'a pas de 3
        self.assertIn('var dep = f.querySelector(".lots [aria-pressed=true]"), lot = dep ? parseInt(dep.dataset.lot, 10) || 1 : 1;', s)
