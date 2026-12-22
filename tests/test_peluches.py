"""05/12 : les peluches Pop’nDance proposées avec les jeux et achetées dans le MÊME paiement Dany Game.
Un seul prix, 19,99 $, fixé par le serveur (14/12 : plus de 24,95 $ barré, quoi que dise le compteur de la promo) ; livraison sur le sous-total jeux + peluches ; reçus client et boutique."""
import re
import unittest
from urllib.parse import parse_qs

from aide import RACINE, js, lire
from test_parcours import CLES, OUVERTE

PEL = ["peluche-bamboo", "peluche-bongo", "peluche-leon", "peluche-missbella", "peluche-toby"]


def faux_fetch(actif):
    """Faux réseau : le compteur Pop’nDance répond `actif` (ou tombe si None) ; Stripe note la session créée."""
    promo = "Promise.reject(new Error('réseau'))" if actif is None else \
        "Promise.resolve({ ok: true, status: 200, headers: { get: function () { return null; } }, json: function () { return Promise.resolve({ actif: %s }); } })" % ("true" if actif else "false")
    return r"""function (url, o) {
  o = o || {}; APPELS.push({ url: String(url), corps: o.body || "" });
  if (/popndance\.com\/api\/promo/.test(url)) return %s;
  var d = /checkout\/sessions$/.test(url) ? { id: "cs_test_x", client_secret: "cs_test_secret" } : {};
  return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return null; } }, json: function () { return Promise.resolve(d); } });
}""" % promo


def payer(articles, actif):
    r = js("""var r = faux_res();
var x = attendre(require("./paiement.js")({ method: "POST", headers: { host: "x.app" }, body: { articles: %s } }, r));
print(JSON.stringify({ statut: r.statut, appels: APPELS, e: x.e || null }))""" % articles, env=CLES,
           remplacer={"_config.js": OUVERTE}, fetch=faux_fetch(actif))
    stripe = [a for a in r["appels"] if "api.stripe.com" in a["url"]]
    return r, ({k: v[0] for k, v in parse_qs(stripe[0]["corps"]).items()} if stripe else None)


