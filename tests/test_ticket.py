"""Le ticket de commande interne (21/12/2026) : UN courriel par commande, même format pour les deux boutiques, à info@.
CE FICHIER DE TEST EST LE MÊME DANS LES DEUX DÉPÔTS (novabella-site et danygame-site), comme api/_ticket.js.
Si api/_ticket.js change : le recopier tel quel dans l'autre dépôt, puis mettre la nouvelle empreinte dans les deux tests.
JavaScriptCore (pas de Node sur le Mac). Lancer depuis la racine : python3 -m unittest discover -s tests"""
import hashlib
import json
import pathlib
import subprocess
import unittest

RACINE = pathlib.Path(__file__).resolve().parent.parent
JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"
EMPREINTE = "4a1f4dad0ae107cb25438370d47950f41c27cbab9197872d03dea37802aebeb3"

COMMANDE = {
    "numero": "NB-AB12CD34", "date": 1796400000, "courriel": "alex@exemple.ca", "nom": "Alex <Exemple>",
    "articles": [{"nom": "Lot de 3 peluches Pop’nDance : Toby, Leon, Bongo", "qte": 1}, {"nom": "RUNNER 100", "qte": 1}],
    "sous_total": 7397, "livraison": 0, "taxes": [{"montant": 370}, {"montant": 738}], "total": 8505,
    "adresse": ["Alex <Exemple>", "123, rue Exemple", "Laval (QC) H7A 1A1", "Canada"],
}
COLIS = [{"qte": 1, "nom": "Toby", "genre": "peluche"}, {"qte": 1, "nom": "Leon", "genre": "peluche"},
         {"qte": 1, "nom": "Bongo", "genre": "peluche"}, {"qte": 1, "nom": "RUNNER 100", "genre": "jeu"}]


def js(code):
    src = (RACINE / "api" / "_ticket.js").read_text(encoding="utf-8")
    prog = "var module={exports:{}};(function(module,exports){" + src + "\n})(module,module.exports);var T=module.exports;" + code
    r = subprocess.run([JSC, "-e", prog], capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise AssertionError(r.stdout + r.stderr)
    return json.loads(r.stdout.strip())


def ticket(**extra):
    args = dict(boutique="popndance", commande=COMMANDE, colis=COLIS, telephone="514 555-0000",
                etiquette={"texte": "✅ Étiquette jointe", "pdf": "https://chitchats.com/l.pdf", "lien": "https://chitchats.com/s/1"},
                paiement="pi_123")
    args.update(extra)
    return js("print(JSON.stringify(T.ticket(%s)));" % json.dumps(args))


class Jumeaux(unittest.TestCase):
    def test_meme_fichier_dans_les_deux_depots(self):
        h = hashlib.sha256((RACINE / "api" / "_ticket.js").read_bytes()).hexdigest()
        self.assertEqual(h, EMPREINTE, "api/_ticket.js a changé : le recopier dans l'autre dépôt et mettre l'empreinte dans les 2 tests")

    def test_sans_require_et_une_seule_adresse(self):
        src = (RACINE / "api" / "_ticket.js").read_text(encoding="utf-8")
        self.assertNotIn("require(", src)
        self.assertNotIn("process.env", src)
        self.assertEqual(js("print(JSON.stringify(T.INTERNE));"), "info@novabellax7.com")
        self.assertNotIn("gmail", src.lower())


class Ticket(unittest.TestCase):
    def test_sujet_sans_donnee_personnelle(self):
        s = ticket()["sujet"]
        self.assertEqual(s, "🧾 NB-AB12CD34 · Pop’nDance · 1 jeu + 3 peluches · 85,05 $")
        for interdit in ("Alex", "Laval", "exemple", "514"):
            self.assertNotIn(interdit, s)

    def test_contenu_dans_l_ordre(self):
        t = ticket()["texte"]
        ordre = ["🧾 NB-AB12CD34 · Pop’nDance · 1 jeu + 3 peluches · 85,05 $", "À METTRE DANS LE COLIS :", "[ ] 1 × Toby",
                 "[ ] 1 × RUNNER 100 (jeu)", "LIVRER À :", "123, rue Exemple", "Tél. 514 555-0000", "alex@exemple.ca",
                 "ÉTIQUETTE :", "✅ Étiquette jointe", "COMMANDE :", "1 × Lot de 3 peluches Pop’nDance : Toby, Leon, Bongo",
                 "Sous-total 73,97 $ · Livraison gratuite · Taxes 11,08 $ · Total payé 85,05 $",
                 "🖨️ Imprimer l'étiquette : https://chitchats.com/l.pdf", "Ouvrir dans Chit Chats : https://chitchats.com/s/1",
                 "https://dashboard.stripe.com/payments/pi_123"]
        pos = [t.index(x) for x in ordre]
        self.assertEqual(pos, sorted(pos))

    def test_juste_le_ticket(self):
        """21/12 (l'utilisateur) : rien d'autre que le ticket : pas de copie du reçu client, pas de date, pas de reçu Stripe."""
        b = ticket(recu={"texte": "RECU CLIENT", "html": "<html><body><p>RECU</p></body></html>"}, recuStripe="https://pay.stripe.com/r", langue="en")
        for x in (b["texte"], b["html"]):
            for interdit in ("RECU", "Copie du reçu", "pay.stripe.com", "heure de Montréal", "client en"):
                self.assertNotIn(interdit, x)

    def test_dany_game_et_html_echappe(self):
        b = ticket(boutique="danygame", langue="fr")
        self.assertTrue(b["sujet"].startswith("🧾 NB-AB12CD34 · Dany Game ·"))
        self.assertIn("Alex &lt;Exemple&gt;", b["html"])
        self.assertNotIn("<Exemple>", b["html"])

    def test_sans_chit_chats_ni_colis(self):
        b = ticket(colis=None, etiquette=None, paiement=None, telephone=None)
        self.assertIn("créer l'envoi à la main", b["texte"])
        self.assertIn("[ ] 1 × RUNNER 100", b["texte"])               # sans colis : les articles achetés
        self.assertNotIn("Stripe", b["texte"])

    def test_etiquette_prete(self):
        b = js("print(JSON.stringify(T.etiquettePrete(%s)));" % json.dumps(dict(boutique="danygame", commande=COMMANDE, colis=COLIS,
               etiquette={"texte": "✅ Étiquette achetée", "pdf": "https://chitchats.com/l.pdf"})))
        self.assertEqual(b["sujet"], "🖨️ Étiquette prête · NB-AB12CD34 · Dany Game")
        self.assertIn("https://chitchats.com/l.pdf", b["texte"])
        self.assertIn("123, rue Exemple", b["texte"])


if __name__ == "__main__":
    unittest.main()
