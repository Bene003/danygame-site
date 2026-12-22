"""22/12 (Superviseur, QG 1729) : campagne de pubs des jeux sur danygame.
- « Acheter maintenant » : le même ajout que « Ajouter au panier », puis le panneau s'ouvre à l'étape Paiement (1 toucher).
- La pub (utm) gardée jusqu'au paiement : 7 jours dans le navigateur, puis jointe à la commande Stripe (metadata).
- Le pixel Meta PRÉPARÉ et ÉTEINT, un seul réglage ; la valeur de chaque événement, lots de jeux compris."""
import json
import unittest

from aide import js, lire

PIXEL = lire("assets/pixel.js")
LOTS = lire("assets/lots-jeux.js")
CAT = 'require("./_catalogue.js").CATALOGUE'


def meta(e, x):
    return js(LOTS + "\n" + PIXEL + "\nprint(JSON.stringify(DGPixel.pourMeta(%s, %s, %s, DGLotsJeux)))" % (json.dumps(e), json.dumps(x), CAT))


def params(pub):
    return js('print(JSON.stringify(require("./paiement.js").parametres([{id:"runner-100",qte:1}], "https://x", true, false, %s)))' % json.dumps(pub))


class Valeurs(unittest.TestCase):
    def test_fiche(self):
        n, d = meta("produit", {"id": "runner-100"})
        self.assertEqual(n, "ViewContent")
        self.assertEqual((d["value"], d["currency"], d["content_ids"], d["content_category"]), (24.95, "CAD", ["runner-100"], "jeu"))

    def test_panier_lots_compris(self):
        for nb, v in ((1, 24.95), (2, 39.95), (3, 64.9), (4, 74.95)):
            n, d = meta("panier", {"id": "runner-100", "nb": nb})
            self.assertEqual((n, d["value"], d["num_items"]), ("AddToCart", v, nb), nb)

    def test_peluche(self):
        n, d = meta("panier", {"id": "peluche-toby", "nb": 2})
        self.assertEqual((d["value"], d["content_category"]), (39.98, "peluche"))

    def test_paiement_et_achat(self):
        n, d = meta("paiement", {"nb": 4, "montant": 74.95})
        self.assertEqual((n, d["value"], d["num_items"]), ("InitiateCheckout", 74.95, 4))
        r = meta("achat", {"nb": 2, "montant": 39.95, "cmd": "abc123"})
        self.assertEqual((r[0], r[1]["value"], r[2]["eventID"]), ("Purchase", 39.95, "achat-abc123"))

    def test_rien_sans_valeur(self):
        self.assertIsNone(meta("achat", {"nb": 0, "montant": 0}))
        self.assertIsNone(meta("panier", {"id": "inconnu", "nb": 1}))
        self.assertIsNone(meta("vue", {}))


class Pixel(unittest.TestCase):
    def test_pixel_danygame_un_seul_reglage(self):
        # 22/12 (l'utilisateur, QG 1730) : un pixel À PART pour danygame, jamais celui de Pop’nDance
        self.assertEqual(PIXEL.count('var PIXEL_ID = "1110249528698616";'), 1)
        self.assertNotIn("1188225317049441", PIXEL)
        self.assertIn('var permis = /^\\d{10,20}$/.test(PIXEL_ID) && !test && (h === "danygamecollection.com"', PIXEL)
        self.assertNotIn("fbq", lire("assets/suivi.js"))

    def test_sur_toutes_les_pages_apres_panneau(self):
        h = lire("produit/runner-100/index.html")
        self.assertLess(h.index("/assets/panneau.js"), h.index("/assets/pixel.js"))
        self.assertIn("/assets/pixel.js", lire("index.html"))

    def test_achat_porte_la_commande(self):
        for f in ("assets/merci.js", "assets/panneau.js"):
            self.assertIn('montant: d.valeur || 0, cmd: id.slice(-12) }', lire(f), f)


SESSION = {"id": "cs_live_abcdefghijklmnop123456", "created": 1766400000, "amount_subtotal": 3995, "currency": "cad",
           "metadata": {"boutique": "danygame", "pub": "oui", "ip": "1.2.3.4", "ua": "Navigateur"},
           "customer_details": {"email": "Client@Exemple.ca", "phone": "+1 514 555 0000", "name": "Prenom Nom", "address": {"country": "CA"}},
           "line_items": {"data": [{"quantity": 1, "price": {"unit_amount": 1998, "product": {"metadata": {"id": "runner-100"}}}},
                                   {"quantity": 1, "price": {"unit_amount": 1997, "product": {"metadata": {"id": "dragonsdeal"}}}}]}}
