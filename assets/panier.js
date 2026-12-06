/* Panier en deux étapes : 1. le panier (quantités, total), 2. le paiement Stripe intégré dans la page.
   Les prix affichés viennent de assets/catalogue.js ; les prix réels sont fixés par le serveur (api/paiement.js).
   Tant que la vente n'est pas ouverte (api/_config.js : VENTE_OUVERTE=false), le bouton annonce « bientôt ».
   05/12 : dès qu'il y a un jeu dans le panier, un bloc propose les peluches Pop’nDance (même paiement, même colis).
   Leur prix affiché vient du serveur (GET /api/paiement → peluche) : 19,99 $ seulement si la promo est confirmée. */
(function () {
  "use strict";
  var CAT = window.DG_CATALOGUE || {}, P = window.DGPanier, LIV = window.DG_LIVRAISON || { prix: 399, gratuit_des: 3000 };
  var zone = document.querySelector("[data-panier]");
  if (!zone || !P) return;
  var liste = zone.querySelector(".p-liste"), pay = zone.querySelector(".p-paiement"), checkout = null, ouverte = null;
  var PEL = null;                                   // { prix, avant } donné par le serveur ; null tant qu'il n'a pas répondu
  var fondu = null;                                 // la peluche qui vient d'entrer dans le panier (sa photo arrive en fondu)
  var estPeluche = function (k) { return CAT[k] && CAT[k].type === "peluche"; };
  var prixDe = function (k) { return estPeluche(k) && PEL ? PEL.prix : CAT[k].prix; };
  var argent = function (c) { return (c / 100).toLocaleString("fr-CA", { style: "currency", currency: "CAD" }); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  // nettoie le panier : produits inconnus ou en rupture retirés, quantités de 1 à 10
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

  function etape(n) {
    document.querySelectorAll(".etapes li").forEach(function (li) { li.classList.toggle("on", +li.dataset.e === n); });
    liste.hidden = n !== 1; pay.hidden = n !== 2;
  }

  function rendre() {
    var r = propre(), art = r.art, cles = Object.keys(art);
    var avis = r.retire.length ? '<p class="p-msg">Retiré du panier (bientôt de retour) : ' + esc(r.retire.join(", ")) + "</p>" : "";
    if (!cles.length) {
      liste.innerHTML = avis + '<p class="p-msg">Votre panier est vide.</p><p><a class="btn" href="/shop/">Voir nos jeux</a></p>';
      return;
    }
    var total = 0;
    var h = cles.map(function (k) {
      var c = CAT[k], s = prixDe(k) * art[k]; total += s;
      // 06/12 (l'utilisateur) : une peluche montre aussi sur sa ligne la 2e photo de sa fiche Pop’nDance (avec un enfant)
      return '<div class="p-art" data-k="' + esc(k) + '"><img' + (c.photo ? ' class="ph"' : "") + ' src="' + esc(c.photo || c.image) + '" alt="" width="84" height="84">' +
        "<div><h3>" + esc(c.nom) + "</h3><div class=\"qte\"><button type=\"button\" data-a=\"-\" aria-label=\"Moins\">−</button><span>" + art[k] +
        '</span><button type="button" data-a="+" aria-label="Plus">+</button></div></div>' +
        '<div><b>' + argent(s) + '</b><br><button class="lien" type="button" data-a="x">Retirer</button></div></div>';
    }).join("");
    h += blocPeluches(art);
    var port = total >= LIV.gratuit_des ? 0 : LIV.prix, manque = LIV.gratuit_des - total;
    h += '<div class="p-livr">' + (port ? "Plus que <b>" + argent(manque) + "</b> d’achat et la livraison est <b>gratuite</b>."
        : "🎉 La livraison est <b>gratuite</b>.") + '<div class="barre"><i style="width:' + Math.min(100, total / LIV.gratuit_des * 100) + '%"></i></div></div>';
    h += '<div class="p-tot"><span>Sous-total</span><span>' + argent(total) + "</span><span>Livraison</span><span>" + (port ? argent(port) : "Gratuite") + "</span>" +
      '<span class="g">Total</span><span class="g">' + argent(total + port) + '</span><span class="note">Taxes (TPS et TVQ) calculées à l’étape suivante.</span></div>' +
      '<button class="btn" type="button" data-payer>Continuer vers le paiement →</button><p class="etat" role="status"></p>';
    liste.innerHTML = avis + h;
    if (ouverte === false) bientot();
  }

  // Le bloc des peluches : seulement s'il y a au moins un jeu dans le panier.
  // 06/12 : les recommandations (autres jeux en vente + les 5 peluches) sur UNE rangée horizontale qui défile au doigt.
  // Seulement s'il y a au moins un jeu dans le panier.
  function blocPeluches(art) {
    if (!Object.keys(art).some(function (k) { return !estPeluche(k); })) return "";
    var jeux = Object.keys(CAT).filter(function (k) { return !estPeluche(k) && CAT[k].stock && !art[k]; });
    var pel = Object.keys(CAT).filter(estPeluche);
    if (!pel.length && !jeux.length) return "";
    var px = PEL ? (PEL.avant ? '<s>' + argent(PEL.avant) + "</s> " : "") + "<b>" + argent(PEL.prix) + "</b>" : "";
    var cartesJeux = jeux.map(function (k) {
      var c = CAT[k];
      return '<div class="p-pel-c jeu"><img src="' + esc(c.image) + '" alt="" width="120" height="120" loading="lazy"><b>' + esc(c.nom) +
        '</b><small>Jeu de société</small><span class="px"><b>' + argent(c.prix) + "</b></span>" +
        '<button type="button" class="btn petit" data-ajout="' + esc(k) + '">Ajouter</button></div>';
    });
    var cartesPel = pel.map(function (k) {
      var c = CAT[k], deja = art[k] ? '<span class="deja">✓ ' + art[k] + " dans le panier</span>" : "";
      // 06/12 (l'utilisateur) : la peluche seule tant qu'elle n'est pas dans le panier ; dès qu'elle y est, la 2e photo
      // de sa fiche Pop’nDance (avec un enfant), en fondu court ; retirée du panier, elle redevient seule.
      var avec = !!(art[k] && c.photo);
      return '<div class="p-pel-c"><img' + (avec ? ' class="ph' + (fondu === k ? " fondu" : "") + '"' : "") + ' src="' + esc(avec ? c.photo : c.image) +
        '" alt="" width="120" height="120" loading="lazy"><b>' + esc(c.nom.replace(/^Peluche /, "")) +
        "</b><small>" + esc(c.titre || "") + "</small>" + (px ? '<span class="px">' + px + "</span>" : "") +
        '<button type="button" class="btn rose petit" data-ajout="' + esc(k) + '">Ajouter</button>' + deja + "</div>";
    });
    return '<div class="p-pel" id="peluches"><div class="rang-tete"><h2>Complétez votre commande</h2>' +
      '<span class="rang-nav"><button type="button" data-rang="-1" aria-label="Précédents">‹</button><button type="button" data-rang="1" aria-label="Suivants">›</button></span></div>' +
      '<p class="sous">Les peluches Pop’nDance prennent vie dans l’appli : histoires, jeux et chansons. Tout part dans le même colis.</p>' +
      '<div class="p-pel-g rang-h">' + cartesPel.concat(cartesJeux).join("") + "</div></div>";
  }

  function bientot() {
    var b = liste.querySelector("[data-payer]"), e = liste.querySelector(".etat");
    if (b) { b.disabled = true; b.textContent = "Paiement en ligne bientôt disponible"; }
    if (e) e.textContent = "La boutique en ligne ouvre très bientôt. En attendant, nos jeux sont en vente dans nos points de vente.";
  }

  liste.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-payer")) return payer(b);
    if (b.dataset.ajout) {
      var q = P.lire(), id = b.dataset.ajout;
      fondu = q[id] ? null : id;                    // le fondu seulement au premier ajout
      q[id] = Math.min(10, (parseInt(q[id], 10) || 0) + 1); P.garder(q);
      if (window.dgSuivi) window.dgSuivi("panier", { id: id, nb: 1 });
      if (P.majNb) P.majNb();
      rendre(); fondu = null;
      return;
    }
    var ligne = b.closest(".p-art"); if (!ligne) return;
    var p = P.lire(), k = ligne.dataset.k;
    if (b.dataset.a === "+") p[k] = Math.min(10, (p[k] || 0) + 1);
    if (b.dataset.a === "-") p[k] = (p[k] || 0) - 1;
    if (b.dataset.a === "x" || !(p[k] > 0)) delete p[k];
    P.garder(p); rendre();
  });

  function charger(src) {
    return new Promise(function (ok, ko) {
      if (window.Stripe) return ok();
      var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s);
    });
  }

  function payer(b) {
    var etat = liste.querySelector(".etat"), art = propre().art;
    b.disabled = true; etat.textContent = "Ouverture du paiement sécurisé…";
    var articles = Object.keys(art).map(function (k) { return { id: k, qte: art[k] }; });
    if (window.dgSuivi) window.dgSuivi("paiement", { nb: articles.reduce(function (s, a) { return s + a.qte; }, 0),
      montant: articles.reduce(function (s, a) { return s + prixDe(a.id) * a.qte; }, 0) / 100 });
    fetch("/api/paiement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ articles: articles }) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, statut: r.status, d: d }; }); })
      .then(function (x) {
        if (x.statut === 503) { ouverte = false; return bientot(); }
        if (!x.ok || !x.d.clientSecret || !x.d.cle) throw new Error((x.d && x.d.erreur) || "paiement");
        return charger("https://js.stripe.com/v3/").then(function () {
          etape(2);
          return window.Stripe(x.d.cle).initEmbeddedCheckout({ clientSecret: x.d.clientSecret });
        }).then(function (c) { checkout = c; c.mount("#checkout"); scrollTo({ top: 0, behavior: "smooth" }); });
      })
      .catch(function () { b.disabled = false; etat.textContent = "Le paiement n’a pas pu s’ouvrir. Réessayez dans un instant."; etape(1); });
  }

  pay.querySelector("[data-retour]").addEventListener("click", function () {
    if (checkout) { try { checkout.destroy(); } catch (e) {} checkout = null; }
    etape(1); rendre();
  });

  // la vente est-elle ouverte ? (GET léger, sans créer de session Stripe)
  fetch("/api/paiement").then(function (r) { return r.json(); }).then(function (d) {
    ouverte = !!d.ouvert;
    if (d.peluche && d.peluche.prix) { PEL = d.peluche; rendre(); }
    if (!ouverte) bientot();
    if (location.hash === "#peluches") { var e = document.getElementById("peluches"); if (e) e.scrollIntoView({ block: "start" }); }
  }).catch(function () {});
  rendre();
})();