class TestCatalogue(unittest.TestCase):
    def test_cinq_peluches(self):
        cat = js('print(JSON.stringify(require("./_catalogue.js").CATALOGUE))')
        self.assertEqual(sorted(k for k, v in cat.items() if v.get("type") == "peluche"), PEL)
        for k in PEL:
            self.assertEqual((cat[k]["prix"], cat[k].get("promo"), cat[k]["stock"]), (1999, None, True), k)
            self.assertTrue(cat[k]["nom"].startswith("Peluche "))
            # 06/12 : le bloc du panier montre la 2e photo de la fiche Pop’nDance (avec un enfant)
            self.assertEqual(cat[k]["photo"], f"/img/{k}-enfant-480.webp")
            self.assertTrue((RACINE / cat[k]["photo"].lstrip("/")).is_file(), k)
        self.assertIn('"peluche-toby"', lire("assets/catalogue.js"))          # le panier les connaît aussi

    def test_un_seul_prix_promo_ou_pas(self):
        r = js("""var P = require("./_peluches.js"), C = require("./_catalogue.js").CATALOGUE;
print(JSON.stringify([P.prixDe(C["peluche-toby"], true), P.prixDe(C["peluche-toby"], false), P.prixDe(C["dragonsdeal"], true)]))""")
        self.assertEqual(r, [1999, 1999, 2495])                              # ni les peluches ni les jeux ne changent de prix (22/12 : jeu 24,95 $)

    def test_le_prix_barre_est_parti_partout(self):
        """14/12 (l'utilisateur) : 19,99 $ seul, comme sur popndance ; ni affiché, ni en réserve dans un script."""
        for f in sorted(RACINE.rglob("*")):
            r = f.relative_to(RACINE)
            if f.suffix in (".html", ".js", ".css", ".py") and r.parts[0] not in ("tests", "docs"):
                t = f.read_text(encoding="utf-8")
                for mot in ("px-avant", "Prix habituel", "PELUCHE_AVANT", ".avant"):
                    self.assertNotIn(mot, t, f"{r} : {mot}")
                # 22/12 : 24,95 $ est devenu le prix d'un JEU ; il ne doit jamais côtoyer une peluche (ancien prix barré)
                for ligne in t.splitlines():
                    for bout in re.split(r"[{}]", ligne):                 # un objet du catalogue à la fois
                        if "2495" in bout or "24,95" in bout:
                            self.assertNotRegex(bout.lower(), r"peluche|<s>|barr", f"{r} : {bout[:80]}")

    def test_prix_fixe_19_99(self):
        """08/12 : le prix des peluches reste 19,99 $ même au plafond du compteur (aucun prix ne change tout seul)."""
        self.assertIn("const SUIVRE_COMPTEUR = false;", lire("api/_peluches.js"))
        x = js("""var P = require("./_peluches.js"); P.oublier(); var n = 0;
var x = attendre(P.promoActive(function () { n++; return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ actif: false }); } }); }));
print(JSON.stringify([x.v, n]))""")
        self.assertEqual(x, [True, 0])                                       # ni lu, ni suivi : 19,99 $

    def test_promo_lue_et_jamais_supposee(self):
        """L'ancien comportement (SUIVRE_COMPTEUR = true), gardé au cas où l'utilisateur le redemande."""
        suivre = {"_peluches.js": lire("api/_peluches.js").replace("const SUIVRE_COMPTEUR = false;", "const SUIVRE_COMPTEUR = true;")}

        def lu(reponse):
            return js("""var P = require("./_peluches.js"); P.oublier();
var x = attendre(P.promoActive(function () { return %s; })); print(JSON.stringify(x.v))""" % reponse, remplacer=suivre)
        ok = "Promise.resolve({ ok: true, json: function () { return Promise.resolve(%s); } })"
        self.assertTrue(lu(ok % "{ actif: true, restantes: 94 }"))
        self.assertFalse(lu(ok % "{ actif: false, palier: 3 }"))             # promo finie
        self.assertFalse(lu(ok % "{}"))
        self.assertFalse(lu("Promise.resolve({ ok: false, status: 503 })"))  # compteur indisponible
        self.assertFalse(lu("Promise.reject(new Error('réseau'))"))


class TestPaiement(unittest.TestCase):
    def test_un_jeu_et_une_peluche_promo(self):
        r, p = payer('[{ id: "dragonsdeal", qte: 1 }, { id: "peluche-toby", qte: 1, prix: 1 }]', actif=True)
        self.assertEqual(r["statut"], 200, r)
        self.assertEqual(p["line_items[1][price_data][unit_amount]"], "1999")   # le prix du navigateur (1) est ignoré
        self.assertEqual(p["line_items[1][price_data][product_data][name]"], "Peluche Toby")
        self.assertEqual(p["line_items[1][price_data][product_data][metadata][type]"], "peluche")
        self.assertIn("Pop’nDance", p["line_items[1][price_data][product_data][description]"])
        self.assertEqual(p["metadata[boutique]"], "danygame")
        self.assertEqual(p["metadata[panier]"], "dragonsdeal-1.peluche-toby-1")
        self.assertEqual(p["metadata[peluches]"], "1")
        self.assertEqual(p["shipping_options[0][shipping_rate_data][fixed_amount][amount]"], "0")   # 38,94 $ ≥ 30 $

    def test_promo_finie_ou_injoignable(self):
        # 08/12 : même compteur fini ou injoignable, la peluche reste à 19,99 $ (l'utilisateur décide seul d'un changement)
        for actif in (False, None):
            r, p = payer('[{ id: "peluche-bongo", qte: 2 }]', actif=actif)
            self.assertEqual(r["statut"], 200, actif)
            self.assertEqual(p["line_items[0][price_data][unit_amount]"], "1999", actif)
            self.assertEqual(p["metadata[peluches]"], "2")

    def test_sans_peluche_pas_d_appel_a_popndance(self):
        r, p = payer('[{ id: "runner-100", qte: 1 }]', actif=True)
        self.assertFalse([a for a in r["appels"] if "popndance" in a["url"]])
        self.assertEqual(p["metadata[peluches]"], "0")

    def test_livraison_mixte(self):
        def port(articles, promo):
            return js('print(JSON.stringify(require("./paiement.js").parametres(%s, "https://x", false, %s)["shipping_options[0][shipping_rate_data][fixed_amount][amount]"]))'
                      % (articles, "true" if promo else "false"))
        self.assertEqual(port('[{id:"peluche-toby",qte:1}]', True), "599")                        # 19,99 $ seule
        self.assertEqual(port('[{id:"dragonsdeal",qte:1},{id:"peluche-toby",qte:1}]', True), "0")  # 38,94 $
        self.assertEqual(port('[{id:"peluche-toby",qte:1}]', False), "599")                       # promo ou pas, 19,99 $
        r = js('var L = require("./_livraison.js"); print(JSON.stringify([L.frais(2999), L.frais(3000), L.frais(3894)]))')
        self.assertEqual(r, [599, 0, 0])

    def test_quantite_bornee(self):
        n = js('print(JSON.stringify(require("./paiement.js").nettoyer([{"id":"peluche-leon","qte":50}])))')
        self.assertEqual(n, {"articles": [{"id": "peluche-leon", "qte": 10}]})