FAUX = "function (u, o) { ENVOIS.push({ u: u, corps: JSON.parse(o.body) }); return Promise.resolve({ ok: true, status: 200 }); }"


def envoi(session, env):
    return js("var ENVOIS = [];\nrequire('./_pub.js').envoyerAchat(%s, 'danygame').then(function (r) { print(JSON.stringify({ r: r, envois: ENVOIS })); });"
              % json.dumps(session), env=env, fetch=FAUX)


class ApiConversions(unittest.TestCase):
    def test_eteinte_sans_jeton(self):
        self.assertEqual(envoi(SESSION, {})["r"], "meta: non branché")

    def test_achat_envoye(self):
        d = envoi(SESSION, {"META_CAPI_TOKEN": "jeton-essai"})
        self.assertEqual(d["r"], "meta: ok")
        e = d["envois"][0]
        self.assertIn("graph.facebook.com/v21.0/1110249528698616/events", e["u"])
        self.assertNotIn("1188225317049441", e["u"])                       # jamais le pixel de Pop’nDance
        x = e["corps"]["data"][0]
        self.assertEqual((x["event_name"], x["event_id"]), ("Purchase", "achat-" + SESSION["id"][-12:]))
        self.assertEqual((x["custom_data"]["value"], x["custom_data"]["currency"]), (39.95, "CAD"))   # lot de 2 jeux
        self.assertEqual(x["custom_data"]["content_ids"], ["runner-100", "dragonsdeal"])
        texte = json.dumps(x["user_data"])
        self.assertNotIn("Exemple", texte)                                  # haché, jamais en clair
        self.assertNotIn("514", texte)

    def test_sans_accord_ou_autre_boutique(self):
        s = dict(SESSION, metadata={"boutique": "danygame"})
        self.assertEqual(envoi(s, {"META_CAPI_TOKEN": "x"})["r"], "meta: témoins refusés")
        s = dict(SESSION, metadata={"boutique": "popndance", "pub": "oui"})
        self.assertEqual(envoi(s, {"META_CAPI_TOKEN": "x"})["r"], "meta: autre boutique")

    def test_meme_numero_que_le_navigateur(self):
        self.assertIn('cmd: id.slice(-12)', lire("assets/merci.js"))
        self.assertIn('{ eventID: "achat-" + x.cmd }', PIXEL)
        self.assertIn('const idEvenement = (id) => "achat-" + String(id || "").slice(-12);', lire("api/_pub.js"))

    def test_webhook_une_fois(self):
        w = lire("api/stripe-webhook.js")
        self.assertIn("if (!fait.pub_meta) {", w)
        self.assertIn('if (r === "meta: ok") await noter("pub_meta"', w)


class Temoins(unittest.TestCase):
    def test_bandeau_avant_pixel(self):
        self.assertIn('if (charge || choix() !== "oui" || PRIVE.test(q)) return;', PIXEL)
        self.assertIn('if (choix() === null) bandeau();', PIXEL)
        self.assertIn('racine.fbq("set", "autoConfig", false, PIXEL_ID);', PIXEL)
        self.assertIn('data-temoins>Témoins</a>', lire("index.html"))

    def test_accord_joint_a_la_commande(self):
        p = js('print(JSON.stringify(require("./paiement.js").parametres([{id:"runner-100",qte:1}], "https://x", true, false, '
               '{temoins: "oui"}, {headers: {"x-forwarded-for": "1.2.3.4, 5.6.7.8", "user-agent": "Nav"}})))')
        self.assertEqual((p["metadata[pub]"], p["metadata[ip]"], p["metadata[ua]"]), ("oui", "1.2.3.4", "Nav"))
        p = params({"temoins": "non"})
        self.assertFalse([k for k in p if k in ("metadata[pub]", "metadata[ip]", "metadata[ua]")])
        self.assertIn('if (lireL("dg-temoins") === "oui" && !test) o.temoins = "oui";', lire("assets/suivi.js"))


