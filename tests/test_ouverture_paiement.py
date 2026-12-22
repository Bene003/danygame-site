"""14/12 : l'ouverture du paiement, solide. On fait tourner le vrai code du panneau dans JavaScriptCore avec un faux Stripe
FIDÈLE au vrai (lu dans js.stripe.com le 14/12) : initEmbeddedCheckout rend son formulaire dès que son morceau de code est
chargé, SANS attendre fetchClientSecret (un refus de notre serveur ne fait donc pas échouer l'ouverture : cadre vide), et
refuse un 2e formulaire tant que le premier n'est pas détruit. Défauts couverts : retour rapide au panier (ancien panier
affiché ou erreur), serveur qui refuse, réseau ou Stripe qui ne répond jamais."""
import json
import pathlib
import re
import subprocess
import unittest

RACINE = pathlib.Path(__file__).resolve().parent.parent
PANNEAU = (RACINE / "assets/panneau.js").read_text(encoding="utf-8")
JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"
BLOC = re.search(r"  // ---- étape 2 : paiement Stripe intégré.*?(?=\n  // ---- )", PANNEAU, re.S)[0]

DECOR = r"""
var heure = 0, horloge = [], posts = [], gets = 0, getMuet = false, refusStripe = 0, existant = null, attente = [], morceau = true;
function setTimeout(f, ms) { horloge.push({ a: heure + (ms || 0), f: f }); return horloge.length; }
function clearTimeout() {}
function tic() { for (var i = 0; i < 30; i++) drainMicrotasks(); }
function passer(ms) {                                   // le temps avance, dans l'ordre
  var fin = heure + ms; tic();
  for (;;) { var h = horloge.filter(function (x) { return x.a <= fin; }).sort(function (x, y) { return x.a - y.a; })[0];
    if (!h) break; horloge.splice(horloge.indexOf(h), 1); heure = h.a; h.f(); tic(); }
  heure = fin;
}
function fetch(url, o) {
  if (!o) { gets++; return getMuet ? new Promise(function () {}) : Promise.resolve({ ok: true, json: function () { return Promise.resolve({ ouvert: true, cle: "pk" }); } }); }
  return new Promise(function (ok, ko) { posts.push({ articles: JSON.parse(o.body).articles, couper: function () { ko(new Error("réseau")); tic(); },
    repondre: function (d) { ok({ ok: true, json: function () { return Promise.resolve(d); } }); tic(); } }); });
}
function arriver() { morceau = true; attente.splice(0).forEach(function (f) { f(); }); tic(); }     // le code de Stripe arrive
var window = { Stripe: function () { return { initEmbeddedCheckout: function (opt) {
  return (morceau ? Promise.resolve() : new Promise(function (ok) { attente.push(ok); })).then(function () {
    if (refusStripe > 0) { refusStripe--; throw new Error("panne passagère"); }
    if (existant && !existant.detruit) throw new Error("You cannot have multiple Embedded Checkout objects.");
    var moi = existant = { detruit: false, monte: false, s: null };
    function peindre() { if (moi.monte && !moi.detruit) zone.innerHTML = moi.s ? "FORMULAIRE " + moi.s : "CADRE VIDE"; }
    opt.fetchClientSecret().then(function (s) { moi.s = s; peindre(); }, function () {});
    return { mount: function () { moi.monte = true; peindre(); },
      destroy: function () { if (moi.detruit) throw new Error("déjà détruit"); moi.detruit = true; if (moi.monte) zone.innerHTML = ""; } };
  });
} }; } };
var zone = { innerHTML: "" }, corps = {}, pied = { style: {}, innerHTML: "" }, location = { href: "https://x/" };
Object.defineProperty(corps, "innerHTML", { set: function () { zone.innerHTML = ""; } });
var document = { getElementById: function () { return etape === 2 ? zone : null; } };
var etape = 1, checkout = null, infos = null, LANG = "fr", LIV = { prix: 599, gratuit_des: 3000 }, art = { a: 1 };
var TX = { recap: function () { return ""; }, off: "BIENTOT", err: "pas pu s'ouvrir", encore: "Réessayer" };
function rendre() {} function argent() { return ""; } function nb() { return 1; } function sous() { return 1999; } function livr() { return 599; }
function pub() {} function prixDe() { return 1999; } function sousTotal() { return 1999; } function esc(s) { return s; } function fini() {}
function propre() { return { art: art }; }
function lireInfos() { if (!infos) infos = fetch("/api/paiement").then(function (r) { return r.json(); }).catch(function () { infos = null; return {}; }); return infos; }
function revenir() { etape = 1; demonter(); tic(); }
function etat() { return zone.innerHTML.replace(/<[^>]*>/g, ""); }
function erreur() { return /pas pu s/.test(etat()) && /pn-go[^>]*>R.essayer/.test(pied.innerHTML); }
"""


def jouer(scenario):
    r = subprocess.run([JSC, "-e", DECOR + BLOC + "\n" + scenario + "\nprint(JSON.stringify(R));"],
                       capture_output=True, text=True, timeout=60)
    if r.returncode != 0 or not r.stdout.strip():
        raise AssertionError((r.stdout + r.stderr)[:400])
    return json.loads(r.stdout.strip().splitlines()[-1])


