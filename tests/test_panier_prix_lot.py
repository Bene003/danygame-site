"""28/12 (Edith, QG 2048 point 5 ; l'utilisateur : oui) : dans le panier, la ligne d'un jeu montre le prix du lot
(2 jeux = 39,95 $), pas 2 × 24,95 = 49,90 $ ; les lignes font exactement le sous-total. Et « TPS et TVQ » n'est plus écrit
pour tout le Canada (panier et FAQ)."""
import json
import re
import subprocess
import unittest

from aide import JSC, lire

PEL = {"peluche-toby"}


def lignes(art):
    p = lire("assets/panneau.js")
    bloc = re.search(r"// PRIX-LIGNES-DEBUT\n(.*?)// PRIX-LIGNES-FIN", p, re.S).group(1)
    src = lire("assets/lots-jeux.js") + "\n" + bloc + """
var est = function (k) { return %s.indexOf(k) >= 0; }, prix = function (k) { return est(k) ? 1999 : 2495; };
print(JSON.stringify(prixLignes(%s, DGLotsJeux, est, prix)));""" % (json.dumps(sorted(PEL)), json.dumps(art))
    r = subprocess.run([JSC, "-e", src], capture_output=True, text=True, timeout=60)
    if r.returncode:
        raise AssertionError(r.stdout + r.stderr)
    return json.loads(r.stdout.strip().splitlines()[-1])


class PrixDuLot(unittest.TestCase):
    def test_un_jeu(self):
        self.assertEqual(lignes({"dragonsdeal": 1}), {"dragonsdeal": 2495})

    def test_lot_de_2_du_meme_jeu(self):
        self.assertEqual(lignes({"dragonsdeal": 2}), {"dragonsdeal": 3995})

    def test_lot_de_2_de_jeux_differents(self):
        l = lignes({"dragonsdeal": 1, "runner-100": 1})
        self.assertEqual(sum(l.values()), 3995)
        self.assertEqual(sorted(l.values()), [1997, 1998])

    def test_lot_plus_un_et_peluche(self):
        self.assertEqual(lignes({"dragonsdeal": 3, "peluche-toby": 2}), {"dragonsdeal": 3995 + 2495, "peluche-toby": 3998})
        self.assertEqual(sum(lignes({"dragonsdeal": 4, "runner-100": 1}).values()), 7495 + 2495)

    def test_le_panneau_s_en_sert(self):
        p = lire("assets/panneau.js")
        self.assertIn("PL = prixLignes(art, LJ, estPeluche, prixDe)", p)
        self.assertIn("s = PL[k]", p)


class Taxes(unittest.TestCase):
    def test_pas_tps_tvq_pour_tout_le_canada(self):
        for f in ("assets/panneau.js", "faq/index.html", "outils/contenu.py"):
            self.assertNotIn("TPS et TVQ", lire(f), f)
        self.assertIn("Taxes de votre province calculées à l’étape suivante.", lire("assets/panneau.js"))
        self.assertIn("Les taxes de votre province", lire("faq/index.html"))


if __name__ == "__main__":
    unittest.main()