class TestPanier(unittest.TestCase):
    def test_bloc_dans_le_panier(self):
        p = lire("assets/panneau.js")
        self.assertIn("h += recommandations(art);", p)                       # 07/12 : la rangée dans le panneau, sous les articles
        self.assertIn('id="peluches"', p)
        # 07/12 : mélange alterné peluche / jeu (assets/reco.js), sans les articles déjà dans le panier
        self.assertIn("var ids = R.ordre(CAT, art);", p)
        self.assertIn("return R.carte(k, CAT, PEL);", p)
        self.assertIn("if (b.dataset.recoAjout) return ajouter(b.dataset.recoAjout, false);", p)
        self.assertIn("PEL = d.peluche", p)                                  # prix donné par le serveur
        self.assertIn("estPeluche(k) && PEL ? PEL.prix : CAT[k].prix", p)
        # la ligne du panier montre la photo avec l'enfant (06/12)
        self.assertEqual(p.count("esc(c.photo || c.image)"), 1)
        self.assertIn(".pn-art .im.ph img { object-fit: cover; }", lire("assets/site.css"))
        self.assertNotIn("avec-peluche", lire("produit/dragonsdeal/index.html"))
        # la quantité du panier reste visible (.qte > span cache l'étiquette « Quantité » de la fiche, pas ce nombre)
        self.assertIn(".p-art .qte > span { position: static; left: auto; }", lire("assets/site.css"))


class TestRangee(unittest.TestCase):
    """06/12 : recommandations sur UNE rangée horizontale (panier : autres jeux + peluches ; fiche : peluches)."""

    def test_rangee_horizontale(self):
        c = lire("assets/site.css")
        self.assertIn(".rang-h { display: flex; gap: 10px; overflow-x: auto;", c)
        self.assertIn("scroll-snap-type: x mandatory", c)
        self.assertIn(".rang-h > * { flex: 0 0 var(--carte, 150px); scroll-snap-align: start; }", c)   # même taille
        self.assertIn(".rang-h > * { flex-basis: 42%; }", c)                 # téléphone : un bout de la carte suivante
        p = lire("assets/panneau.js")
        self.assertIn('<div class="p-pel-g rang-h">', p)
        self.assertIn('<div class="fp-g rang-h"></div>', lire("produit/dragonsdeal/index.html"))   # remplie dans le navigateur
        self.assertIn('closest("[data-rang]")', lire("assets/site.js"))     # flèches ‹ › sur ordinateur