class Provenance(unittest.TestCase):
    def test_metadata_stripe(self):
        p = params({"utm_source": "facebook", "utm_campaign": "jeux-noel", "utm_content": "runner-video-1"})
        self.assertEqual((p["metadata[utm_source]"], p["metadata[utm_campaign]"], p["metadata[utm_content]"]),
                         ("facebook", "jeux-noel", "runner-video-1"))

    def test_rien_de_douteux(self):
        p = params({"utm_content": "Runner Noël <1>", "utm_campaign": "x" * 90, "utm_source": "<>", "courriel": "a@b.c"})
        self.assertEqual(p["metadata[utm_content]"], "Runner-Noel-1")
        self.assertNotIn("metadata[utm_source]", p)
        self.assertEqual(len(p["metadata[utm_campaign]"]), 60)
        self.assertFalse([k for k in p if "courriel" in k])
        self.assertFalse([k for k in params(None) if "utm" in k])

    def test_navigateur(self):
        s = lire("assets/suivi.js")
        self.assertIn('ecrireL("dg-pub", JSON.stringify({ u: src, t: Date.now() }));', s)
        self.assertIn("Date.now() - pub.t < 7 * 864e5", s)
        self.assertIn("src.retour = 1;", s)
        self.assertIn("pub: window.dgProvenance ? window.dgProvenance() : {}", lire("assets/panneau.js"))


class AcheterMaintenant(unittest.TestCase):
    def test_bouton(self):
        h = lire("produit/runner-100/index.html")
        self.assertIn('<button class="btn sombre acheter-vite" type="button" data-acheter>Acheter maintenant</button>', h)
        self.assertNotIn("data-acheter", lire("produit/poulet-bbq/index.html"))          # en rupture : pas d'achat
        s = lire("assets/site.js")
        self.assertIn("window.DGPanneau.ouvrir(1); window.DGPanneau.payer();", s)
        self.assertIn("var ajout = ajouterLot();", s)
        self.assertIn("payer: payer,", lire("assets/panneau.js"))


class PagesDArrivee(unittest.TestCase):                                 # 22/12 : /jouer/ d'Edith, fusionnée
    def test_bouton_pixel_suivi(self):
        for j in ("runner-100", "dragonsdeal", "miss-cucaracha"):
            h = lire("jouer/%s/index.html" % j)
            self.assertIn('data-acheter>Acheter maintenant</button>', h, j)
            self.assertLess(h.index("/assets/panneau.js"), h.index("/assets/pixel.js"), j)
            self.assertIn("/assets/suivi.js", h, j)
        self.assertIn("/^\\/(?:produit|jouer)\\/([a-z0-9-]+)\\/?$/", lire("assets/suivi.js"))
        self.assertIn("/^\\/(?:produit|jouer)\\/([a-z0-9-]+)\\/?$/", PIXEL)


class PouletBBQ(unittest.TestCase):
    def test_3_jetons(self):                                               # le règlement (fr et en) dit 3 (Lucas, QG 1728)
        h = lire("produit/poulet-bbq/index.html")
        self.assertIn("3 jetons Super Chef", h)
        self.assertNotIn("5 jetons", h)
        self.assertNotIn("5 jetons", lire("videohowtoplay4/index.html"))


if __name__ == "__main__":
    unittest.main()


class VraiesPhotos(unittest.TestCase):                                   # 22/12 (l'utilisateur, QG 1741 ; images d'Edith)
    IDS = ("toby", "bongo", "leon", "bamboo", "missbella")

    def test_plus_aucun_rendu_3d(self):
        import pathlib, re
        racine = pathlib.Path(__file__).resolve().parent.parent
        for f in list(racine.glob("**/*.html")) + [racine / "assets" / "catalogue.js", racine / "api" / "_catalogue.js"]:
            if ".git" in f.parts:
                continue
            self.assertFalse(re.search(r"peluche-(toby|bongo|leon|bamboo|missbella)-(480|960)\.webp", f.read_text(encoding="utf-8")), f)

    def test_photos_et_ronds(self):
        import pathlib
        racine = pathlib.Path(__file__).resolve().parent.parent
        c = lire("api/_catalogue.js")
        for i in self.IDS:
            for n in ("vraie-480", "vraie-600", "rond-216", "enfant-480"):
                self.assertTrue((racine / "img" / ("peluche-%s-%s.webp" % (i, n))).is_file(), (i, n))
            self.assertIn('"image": "/img/peluche-%s-vraie-600.webp"' % i, c)
            self.assertIn('"rond": "/img/peluche-%s-rond-216.webp"' % i, c)
            self.assertIn('"photo": "/img/peluche-%s-enfant-480.webp"' % i, c)          # les photos avec enfant restent
        self.assertEqual(lire("jouer/runner-100/index.html").count("-rond-216.webp"), 0)      # 22/12 (QG 1772) : panier seulement
        self.assertIn("esc(cat[k].rond || cat[k].image)", lire("assets/reco.js"))


