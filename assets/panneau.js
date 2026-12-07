/* Panier Dany Game Collection en PANNEAU, comme Pop’nDance (07/12, l'utilisateur : « la même manière de payer que
   popndance : je peux payer depuis n'importe où, sans changer de page, en deux étapes »).
   Sur TOUTES les pages : l'icône panier et « Ajouter au panier » ouvrent un panneau par-dessus la page (une feuille qui
   monte du bas sur téléphone) : 1. le panier (articles, quantités, livraison gratuite dès 30 $, rangée de recommandations),
   2. le paiement Stripe intégré DANS le panneau, avec « ← Panier ». À la fin : merci et panier vidé, toujours dans le
   panneau. /panier/ reste une adresse de secours : elle ouvre le panneau.
   Les prix affichés viennent de assets/catalogue.js et de GET /api/paiement (peluches) ; les prix réels sont fixés par
   le serveur. Le panier vit dans le navigateur (window.DGPanier, assets/site.js). */
(function () {
  "use strict";
  var CAT = window.DG_CATALOGUE || {}, P = window.DGPanier, LIV = window.DG_LIVRAISON || { prix: 399, gratuit_des: 3000 };
  if (!P) return;
  var argent = function (c) { return (c / 100).toFixed(2).replace(".", ",") + " $"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var estPeluche = function (k) { return CAT[k] && CAT[k].type === "peluche"; };
  var calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var PEL = null, ouverte = null, etape = 1, checkout = null, dernierFocus = null, fondu = null, infos = null;
  var prixDe = function (k) { return estPeluche(k) && PEL ? PEL.prix : CAT[k].prix; };

  // ---- le panier : produits connus, en stock, quantités de 1 à 10
  function propre() {
    var p = P.lire(), q = {}, retire = [];
    Object.keys(p).forEach(function (k) {
      var n = Math.max(0, Math.min(10, parseInt(p[k], 10) || 0));
      if (!CAT[k] || !n) return;
      if (!CAT[k].stock) { retire.push(CAT[k].nom); return; }
      q[k] = n;
    });
    if (JSON.stringify(q) !== JSON.stringify(p)) P.garder(q);
    return { art: q, retire: retire };
  }

  // ---- construction du panneau (même structure que Pop’nDance)
  var SAC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
  var voile = document.createElement("div"); voile.className = "pn-voile";
  var pn = document.createElement("aside"); pn.className = "pn"; pn.setAttribute("role", "dialog"); pn.setAttribute("aria-modal", "true");
  pn.setAttribute("aria-label", "Votre panier"); pn.setAttribute("aria-hidden", "true");
  pn.innerHTML = '<div class="pn-tete"><div class="pn-poignee"></div><div class="pn-ligne1"><button type="button" class="pn-retour" hidden>← Panier</button>' +
    '<h2 class="pn-titre">Votre panier</h2><button type="button" class="pn-x" aria-label="Fermer le panier">×</button></div>' +
    '<div class="pn-etapes"><span class="s1"><i>1</i>Panier</span><b></b><span class="s2"><i>2</i>Paiement</span></div></div>' +
    '<div class="pn-corps"></div><div class="pn-pied"></div>';
  document.body.appendChild(voile); document.body.appendChild(pn);
  var corps = pn.querySelector(".pn-corps"), pied = pn.querySelector(".pn-pied"), titre = pn.querySelector(".pn-titre");
  var retour = pn.querySelector(".pn-retour");
  var toast = document.createElement("div"); toast.className = "pn-toast"; toast.setAttribute("role", "status"); document.body.appendChild(toast);

  function rendre() {
    titre.textContent = etape === 3 ? "Merci!" : etape === 2 ? "Paiement" : "Votre panier";
    retour.hidden = etape !== 2;
    pn.querySelector(".pn-etapes").hidden = etape === 3;
    pn.querySelector(".s1").classList.toggle("on", etape === 1);
    pn.querySelector(".s2").classList.toggle("on", etape === 2);
    if (etape !== 1) return;
    var r = propre(), art = r.art, cles = Object.keys(art);
    var avis = r.retire.length ? '<p class="pn-msg">Retiré du panier (bientôt de retour) : ' + esc(r.retire.join(", ")) + "</p>" : "";
    if (!cles.length) {
      corps.innerHTML = avis + '<div class="pn-vide"><b>Votre panier est vide</b>Choisissez un jeu pour commencer.</div>' +
        '<p style="text-align:center"><a class="btn" href="/shop/">Voir nos jeux</a></p>';
      pied.innerHTML = '<button type="button" class="pn-go" disabled>Continuer vers le paiement</button>';
      return;
    }
    var total = 0;
    var h = cles.map(function (k) {
      var c = CAT[k], s = prixDe(k) * art[k]; total += s;
      // 06/12 : une peluche dans le panier montre la 2e photo de sa fiche Pop’nDance (avec un enfant)
      return '<div class="pn-art" data-k="' + esc(k) + '"><div class="im' + (c.photo ? " ph" : "") + '"><img src="' + esc(c.photo || c.image) + '" alt=""></div>' +
        "<div><h3>" + esc(c.nom) + "</h3><small>" + (estPeluche(k) ? "Peluche Pop’nDance" : "Jeu de société") + " · " + argent(prixDe(k)) + "</small>" +
        '<div class="pn-qte"><button type="button" data-a="-" aria-label="Moins">−</button><span>' + art[k] + '</span><button type="button" data-a="+" aria-label="Plus">+</button></div></div>' +
        '<div><div class="prix">' + argent(s) + '</div><button type="button" class="pn-suppr" data-a="x">Retirer</button></div></div>';
    }).join("");
    var port = total >= LIV.gratuit_des ? 0 : LIV.prix, manque = LIV.gratuit_des - total;
    h += '<div class="pn-livr">' + (port ? "Plus que <b>" + argent(manque) + "</b> d’achat et la livraison est <b>gratuite</b>." : "🎉 La livraison est <b>gratuite</b>.") +
      '<div class="barre"><i style="width:' + Math.min(100, total / LIV.gratuit_des * 100) + '%"></i></div></div>';
    h += recommandations(art);
    corps.innerHTML = avis + h;
    var bientot = ouverte === false;
    pied.innerHTML = '<div class="pn-tot"><span>Sous-total</span><span>' + argent(total) + "</span><span>Livraison</span><span>" + (port ? argent(port) : "Gratuite") +
      '</span><span class="g">Total</span><span class="g">' + argent(total + port) + '</span><span class="note">Taxes (TPS et TVQ) calculées à l’étape suivante.</span></div>' +
      '<button type="button" class="pn-go"' + (bientot ? " disabled" : "") + ">" + (bientot ? "Paiement en ligne bientôt disponible" : "Continuer vers le paiement →") + "</button>" +
      (bientot ? '<p class="pn-preco">La boutique en ligne ouvre très bientôt. En attendant, nos jeux sont en vente dans nos points de vente.</p>' : "");
  }

  // La rangée horizontale (06/12) : les 5 peluches, puis les autres jeux en vente pas encore dans le panier.
  function recommandations(art) {
    var pel = Object.keys(CAT).filter(estPeluche);
    var jeux = Object.keys(CAT).filter(function (k) { return !estPeluche(k) && CAT[k].stock && !art[k]; });
    if (!pel.length && !jeux.length) return "";
    var px = PEL ? (PEL.avant ? "<s>" + argent(PEL.avant) + "</s> " : "") + "<b>" + argent(PEL.prix) + "</b>" : "";
    var cartes = pel.map(function (k) {
      var c = CAT[k], avec = !!(art[k] && c.photo);
      return '<div class="p-pel-c"><img' + (avec ? ' class="ph' + (fondu === k ? " fondu" : "") + '"' : "") + ' src="' + esc(avec ? c.photo : c.image) +
        '" alt="" width="120" height="120" loading="lazy"><b>' + esc(c.nom.replace(/^Peluche /, "")) + "</b><small>" + esc(c.titre || "") + "</small>" +
        (px ? '<span class="px">' + px + "</span>" : "") + '<button type="button" class="btn rose petit" data-ajout="' + esc(k) + '">Ajouter</button>' +
        (art[k] ? '<span class="deja">✓ ' + art[k] + " dans le panier</span>" : "") + "</div>";
    }).concat(jeux.map(function (k) {
      var c = CAT[k];
      return '<div class="p-pel-c jeu"><img src="' + esc(c.image) + '" alt="" width="120" height="120" loading="lazy"><b>' + esc(c.nom) +
        '</b><small>Jeu de société</small><span class="px"><b>' + argent(c.prix) + '</b></span><button type="button" class="btn petit" data-ajout="' + esc(k) + '">Ajouter</button></div>';
    }));
    return '<div class="p-pel pn-reco" id="peluches"><div class="rang-tete"><h3>Complétez votre commande</h3>' +
      '<span class="rang-nav"><button type="button" data-rang="-1" aria-label="Précédents">‹</button><button type="button" data-rang="1" aria-label="Suivants">›</button></span></div>' +
      '<p class="sous">Les peluches Pop’nDance prennent vie dans l’appli. Tout part dans le même colis.</p><div class="p-pel-g rang-h">' + cartes.join("") + "</div></div>";
  }

  // ---- clics dans le panneau
  pn.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("pn-x")) return fermer();
    if (b === retour) { etape = 1; demonter(); return rendre(); }
    if (b.classList.contains("pn-go") && !b.disabled) return payer();
    if (b.dataset.ajout) return ajouter(b.dataset.ajout, false);
    var l = b.closest(".pn-art"); if (!l) return;
    var p = P.lire(), k = l.dataset.k;
    if (b.dataset.a === "+") p[k] = Math.min(10, (p[k] || 0) + 1);
    if (b.dataset.a === "-") p[k] = (p[k] || 0) - 1;
    if (b.dataset.a === "x" || !(p[k] > 0)) delete p[k];
    P.garder(p); rendre();
  });
  voile.addEventListener("click", fermer);
  document.addEventListener("keydown", function (e) {
    if (!pn.classList.contains("ouvert")) return;
    if (e.key === "Escape") return fermer();
    if (e.key === "Tab") {                       // le focus reste dans le panneau
      var f = pn.querySelectorAll("button:not([disabled]):not([hidden]),a[href],input,iframe"); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  // téléphone : glisser la feuille vers le bas pour la fermer
  var y0 = null, tete = pn.querySelector(".pn-tete");
  tete.addEventListener("touchstart", function (e) { y0 = e.touches[0].clientY; }, { passive: true });
  tete.addEventListener("touchmove", function (e) { if (y0 === null) return; var d = e.touches[0].clientY - y0; if (d > 0) pn.style.transform = "translateY(" + d + "px)"; }, { passive: true });
  tete.addEventListener("touchend", function (e) {
    if (y0 === null) return; var d = e.changedTouches[0].clientY - y0; y0 = null; pn.style.transform = "";
    if (d > 110) fermer();
  });

  // la vente est-elle ouverte, et à quel prix sont les peluches ? (GET léger, sans créer de session)
  function lireInfos() {
    if (!infos) infos = fetch("/api/paiement").then(function (r) { return r.json(); }).then(function (d) {
      ouverte = !!d.ouvert; if (d.peluche && d.peluche.prix) PEL = d.peluche; return d;
    }).catch(function () { infos = null; return {}; });
    return infos;
  }

  function ouvrir(et) {
    etape = et || 1; dernierFocus = document.activeElement; rendre();
    pn.classList.add("ouvert"); voile.classList.add("ouvert"); pn.setAttribute("aria-hidden", "false");
    document.documentElement.style.overflow = "hidden";
    setTimeout(function () { pn.querySelector(".pn-x").focus(); }, 60);
    lireInfos().then(function () { if (etape === 1) rendre(); });
  }
  function fermer() {
    pn.classList.remove("ouvert"); voile.classList.remove("ouvert"); pn.setAttribute("aria-hidden", "true");
    document.documentElement.style.overflow = ""; demonter(); etape = 1;
    if (dernierFocus && dernierFocus.focus) dernierFocus.focus();
  }
  function ajouter(k, ouvre, qte) {
    var p = P.lire(); p[k] = Math.min(10, (parseInt(p[k], 10) || 0) + (qte || 1));
    fondu = estPeluche(k) && p[k] === (qte || 1) ? k : null;
    P.garder(p);
    if (window.dgSuivi) window.dgSuivi("panier", { id: k, nb: qte || 1 });
    if (ouvre) ouvrir(1); else if (pn.classList.contains("ouvert")) rendre();
    fondu = null;
    toast.textContent = "✓ " + (CAT[k] ? CAT[k].nom : "Article") + " · dans le panier"; toast.classList.add("vis");
    clearTimeout(ajouter.t); ajouter.t = setTimeout(function () { toast.classList.remove("vis"); }, 1800);
  }

  // ---- étape 2 : paiement Stripe intégré dans le panneau
  function demonter() { if (checkout) { try { checkout.destroy(); } catch (e) {} checkout = null; } }
  function stripeJs() {
    return window.Stripe ? Promise.resolve() : new Promise(function (ok, ko) {
      var s = document.createElement("script"); s.src = "https://js.stripe.com/v3/"; s.onload = ok; s.onerror = ko; document.head.appendChild(s);
    });
  }
  function payer() {
    var art = propre().art, articles = Object.keys(art).map(function (k) { return { id: k, qte: art[k] }; });
    var total = articles.reduce(function (s, a) { return s + prixDe(a.id) * a.qte; }, 0), nb = articles.reduce(function (s, a) { return s + a.qte; }, 0);
    var port = total >= LIV.gratuit_des ? 0 : LIV.prix, secret = null;
    etape = 2; rendre();
    corps.innerHTML = '<p class="pn-recap">' + nb + " article" + (nb > 1 ? "s" : "") + " · " + argent(total + port) + " avant taxes</p>" +
      '<div class="pn-pay" id="pnPay"><div class="pn-charge"></div></div>';
    pied.innerHTML = '<p class="pn-preco">🔒 Paiement sécurisé par Stripe. Une question? <a href="/contact/">Écrivez-nous</a>.</p>';
    if (window.dgSuivi) window.dgSuivi("paiement", { nb: nb, montant: total / 100 });
    lireInfos().then(function (c) {
      if (!c.ouvert || !c.cle) throw "fermee";
      return stripeJs().then(function () {
        return window.Stripe(c.cle).initEmbeddedCheckout({
          fetchClientSecret: function () {
            // jour de grosse vente : si le paiement ne démarre pas du premier coup, on réessaie (2 s, puis 5 s)
            function essai(n) {
              return fetch("/api/paiement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ articles: articles }) })
                .then(function (r) { return r.json(); }).then(function (d) { if (!d.clientSecret) throw d; secret = d.clientSecret; return d.clientSecret; })
                .catch(function (e) {
                  if (n >= 2 || etape !== 2 || (e && e.erreur === "bientot")) throw e;
                  return new Promise(function (ok) { setTimeout(ok, n ? 5000 : 2000); }).then(function () { return essai(n + 1); });
                });
            }
            return essai(0);
          },
          onComplete: function () { fini(secret); }          // payé : merci dans le panneau, sans changer de page
        });
      });
    }).then(function (co) {
      if (etape !== 2) { co.destroy(); return; }
      checkout = co; var z = document.getElementById("pnPay"); z.innerHTML = ""; co.mount("#pnPay");
    }).catch(function (e) {
      var z = document.getElementById("pnPay"); if (!z) return;
      z.innerHTML = '<div class="pn-msg">' + (e === "fermee" || (e && e.erreur === "bientot") ? "Le paiement en ligne ouvre très bientôt."
        : "Le paiement n’a pas pu s’ouvrir. Réessayez dans un instant.") + "</div>";
    });
  }

  // ---- fin : merci et panier vidé, dans le panneau
  function fini(secret) {
    var id = String(secret || "").split("_secret_")[0];
    demonter(); P.garder({}); etape = 3; rendre();
    corps.innerHTML = '<div class="pn-merci"><div class="pn-ok" aria-hidden="true">✓</div><h3>Merci pour votre commande!</h3>' +
      '<p data-merci>Votre paiement est confirmé. Vous recevrez votre reçu par courriel dans quelques minutes.</p></div>';
    pied.innerHTML = '<button type="button" class="pn-go pn-fin">Continuer à magasiner</button>';
    pied.querySelector(".pn-fin").addEventListener("click", fermer);
    if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return;
    fetch("/api/paiement?session_id=" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
      var deja = null; try { deja = localStorage.getItem("dg-achat-" + id.slice(-12)); } catch (e) {}
      if (d.statut === "complete" && !deja && window.dgSuivi) {          // une seule fois par commande
        window.dgSuivi("achat", { nb: d.nb || 0, montant: d.valeur || 0 });
        try { localStorage.setItem("dg-achat-" + id.slice(-12), "1"); } catch (e) {}
      }
      var p = corps.querySelector("[data-merci]");
      if (d.numero && p) p.textContent = "Votre paiement est confirmé (commande " + d.numero + "). Vous recevrez votre reçu par courriel dans quelques minutes.";
    }).catch(function () {});
  }

  // ---- branchements sur toutes les pages
  document.querySelectorAll("a.sac").forEach(function (a) {
    a.setAttribute("role", "button");
    a.addEventListener("click", function (e) { e.preventDefault(); ouvrir(1); });
  });
  addEventListener("storage", function (e) { if (e.key === "dg_panier" && pn.classList.contains("ouvert") && etape === 1) rendre(); });
  // /panier/ (adresse de secours, liens des courriels) et …#panier : le panneau s'ouvre tout seul
  if (/^\/panier\/?$/.test(location.pathname) || location.hash === "#panier") ouvrir(1);
  window.DGPanneau = { ouvrir: ouvrir, fermer: fermer, ajouter: ajouter, rendre: rendre };
  lireInfos();
})();
