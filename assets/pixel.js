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
   Purchase porte un eventID (« achat-… ») ; l'envoi serveur (api/_pub.js) utilise le même : compté une seule fois.
   29/12 (Sam) : TikTok, comme Pop’nDance, ÉTEINT tant que la variable Vercel TIKTOK_PIXEL_ID est vide. Son identifiant
   n'est jamais écrit ici : il vient de GET /api/paiement?pub=1. Branché, le bandeau nomme Meta ET TikTok ; un accord
   donné avant (Meta seul) ne vaut pas pour TikTok : le bandeau revient (clé « dg-temoins-tiktok »). TikTok se charge
   seulement après ce nouvel « Accepter », avec les mêmes garde-fous et les mêmes moments que Meta (CompletePayment
   pour l'achat, même event_id « achat-… » que Meta et le serveur). Aucune donnée personnelle (jamais d’identification du visiteur). */
(function (racine) {
  "use strict";
  var PIXEL_ID = "1110249528698616";                   // ← le seul réglage ; vide = éteint
  var CLE = "dg-temoins";                              // « oui » ou « non », gardé dans le navigateur
  var CLE_TT = "dg-temoins-tiktok";                    // « oui » : l'accord a été donné à un bandeau qui nommait TikTok
  var NOMS_TT = { ViewContent: "ViewContent", AddToCart: "AddToCart", InitiateCheckout: "InitiateCheckout", Purchase: "CompletePayment" };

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
  // Le même événement pour TikTok (mêmes valeurs, lots compris). Pur, pour les essais.
  function pourTiktok(e, x, cat, lots) {
    var m = pourMeta(e, x, cat, lots); if (!m) return null;
    var d = m[1], p = { value: d.value, currency: d.currency, content_type: "product" };
    if (d.content_ids) {
      p.content_id = d.content_ids[0];
      p.contents = d.content_ids.map(function (i) { return { content_id: i, quantity: d.num_items || 1 }; });
    }
    return [NOMS_TT[m[0]] || m[0], p, m[2] ? { event_id: m[2].eventID } : undefined];
  }
  // Le texte du bandeau : TikTok n'y est nommé que s'il est branché.
  function texte(tiktok) {
    return "Témoins Meta" + (tiktok ? " et TikTok" : "") + " pour mesurer nos publicités (données traitées hors Québec), seulement si vous acceptez. ";
  }
  function choix() { try { return localStorage.getItem(CLE); } catch (_) { return null; } }
  function choixTT() { try { return localStorage.getItem(CLE_TT); } catch (_) { return null; } }
  racine.DGPixel = { pourMeta: pourMeta, pourTiktok: pourTiktok, texte: texte, actif: false, choix: choix };
  if (typeof document === "undefined") return;

  var h = location.hostname, q = location.search, test = false;
  try { test = /[?&]test=1(&|$)/.test(q) || sessionStorage.getItem("dg-test") === "1"; } catch (_) {}
  var PRIVE = /[?&](session_id|s|commande|courriel|email|jeton|token)=/i;   // une adresse qui ouvre une commande
  var permis = /^\d{10,20}$/.test(PIXEL_ID) && !test && (h === "danygamecollection.com" || h === "www.danygamecollection.com");
  if (!permis) return;

  var charge = false, chargeTT = false, TT = null;      // TT : l'identifiant TikTok donné par le serveur (null = éteint)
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
    chargerTiktok();
    pageProduit(false);
  }
  // TikTok : seulement si branché ET accepté au bandeau qui le nomme (en plus de toutes les conditions de Meta)
  function chargerTiktok() {
    if (chargeTT || !TT || !charge || choix() !== "oui" || choixTT() !== "oui" || PRIVE.test(q)) return false;
    chargeTT = true;
    // le chargeur officiel de TikTok, réécrit lisiblement (comme Pop’nDance) ; les appels d'avant sont mis en file
    racine.TiktokAnalyticsObject = "ttq";               // events.js cherche la file par ce nom (sinon : « setting _env »)
    var t = racine.ttq = racine.ttq || [];
    t.methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
    t.setAndDefer = function (o, n) { o[n] = function () { o.push([n].concat(Array.prototype.slice.call(arguments, 0))); }; };
    for (var i = 0; i < t.methods.length; i++) t.setAndDefer(t, t.methods[i]);
    t.instance = function (n) { var e = t._i[n] || []; for (var k = 0; k < t.methods.length; k++) t.setAndDefer(e, t.methods[k]); return e; };
    t.load = function (n, o) {
      var u = "https://analytics.tiktok.com/i18n/pixel/events.js";
      t._i = t._i || {}; t._i[n] = []; t._i[n]._u = u; t._t = t._t || {}; t._t[n] = +new Date(); t._o = t._o || {}; t._o[n] = o || {};
      var s = document.createElement("script"); s.async = true; s.src = u + "?sdkid=" + n + "&lib=ttq"; document.head.appendChild(s);
    };
    t.load(TT); t.page();
    return true;
  }
  function pageProduit(seulTT) {
    var m = location.pathname.match(/^\/(?:produit|jouer)\/([a-z0-9-]+)\/?$/);   // fiche d'un jeu ou page d'arrivée des pubs
    if (m) envoyer("produit", { id: m[1] }, seulTT);
  }
  function envoyer(e, x, seulTT) {
    if (!charge) return;
    try {
      var m = !seulTT && pourMeta(e, x, racine.DG_CATALOGUE, racine.DGLotsJeux);
      if (m) racine.fbq("track", m[0], m[1], m[2]);
      var t = chargeTT && pourTiktok(e, x, racine.DG_CATALOGUE, racine.DGLotsJeux);
      if (t) racine.ttq.track(t[0], t[1], t[2]);
    } catch (_) {}
  }
  var avant = racine.dgSuivi;
  racine.dgSuivi = function (e, x) { if (avant) avant(e, x); envoyer(String(e), x); };

  // le bandeau « Témoins » : seulement tant qu'aucun choix n'est fait (ou sur le lien « Témoins » du bas de page)
  function bandeau() {
    if (document.querySelector(".temoins")) return;
    var b = document.createElement("div"); b.className = "temoins"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Témoins");
    b.innerHTML = "<p>" + texte(!!TT) +
      '<a href="/politique-de-confidentialite/">En savoir plus</a></p>' +
      '<div><button type="button" class="btn petit" data-t="oui">Accepter</button><button type="button" class="btn petit sombre" data-t="non">Refuser</button></div>';
    b.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-t]"); if (!t) return;
      try {
        localStorage.setItem(CLE, t.dataset.t);
        if (t.dataset.t === "oui" && TT) localStorage.setItem(CLE_TT, "oui");   // ce bandeau nommait TikTok
        else localStorage.removeItem(CLE_TT);
      } catch (_) {}
      b.remove();
      if (t.dataset.t === "oui") { if (charge) { if (chargerTiktok()) pageProduit(true); } else charger(); }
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
    else if (choix() === "oui" && TT && choixTT() !== "oui") bandeau();   // accord d'avant TikTok : redemander (Meta reste permis)
    if (choix() === "oui") {
      if (document.readyState === "complete") setTimeout(charger, 300);
      else addEventListener("load", function () { setTimeout(charger, 300); });
    }
  }
  // D'abord : TikTok est-il branché ? (la réponse ne contient que son identifiant ; en cas de doute, il reste éteint)
  function question() {
    var fini = false, suite = function (id) {
      if (fini) return; fini = true;
      TT = typeof id === "string" && /^[A-Za-z0-9]{8,40}$/.test(id) ? id : null;
      demarrer();
    };
    try {
      fetch("/api/paiement?pub=1", { credentials: "same-origin" }).then(function (r) { return r.json(); })
        .then(function (d) { suite(d && d.tiktok); }, function () { suite(null); });
    } catch (_) { suite(null); }
    setTimeout(function () { suite(null); }, 4000);   // pas de réponse en 4 s : comme avant (Meta seul), TikTok éteint
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", question); else question();
})(typeof window !== "undefined" ? window : this);
