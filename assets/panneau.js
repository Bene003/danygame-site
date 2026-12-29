/* Panier Dany Game Collection en PANNEAU, comme Pop’nDance (07/12, l'utilisateur : « la même manière de payer que
   popndance : je peux payer depuis n'importe où, sans changer de page, en deux étapes »).
   Sur TOUTES les pages : l'icône panier et « Ajouter au panier » ouvrent un panneau par-dessus la page (une feuille qui
   monte du bas sur téléphone) : 1. le panier (articles, quantités, livraison gratuite dès 35 $ depuis le 22/12, rangée des 5 peluches),
   2. le paiement Stripe intégré DANS le panneau, avec « ← Panier ». À la fin : merci et panier vidé, toujours dans le
   panneau. /panier/ reste une adresse de secours : elle ouvre le panneau.
   Les prix affichés viennent de assets/catalogue.js et de GET /api/paiement (peluches) ; les prix réels sont fixés par
   le serveur. Le panier vit dans le navigateur (window.DGPanier, assets/site.js). */
(function () {
  "use strict";
  var CAT = window.DG_CATALOGUE || {}, P = window.DGPanier, LIV = window.DG_LIVRAISON || { prix: 599, gratuit_des: 3500 };
  if (!P) return;
  var argent = function (c) { return (c / 100).toFixed(2).replace(".", ",") + " $"; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var estPeluche = function (k) { return CAT[k] && CAT[k].type === "peluche"; };
  var calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var PEL = null, ouverte = null, etape = 1, checkout = null, dernierFocus = null, fondu = null, infos = null;
  var prixDe = function (k) { return estPeluche(k) && PEL ? PEL.prix : CAT[k].prix; };
  // 22/12 : les jeux en LOTS AUTOMATIQUES (assets/lots-jeux.js, le même calcul que le serveur) : 2 jeux = 39,95 $,
  // 4 jeux = 74,95 $. Les peluches gardent leur prix.
  var LJ = window.DGLotsJeux;
  function nbJeux(art) { return Object.keys(art).reduce(function (n, k) { return n + (estPeluche(k) ? 0 : art[k]); }, 0); }
  function sousTotal(art) {
    var pel = Object.keys(art).reduce(function (s, k) { return s + (estPeluche(k) ? prixDe(k) * art[k] : 0); }, 0);
    return pel + (LJ ? LJ.total(nbJeux(art)) : Object.keys(art).reduce(function (s, k) { return s + (estPeluche(k) ? 0 : prixDe(k) * art[k]); }, 0));
  }
  // 28/12 (Edith, QG 2048 ; l'utilisateur : oui) : le prix de CHAQUE LIGNE, avec le lot réparti comme sur Stripe
  // (DGLotsJeux.lignes, même ordre que le serveur) : 2 jeux = 39,95 $ sur la ligne, pas 49,90 $.
  // PRIX-LIGNES-DEBUT
  function prixLignes(art, LJ, estPeluche, prixDe) {
    var p = {}, unites = [];
    Object.keys(art).forEach(function (k) {
      if (estPeluche(k)) p[k] = prixDe(k) * art[k];
      else for (var i = 0; i < art[k]; i++) unites.push(k);
    });
    if (LJ) LJ.lignes(unites).forEach(function (l) { p[l.id] = (p[l.id] || 0) + l.prix * l.qte; });
    else unites.forEach(function (k) { p[k] = (p[k] || 0) + prixDe(k); });
    return p;
  }
  // PRIX-LIGNES-FIN
  function lotsJeux(n) {
    if (!LJ) return "";
    var vus = {};
    LJ.groupes(n).forEach(function (t) { if (t > 1) vus[t] = (vus[t] || 0) + 1; });
    return Object.keys(vus).sort().reverse().map(function (t) {
      return '<div class="pn-lotj">🎲 ' + (vus[t] > 1 ? vus[t] + " × " : "") + "<b>Lot de " + t + " jeux</b> · " + argent(LJ.PRIX[t]) +
        " au lieu de " + argent(LJ.PRIX[1] * t) + "</div>";
    }).join("");
  }
  // « Encore 1 jeu pour le lot de 2 » : court, sans prix total (règle des incitations)
  function encore(n) {
    var m = LJ && n > 0 ? LJ.manque(n) : null;
    return m ? '<p class="pn-encore">Encore <b>' + m.jeux + " jeu" + (m.jeux > 1 ? "x" : "") + "</b> pour le lot de " + m.lot + ".</p>" : "";
  }

  // ---- le panier : produits connus, en stock, quantités de 1 à 10
  function propre() {
    var p = P.lire(), q = {}, retire = [];
    Object.keys(p).forEach(function (k) {
      var n = Math.max(0, Math.min(10, parseInt(p[k], 10) || 0));
      if (!CAT[k] || !n) return;
      if (!CAT[k].stock) { retire.push(CAT[k].nom + " (" + (CAT[k].rupture || "rupture de stock").replace(/^Rupture/, "rupture") + ")"); return; }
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
    var avis = r.retire.length ? '<p class="pn-msg">Retiré du panier : ' + esc(r.retire.join(" · ")) + "</p>" : "";
    if (!cles.length) {
      corps.innerHTML = avis + '<div class="pn-vide"><b>Votre panier est vide</b>Choisissez un jeu pour commencer.</div>' +
        '<p style="text-align:center"><a class="btn" href="/shop/">Voir nos jeux</a></p>' +
        '<p class="pn-autre-site"><a href="https://www.popndance.com/compagnons.html">Nos peluches compagnons →</a></p>';             // 08/12 (Lucas) : le panier suit (panier commun)
      pied.innerHTML = '<button type="button" class="pn-go" disabled>Continuer vers le paiement</button>';
      return;
    }
    var total = sousTotal(art), nj = nbJeux(art), PL = prixLignes(art, LJ, estPeluche, prixDe);
    var h = cles.map(function (k) {
      var c = CAT[k], s = PL[k], enLot = s !== prixDe(k) * art[k];
      // 06/12 : une peluche dans le panier montre la 2e photo de sa fiche Pop’nDance (avec un enfant)
      return '<div class="pn-art" data-k="' + esc(k) + '"><div class="im' + (c.photo ? " ph" : "") + '"><img src="' + esc(c.photo || c.image) + '" alt=""></div>' +
        "<div><h3>" + esc(c.nom) + "</h3><small>" + (estPeluche(k) ? "Peluche Pop’nDance" : "Jeu de société") + " · " + (enLot ? "prix du lot" : argent(prixDe(k))) + "</small>" +
        '<div class="pn-qte"><button type="button" data-a="-" aria-label="Moins">−</button><span>' + art[k] + '</span><button type="button" data-a="+" aria-label="Plus">+</button></div></div>' +
        '<div><div class="prix">' + argent(s) + '</div><button type="button" class="pn-suppr" data-a="x">Retirer</button></div></div>';
    }).join("") + (window.DGReco ? window.DGReco.pel5(CAT, PEL, art, '<p class="pel5-t">Ajoute une peluche Pop’nDance</p>') : "");
    var port = total >= LIV.gratuit_des ? 0 : LIV.prix, manque = LIV.gratuit_des - total;
    if (codeOk) port = 0;                                           // 29/12 : code promo accepté = livraison gratuite
    // 22/12 (l'utilisateur, QG 1801) : comme sur popndance, la barre de livraison gratuite et les lots TOUT EN HAUT du
    // panier, au-dessus des articles : on voit tout de suite ce qu'il manque.
    var promo = '<div class="pn-livr">' + (port ? "Plus que <b>" + argent(manque) + "</b> d’achat et la livraison est <b>gratuite</b>." : "🎉 La livraison est <b>gratuite</b>.") +
      '<div class="barre"><i style="width:' + Math.min(100, total / LIV.gratuit_des * 100) + '%"></i></div></div>' + lotsJeux(nj) + encore(nj);
    // 22/12 (QG 1710) : l'ancien bloc de recommandations (coupé sous les montants) est remplacé par la rangée
    // des 5 peluches, juste sous les articles (DGReco.pel5) : le bouton « Continuer vers le paiement » reste à l'écran.
    h += '<p class="pn-autre-site"><a href="https://www.popndance.com/compagnons.html">Nos peluches compagnons →</a></p>';   // 08/12 (Lucas) : le lien vers les peluches ; le panier suit
    corps.innerHTML = avis + promo + h;
    corps.insertAdjacentHTML("afterbegin", gardeForm());   // 28/12 : le formulaire « garder » s'ouvre en haut, sans défiler
    var bientot = ouverte === false;
    pied.innerHTML = '<div class="pn-tot"><span>Sous-total</span><span>' + argent(total) + "</span><span>Livraison</span><span>" + (port ? argent(port) : "Gratuite") +
      '</span><span class="g">Total</span><span class="g">' + argent(total + port) + '</span><span class="note">Taxes de votre province calculées à l’étape suivante.</span></div>' + codeCase() +
      '<button type="button" class="pn-go"' + (bientot ? " disabled" : "") + ">" + (bientot ? "Paiement en ligne bientôt disponible" : "Continuer vers le paiement →") + "</button>" + garde() +
      (bientot ? "" : CONF) +
      (bientot ? '<p class="pn-preco">La boutique en ligne ouvre très bientôt. En attendant, nos jeux sont en vente dans nos points de vente.</p>' : "");
  }


  // ---- 29/12 : la case « Code promo », juste au-dessus de « Continuer vers le paiement »
  function codeCase() {
    if (!infosCode || ouverte === false || etape !== 1) return "";
    return '<div class="pn-code"><label for="pnCode">Code promo</label><div class="pn-code-r">' +
      '<input id="pnCode" type="text" placeholder="Code promo" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" value="' + esc(codeSaisi) + '">' +
      '<button type="button" class="pn-code-go"' + (codeAttente ? " disabled" : "") + ">Appliquer</button></div>" +
      '<p class="pn-code-msg' + (codeOk ? " ok" : "") + '" role="status">' + esc(codeMsg) + "</p></div>";
  }
  function appliquerCode() {
    var code = String(codeSaisi || "").trim();
    if (codeAttente) return;
    if (!code) { codeOk = null; codeMsg = ""; return rendre(); }
    codeAttente = true; rendre();
    fetch("/api/paiement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "code", code: code }) })
      .then(function (r) { return r.json(); }).then(function (d) {
        codeOk = d && d.ok ? code : null; codeMsg = (d && d.message) || "Code non valide";
      }).catch(function () { codeOk = null; codeMsg = "Vérification impossible. Réessayez dans un instant."; })
      .then(function () {
        codeAttente = false;
        if (etape === 1) { rendre(); var i = pied.querySelector("#pnCode"); if (i) i.focus({ preventScroll: true }); }
      });
  }
  pn.addEventListener("input", function (e) { if (e.target && e.target.id === "pnCode") codeSaisi = e.target.value; });
  pn.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target && e.target.id === "pnCode") { e.preventDefault(); codeSaisi = e.target.value; appliquerCode(); }
  });

  // ---- clics dans le panneau
  pn.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("pn-code-go") && !b.disabled) return appliquerCode();
    if (b.classList.contains("pn-x")) return fermer();
    if (b === retour) { etape = 1; demonter(); if (window.PanierCommun) window.PanierCommun.reprendre(); return rendre(); }
    if (b.classList.contains("pn-go") && !b.disabled) return payer();
    if (b.dataset.recoAjout) return ajouter(b.dataset.recoAjout, false);
    if (b.dataset.garde) {                                          // 28/12 : ouvrir / fermer « Garder mon panier »
      gardeEtat = b.dataset.garde === "1" ? "ouvert" : ""; rendre(); corps.scrollTop = 0;
      var fo = corps.querySelector(gardeEtat ? "#pnGardeC" : "x") || pied.querySelector(".pn-garde-lien");
      if (fo) fo.focus({ preventScroll: true });
      return;
    }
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
      ouverte = !!d.ouvert; if (d.peluche && d.peluche.prix) PEL = d.peluche; infosCode = !!d.code_promo; return d;
    }).catch(function () { infos = null; return {}; });
    return infos;
  }

  function ouvrir(et) {
    demonter(); etape = et || 1; dernierFocus = document.activeElement; gardeInit(); rendre();
    pn.classList.add("ouvert"); voile.classList.add("ouvert"); pn.setAttribute("aria-hidden", "false");
    document.documentElement.style.overflow = "hidden";
    setTimeout(function () { pn.querySelector(".pn-x").focus(); }, 60);
    lireInfos().then(function () { if (etape === 1) rendre(); });
  }
  function fermer() {
    pn.classList.remove("ouvert"); voile.classList.remove("ouvert"); pn.setAttribute("aria-hidden", "true");
    document.documentElement.style.overflow = ""; demonter(); etape = 1;
    if (window.PanierCommun) window.PanierCommun.reprendre();       // une mise à jour gardée pendant le paiement
    if (dernierFocus && dernierFocus.focus) dernierFocus.focus();
  }
  function ajouter(k, ouvre, qte) {
    var p = P.lire(); p[k] = Math.min(10, (parseInt(p[k], 10) || 0) + (qte || 1));
    fondu = estPeluche(k) && p[k] === (qte || 1) ? k : null;
    P.garder(p);
    if (window.dgSuivi) window.dgSuivi("panier", { id: k, nb: qte || 1 });
    // 08/12 (l'utilisateur) : un ajout n'ouvre plus le panneau tout seul ; le compteur du panier bondit.
    if (ouvre) ouvrir(1); else if (pn.classList.contains("ouvert")) rendre();
    if (P.bondir) P.bondir();
    fondu = null;
    toast.textContent = "✓ " + (CAT[k] ? CAT[k].nom : "Article") + " · dans le panier"; toast.classList.add("vis");
    clearTimeout(ajouter.t); ajouter.t = setTimeout(function () { toast.classList.remove("vis"); }, 1800);
  }

  // ---- étape 2 : paiement Stripe intégré dans le panneau
  // 14/12 : une ouverture solide. Stripe n'accepte qu'UN formulaire à la fois et rend le sien sans attendre notre serveur :
  // on demande donc d'abord la commande au serveur, puis on ouvre Stripe. Chaque ouverture a son numéro (tour) : revenir,
  // fermer ou échouer le périme, et ce qui arrive en retard est fermé sans s'afficher. Rien n'attend plus de 15 s.
  var ATTENTE_MS = 15000, tour = 0, enOuverture = false, chargeStripe = null;
  // 29/12 : la case « Code promo » (livraison gratuite). Le navigateur ne connaît AUCUN code : il envoie ce qui est tapé,
  // le serveur répond oui/non (POST /api/paiement { action: "code" }) et revérifie tout en créant la session.
  // infosCode : le serveur a des codes (sinon pas de case) ; codeOk : le code accepté (ou null).
  var infosCode = false, codeSaisi = "", codeOk = null, codeMsg = "", codeAttente = false;
  // codeSession : la session Stripe déjà ouverte avec ce code (← Panier puis repayer) : le serveur la ferme et en refait une
  var codeSession = null;
  function demonter() { tour++; enOuverture = false; if (checkout) { try { checkout.destroy(); } catch (e) {} checkout = null; } }
  function pause(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function limite(p) { return new Promise(function (ok, ko) { setTimeout(function () { ko("delai"); }, ATTENTE_MS); p.then(ok, ko); }); }
  function stripeJs() {
    if (window.Stripe) return Promise.resolve();
    chargeStripe = chargeStripe || new Promise(function (ok, ko) {
      var s = document.createElement("script"); s.src = "https://js.stripe.com/v3/"; s.onload = ok; s.onerror = ko; document.head.appendChild(s);
    });
    return limite(chargeStripe).catch(function (e) { chargeStripe = null; throw e; });
  }
  // la commande, préparée par le serveur ; jour de grosse vente : si ça ne démarre pas, on réessaie (2 s, puis 5 s)
  function secretDe(demande, actuel) {
    function essai(n) {
      if (!actuel()) return Promise.reject("annule");
      return limite(fetch("/api/paiement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(demande) })
        .then(function (r) { return r.json(); })).then(function (d) {
          if (!d.clientSecret) throw d;
          if (d.code === false) codeRefuse();                       // 29/12 : le serveur n'a pas pris le code : prix normal
          if (d.code === true) codeSession = String(d.clientSecret).split("_secret_")[0];
          return d.clientSecret;
        })
        .catch(function (e) {
          if (n >= 2 || e === "delai" || (e && (e.erreur === "bientot" || e.erreur === "rupture"))) throw e;
          return pause(n ? 5000 : 2000).then(function () { return essai(n + 1); });
        });
    }
    return essai(0);
  }
  // le formulaire Stripe ; si Stripe refuse (un ancien pas encore fermé, une panne passagère), 2 nouveaux essais
  function formulaire(cle, options, actuel) {
    function essai(n) {
      if (!actuel()) return Promise.reject("annule");
      return limite(Promise.resolve().then(function () { return window.Stripe(cle).initEmbeddedCheckout(options); }).then(function (co) {
        if (!actuel()) { co.destroy(); throw "annule"; }
        checkout = co; return co;
      })).catch(function (e) {
        if (n >= 2 || e === "delai" || !actuel()) throw e;
        return pause(1000).then(function () { return essai(n + 1); });
      });
    }
    return essai(0);
  }
  // 22/12 (QG 1775) : sous le bouton de paiement, comme sur popndance : les logos des moyens acceptés, puis la ligne de confiance.
  var CONF = '<p class="paie" aria-label="Moyens de paiement acceptés"><span class="ap">Apple Pay</span><span class="gp" title="Google Pay"><b>G</b> Pay</span><span class="visa">VISA</span>' +
    '<span class="mc" title="Mastercard"><i></i><i></i></span><span class="amex">AMEX</span></p>' +
    '<p class="conf-l"><span>🔒 Paiement sécurisé</span> <span>Expédié du Québec</span> <span>3 à 7 jours ouvrables</span> <span>Annulation possible avant l’expédition</span></p>';
  function payer() {
    if (enOuverture) return;                                        // déjà en train de s'ouvrir (deux touches rapides)
    demonter(); enOuverture = true;
    var moi = tour, actuel = function () { return moi === tour && etape === 2; };
    pied.style.pointerEvents = "none"; setTimeout(function () { pied.style.pointerEvents = ""; }, 700);   // la 2e touche ne tombe pas sur un lien
    var art = propre().art, articles = Object.keys(art).map(function (k) { return { id: k, qte: art[k] }; });
    var total = sousTotal(art), nb = articles.reduce(function (s, a) { return s + a.qte; }, 0);
    var port = total >= LIV.gratuit_des ? 0 : LIV.prix, secret = null;
    if (codeOk) port = 0;
    etape = 2; rendre();
    corps.innerHTML = '<p class="pn-recap">' + nb + " article" + (nb > 1 ? "s" : "") + " · " + argent(total + port) + " avant taxes</p>" +
      '<div class="pn-pay" id="pnPay"><div class="pn-charge"></div></div>';
    pied.innerHTML = '<p class="pn-preco">🔒 Paiement sécurisé par Stripe. Une question? <a href="/contact/">Écrivez-nous</a>.</p>';
    if (window.dgSuivi) window.dgSuivi("paiement", { nb: nb, montant: total / 100 });
    limite(lireInfos()).catch(function (e) { infos = null; throw e; }).then(function (c) {
      if (c.ouvert === undefined) throw "reseau";
      if (!c.ouvert || !c.cle) throw "fermee";
      return stripeJs().then(function () { return secretDe({ articles: articles, pub: window.dgProvenance ? window.dgProvenance() : {}, code: codeOk || undefined, remplace: codeOk && codeSession || undefined }, actuel); }).then(function (s) {
        secret = s;
        return formulaire(c.cle, { fetchClientSecret: function () { return Promise.resolve(s); },
          onComplete: function () { fini(secret); } }, actuel);      // payé : merci dans le panneau, sans changer de page
      });
    }).then(function (co) {
      if (!actuel()) return;
      var z = document.getElementById("pnPay"); z.innerHTML = ""; co.mount("#pnPay");
    }).catch(function (e) {
      var z = document.getElementById("pnPay"); if (!z || !actuel()) return;
      var bientot = e === "fermee" || (e && e.erreur === "bientot");
      demonter();                                                   // ce qui arriverait en retard ne s'affichera pas
      z.innerHTML = '<div class="pn-msg">' + (bientot ? "Le paiement en ligne ouvre très bientôt."
        : e && e.erreur === "rupture" && e.message ? esc(e.message)            // 08/12 : un jeu en rupture dans un vieux panier
        : "Le paiement n’a pas pu s’ouvrir. Réessayez dans un instant.") + "</div>";
      if (!bientot && !(e && e.erreur === "rupture")) pied.innerHTML = '<button type="button" class="pn-go">Réessayer</button>';
    });
  }

  // 29/12 : code refusé au moment de payer (déjà utilisé entre-temps…) : on le dit, le total revient au prix normal
  function codeRefuse() {
    codeOk = null; codeMsg = "Code non valide";
    var art = propre().art, total = sousTotal(art), nb = Object.keys(art).reduce(function (s, k) { return s + art[k]; }, 0);
    var port = total >= LIV.gratuit_des ? 0 : LIV.prix, r = corps.querySelector && corps.querySelector(".pn-recap");
    if (r) r.textContent = nb + " article" + (nb > 1 ? "s" : "") + " · " + argent(total + port) + " avant taxes · Code non valide : livraison au prix normal";
  }

  // ---- fin : merci et panier vidé, dans le panneau
  function fini(secret) {
    var id = String(secret || "").split("_secret_")[0];
    demonter(); P.garder({}); etape = 3; rendre();
    corps.innerHTML = '<div class="pn-merci"><div class="pn-ok" aria-hidden="true">✓</div><h3>Merci pour votre commande!</h3>' +
      '<p data-merci>Votre paiement est confirmé. Vous recevrez votre reçu par courriel dans quelques minutes.</p></div>';
    pied.innerHTML = '<button type="button" class="pn-go pn-fin">Continuer à magasiner</button>';
    pied.querySelector(".pn-fin").addEventListener("click", fermer);
    // 28/12 : la case « nouveaux jeux » (assets/courriels.js), seulement si elle est allumée ; jamais cochée d'avance
    if (window.DGCourriels) window.DGCourriels.etat().then(function (d) {
      var m = corps.querySelector(".pn-merci");
      if (d.nouveautes && etape === 3 && m && !m.querySelector(".dg-nj")) m.insertAdjacentHTML("beforeend", window.DGCourriels.html("panneau-merci"));
    });
    if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return;
    fetch("/api/paiement?session_id=" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
      var deja = null; try { deja = localStorage.getItem("dg-achat-" + id.slice(-12)); } catch (e) {}
      if (d.statut === "complete" && !deja && window.dgSuivi) {          // une seule fois par commande
        window.dgSuivi("achat", { nb: d.nb || 0, montant: d.valeur || 0, cmd: id.slice(-12) });
        try { localStorage.setItem("dg-achat-" + id.slice(-12), "1"); } catch (e) {}
      }
      var p = corps.querySelector("[data-merci]");
      if (d.numero && p) p.textContent = "Votre paiement est confirmé (commande " + d.numero + "). Vous recevrez votre reçu par courriel dans quelques minutes.";
    }).catch(function () {});
  }

  // ---- 28/12 (l'utilisateur, par Sam) : « Garder mon panier », comme popndance (approuvé le 21/12). Sous « Continuer vers
  // le paiement », un lien ouvre : courriel + case NON cochée (le texte exact est la preuve de l'accord, api/_garde.js).
  // Sans case cochée, rien n'est gardé. Dans le même formulaire, la case « nouveaux jeux » (api/_listes.js), à part.
  // Rien ne se voit tant que c'est éteint côté serveur (GET /api/contact?action=etat, assets/courriels.js).
  var TX_GARDE = "Oui, rappelez-moi mon panier par courriel (2 rappels au plus).";
  var SOUS_GARDE = "Seulement pour ce rappel, jamais pour des pubs. Effacé après 30 jours. Dany Game Collection. Vous pouvez retirer votre accord à tout moment.";
  var CONFID = ' <a href="/politique-de-confidentialite/">Confidentialité</a>';
  var gardeOk = false, njOk = false, gardeEtat = "", gardeSaisi = "", gardeCase = false, njCase = false, gardeSig = "";
  function gardePanier() { var a = propre().art; return Object.keys(a).map(function (k) { return k + "-" + a[k]; }).join("."); }
  function garde() {
    if (!(gardeOk || njOk) || etape !== 1 || ouverte === false) return "";
    // le panier a changé après « C'est noté! » → le lien revient ; rien ne part sans un nouveau geste du client
    if (gardeEtat === "fait" && gardeSig !== gardePanier()) gardeEtat = "";
    if (gardeEtat === "fait") return '<p class="pn-garde-fait" role="status">✓ C’est noté! Nous vous écrirons par courriel.</p>';
    if (gardeEtat === "ouvert") return "";
    return '<button type="button" class="pn-garde-lien" data-garde="1">' + (gardeOk ? "Garder mon panier par courriel" : "Être prévenu des nouveaux jeux") + "</button>";
  }
  function gardeForm() {
    if (!(gardeOk || njOk) || etape !== 1 || gardeEtat !== "ouvert") return "";
    return '<form class="pn-garde" novalidate><button type="button" class="pn-garde-x" data-garde="0" aria-label="Fermer sans rien garder">×</button>' +
      '<label for="pnGardeC">Votre courriel</label><input id="pnGardeC" type="email" autocomplete="email" inputmode="email" maxlength="120" value="' + esc(gardeSaisi) + '">' +
      '<input class="dg-piege" name="site_web" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      (gardeOk ? '<label class="dg-case"><input type="checkbox" id="pnGardeOui"' + (gardeCase ? " " + "checked" : "") + "><span>" + TX_GARDE + "</span></label><small>" + SOUS_GARDE + CONFID + "</small>" : "") +
      (njOk && window.DGCourriels ? '<label class="dg-case"><input type="checkbox" id="pnNjOui"' + (njCase ? " " + "checked" : "") + "><span>" + window.DGCourriels.TEXTE + "</span></label><small>" + window.DGCourriels.SOUS + CONFID + "</small>" : "") +
      '<button type="submit" class="pn-garde-go">' + (gardeOk ? "Garder mon panier" : "Me prévenir") + '</button><p class="pn-garde-msg" role="status"></p></form>';
  }
  function gardeInit() {
    if (gardeInit.fait || !window.DGCourriels) return; gardeInit.fait = true;
    window.DGCourriels.etat().then(function (d) {
      gardeOk = d.garde; njOk = d.nouveautes;
      if ((gardeOk || njOk) && pn.classList.contains("ouvert") && etape === 1) rendre();
    });
  }
  pn.addEventListener("input", function (e) {
    if (e.target.id === "pnGardeC") gardeSaisi = e.target.value;
    if (e.target.id === "pnGardeOui") gardeCase = e.target.checked;     // les cases ne se cochent que par le client
    if (e.target.id === "pnNjOui") njCase = e.target.checked;
  });
  pn.addEventListener("submit", function (e) {
    var f = e.target; if (!f.classList || !f.classList.contains("pn-garde")) return;
    e.preventDefault();
    var c = f.querySelector("#pnGardeC").value.trim(), g = f.querySelector("#pnGardeOui"), n = f.querySelector("#pnNjOui");
    var oui = !!(g && g.checked), nj = !!(n && n.checked), msg = f.querySelector(".pn-garde-msg"), go = f.querySelector(".pn-garde-go");
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(c)) { msg.textContent = "Vérifiez votre courriel."; return; }
    if (!oui && !nj) { msg.textContent = "Cochez une case pour qu’on puisse vous écrire."; return; }
    var panier = gardePanier(), piege = f.querySelector(".dg-piege").value;
    go.disabled = true; msg.textContent = "";
    var demandes = [];
    if (oui) demandes.push(fetch("/api/contact?action=garde", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      courriel: c, accord: true, texte: "dg-panier-28dec", panier: panier, page: location.pathname + "#panier", site_web: piege }) })
      .then(function (r) { return r.json().then(function (d) { return r.ok && d && d.ok === true; }); }));
    if (nj) demandes.push(piege ? Promise.resolve(true) : window.DGCourriels.inscrire(c, "panier"));
    Promise.all(demandes).then(function (l) {
      if (l.every(Boolean)) { gardeSig = panier; gardeEtat = "fait"; gardeSaisi = ""; gardeCase = njCase = false; rendre(); corps.scrollTop = 0; return; }
      msg.textContent = "Oups, ça n’a pas marché. Réessayez dans un moment."; go.disabled = false;
    }).catch(function () { msg.textContent = "Oups, ça n’a pas marché. Réessayez dans un moment."; go.disabled = false; });
  });

  // ---- 28/12 : le lien des rappels (?panier=runner-100-1.peluche-toby-2#panier) remplit le panier, puis l'adresse
  // redevient propre. Seulement ce qui se vend (propre() retire le reste), 10 au plus par article.
  var lienPanier = new URLSearchParams(location.search).get("panier");
  if (lienPanier) {
    var repris = {};
    lienPanier.split(".").forEach(function (x) { var i = x.lastIndexOf("-"), k = i > 0 ? x.slice(0, i) : "", n = parseInt(x.slice(i + 1), 10) || 0;
      if (k && CAT[k] && n > 0) repris[k] = Math.min(10, n); });
    if (Object.keys(repris).length) P.garder(repris);
    try { var u = new URL(location.href); u.searchParams.delete("panier"); history.replaceState(null, "", u.pathname + (u.search || "") + u.hash); } catch (e) {}
  }

  // ---- branchements sur toutes les pages
  document.querySelectorAll("a.sac").forEach(function (a) {
    a.setAttribute("role", "button");
    a.addEventListener("click", function (e) { e.preventDefault(); ouvrir(1); });
  });
  addEventListener("storage", function (e) { if (e.key === "dg_panier" && pn.classList.contains("ouvert") && etape === 1) rendre(); });
  // /panier/ (adresse de secours, liens des courriels) et …#panier : le panneau s'ouvre tout seul
  if (/^\/panier\/?$/.test(location.pathname) || location.hash === "#panier") ouvrir(1);
  window.DGPanneau = { ouvrir: ouvrir, fermer: fermer, ajouter: ajouter, rendre: rendre, payer: payer,   // 22/12 : « Acheter maintenant »
                      etape: function () { return etape; } };   // 08/12 : le panier commun attend la fin du paiement
  lireInfos();
  if (window.DGReco && window.DGReco.animer) window.DGReco.animer();   // 08/12 : les photos changent comme sur la fiche
})();
