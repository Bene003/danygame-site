"""07/12 (l'utilisateur) : recommandations en MÉLANGE ALTERNÉ peluche / jeu (panneau panier et fiche d'un jeu)."""
import json
import unittest

from aide import js, lire

RECO = lire("assets/reco.js")
CAT = 'require("./_catalogue.js").CATALOGUE'


def ordre(panier, sauf=None, cat=None):
    c = CAT if cat is None else json.dumps(cat)
    return js(RECO + "\nprint(JSON.stringify(DGReco.ordre(%s, %s, %s)))" % (c, json.dumps(panier), json.dumps(sauf)))


def type_de(k):
    return "p" if k.startswith("peluche-") else "j"


class TestOrdre(unittest.TestCase):
    def test_panier_vide(self):
        r = ordre({})
        self.assertEqual(r[0], "peluche-toby")                             # on commence par une peluche
        self.assertEqual([type_de(k) for k in r], list("pjpjpjpp"))       # 5 peluches, 3 jeux en vente (08/12 : Poulet BBQ en rupture)
        # 08/12 : les peluches gardent l'ordre du catalogue ; les jeux, eux, sont tirés au hasard (voir TestHasard)
        self.assertEqual([k for k in r if type_de(k) == "p"], [k for k in ordre({}) if type_de(k) == "p"])

    def test_exclut_le_panier_et_la_fiche(self):
        r = ordre({"dragonsdeal": 1, "peluche-toby": 2}, "runner-100")
        for k in ("dragonsdeal", "peluche-toby", "runner-100"):
            self.assertNotIn(k, r)
        self.assertEqual([type_de(k) for k in r], list("pjppp"))           # 4 peluches, 1 jeu (Poulet BBQ en rupture) : le reste à la fin

    def test_aucune_paire_du_meme_type_tant_que_les_deux_existent(self):
        """Un échantillon régulier des 512 paniers possibles : jamais deux du même type à la suite avant qu'un des deux
        types soit épuisé, jamais un article déjà dans le panier, toujours une peluche en premier."""
        ids = sorted(js("print(JSON.stringify(Object.keys(%s)))" % CAT))
        cas = [{k: 1 for i, k in enumerate(ids) if m >> i & 1} for m in range(0, 2 ** len(ids), 7)]
        res = js(RECO + "\nvar C = %s; print(JSON.stringify(%s.map(function (p) { return DGReco.ordre(C, p); })))" % (CAT, json.dumps(cas)))
        self.assertGreater(len(res), 60)
        for panier, r in zip(cas, res):
            self.assertFalse(set(r) & set(panier), panier)
            types = [type_de(k) for k in r]
            n = 2 * min(types.count("p"), types.count("j"))
            for a, b in zip(types[:n], types[1:n]):
                self.assertNotEqual(a, b, (panier, r))
            if n:
                self.assertEqual(types[0], "p", r)

    def test_rupture_exclue(self):
        cat = {"a": {"type": "peluche"}, "b": {"stock": False}, "c": {}, "d": {}}
        r = ordre({}, None, cat)
        self.assertEqual((r[0], sorted(r[1:])), ("a", ["c", "d"]))          # les jeux c et d, dans un ordre tiré au hasard


class TestHasard(unittest.TestCase):
    """08/12 (l'utilisateur) : les JEUX dans un ordre aléatoire à chaque affichage de la page ; le même ordre pour toute
    la page (panneau et fiche, et pas de nouveau mélange à chaque « + ») ; jamais le jeu de la fiche."""
    def test_aleatoire_d_une_page_a_l_autre(self):
        ordres = set()
        for graine in range(12):
            r = js(RECO + """
var g = %d; function h() { g = (g * 9301 + 49297) %% 233280; return g / 233280; }
print(JSON.stringify(DGReco.ordre(%s, {}, null, h)))""" % (graine * 977 + 1, CAT))
            ordres.add(tuple(k for k in r if type_de(k) == "j"))
        self.assertGreater(len(ordres), 3)                                   # des pages différentes, des ordres différents

    def test_meme_ordre_dans_une_page(self):
        r = js(RECO + """
var C = %s, a = DGReco.ordre(C, {}), b = DGReco.ordre(C, { "peluche-toby": 1 }), c = DGReco.ordre(C, {}, "runner-100");
print(JSON.stringify([a, b, c]))""" % CAT)
        jeux = lambda o: [k for k in o if type_de(k) == "j"]
        self.assertEqual(jeux(r[0]), jeux(r[1]))                             # le panier change : les jeux ne bougent pas
        self.assertEqual([k for k in jeux(r[0]) if k != "runner-100"], jeux(r[2]))
        self.assertNotIn("runner-100", r[2])                                 # le jeu de la fiche n'est jamais montré


if __name__ == "__main__":
    unittest.main()