class TextesLucas(unittest.TestCase):                                    # 22/12 (Lucas, QG 1750)
    def test_politique_complete(self):
        h = lire("politique-de-confidentialite/index.html")
        self.assertIn("<b>Google (Google Sheets) :</b> notre registre des commandes", h)
        self.assertIn("<b>Meta (Facebook, Instagram) :</b> seulement si vous avez accepté les témoins publicitaires", h)
        self.assertIn("carte, Apple Pay, Google Pay et les autres moyens offerts par Stripe", h)   # activé (QG 1784)
        f = lire("faq/index.html")                                        # 22/12 (QG 1795) : un seul délai partout
        self.assertIn("Comptez 3 à 7 jours ouvrables au total", f)
        self.assertNotIn("2 à 5 jours", f)

    def test_miss_cucaracha_sans_10_animaux(self):
        import pathlib
        racine = pathlib.Path(__file__).resolve().parent.parent
        for f in racine.glob("**/*.html"):
            if ".git" not in f.parts:
                self.assertNotIn("10 animaux", f.read_text(encoding="utf-8"), f)


class JoueursDuree(unittest.TestCase):                                   # 22/12 (l'utilisateur, QG 1759 : boîtes imprimées)
    VRAI = {"runner-100": ("De 2 à 10 joueurs", "15 min"), "dragonsdeal": ("De 2 à 6 joueurs", "20 min"),
            "poulet-bbq": ("De 2 à 5 joueurs", "20 min"), "miss-cucaracha": ("De 2 à 10 joueurs", "15 min")}

    def test_fiches(self):
        for j, (n, d) in self.VRAI.items():
            h = lire("produit/%s/index.html" % j)
            self.assertIn('<p class="age">%s</p>' % n, h, j)
            self.assertIn('<p class="age">Durée d’une partie : %s</p>' % d, h, j)
        self.assertNotIn("3 à 10", lire("produit/miss-cucaracha/index.html"))

    def test_pages_d_arrivee(self):
        for j in ("runner-100", "dragonsdeal", "miss-cucaracha"):
            n, d = self.VRAI[j]
            self.assertIn("<li>%s</li><li>%s</li>" % (n, d), lire("jouer/%s/index.html" % j), j)


class VideoLCN(unittest.TestCase):                                       # 22/12 (l'utilisateur, QG 1759 ; place d'Edith)
    def test_fichier_leger(self):
        import pathlib
        f = pathlib.Path(__file__).resolve().parent.parent / "media" / "lcn-720.mp4"
        self.assertTrue(f.is_file())
        self.assertLess(f.stat().st_size, 4_000_000)                     # sous 4 Mo (Vercel la met en cache)
        self.assertIn(b"avc1", f.read_bytes()[:200_000])                 # H.264, lisible partout (pas HEVC)

    def test_rien_avant_d_etre_visible(self):
        h = lire("index.html")
        self.assertIn('preload="none" poster="/media/lcn-poster.webp" data-src="/media/lcn-720.mp4"', h)
        self.assertNotIn('src="/media/lcn-720.mp4"', h.replace('data-src="/media/lcn-720.mp4"', ""))
        s = lire("assets/site.js")
        self.assertIn('if (!v.getAttribute("src") && v.dataset.src) { v.src = v.dataset.src; v.load(); }', s)
        self.assertIn("prefers-reduced-motion: reduce", s)
        self.assertIn('b.setAttribute("aria-pressed", String(!v.muted));', s)


class PromoEnHaut(unittest.TestCase):                                    # 22/12 (l'utilisateur, QG 1801) : comme popndance
    def test_barres_au_dessus_des_articles(self):
        p = lire("assets/panneau.js")
        self.assertIn("corps.innerHTML = avis + promo + h;", p)
        i = p.index("var promo = ")
        bloc = p[i:p.index(";\n", i)]
        self.assertIn('<div class="pn-livr">', bloc)                     # la barre de livraison gratuite
        self.assertIn("lotsJeux(nj) + encore(nj)", bloc)                  # les lots de jeux et « Encore 1 jeu… »
        self.assertNotIn("lotsJeux(nj)", p[p.index("var h = cles.map"):i])   # plus sous les articles
