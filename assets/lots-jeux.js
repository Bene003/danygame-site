/* COPIE de api/_lots_jeux.js, faite par outils/construire.py : ne pas modifier ici. */
/* 22/12 (l'utilisateur, QG 1692 ; Superviseur 1697 : « B ») : LES LOTS DE JEUX, automatiques par quantité.
   1 jeu = 24,95 $ · lot de 2 = 39,95 $ · lot de 4 = 74,95 $. Les jeux du panier se regroupent tout seuls : des lots de 4
   d'abord, puis un lot de 2, le reste à l'unité. Les jeux se mélangent dans un lot (un même jeu peut y être plusieurs fois),
   le client a toujours le meilleur prix, et rien ne peut se « défaire ». Les peluches ne comptent pas (elles ont leurs lots).
   Le prix d'un lot est réparti sur ses jeux, au cent près (39,95 $ = 19,98 + 19,97) : une ligne Stripe par jeu, si bien
   que le colis, le ticket et le registre restent les mêmes.
   LE MÊME BLOC (LOTS-JEUX-DEBUT … LOTS-JEUX-FIN) sert le serveur (api/_lots_jeux.js), le navigateur (assets/lots-jeux.js,
   copié par outils/construire.py) et popndance (dans le bloc LOTS de api/paiement.js et de panier/panier.js là-bas) :
   tests/test_lots_jeux.py ici, tests/test_lots_jeux.py là-bas. Fonctions pures. */
// LOTS-JEUX-DEBUT
var DGLotsJeux = (function () {
  "use strict";
  var PRIX = { 1: 2495, 2: 3995, 4: 7495 };
  /** n jeux → la taille des groupes, du plus grand au plus petit (ex. 7 → [4, 2, 1]). */
  function groupes(n) {
    var g = [];
    n = Math.max(0, Math.floor(n) || 0);
    while (n >= 4) { g.push(4); n -= 4; }
    if (n >= 2) { g.push(2); n -= 2; }
    if (n) g.push(1);
    return g;
  }
  /** Le prix de n jeux, en cents. */
  function total(n) { return groupes(n).reduce(function (s, t) { return s + PRIX[t]; }, 0); }
  /** Les jeux du panier (un par exemplaire, dans l'ordre du panier) → les lignes [{ id, qte, prix, lot }] ; lot = 0 hors lot. */
  function lignes(unites) {
    var out = [], i = 0;
    groupes(unites.length).forEach(function (t) {
      var base = Math.floor(PRIX[t] / t), reste = PRIX[t] - base * t, lot = t > 1 ? t : 0;
      var lesJeux = unites.slice(i, i + t), ids = [], nb = {};
      i += t;
      lesJeux.forEach(function (id) { if (!nb[id]) { nb[id] = 0; ids.push(id); } nb[id]++; });
      // Les cents en plus vont si possible à des jeux entiers (un même jeu garde un seul prix, donc une seule ligne)
      var plus = null;
      for (var m = 0; m < (1 << ids.length) && !plus; m++) {
        var choix = ids.filter(function (id, k) { return m & (1 << k); });
        if (choix.reduce(function (s, id) { return s + nb[id]; }, 0) === reste) plus = choix;
      }
      var donnes = 0;
      lesJeux.forEach(function (id) {
        var un = plus ? plus.indexOf(id) >= 0 : donnes < reste, prix = base + (un ? 1 : 0), deja = null;
        if (un) donnes++;
        out.forEach(function (l) { if (l.id === id && l.prix === prix && l.lot === lot) deja = l; });
        if (deja) deja.qte++; else out.push({ id: id, qte: 1, prix: prix, lot: lot });
      });
    });
    return out;
  }
  /** « Encore 1 jeu pour le lot de 2 » : combien de jeux il manque pour le prochain lot (null : rien à dire). */
  function manque(n) {
    var r = (Math.max(0, Math.floor(n) || 0)) % 4;
    return r === 1 ? { jeux: 1, lot: 2 } : r === 2 ? { jeux: 2, lot: 4 } : r === 3 ? { jeux: 1, lot: 4 } : null;
  }
  /** La fiche d'un jeu : « Lot de 2 / Lot de 4 » et les autres jeux cochés → ce qu'on ajoute au panier { id: qte }.
      Un exemplaire de chaque jeu coché (lot − 1 au plus), le jeu de la fiche complète le lot. */
  function panierDuLot(id, lot, choisis) {
    lot = lot === 2 || lot === 4 ? lot : 1;
    var p = {}, autres = (choisis || []).filter(function (k, i, a) { return k !== id && a.indexOf(k) === i; }).slice(0, lot - 1);
    p[id] = lot - autres.length;
    autres.forEach(function (k) { p[k] = 1; });
    return p;
  }
  return { PRIX: PRIX, groupes: groupes, total: total, lignes: lignes, manque: manque, panierDuLot: panierDuLot };
})();
// LOTS-JEUX-FIN
if (typeof module !== "undefined" && module.exports) module.exports = DGLotsJeux;
