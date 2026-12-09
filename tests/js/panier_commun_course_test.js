/* 09/12 : les 2 cas du bug « 3 peluches voulues, 2 payées » (après panier-commun.js et le faux navigateur). */
(function () {
  var G = typeof globalThis !== "undefined" ? globalThis : this, echecs = 0;
  var ecrire = typeof console !== "undefined" && console.log ? function (t) { console.log(t); } : print;
  function egal(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) { echecs++; ecrire("ÉCHEC : " + msg + " — " + JSON.stringify(a) + " ≠ " + JSON.stringify(b)); } }
  var panier = {};
  var ad = { site: "popndance", lire: function () { return JSON.parse(JSON.stringify(panier)); },
             ecrire: function (p) { panier = JSON.parse(JSON.stringify(p)); } };
  G.PanierCommun.brancher(ad);
  var depart = ESSAI.envois.length;
  if (ESSAI.envois[0]) ESSAI.envois[0].repondre();            // la synchronisation du chargement (panier vide)
  function ensuite(f) { return new Promise(function (ok) { setTimeoutReel(ok); }).then(f); }
  function setTimeoutReel(f) { Promise.resolve().then(function () { return Promise.resolve(); }).then(function () { return Promise.resolve(); }).then(f); }

  ensuite(function () {
    // CAS 1 : la quantité 3 choisie sur la fiche (ajouter() appelé 3 fois de suite) → UN seul envoi, avec 3
    var avant = ESSAI.envois.length;
    panier = { toby: 1 }; G.PanierCommun.changement();
    panier = { toby: 2 }; G.PanierCommun.changement();
    panier = { toby: 3 }; G.PanierCommun.changement();
    ESSAI.avancer(299);
    egal(ESSAI.envois.length - avant, 0, "rien ne part avant 300 ms");
    ESSAI.avancer(1);
    egal(ESSAI.envois.length - avant, 1, "un seul envoi pour 3 ajouts rapides");
    egal(ESSAI.envois[ESSAI.envois.length - 1].corps.articles.toby.n, 3, "l'envoi porte la quantité 3");
    ESSAI.envois[ESSAI.envois.length - 1].repondre();
  }).then(function () { return ensuite(function () {
    egal(panier, { toby: 3 }, "quantité 3 gardée");
    // CAS 2 : des ajouts PENDANT un envoi lent : la réponse (périmée) ne doit pas les effacer
    panier = { toby: 3, bongo: 1 }; G.PanierCommun.changement();
    ESSAI.avancer(300);                                       // l'envoi part avec Bongo ×1…
    var lent = ESSAI.envois[ESSAI.envois.length - 1];
    panier = { toby: 3, bongo: 1, leon: 1 }; G.PanierCommun.changement();   // … et Léon est ajouté pendant l'envoi
    lent.repondre();                                          // la réponse arrive APRÈS l'ajout de Léon
  }); }).then(function () { return ensuite(function () {
    egal(panier, { toby: 3, bongo: 1, leon: 1 }, "la réponse périmée n'efface pas Léon");
    ESSAI.avancer(300);
    var dernier = ESSAI.envois[ESSAI.envois.length - 1];
    egal(dernier.corps.articles.leon && dernier.corps.articles.leon.n, 1, "l'état le plus récent est renvoyé");
    dernier.repondre();
  }); }).then(function () { return ensuite(function () {
    egal(panier, { toby: 3, bongo: 1, leon: 1 }, "panier final : 5 articles, rien de perdu");
    egal(ESSAI.stock.leon && ESSAI.stock.leon.n, 1, "le serveur a Léon");
    egal(depart >= 0, true, "branché");
    ecrire(echecs ? echecs + " échec(s)" : "OK");
  }); });
})();
