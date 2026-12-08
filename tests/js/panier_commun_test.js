/* Tests du panier commun (panier-commun.js), lancés par tests/test_panier_commun.py avec node ou jsc. */
(function () {
  var P = (typeof globalThis !== "undefined" ? globalThis : this).PanierCommunPur, echecs = 0;
  var ecrire = typeof console !== "undefined" ? function (t) { console.log(t); } : print;
  function vrai(c, msg) { if (!c) { echecs++; ecrire("ÉCHEC : " + msg); } }
  function egal(a, b, msg) { vrai(JSON.stringify(a) === JSON.stringify(b), msg + " — " + JSON.stringify(a) + " ≠ " + JSON.stringify(b)); }

  // un ajout prend le moment présent ; un article inchangé garde son moment
  var r = P.versServeur({ toby: 2 }, {}, {}, 1000);
  egal(r.articles, { toby: { n: 2, t: 1000 } }, "ajout");
  r = P.versServeur({ toby: 2, bongo: 1 }, { toby: 2 }, { toby: 500 }, 2000);
  egal(r.articles, { toby: { n: 2, t: 500 }, bongo: { n: 1, t: 2000 } }, "inchangé / ajouté");
  // un retrait part avec n = 0 (sinon l'autre site le remettrait)
  r = P.versServeur({}, { toby: 2 }, { toby: 500 }, 3000);
  egal(r.articles, { toby: { n: 0, t: 3000 } }, "retrait");
  // un article que CE site ne vend pas (ex. un jeu sur popndance avant le lot B) n'est jamais touché
  r = P.versServeur({ toby: 1 }, { toby: 1 }, { toby: 5, "runner-100": 7 }, 9000);
  egal(r.articles, { toby: { n: 1, t: 5 } }, "inconnu ici : pas envoyé");
  // plafond 10
  egal(P.versServeur({ toby: 40 }, {}, {}, 1).articles.toby.n, 10, "plafond 10");
  // la réponse du serveur
  var s = P.depuisServeur({ toby: { n: 2, t: 9 }, leon: { n: 0, t: 8 }, bongo: { n: 99, t: 1 } });
  egal(s.panier, { toby: 2, bongo: 10 }, "panier sans les retraits, plafonné");
  egal(s.t, { toby: 9, leon: 8, bongo: 1 }, "moments gardés, retraits compris");
  vrai(P.pareil({ toby: 2, leon: 0 }, { toby: 2 }), "pareil (0 ignoré)");
  vrai(!P.pareil({ toby: 2 }, { toby: 3 }), "pas pareil");
  vrai(P.jetonValide("AbCdEfGhIjKlMnOpQrStUv12") && !P.jetonValide("court") && !P.jetonValide("a b c d e f g h i j k l m n"),
       "jeton valide");
  ecrire(echecs ? echecs + " échec(s)" : "OK");
})();
