"""14/12 (l'utilisateur) : sur Dany Game, tout ce qui parle des peluches est aux couleurs du logo Pop’nDance
(bleu #0010FF, jaune #FFE800, blanc, un seul fond #D9DEFF). Dany Game garde sa marque : noir et or, son logo, son favicon."""
import pathlib
import re
import unittest

from aide import RACINE

CSS = (RACINE / "assets" / "site.css").read_text(encoding="utf-8")
SHOP = (RACINE / "shop" / "index.html").read_text(encoding="utf-8")
ROSE = re.compile(r"#(e9588a|d63f73|fde8ef|fbd3e0|c23b6c|e3b5c6|f2a5c0|fbe0e8|efe2d2|eadccd|f6e5c6|e9ece6)|233,88,138|btn rose|--rose", re.I)


def regle(selecteur):
    return re.search(r"(?:^|\})\s*" + re.escape(selecteur) + r" \{([^}]*)\}", CSS, re.M)[1]


class CouleursPopnDance(unittest.TestCase):
    def test_plus_de_rose(self):
        fichiers = [p for d in ("assets", "outils") for p in (RACINE / d).iterdir() if p.suffix in (".css", ".js", ".py")]
        fichiers += [p for p in RACINE.rglob("*.html") if "node_modules" not in p.parts]
        for p in fichiers:
            m = ROSE.search(p.read_text(encoding="utf-8"))
            self.assertIsNone(m, f"{p.relative_to(RACINE)} : {m and m.group(0)}")

    def test_palette_du_logo(self):
        for c in ("--pnd-bleu: #0010ff", "--pnd-jaune: #ffe800", "--pnd-nuit: #0a0f3c", "--pnd-pale: #eef1ff", "--pnd-rond: #d9deff"):
            self.assertIn(c, CSS)
        b = regle(".btn.pnd")                       # jamais de blanc sur du jaune
        self.assertIn("background: var(--pnd-jaune); color: var(--pnd-nuit)", b)
        self.assertIn("var(--pnd-rond)", regle(".carte.peluche .cim"))
        self.assertIn("var(--pnd-rond)", regle(".fp-c.pel .fp-ph"))

    def test_bloc_de_la_boutique(self):
        b = SHOP[SHOP.index('<section class="peluches">'):]
        b = b[:b.index("</section>")]
        self.assertIn('class="logo-pnd"', b)
        self.assertEqual(b.count('class="btn pnd"'), 5)
        self.assertEqual(b.count("19,99 $"), 5)
        self.assertNotIn("--t:", b)
        for w in (480, 960):
            self.assertTrue((RACINE / "img" / f"logo-popndance-{w}.webp").is_file())

    def test_dany_game_garde_sa_marque(self):
        self.assertIn("background: var(--or)", regle(".btn"))
        self.assertIn('rel="icon"', SHOP)
        self.assertNotIn("popndance", re.search(r"<header.*?</header>", SHOP, re.S)[0].split("lien-peluches")[0])


if __name__ == "__main__":
    unittest.main()
