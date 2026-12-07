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
        self.assertEqual([type_de(k) for k in r], list("pjpjpjpjp"))      # 5 peluches, 4 jeux : alternés, la peluche en trop à la fin
        self.assertEqual(r, ordre({}))                                     # stable : jamais de hasard

    def test_exclut_le_panier_et_la_fiche(self):
        r = ordre({"dragonsdeal": 1, "peluche-toby": 2}, "runner-100")
        for k in ("dragonsdeal", "peluche-toby", "runner-100"):
            self.assertNotIn(k, r)
        self.assertEqual([type_de(k) for k in r], list("pjpjpp"))          # 4 peluches, 2 jeux : le reste à la fin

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
        self.assertEqual(ordre({}, None, cat), ["a", "c", "d"])


if __name__ == "__main__":
    unittest.main()
