"""05/12 (l'utilisateur) : « tu feras par contre des reçus séparés, et ça partira sûrement dans le même colis ».
Jeux + peluches = UN paiement Stripe, DEUX reçus : Dany Game (jeux + livraison, DG-…) et Pop’nDance (peluches, NB-…).
Chacun a son sous-total et sa part de TPS/TVQ ; les deux totaux additionnés = le montant payé, au cent près."""
import itertools
import json
import unittest

from aide import js, lire

ENT = '{ nom: "Ready Go Game", adresse: "Terrebonne", tps: "123", tvq: "456" }'


def commande(articles, livraison=0, taxes=None, total=None):
    sous = sum(a["total"] for a in articles)
    taxes = taxes if taxes is not None else [{"nom": "TPS 5 %", "montant": round((sous + livraison) * 0.05)},
                                              {"nom": "TVQ 9,975 %", "montant": round((sous + livraison) * 0.09975)}]
    return {"numero": "DG-ABCD1234", "session": "cs_test_abcd1234", "date": 1796400000, "prenom": "Alex", "nom": "Alex T",
            "courriel": "c@example.com", "telephone": "514-555-0000", "articles": articles, "sous_total": sous,
            "livraison": livraison, "taxes": taxes, "total": total if total is not None else sous + livraison + sum(t["montant"] for t in taxes),
            "adresse": ["Alex T", "1 rue Test", "Laval (QC) H7A 1A1", "Canada"]}


def partager(c):
    return js('print(JSON.stringify(require("./_partage.js").partager(%s)))' % json.dumps(c, ensure_ascii=False))


JEU = {"id": "dragonsdeal", "nom": "Dragons Deal", "qte": 1, "total": 1895}
TOBY = {"id": "peluche-toby", "nom": "Peluche Toby", "qte": 1, "total": 1999}


class TestPartage(unittest.TestCase):
    def test_jeux_seulement_un_recu(self):
        r = partager(commande([JEU], livraison=399))
        self.assertEqual([(p["marque"], p["commande"]["numero"], p["autre"]) for p in r], [("danygame", "DG-ABCD1234", None)])

    def test_peluches_seulement_un_recu_popndance(self):
        c = commande([TOBY], livraison=399)
        r = partager(c)
        self.assertEqual([(p["marque"], p["commande"]["numero"]) for p in r], [("popndance", "NB-ABCD1234")])
        self.assertEqual((r[0]["commande"]["total"], r[0]["commande"]["livraison"]), (c["total"], 399))

    def test_jeu_et_peluche_deux_recus(self):
        c = commande([JEU, TOBY])                                     # 38,94 $ : livraison gratuite
        d, p = partager(c)
        self.assertEqual((d["marque"], d["commande"]["numero"], d["autre"]), ("danygame", "DG-ABCD1234", "NB-ABCD1234"))
        self.assertEqual((p["marque"], p["commande"]["numero"], p["autre"]), ("popndance", "NB-ABCD1234", "DG-ABCD1234"))
        self.assertEqual([a["id"] for a in d["commande"]["articles"]], ["dragonsdeal"])
        self.assertEqual([a["id"] for a in p["commande"]["articles"]], ["peluche-toby"])
        self.assertEqual((d["commande"]["sous_total"], p["commande"]["sous_total"]), (1895, 1999))
        self.assertEqual(d["commande"]["total"] + p["commande"]["total"], c["total"])
        for x in (d, p):                                                 # chaque reçu tombe juste : sous-total + livraison + taxes
            k = x["commande"]
            self.assertEqual(k["sous_total"] + k["livraison"] + sum(t["montant"] for t in k["taxes"]), k["total"], x["marque"])
            self.assertEqual([t["nom"] for t in k["taxes"]], ["TPS 5 %", "TVQ 9,975 %"])

    def test_taxe_par_ligne_de_stripe_prioritaire(self):
        c = commande([dict(JEU, taxe=284), dict(TOBY, taxe=300)], taxes=[{"nom": "TPS", "montant": 195}, {"nom": "TVQ", "montant": 389}])
        d, p = partager(c)
        self.assertEqual(sum(t["montant"] for t in p["commande"]["taxes"]), 300)
        self.assertEqual(sum(t["montant"] for t in d["commande"]["taxes"]), 284)
        self.assertEqual(d["commande"]["total"] + p["commande"]["total"], c["total"])

    def test_arrondis_au_cent_pres(self):
        """Toutes les combinaisons (1 à 3 jeux, 1 à 3 peluches, avec ou sans livraison, plusieurs taux) : jamais un cent perdu."""
        cas = []
        for nj, np_, liv, taux in itertools.product((1, 2, 3), (1, 2, 3), (0, 399), ((0.05, 0.09975), (0.13,), (0.05,), (0.15,))):
            arts = [dict(JEU, qte=nj, total=1895 * nj), dict(TOBY, qte=np_, total=1999 * np_)]
            base = 1895 * nj + 1999 * np_ + liv
            cas.append(commande(arts, livraison=liv, taxes=[{"nom": f"T{i}", "montant": round(base * t)} for i, t in enumerate(taux)]))
        r = js('var P = require("./_partage.js"); print(JSON.stringify(%s.map(function (c) { return [c.total, P.partager(c)]; })))' % json.dumps(cas))
        self.assertEqual(len(r), 72)
        for total, (d, p) in r:
            self.assertEqual(d["commande"]["total"] + p["commande"]["total"], total)
            for x in (d, p):
                k = x["commande"]
                self.assertTrue(all(isinstance(t["montant"], int) and t["montant"] >= 0 for t in k["taxes"]))
                self.assertEqual(k["sous_total"] + k["livraison"] + sum(t["montant"] for t in k["taxes"]), k["total"])

    def test_repartir(self):
        r = js('var P = require("./_partage.js"); print(JSON.stringify([P.repartir(100, [1, 1, 1]), P.repartir(7, [0, 0]), P.repartir(5, [3, 1])]))')
        self.assertEqual([sum(x) for x in r], [100, 7, 5])
        self.assertEqual(r[0], [34, 33, 33])