class TestFiche(unittest.TestCase):
    """06/12 : les 5 peluches directement sur la fiche d'un jeu, sous « Ajouter au panier »."""

    def test_bloc_sous_ajouter_au_panier(self):
        for slug in ("dragonsdeal", "runner-100", "miss-cucaracha"):          # 08/12 : poulet-bbq en rupture (test_rupture)
            h = lire(f"produit/{slug}/index.html")
            self.assertLess(h.index("Ajouter au panier"), h.index('<section class="fp" hidden'), slug)   # caché avant l'ajout du jeu
            self.assertIn("Complétez votre commande", h)
            self.assertIn("/assets/reco.js", h)
        s = lire("assets/site.js")
        # 07/12 : rangée construite dans le navigateur (elle dépend du panier) : mélange alterné, sans le jeu de la fiche
        self.assertIn("window.DGReco.ordre(window.DG_CATALOGUE, lire(), form && form.dataset.produit)", s)
        self.assertIn('fp.querySelectorAll(".fp-c.pel [data-px]")', s)       # le prix serveur ne touche que les peluches

    def test_ombre_seulement_panier_ouvert(self):
        """14/12 (l'utilisateur) : fermé, le panneau du panier ne laisse plus d'ombre au bord de la page."""
        regles = re.findall(r"^ *(\.pn(?:\.ouvert)?) \{([^}]*)\}", lire("assets/site.css"), re.M)
        self.assertEqual([s for s, r in regles], [".pn", ".pn.ouvert", ".pn", ".pn.ouvert"])   # ordinateur, téléphone
        for s, r in regles:
            self.assertEqual("box-shadow: " in r, s == ".pn.ouvert", s)

    def test_carte_et_liens(self):
        """07/12 : photo et nom cliquables (jeu : sa fiche Dany Game ; peluche : popndance.com, nouvel onglet), « Voir »,
        « Ajouter » à part ; images légères et différées ; les jeux ne changent pas de photo."""
        pel, jeu = js(lire("assets/reco.js") + """
var C = require("./_catalogue.js").CATALOGUE;
print(JSON.stringify([DGReco.carte("peluche-toby", C, { prix: 1999 }), DGReco.carte("runner-100", C, null)]))""")
        self.assertIn('<img class="a" src="/img/peluche-toby-480.webp"', pel)
        self.assertIn('<img class="b" src="/img/peluche-toby-enfant-480.webp"', pel)
        self.assertIn("<b>19,99 $</b>", pel)
        self.assertNotIn("<s>", pel)
        self.assertEqual(pel.count('href="https://www.popndance.com/compagnon-toby.html" target="_blank" rel="noopener"'), 3)
        self.assertIn(">Voir ↗</a>", pel)
        self.assertNotIn('class="b"', jeu)
        self.assertEqual(jeu.count('href="/produit/runner-100/"'), 3)       # photo, nom et « Voir »
        self.assertNotIn("_blank", jeu)
        self.assertIn('data-reco-ajout="runner-100"', jeu)
        self.assertIn("<b>24,95 $</b>", jeu)
        self.assertTrue(all('loading="lazy"' in i for i in re.findall(r"<img[^>]*>", pel + jeu)))
        s = lire("assets/site.js")
        # téléphone : 1er toucher sur la photo d'une peluche = 2e image ; 2e toucher (ou le nom) = la fiche
        self.assertIn('a.classList.contains("fp-ph") && !c.classList.contains("voir2")', s)
        self.assertIn('if (a.target !== "_blank" && window.DGPanneau) window.DGPanneau.fermer();', s)

    def test_alternance_et_ajout(self):
        s = lire("assets/site.js")
        r = lire("assets/reco.js")
        # 07/12 (« trop vite ») : ~3,5 s par photo, fondu 0,8 s, cartes décalées ; réglable par des constantes.
        # 08/12 (l'utilisateur : la fiche PAREILLE au panier) : UNE horloge dans assets/reco.js, pour la fiche ET le panneau.
        self.assertIn("var ALTERNANCE_MS = 3500, DECALAGE_MS = 700, horloge = null;", r)
        self.assertIn('c.matches(":hover") || c.classList.contains("voir2")', r)       # pas pendant le survol
        self.assertIn('if (calme) { c.classList.add("alt"); return; }', r)            # moins d'animations : photo 2 fixe
        self.assertIn("window.DGReco.animer();", s)
        self.assertIn("window.DGReco.animer();", lire("assets/panneau.js"))
        self.assertNotIn("setInterval", s.split("// vidéo héros")[0])                  # plus d'horloge propre à la fiche
        # 08/12 (l'utilisateur) : l'ajout n'ouvre PLUS le panier ; « Ajouté ✓ » 2 s sur le bouton et le compteur bondit ;
        # le bloc des recommandations apparaît sans faire défiler la page
        self.assertIn("ajoute(f.querySelector(\"[type=submit]\")); bondir();\n      montrerPeluches(true);", s)
        self.assertNotIn("window.DGPanneau.ouvrir(1); montrerPeluches", s)
        self.assertIn('b.textContent = "Ajouté ✓"', s)
        self.assertIn("}, 2000);", s)
        self.assertIn("garder(p); deja(carte); ajoute(this); bondir();", s)
        self.assertIn(".sac em.bondit { animation: bondit", lire("assets/site.css"))
        self.assertIn("fp.hidden = false;", s)
        self.assertIn('scrollTo({ top: Math.max(0, fp.getBoundingClientRect().top + scrollY - h - 12), behavior: calme ? "auto" : "smooth" });', s)
        self.assertIn(".fp.apparait { animation: fp-apparait", lire("assets/site.css"))
        # 07/12 : survol (souris) ou toucher (téléphone) : la photo avec l'enfant tout de suite, puis l'alternance reprend
        self.assertIn("@media (hover: hover) { .fp-c.pel:hover .fp-ph .b { opacity: 1; transition-duration: .2s; } }", lire("assets/site.css"))
        self.assertIn(".fp-c.pel.voir2 .fp-ph .b { opacity: 1;", lire("assets/site.css"))
        self.assertIn('c.classList.add("voir2")', s)                         # toucher : la photo 2 tout de suite (l'horloge attend)
        self.assertIn("garder(p); deja(carte);", s)                          # sans quitter la page, compteur à jour (garder → majNb)
        self.assertIn('"✓ " + n + " dans le panier"', s)
        self.assertIn('fetch("/api/paiement")', s)
        self.assertIn('addEventListener("pageshow", tousDeja);', s)          # retour arrière : « ✓ » à jour
        c = lire("assets/site.css")
        self.assertIn(".fp-c.alt .fp-ph .b { opacity: 1; }", c)
        self.assertIn("transition: opacity .8s ease", c)


