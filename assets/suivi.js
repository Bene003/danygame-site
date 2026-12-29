/* Statistiques anonymes Dany Game Collection — sans témoin (cookie), sans nom, courriel ni adresse IP.
   Même principe que Pop’nDance : un identifiant ALÉATOIRE de visiteur reste dans le navigateur (localStorage) ;
   les événements partent par navigator.sendBeacon vers le suivi de l'équipe (Magivie), qui les range dans le journal
   « danygame », séparé de celui de Pop’nDance. Sur l'aperçu Vercel, tout est marqué « essai » (exclu des chiffres).
   Événements : vue (page vue), produit {id} (fiche), panier {id, nb} (ajout au panier), paiement {nb, montant}
   (bouton « Continuer vers le paiement »), achat {nb, montant} (paiement confirmé, une fois par commande).
   Utilisation : window.dgSuivi("panier", { id: "dragonsdeal", nb: 1 }). */
(function () {
  "use strict";
  if (window.dgSuivi) return;
  var URL_SUIVI = "https://magivie-studio.onrender.com/api/suivi-site";
  var h = location.hostname;
  var actif = /(^|\.)danygamecollection\.com$/.test(h) || h === "danygame-site.vercel.app";
  var q = {}; try { new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; }); } catch (_) {}
  function lireL(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lireS(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } }
  function ecrireL(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function ecrireS(k, v) { try { sessionStorage.setItem(k, v); } catch (_) {} }
  function hasard() {
    var a = new Uint8Array(8);
    try { crypto.getRandomValues(a); } catch (_) { for (var i = 0; i < 8; i++) a[i] = Math.random() * 256; }
    return [].map.call(a, function (b) { return (b + 256).toString(16).slice(1); }).join("");
  }
  var v = lireL("dg-v"); if (!/^[0-9a-f]{16}$/.test(v || "")) { v = hasard(); ecrireL("dg-v", v); }
  var s = lireS("dg-s"); if (!/^[0-9a-f]{16}$/.test(s || "")) { s = hasard(); ecrireS("dg-s", s); }
  // provenance : gardée pour toute la visite (première page)
  var src = null; try { src = JSON.parse(lireS("dg-src") || "null"); } catch (_) {}
  if (!src) {
    src = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content"].forEach(function (k) { if (q[k]) src[k] = String(q[k]).slice(0, 60); });
    if (q.fbclid) src.fb = 1;
    if (q.ttclid) src.tt = 1;
    if (q.gclid) src.g = 1;
    try { var r = document.referrer ? new URL(document.referrer).hostname : ""; if (r && !/danygamecollection\.com$/.test(r)) src.ref = r.slice(0, 60); } catch (_) {}
    // 22/12 (QG 1729, campagne des jeux) : la DERNIÈRE PUB cliquée reste 7 jours dans ce navigateur (comme la fenêtre
    // de clic de Meta). Un retour sans utm, dans ces 7 jours, est rattaché à cette pub, marqué « retour ».
    var UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
    if (src.utm_content || src.utm_campaign) ecrireL("dg-pub", JSON.stringify({ u: src, t: Date.now() }));
    else {
      var pub = null; try { pub = JSON.parse(lireL("dg-pub") || "null"); } catch (_) {}
      if (pub && pub.u && Date.now() - pub.t < 7 * 864e5) { UTM.forEach(function (k) { if (pub.u[k]) src[k] = pub.u[k]; }); src.retour = 1; }
    }
    ecrireS("dg-src", JSON.stringify(src));
  }
  if (q.test === "1") ecrireS("dg-test", "1");
  var test = lireS("dg-test") === "1" || q.test === "1";
  var tactile = window.matchMedia && matchMedia("(pointer: coarse)").matches, cote = Math.min(screen.width || 0, screen.height || 0);
  var d = !tactile ? "ordi" : cote && cote < 600 ? "mobile" : "tablette";
  function nettoyer(x) {
    if (!x || typeof x !== "object") return undefined;
    var o = {}, n = 0;
    Object.keys(x).forEach(function (k) {
      if (n >= 8) return; var val = x[k];
      if (typeof val === "string") val = val.slice(0, 80);
      else if (typeof val !== "number" && typeof val !== "boolean") return;
      o[k] = val; n++;
    });
    return n ? o : undefined;
  }
  function envoyer(e, x) {
    if (!actif) return;
    try {
      var c = { e: e, p: location.pathname.slice(0, 120), v: v, s: s, l: "fr", d: d, dom: "danygame", src: src, t: Date.now() };
      var nx = nettoyer(x); if (nx) c.x = nx;
      if (test || h !== "danygamecollection.com" && h !== "www.danygamecollection.com") c.test = 1;
      var corps = JSON.stringify(c);
      if (corps.length > 1900) { delete c.x; corps = JSON.stringify(c); }
      if (navigator.sendBeacon && navigator.sendBeacon(URL_SUIVI, corps)) return;
      if (window.fetch) fetch(URL_SUIVI, { method: "POST", body: corps, mode: "no-cors", keepalive: true, credentials: "omit", headers: { "Content-Type": "text/plain" } }).catch(function () {});
    } catch (_) {}
  }
  window.dgSuivi = function (e, x) { envoyer(String(e), x); };
  // 22/12 : la provenance de la pub, jointe à la commande Stripe (metadata) pour rattacher l'achat à sa pub
  window.dgProvenance = function () {
    var o = {}; ["utm_source", "utm_campaign", "utm_content"].forEach(function (k) { if (src[k]) o[k] = src[k]; });
    if (lireL("dg-temoins") === "oui" && !test) o.temoins = "oui";          // choix du bandeau « Témoins » (assets/pixel.js)
    // 29/12 : accord donné au bandeau qui nommait TikTok (sans « temoins », le serveur l'ignore)
    if (o.temoins) { if (lireL("dg-temoins-tiktok") === "oui") o.tiktok = "oui"; }
    return o;
  };
  envoyer("vue");
  var m = location.pathname.match(/^\/(?:produit|jouer)\/([a-z0-9-]+)\/?$/);   // 22/12 : la page d'arrivée des pubs compte comme une fiche
  if (m) envoyer("produit", { id: m[1] });
})();
