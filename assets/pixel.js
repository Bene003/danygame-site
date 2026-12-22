/* Pixel Meta de Dany Game Collection — 22/12 (Superviseur, QG 1729-1730 : campagne des jeux).
   L'utilisateur a choisi un pixel À PART pour danygame (« deux clientèles différentes ») : « Dany Game »,
   1110249528698616. JAMAIS celui de Pop’nDance ici. UN SEUL RÉGLAGE : PIXEL_ID ci-dessous (vide = éteint).
   Loi 25, comme Pop’nDance : un petit bandeau « Témoins » (Accepter / Refuser). Le pixel ne se charge QU'APRÈS
   « Accepter », après l'affichage de la page, et jamais sur une adresse qui ouvre une commande (?session_id=…).
   Le lien « Témoins » du bas de page permet de changer d'avis.
   Événements : PageView, ViewContent (fiche ou page d'arrivée d'un jeu), AddToCart, InitiateCheckout et Purchase, avec
   la valeur en CAD (lots de jeux compris : 39,95 / 74,95 $), content_ids et la catégorie « jeu » ou « peluche ».
   Ils viennent de window.dgSuivi (assets/suivi.js) : les mêmes moments que nos propres statistiques.
   Jamais : en aperçu, avec ?test=1, sur un autre domaine ; aucune donnée personnelle (ni nom, ni courriel, ni adresse).
   Purchase porte un eventID (« achat-… ») ; l'envoi serveur (api/_pub.js) utilise le même : compté une seule fois. */
(function (racine) {
  "use strict";
  var PIXEL_ID = "1110249528698616";                   // ← le seul réglage ; vide = éteint
  var CLE = "dg-temoins";                              // « oui » ou « non », gardé dans le navigateur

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
  function choix() { try { return localStorage.getItem(CLE); } catch (_) { return null; } }
  racine.DGPixel = { pourMeta: pourMeta, actif: false, choix: choix };
  if (typeof document === "undefined") return;

  var h = location.hostname, q = location.search, test = false;
  try { test = /[?&]test=1(&|$)/.test(q) || sessionStorage.getItem("dg-test") === "1"; } catch (_) {}
  var PRIVE = /[?&](session_id|s|commande|courriel|email|jeton|token)=/i;   // une adresse qui ouvre une commande
  var permis = /^\d{10,20}$/.test(PIXEL_ID) && !test && (h === "danygamecollection.com" || h === "www.danygamecollection.com");
  if (!permis) return;

  var charge = false;
  function charger() {
    if (charge || choix() !== "oui" || PRIVE.test(q)) return;
    charge = true; racine.DGPixel.actif = true;
    // le chargeur officiel de Meta, réécrit lisiblement ; les appels d'avant le chargement sont mis en file
    var f = racine.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
    if (!racine._fbq) racine._fbq = f;
    f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
    var s = document.createElement("script"); s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
    racine.fbq("set", "autoConfig", false, PIXEL_ID);   // seulement nos événements : ni les clics, ni les formulaires
    racine.fbq("init", PIXEL_ID);
    racine.fbq("track", "PageView");
    var m = location.pathname.match(/^\/(?:produit|jouer)\/([a-z0-9-]+)\/?$/);   // fiche d'un jeu ou page d'arrivée des pubs
    if (m) envoyer("produit", { id: m[1] });
  }
  function envoyer(e, x) {
    if (!charge) return;
    try {
      var m = pourMeta(e, x, racine.DG_CATALOGUE, racine.DGLotsJeux);
      if (m) racine.fbq("track", m[0], m[1], m[2]);
    } catch (_) {}
  }
  var avant = racine.dgSuivi;
  racine.dgSuivi = function (e, x) { if (avant) avant(e, x); envoyer(String(e), x); };

  // le bandeau « Témoins » : seulement tant qu'aucun choix n'est fait (ou sur le lien « Témoins » du bas de page)
  function bandeau() {
    if (document.querySelector(".temoins")) return;
    var b = document.createElement("div"); b.className = "temoins"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Témoins");
    b.innerHTML = "<p>Témoins Meta pour mesurer nos publicités (données traitées hors Québec), seulement si vous acceptez. " +
      '<a href="/politique-de-confidentialite/">En savoir plus</a></p>' +
      '<div><button type="button" class="btn petit" data-t="oui">Accepter</button><button type="button" class="btn petit sombre" data-t="non">Refuser</button></div>';
    b.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-t]"); if (!t) return;
      try { localStorage.setItem(CLE, t.dataset.t); } catch (_) {}
      b.remove();
      if (t.dataset.t === "oui") charger();
      else if (charge) location.reload();            // il refuse après avoir accepté : la page se recharge sans pixel
    });
    document.body.appendChild(b);
  }
  document.addEventListener("click", function (e) {
    var l = e.target.closest && e.target.closest("[data-temoins]"); if (!l) return;
    e.preventDefault(); bandeau();
  });
  function demarrer() {
    if (choix() === null) bandeau();
    else if (document.readyState === "complete") setTimeout(charger, 300);
    else addEventListener("load", function () { setTimeout(charger, 300); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();
})(typeof window !== "undefined" ? window : this);