COMMANDE = """{ numero: "DG-ABCD1234", session: "cs_test_x", date: 1796400000, prenom: "Alex", nom: "Alex T", courriel: "c@example.com",
  articles: [{ id: "dragonsdeal", nom: "Dragons Deal", qte: 1, total: 1895 }, { id: "peluche-toby", nom: "Peluche Toby", qte: 2, total: 3998 }],
  sous_total: 5893, livraison: 0, taxes: [{ nom: "TPS 5 %", montant: 295 }], total: 6188, adresse: ["Alex T", "1 rue Test"] }"""


class TestRecus(unittest.TestCase):
    def test_recu_client(self):
        r = js("""var R = require("./_recu.js"); var x = R.construire({ commande: %s, site: "https://x", entreprise: { nom: "Ready Go Game", adresse: "Qc" } });
print(JSON.stringify(x))""" % COMMANDE)
        self.assertIn("Peluche Pop’nDance · Qté 2", r["html"])
        self.assertIn("Jeu de société · Qté 1", r["html"])
        self.assertIn("scannez le code QR de son étiquette", r["html"])
        self.assertIn("scannez le code QR de son étiquette", r["texte"])
        self.assertIn("2 × Peluche Toby", r["texte"])

    def test_recu_client_sans_peluche(self):
        r = js("""var R = require("./_recu.js"); var c = %s; c.articles = c.articles.slice(0, 1);
print(JSON.stringify(R.construire({ commande: c, site: "https://x", entreprise: { nom: "R", adresse: "Q" } }).texte))""" % COMMANDE)
        self.assertNotIn("code QR", r)

    def test_recu_boutique_a_expedier(self):
        r = js("""var B = require("./_recu_boutique.js");
print(JSON.stringify([B.aExpedier(%s.articles), B.aExpedier([{ id: "runner-100", qte: 2 }]), B.aExpedier([{ id: "peluche-leon", qte: 1 }])]))""" % COMMANDE)
        self.assertEqual(r, ["1 jeu + 2 peluches Pop’nDance", "2 jeux", "1 peluche Pop’nDance"])


if __name__ == "__main__":
    unittest.main()
