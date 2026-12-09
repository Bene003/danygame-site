"""08/12/2026 (Lucas) : le PANIER COMMUN danygame ↔ popndance (assets/panier-commun.js, le MÊME fichier que
panier/panier-commun.js de popndance, + Magivie /api/panier-commun). Ici une peluche s'appelle « peluche-toby », dans
le panier commun « toby » ; les jeux ont le même nom des deux côtés."""
import pathlib
import shutil
import subprocess
import tempfile
import unittest

RACINE = pathlib.Path(__file__).resolve().parent.parent
COMMUN = RACINE / "assets" / "panier-commun.js"
JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"


class TestLogique(unittest.TestCase):
    def test_dans_un_vrai_moteur_js(self):
        moteur = shutil.which("node") or (JSC if pathlib.Path(JSC).exists() else None)
        self.assertIsNotNone(moteur, "ni node ni jsc")
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write(COMMUN.read_text(encoding="utf-8") + "\n" + (RACINE / "tests" / "js" / "panier_commun_test.js").read_text(encoding="utf-8"))
        try:
            r = subprocess.run([moteur, f.name], capture_output=True, text=True, timeout=60)
        finally:
            pathlib.Path(f.name).unlink()
        sortie = (r.stdout + r.stderr).strip()
        self.assertEqual(sortie.splitlines()[-1:] if sortie else [], ["OK"], sortie)


class TestCourse(unittest.TestCase):
    """09/12 : une cliente a perdu une peluche. La réponse d'un envoi lent ne doit JAMAIS effacer un ajout fait pendant
    l'envoi ; 3 ajouts rapides (quantité 3 sur la fiche) partent en UN envoi. Rejoué dans un vrai moteur JS."""

    def test_rien_n_est_perdu(self):
        moteur = shutil.which("node") or (JSC if pathlib.Path(JSC).exists() else None)
        self.assertIsNotNone(moteur, "ni node ni jsc")
        js = RACINE / "tests" / "js"
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write((js / "panier_commun_course_avant.js").read_text(encoding="utf-8") + "\n" +
                    (RACINE / "assets/panier-commun.js").read_text(encoding="utf-8") + "\n" +
                    (js / "panier_commun_course_test.js").read_text(encoding="utf-8"))
        try:
            r = subprocess.run([moteur, f.name], capture_output=True, text=True, timeout=60)
        finally:
            pathlib.Path(f.name).unlink()
        sortie = (r.stdout + r.stderr).strip()
        self.assertEqual(sortie.splitlines()[-1:] if sortie else [], ["OK"], sortie)


class TestBranchement(unittest.TestCase):
    def test_sans_donnee_personnelle_et_sans_cle(self):
        t = COMMUN.read_text(encoding="utf-8")
        self.assertIn('var API = "https://novabellaadmin.com/api/panier-commun";', t)
        self.assertIn('credentials: "omit"', t)
        for interdit in ("email", "courriel", "apikey", "Bearer", "SUPABASE"):
            self.assertNotIn(interdit, t)

    def test_le_panier_est_branche(self):
        js = (RACINE / "assets" / "site.js").read_text(encoding="utf-8")
        self.assertIn("window.PanierCommun.changement();", js)
        self.assertIn('site: "danygame"', js)
        self.assertIn('k.indexOf("peluche-") === 0 ? k.slice(8) : k', js)         # peluche-toby → toby
        self.assertIn('cat["peluche-" + k] ? "peluche-" + k : k', js)              # toby → peluche-toby
        self.assertIn('"/assets/panier-commun.js" + (VERSION ? "?" + VERSION : "")', js)   # cache d'un an : versionné
        self.assertIn("cat[ici].stock !== false", js)                              # rupture : jamais remis au panier

    def test_rien_ne_change_pendant_le_paiement(self):
        """Relecture de Sam : pendant l'étape 2 (Stripe ouvert), le panier n'est pas réécrit ; repris à la sortie."""
        js = (RACINE / "assets" / "site.js").read_text(encoding="utf-8")
        self.assertIn("window.DGPanneau.etape() === 2) { window.PanierCommun.plusTard(); return; }", js)
        self.assertIn('document.dispatchEvent(new CustomEvent("panier-commun"))', js)
        self.assertIn('document.addEventListener("panier-commun", function () { if (fp && fpVu) lancerPeluches(); });', js)
        pn = (RACINE / "assets" / "panneau.js").read_text(encoding="utf-8")
        self.assertEqual(pn.count("window.PanierCommun.reprendre()"), 2)
        self.assertIn("etape: function () { return etape; }", pn)

    def test_les_liens_vers_les_peluches(self):
        js = (RACINE / "assets" / "site.js").read_text(encoding="utf-8")
        self.assertIn('class="lien-peluches" href="https://www.popndance.com/compagnons.html">Nos peluches compagnons →', js)
        pn = (RACINE / "assets" / "panneau.js").read_text(encoding="utf-8")
        self.assertEqual(pn.count('<p class="pn-autre-site"><a href="https://www.popndance.com/compagnons.html">'), 2)


if __name__ == "__main__":
    unittest.main()