class TestDeuxRecus(unittest.TestCase):
    def recus(self, c):
        return js("""var P = require("./_partage.js"), R = require("./_recu.js"), N = require("./_recu_popndance.js"), B = require("./_recu_boutique.js");
var c = %s, colis = B.aExpedier(c.articles);
print(JSON.stringify(P.partager(c).map(function (x) {
  var recu = x.marque === "popndance"
    ? N.construire({ commande: x.commande, lang: "fr", site: "https://www.popndance.com", entreprise: %s, lienSuivi: "https://danygamecollection.com/suivi/?s=cs_test_abcd1234", note: x.autre ? "Livrée dans le même colis que ta commande Dany Game " + x.autre + "." : null })
    : R.construire({ commande: x.commande, site: "https://danygamecollection.com", entreprise: %s, note: x.autre ? "Vos peluches Pop’nDance (commande " + x.autre + ") arrivent dans le même colis ; leur reçu suit dans un courriel séparé." : null });
  var b = B.recuBoutique({ commande: x.commande, recu: recu, quand: 1796400000, memeColis: x.autre, colisComplet: x.autre ? colis : null });
  return { marque: x.marque, recu: recu, b: b };
})))""" % (json.dumps(c, ensure_ascii=False), ENT, ENT))

    def test_recus_client(self):
        d, p = self.recus(commande([JEU, TOBY]))
        self.assertEqual(d["recu"]["sujet"], "Votre reçu Dany Game Collection · commande DG-ABCD1234")
        self.assertEqual(p["recu"]["sujet"], "Ton reçu Pop’nDance · commande NB-ABCD1234")
        self.assertIn("Dragons Deal", d["recu"]["texte"])
        self.assertNotIn("Toby", d["recu"]["texte"])
        self.assertIn("NB-ABCD1234", d["recu"]["texte"])                 # renvoie à l'autre reçu du même colis
        self.assertIn("Peluche Toby", p["recu"]["texte"])
        self.assertNotIn("Dragons Deal", p["recu"]["texte"])
        self.assertIn("même colis que ta commande Dany Game DG-ABCD1234", p["recu"]["texte"])
        self.assertIn("https://www.popndance.com/ressources/courriel/toby.png", p["recu"]["html"])   # image de la peluche
        self.assertIn("https://danygamecollection.com/suivi/?s=cs_test_abcd1234", p["recu"]["html"])  # le colis se suit chez Dany Game
        self.assertNotIn("étiquette est prête", p["recu"]["texte"])      # pas d'étiquette automatique

    def test_recus_boutique(self):
        d, p = self.recus(commande([dict(JEU, qte=2, total=3790), TOBY]))
        self.assertEqual(d["b"]["sujet"], "📦 À expédier · commande DG-ABCD1234 · 2 jeux · même colis que NB-ABCD1234")
        self.assertEqual(p["b"]["sujet"], "📦 À expédier · commande NB-ABCD1234 · 1 peluche Pop’nDance · même colis que DG-ABCD1234")
        for x in (d, p):
            self.assertIn("colis complet : 2 jeux + 1 peluche Pop’nDance", x["b"]["texte"])
            self.assertIn("Tél. 514-555-0000", x["b"]["texte"])
            self.assertIn("Laval (QC) H7A 1A1", x["b"]["texte"])
        self.assertIn("[ ] 1 × Peluche Toby (peluche Pop’nDance)", p["b"]["texte"])

    def test_un_seul_recu_sans_mention(self):
        (d,) = self.recus(commande([JEU], livraison=399))
        self.assertNotIn("même colis", d["b"]["texte"].lower())
        self.assertNotIn("NB-", d["recu"]["texte"])


class TestTextesSansEtiquetteAuto(unittest.TestCase):
    def test_plus_de_promesse_automatique(self):
        self.assertIn("CHITCHATS_ACTIF: true", lire("api/_config.js"))    # 07/12 : étiquette Chit Chats, comme Pop’nDance
        for f in ("faq/index.html", "api/_recu.js", "api/_recu_popndance.js"):
            t = lire(f)
            self.assertNotIn("dès que votre jeu quitte", t, f)
            self.assertNotIn("dès que ton étiquette est prête", t, f)
        self.assertIn("Si votre envoi a un numéro de suivi", lire("faq/index.html"))


if __name__ == "__main__":
    unittest.main()