class OuvertureDuPaiement(unittest.TestCase):
    def test_parcours_normal(self):
        r = jouer('payer(); tic(); posts[0].repondre({ clientSecret: "s1" }); passer(60000); var R = [etat(), posts.length];')
        self.assertEqual(r, ["FORMULAIRE s1", 1])                # et rien ne change une fois la limite de temps passée

    def test_deux_touches_rapides(self):
        r = jouer('payer(); payer(); tic(); payer(); tic(); posts[0].repondre({ clientSecret: "s0" }); payer(); passer(5000); var R = [etat(), posts.length];')
        self.assertEqual(r, ["FORMULAIRE s0", 1])

    def test_retour_rapide_avec_un_panier_change(self):
        """Le code de Stripe n'est pas encore arrivé : le client revient, ajoute un article et repaie."""
        r = jouer('morceau = false; payer(); tic(); if (posts[0]) posts[0].repondre({ clientSecret: "ancien" }); revenir(); art = { a: 2 }; '
                  'payer(); tic(); if (posts[1]) posts[1].repondre({ clientSecret: "nouveau" }); arriver(); '
                  'posts.forEach(function (p) { p.repondre({ clientSecret: p.articles[0].qte === 2 ? "nouveau" : "ancien" }); }); '
                  'var entre = etat(); passer(3000); var R = [/ancien|pas pu/.test(entre), etat()];')
        self.assertEqual(r, [False, "FORMULAIRE nouveau"])

    def test_reponse_tardive_de_l_ancien(self):
        r = jouer('payer(); tic(); revenir(); art = { a: 2 }; payer(); tic(); posts[1].repondre({ clientSecret: "nouveau" }); '
                  'posts[0].repondre({ erreur: "rupture", message: "vieux" }); passer(9000); var R = [etat(), posts.length];')
        self.assertEqual(r, ["FORMULAIRE nouveau", 2])

    def test_fermer_pendant_le_chargement(self):
        r = jouer('morceau = false; payer(); tic(); posts[0].repondre({ clientSecret: "s" }); revenir(); arriver(); passer(60000); '
                  'var R = [!existant || existant.detruit, checkout === null, posts.length];')
        self.assertEqual(r, [True, True, 1])

    def test_revenir_puis_repayer_apres_ouverture(self):
        r = jouer('payer(); tic(); posts[0].repondre({ clientSecret: "s0" }); revenir(); payer(); tic(); posts[1].repondre({ clientSecret: "s1" }); var R = [etat()];')
        self.assertEqual(r, ["FORMULAIRE s1"])

    def test_refus_du_serveur_affiche(self):
        """Avant : le formulaire s'ouvrait quand même et restait vide, sans le message."""
        r = jouer('payer(); tic(); posts[0].repondre({ erreur: "rupture", message: "Plus en stock" }); passer(60000); var R = [etat(), posts.length];')
        self.assertEqual(r, ["Plus en stock", 1])

    def test_serveur_muet_puis_deuxieme_essai_reussi(self):
        r = jouer('payer(); tic(); var a = etat(); passer(14000); var b = erreur(); passer(2000); var c = erreur(); '
                  'payer(); tic(); posts[1].repondre({ clientSecret: "s2" }); var d = etat(); posts[0].repondre({ clientSecret: "tard" }); passer(60000); '
                  'var R = [a, b, c, d, etat(), posts.length];')
        self.assertEqual(r, ["", False, True, "FORMULAIRE s2", "FORMULAIRE s2", 2])

    def test_stripe_muet_puis_deuxieme_essai_reussi(self):
        r = jouer('morceau = false; payer(); tic(); posts[0].repondre({ clientSecret: "s1" }); passer(16000); var c = erreur(); '
                  'payer(); tic(); posts[1].repondre({ clientSecret: "s2" }); arriver(); passer(3000); var R = [c, etat()];')
        self.assertEqual(r, [True, "FORMULAIRE s2"])              # l'ancien, arrivé en retard, est fermé sans s'afficher

    def test_stripe_arrive_apres_le_message(self):
        r = jouer('morceau = false; payer(); tic(); posts[0].repondre({ clientSecret: "s1" }); passer(16000); arriver(); passer(60000); var R = [erreur(), !existant || existant.detruit];')
        self.assertEqual(r, [True, True])

    def test_premiere_question_muette_puis_deuxieme_essai_reussi(self):
        r = jouer('getMuet = true; payer(); passer(16000); var c = erreur(); getMuet = false; payer(); tic(); posts[0].repondre({ clientSecret: "s" }); var R = [c, etat()];')
        self.assertEqual(r, [True, "FORMULAIRE s"])

    def test_coupure_passagere_reessayee_toute_seule(self):
        r = jouer('payer(); tic(); posts[0].couper(); passer(2500); posts[1].repondre({ clientSecret: "s" }); var R = [etat(), posts.length];')
        self.assertEqual(r, ["FORMULAIRE s", 2])

    def test_stripe_refuse_deux_fois_puis_accepte(self):
        r = jouer('refusStripe = 2; payer(); tic(); posts[0].repondre({ clientSecret: "s" }); passer(5000); var R = [etat(), posts.length];')
        self.assertEqual(r, ["FORMULAIRE s", 1])

    def test_vraie_panne(self):
        r = jouer('refusStripe = 99; payer(); tic(); posts[0].repondre({ clientSecret: "s" }); passer(9000); var R = [refusStripe, erreur()];')
        self.assertEqual(r, [96, True])                           # 3 essais, puis le message et « Réessayer »

    def test_ouvrir_le_panneau_ferme_l_ancien_formulaire(self):
        self.assertTrue(re.search(r"function ouvrir\(et\) \{\s*demonter\(\);", PANNEAU))


if __name__ == "__main__":
    unittest.main()
