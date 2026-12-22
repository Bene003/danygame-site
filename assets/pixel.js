/* Pixel Meta de Dany Game Collection — 22/12 (Superviseur, QG 1729 : campagne des jeux). PRÉPARÉ, ÉTEINT.
   UN SEUL RÉGLAGE : PIXEL_ID ci-dessous. Vide = éteint (rien n'est chargé, rien ne part). Le choix du pixel (le même que
   Pop’nDance ou un nouveau) appartient à l'utilisateur.
   Une fois allumé : PageView, ViewContent (fiche ou page d'arrivée d'un jeu), AddToCart, InitiateCheckout et Purchase,
   avec la valeur en CAD (lots de jeux compris : 39,95 / 74,95 $) et la catégorie « jeu » ou « peluche ».
   Les événements viennent de window.dgSuivi (assets/suivi.js), donc les mêmes moments que nos propres statistiques.
   Jamais : en aperçu, avec ?test=1, sur un autre domaine ; aucune donnée personnelle (ni nom, ni courriel, ni adresse).
   Purchase porte un eventID (« achat-… ») pour qu'un envoi serveur (API Conversions) ne soit pas compté deux fois. */
(function (racine) {
  "use strict";
  var PIXEL_ID = "";                                   // ← le seul réglage (ex. "1188225317049441") ; vide = éteint

  // Événement du site → événement Meta. Pur (sans effet), pour les essais.
  function pourMeta(e, x, cat, lots) {
    x = x || {};
    var c = cat && x.id ? cat[x.id] : null, jeu = c && c.type !== "peluche";
    var base = function (valeur) { return { value: Math.round(valeur * 100) / 100, currency: "CAD" }; };
    if (e === "produit" && c) {
      var d = base(c.prix / 100); d.content_ids = [x.id]; d.content_type = "product"; d.content_category = jeu ? "jeu" : "peluche";
      return ["ViewContent", d];
    }
    if (e === "panier" && c) {
      var nb = Math.max(1, parseInt(x.nb, 10) || 1);
      var cents = jeu && lots && lots.total ? lots.total(nb) : c.prix * nb;     // un lot de 2 jeux = 39,95 $, pas 49,90 $
      var p = base(cents / 100); p.content_ids = [x.id]; p.content_type = "product"; p.content_category = jeu ? "jeu" : "peluche"; p.num_items = nb;
      return ["AddToCart", p];
    }
    if (e === "paiement" && x.montant > 0) {
      var i = base(x.montant); i.num_items = x.nb || 0; return ["InitiateCheckout", i];
    }
    if (e === "achat" && x.montant > 0) {
      var a = base(x.montant); a.num_items = x.nb || 0;
      return ["Purchase", a, x.cmd ? { eventID: "achat-" + x.cmd } : undefined];
    }
    return null;
  }
  racine.DGPixel = { pourMeta: pourMeta, actif: false };
  if (typeof document === "undefined") return;

  var h = location.hostname, q = location.search, test = false;
  try { test = /[?&]test=1(&|$)/.test(q) || sessionStorage.getItem("dg-test") === "1"; } catch (_) {}
  if (!/^\d{10,20}$/.test(PIXEL_ID) || test || (h !== "danygamecollection.com" && h !== "www.danygamecollection.com")) return;

  // le code officiel de Meta, chargé APRÈS l'affichage pour que le site reste rapide ; les appels d'avant sont mis en file
  if (!racine.fbq) {
    var f = racine.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
    if (!racine._fbq) racine._fbq = f;
    f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
    var charger = function () {
      var s = document.createElement("script"); s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(s);
    };
    if (document.readyState === "complete") setTimeout(charger, 300); else addEventListener("load", function () { setTimeout(charger, 300); });
  }
  racine.DGPixel.actif = true;
  racine.fbq("init", PIXEL_ID);
  racine.fbq("track", "PageView");
  function envoyer(e, x) {
    try {
      var m = pourMeta(e, x, racine.DG_CATALOGUE, racine.DGLotsJeux);
      if (m) racine.fbq("track", m[0], m[1], m[2]);
    } catch (_) {}
  }
  var avant = racine.dgSuivi;
  racine.dgSuivi = function (e, x) { if (avant) avant(e, x); envoyer(String(e), x); };
  var m = location.pathname.match(/^\/(?:produit|jouer)\/([a-z0-9-]+)\/?$/);   // fiche d'un jeu ou page d'arrivée des pubs
  if (m) envoyer("produit", { id: m[1] });
})(typeof window !== "undefined" ? window : this);
