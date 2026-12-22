/* Dany Game Collection : menu, compteur du panier, ajout au panier, galerie, vidéos YouTube au clic, vidéo héros.
   Aucun témoin (cookie) ni traceur : rien à accepter. Le panier vit dans le navigateur (localStorage « dg_panier »). */
(function () {
  "use strict";
  var CLE = "dg_panier";
  var VERSION = ((document.currentScript && document.currentScript.src) || "").split("?")[1] || "";   // ?v=… (cache d'un an)
  function lire() { try { var p = JSON.parse(localStorage.getItem(CLE) || "{}"); return p && typeof p === "object" ? p : {}; } catch (e) { return {}; } }
  function garder(p) {
    try { localStorage.setItem(CLE, JSON.stringify(p)); } catch (e) {}
    majNb();
    if (window.PanierCommun) window.PanierCommun.changement();        // 08/12 : le panier commun avec popndance
  }
  function nb() { var p = lire(); return Object.keys(p).reduce(function (s, k) { return s + (parseInt(p[k], 10) || 0); }, 0); }
  function majNb() { var n = nb(); document.querySelectorAll("[data-panier-nb]").forEach(function (e) { e.textContent = n ? String(n) : ""; }); }
  // 08/12 (l'utilisateur) : l'ajout n'ouvre PLUS le panier. Signe discret que ça a marché : le compteur du panier
  // bondit, et le bouton cliqué affiche « Ajouté ✓ » pendant 2 s.
  function bondir() {
    document.querySelectorAll("[data-panier-nb]").forEach(function (e) {
      e.classList.remove("bondit"); void e.offsetWidth; e.classList.add("bondit");
    });
  }
  function ajoute(b) {
    if (!b || b.dataset.texte) return;
    b.dataset.texte = b.innerHTML; b.textContent = "Ajouté ✓"; b.classList.add("fait");
    setTimeout(function () { b.innerHTML = b.dataset.texte; delete b.dataset.texte; b.classList.remove("fait"); }, 2000);
  }
  window.DGPanier = { lire: lire, garder: garder, nb: nb, majNb: majNb, bondir: bondir, ajoute: ajoute };
  majNb();
  addEventListener("storage", function (e) { if (e.key === CLE) majNb(); });

  // 08/12 (Lucas) : le PANIER COMMUN avec popndance.com (assets/panier-commun.js). Ici une peluche s'appelle
  // « peluche-toby », là-bas « toby » : le panier commun utilise les noms de popndance (les jeux ont le même nom).
  var adaptateur = {
    site: "danygame",
    lire: function () {
      var p = lire(), c = {};
      Object.keys(p).forEach(function (k) { var n = parseInt(p[k], 10) || 0; if (n > 0) c[k.indexOf("peluche-") === 0 ? k.slice(8) : k] = n; });
      return c;
    },
    ecrire: function (c) {
      // paiement ouvert (étape 2 du panneau) : pas maintenant ; repris à la sortie (relecture de Sam)
      if (window.DGPanneau && window.DGPanneau.etape && window.DGPanneau.etape() === 2) { window.PanierCommun.plusTard(); return; }
      var cat = window.DG_CATALOGUE || {}, p = {};
      Object.keys(c || {}).forEach(function (k) {
        var ici = cat["peluche-" + k] ? "peluche-" + k : k;
        if (cat[ici] && cat[ici].stock !== false && c[k] > 0) p[ici] = Math.min(10, c[k]);
      });
      try { localStorage.setItem(CLE, JSON.stringify(p)); } catch (e) {}
      majNb();
      if (window.DGPanneau) window.DGPanneau.rendre();
      document.dispatchEvent(new CustomEvent("panier-commun"));      // la rangée de la fiche se met à jour
    }
  };
  if (window.PanierCommun) window.PanierCommun.brancher(adaptateur);
  else {
    window.PanierCommunAdaptateur = adaptateur;
    var sc = document.createElement("script"); sc.src = "/assets/panier-commun.js" + (VERSION ? "?" + VERSION : ""); sc.defer = true;
    document.head.appendChild(sc);
  }
  // le lien visible vers le site des peluches, dans le menu de toutes les pages
  var ul = document.querySelector(".menu > ul");
  if (ul && !ul.querySelector(".lien-peluches")) {
    var li = document.createElement("li");
    li.innerHTML = '<a class="lien-peluches" href="https://www.popndance.com/compagnons.html">Nos peluches compagnons →</a>';
    ul.appendChild(li);
  }

  // menu (téléphone) et sous-menu « Comment jouer à »
  var burger = document.querySelector(".burger"), menu = document.querySelector(".menu");
  if (burger && menu) burger.addEventListener("click", function () {
    var o = menu.classList.toggle("ouvert");
    burger.setAttribute("aria-expanded", String(o));
    burger.setAttribute("aria-label", o ? "Fermer le menu" : "Ouvrir le menu");
  });
  document.querySelectorAll(".deroule > button").forEach(function (b) {
    b.addEventListener("click", function () { var o = b.parentNode.classList.toggle("ouvert"); b.setAttribute("aria-expanded", String(o)); });
  });
  addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (menu && menu.classList.contains("ouvert")) { menu.classList.remove("ouvert"); burger.setAttribute("aria-expanded", "false"); burger.focus(); }
    document.querySelectorAll(".deroule.ouvert").forEach(function (d) { d.classList.remove("ouvert"); });
  });

  // ajout au panier (fiche produit)
  document.querySelectorAll("form.achat-f").forEach(function (f) {
    // 22/12 : « 1 jeu / Lot de 2 / Lot de 4 » (à la place de la quantité) et, pour un lot, les autres jeux cochés.
    // Le prix des lots se fait tout seul dans le panier (assets/lots-jeux.js) : ici on ne fait qu'ajouter les jeux.
    // 22/12 (QG 1779) : le lot de départ est celui que la page montre choisi (Lot de 2)
    var dep = f.querySelector(".lots [aria-pressed=true]"), lot = dep ? parseInt(dep.dataset.lot, 10) || 1 : 1;
    var choix = f.querySelector(".choix3");
    // 22/12 (QG 1781) : le Lot de 3 = un lot de 4 avec un exemplaire de moins du jeu de la fiche. Le bloc commun des lots
    // (DGLotsJeux.panierDuLot, le même sur popndance) ne change pas ; le panier calcule ensuite 64,90 $ tout seul.
    // site.js est chargé AVANT lots-jeux.js : DGLotsJeux se lit au moment de l'appel, jamais au chargement
    function lotDe(id, n, ch) {
      var L = window.DGLotsJeux;
      if (n !== 3) return L.panierDuLot(id, n, ch);
      var p = L.panierDuLot(id, 4, (ch || []).slice(0, 2));
      if (!--p[id]) delete p[id];
      return p;
    }
    function cases() { return choix ? [].slice.call(choix.querySelectorAll("input[type=checkbox]")) : []; }
    var resume = f.querySelector(".lots-resume");
    function choisis() { return cases().filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); }
    // 22/12 (Superviseur 1704) : le contenu du lot en clair, doubles compris : « Ton lot de 4 : 2 × RUNNER 100, Dragons Deal »
    function montrerResume() {
      if (!resume) return;
      var L = window.DGLotsJeux, cat = window.DG_CATALOGUE || {};
      if (!L || lot === 1) { resume.hidden = true; return; }
      var p = lotDe(f.dataset.produit, lot, choisis());
      resume.textContent = "Ton lot de " + lot + " : " + Object.keys(p).map(function (k) {
        return (p[k] > 1 ? p[k] + " × " : "") + ((cat[k] && cat[k].nom) || k);
      }).join(", ");
      resume.hidden = false;
    }
    function limiter() {
      var coches = choisis().length;
      cases().forEach(function (c) { if (!c.checked) c.disabled = coches >= lot - 1; });
      montrerResume();
    }
    cases().forEach(function (c) { c.addEventListener("change", limiter); });
    // le Lot de 2 de départ : cases limitées, résumé montré, quand lots-jeux.js est là (chargé après ce fichier)
    if (window.DGLotsJeux) limiter(); else addEventListener("DOMContentLoaded", limiter);
    f.querySelectorAll(".lots [data-lot]").forEach(function (b) {
      b.addEventListener("click", function () {
        lot = parseInt(b.dataset.lot, 10) || 1;
        f.querySelectorAll(".lots [data-lot]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        if (choix) choix.hidden = lot === 1;
        // 22/12 (Superviseur, QG 1709) : le grand prix de la fiche suit le choix (24,95 / 39,95 / 74,95 $)
        var grand = document.querySelector("[data-px-grand]"), L = window.DGLotsJeux;
        if (grand && L) grand.textContent = (L.total(lot) / 100).toFixed(2).replace(".", ",") + " $";
        var garde = 0;
        cases().forEach(function (c) { if (c.checked && ++garde > lot - 1) c.checked = false; });
        limiter();
      });
    });
    // 22/12 (Superviseur, QG 1729 : campagne des jeux) : « Acheter maintenant » = le même ajout, puis le panneau s'ouvre
    // directement à l'étape Paiement (Apple Pay en haut) : 1 toucher au lieu de 3. Rien n'est coché d'avance.
    var vite = f.querySelector("[data-acheter]");
    if (vite) vite.addEventListener("click", function () {
      ajouterLot();
      if (window.DGPanneau && window.DGPanneau.payer) { window.DGPanneau.ouvrir(1); window.DGPanneau.payer(); }
      else location.href = "/panier/";
    });
    function ajouterLot() {
      var p = lire(), id = f.dataset.produit, L = window.DGLotsJeux;
      var ajouts = L ? lotDe(id, lot, choisis()) : {};
      if (!L) ajouts[id] = 1;
      var ajout = 0;
      Object.keys(ajouts).forEach(function (k) { p[k] = Math.min(10, (parseInt(p[k], 10) || 0) + ajouts[k]); ajout += ajouts[k]; });
      garder(p);
      if (window.dgSuivi) window.dgSuivi("panier", { id: id, nb: ajout });
      return ajout;
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var ajout = ajouterLot();
      var msg = f.nextElementSibling;
      if (msg && msg.classList.contains("ajoute")) { msg.hidden = false; msg.firstChild.textContent = (ajout > 1 ? ajout + " jeux ajoutés au panier" : "Ajouté au panier") + " · "; }
      // 08/12 (l'utilisateur) : le panier ne s'ouvre PLUS tout seul (le client clique sur l'icône du panier). Signe
      // discret : « Ajouté ✓ » sur le bouton et le compteur qui bondit. Le bloc des recommandations apparaît (06/12),
      // sans faire défiler la page.
      ajoute(f.querySelector("[type=submit]")); bondir();
      montrerPeluches(true);
    });
  });

  // 22/12 (l'utilisateur, QG 1759 ; place d'Edith) : l'extrait LCN de l'accueil. Rien n'est téléchargé avant que la vidéo
  // approche de l'écran (l'accueil reste rapide) ; ensuite elle joue MUETTE en boucle tant qu'elle est visible. Un toucher
  // sur la vidéo la met en pause ou la relance ; le bouton active ou coupe le son. Mouvement réduit : rien ne part seul.
  document.querySelectorAll("[data-lcn]").forEach(function (fig) {
    var v = fig.querySelector("video"), b = fig.querySelector("[data-lcn-son]"), arret = false;
    if (!v) return;
    var calme = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    function charger() { if (!v.getAttribute("src") && v.dataset.src) { v.src = v.dataset.src; v.load(); } }
    function jouer() { charger(); var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) { charger(); if (!calme && !arret) jouer(); }
          else if (!v.paused) v.pause();
        });
      }, { rootMargin: "200px 0px" }).observe(fig);
    } else charger();
    v.addEventListener("click", function () { if (v.paused) { arret = false; jouer(); } else { arret = true; v.pause(); } });
    if (b) b.addEventListener("click", function () {
      v.muted = !v.muted;
      b.setAttribute("aria-pressed", String(!v.muted));
      b.innerHTML = v.muted ? '<span aria-hidden="true">🔇</span> Activer le son' : '<span aria-hidden="true">🔊</span> Couper le son';
      if (!v.muted) { arret = false; jouer(); }
      if (window.dgSuivi) window.dgSuivi("video", { id: "lcn", son: !v.muted });
    });
  });

  // 22/12 (QG 1710) : la rangée des 5 peluches sous « Ajouter au panier » : « + » ajoute en un toucher, « ✓ » si déjà au panier
  function marquerPel5() {
    var p = lire();
    document.querySelectorAll(".pel5-c").forEach(function (li) {
      var b = li.querySelector(".pel5-plus"); if (!b || li.closest(".pn")) return;
      var pris = (parseInt(p[b.dataset.recoAjout], 10) || 0) > 0;
      li.classList.toggle("pris", pris); b.textContent = pris ? "✓" : "+";
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".pel5-plus");
    if (!b || b.closest(".pn")) return;
    var p = lire(), k = b.dataset.recoAjout;
    p[k] = Math.min(10, (parseInt(p[k], 10) || 0) + 1);
    garder(p); bondir(); marquerPel5();
    if (window.dgSuivi) window.dgSuivi("panier", { id: k, nb: 1 });
  });
  marquerPel5();
  addEventListener("storage", function (e) { if (e.key === CLE) marquerPel5(); });
  document.addEventListener("panier-commun", marquerPel5);

  // 06/12 : les peluches Pop’nDance sur la fiche d'un jeu (photo seule ↔ photo avec un enfant, ajout sans quitter la page)
  // 07/12 (l'utilisateur : « trop vite ») : chaque photo reste ~3,5 s, fondu de 0,8 s (assets/site.css, .fp-ph .b).
  // 08/12 : la durée et le décalage sont réglés dans assets/reco.js (DGReco.animer), pareils pour la fiche et le panier.
  var fp = document.querySelector(".fp"), fpVu = false;
  // 08/12 (relecture de Sam) : un article arrivé par le panier commun n'est plus proposé dans la rangée de la fiche
  document.addEventListener("panier-commun", function () { if (fp && fpVu) lancerPeluches(); });
  function montrerPeluches(sansDefiler) {
    if (!fp || fpVu) return;
    fpVu = true;
    var calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
    fp.hidden = false;
    if (!calme) fp.classList.add("apparait");
    if (!sansDefiler) setTimeout(function () {                  // le titre du bloc juste sous l'en-tête (qui reste en haut)
      var tete = document.querySelector(".tete"), h = tete ? tete.getBoundingClientRect().height : 70;
      scrollTo({ top: Math.max(0, fp.getBoundingClientRect().top + scrollY - h - 12), behavior: calme ? "auto" : "smooth" });
    }, 60);
    lancerPeluches();
  }
  function lancerPeluches() {
    // 07/12 : la rangée est construite ici (assets/reco.js) : MÉLANGE ALTERNÉ peluche / jeu, sans ce qui est déjà dans
    // le panier ni le jeu de cette fiche, en commençant par une peluche ; 08/12 : les jeux dans un ordre tiré au hasard.
    var g = fp.querySelector(".fp-g"), form = document.querySelector("form.achat-f");
    if (g && window.DGReco && window.DG_CATALOGUE) {
      g.innerHTML = window.DGReco.ordre(window.DG_CATALOGUE, lire(), form && form.dataset.produit)
        .map(function (k) { return window.DGReco.carte(k, window.DG_CATALOGUE, null); }).join("");
    }
    var cartesP = [].slice.call(fp.querySelectorAll(".fp-c"));
    var argentP = function (c) { return (c / 100).toFixed(2).replace(".", ",") + " $"; };
    function prixP(d) {                                         // le prix des peluches vient du serveur (sinon : le catalogue)
      var cat = (window.DG_CATALOGUE || {})["peluche-toby"], px = (d && d.prix) || (cat && cat.prix);
      var h = px ? "<b>" + argentP(px) + "</b>" : "";
      fp.querySelectorAll(".fp-c.pel [data-px]").forEach(function (e) { e.innerHTML = h; });
    }
    fetch("/api/paiement").then(function (r) { return r.json(); }).then(function (d) { prixP(d.peluche); }).catch(function () { prixP(null); });
    function deja(carte) {
      var n = parseInt(lire()[carte.dataset.pel], 10) || 0;
      carte.querySelector(".deja").textContent = n ? "✓ " + n + " dans le panier" : "";
    }
    // le panier a pu changer ailleurs (autre onglet, retour arrière depuis le panier) : on remet les « ✓ » à jour
    function tousDeja() { cartesP.forEach(deja); majNb(); }
    addEventListener("storage", function (e) { if (e.key === CLE) tousDeja(); });
    addEventListener("pageshow", tousDeja);
    cartesP.forEach(function (carte, i) {
      deja(carte);
      carte.querySelector("[data-reco-ajout]").addEventListener("click", function () {
        var p = lire(), id = carte.dataset.pel;
        p[id] = Math.min(10, (parseInt(p[id], 10) || 0) + 1);
        garder(p); deja(carte); ajoute(this); bondir();
        if (window.dgSuivi) window.dgSuivi("panier", { id: id, nb: 1 });
      });
    });
    // les peluches : photo 1 ↔ photo 2, la même horloge que la rangée du panier (assets/reco.js)
    if (window.DGReco && window.DGReco.animer) window.DGReco.animer();
  }

  // 07/12 (l'utilisateur) : au toucher d'une carte de peluche (téléphone), la photo avec l'enfant tout de suite, comme
  // au survol de la souris (assets/site.css). Sur la PHOTO d'une peluche, le 1er toucher montre la 2e image et le 2e
  // ouvre la fiche ; un toucher sur le nom ouvre la fiche tout de suite. Délégué : panneau (redessiné) et fiche.
  var toucheTimer = null, dernierTouch = false;
  document.addEventListener("pointerdown", function (e) { dernierTouch = e.pointerType === "touch"; }, true);
  function voir2(c) {
    document.querySelectorAll(".fp-c.voir2").forEach(function (x) { if (x !== c) x.classList.remove("voir2"); });
    c.classList.add("voir2"); clearTimeout(toucheTimer);
    toucheTimer = setTimeout(function () { c.classList.remove("voir2"); }, 3500);
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-fiche]"); if (!a) return;
    var c = a.closest(".fp-c");
    if (dernierTouch && c && c.classList.contains("pel") && a.classList.contains("fp-ph") && !c.classList.contains("voir2")) {
      e.preventDefault(); voir2(c); return;                      // 1er toucher sur la photo : la 2e image
    }
    // vers la fiche d'un jeu (même onglet) : on ferme le panneau proprement ; le panier reste gardé dans le navigateur
    if (a.target !== "_blank" && window.DGPanneau) window.DGPanneau.fermer();
  });

  // 06/12 : flèches ‹ › des rangées horizontales (ordinateur) : une carte à la fois. Délégué : marche aussi dans le
  // panier, qui redessine son contenu.
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-rang]"); if (!b) return;
    var bloc = b.closest(".fp, .p-pel"), r = bloc && bloc.querySelector(".rang-h"); if (!r || !r.firstElementChild) return;
    var pas = r.firstElementChild.getBoundingClientRect().width + 10;
    r.scrollBy({ left: (+b.dataset.rang) * pas, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  // /panier/ : le bouton de secours ouvre le panneau
  document.querySelectorAll("[data-ouvrir-panier]").forEach(function (b) {
    b.addEventListener("click", function () { if (window.DGPanneau) window.DGPanneau.ouvrir(1); });
  });

  // galerie de la fiche produit
  document.querySelectorAll("[data-galerie]").forEach(function (g) {
    var grandes = g.querySelectorAll(".g"), vigs = g.querySelectorAll(".vig");
    vigs.forEach(function (v) {
      v.addEventListener("click", function () {
        var i = +v.dataset.i;
        grandes.forEach(function (x, j) { x.classList.toggle("on", j === i); });
        vigs.forEach(function (x, j) { x.classList.toggle("on", j === i); });
      });
    });
  });

  // vidéos YouTube : rien n'est chargé chez YouTube avant le clic (vitesse et vie privée)
  document.querySelectorAll(".yt[data-yt]").forEach(function (b) {
    b.addEventListener("click", function () {
      var id = b.dataset.yt;
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1";
      f.title = b.getAttribute("aria-label") || "Vidéo";
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.allowFullscreen = true;
      var boite = document.createElement("div");
      boite.className = "yt";
      boite.appendChild(f);
      b.replaceWith(boite);
    }, { once: true });
  });

  // « comment jouer » : sélecteur FR | EN | ES. Avant le clic, on change seulement l'aperçu ; si la vidéo joue déjà,
  // on charge la nouvelle langue à la place.
  document.querySelectorAll("[data-cj]").forEach(function (z) {
    var nomJeu = (z.querySelector("h2") || {}).textContent || "Vidéo";
    var NOMS = { fr: "français", en: "anglais", es: "espagnol" };
    z.querySelectorAll("[data-lang]").forEach(function (o) {
      o.addEventListener("click", function () {
        var id = o.dataset.ytId; if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
        z.querySelectorAll("[data-lang]").forEach(function (x) { x.setAttribute("aria-selected", String(x === o)); });
        var b = z.querySelector(".yt[data-yt]"), f = z.querySelector(".yt iframe");
        if (b) {
          b.dataset.yt = id;
          b.setAttribute("aria-label", "Lire la vidéo : " + nomJeu + " (" + NOMS[o.dataset.lang] + ")");
          var im = b.querySelector("img"); if (im) im.src = "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
        } else if (f) {
          f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1";
        }
      });
    });
  });

  // vidéo de présentation d'une fiche : rien ne se charge avant le clic ; 1080 sur grand écran, sinon 720
  document.querySelectorAll(".vj[data-v720]").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = document.createElement("video");
      v.src = (innerWidth * (devicePixelRatio || 1) > 1100) ? b.dataset.vgrand : b.dataset.v720;
      v.controls = true; v.playsInline = true; v.autoplay = true; v.preload = "auto";
      var img = b.querySelector("img"); if (img) v.poster = img.src;
      b.replaceWith(v);
      v.play && v.play().catch(function () {});
    }, { once: true });
  });

  // vidéo héros : taille selon l'écran, jamais si l'utilisateur préfère moins d'animations ou économise les données
  var v = document.querySelector(".heros-v");
  if (v) {
    var cx = navigator.connection || {};
    var calme = matchMedia("(prefers-reduced-motion: reduce)").matches || cx.saveData || /(^|-)(2g|3g)$/.test(cx.effectiveType || "");
    // 07/12 (vitesse) : la vidéo (1,4 Mo) attend que la page soit chargée et au repos ; l'affiche est déjà là.
    var lancer = function () {
      v.src = (innerWidth * (devicePixelRatio || 1) > 1100 && innerWidth > 700) ? v.dataset.src1280 : v.dataset.src720;
      v.play && v.play().catch(function () {});
    };
    var auRepos = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 300); })(lancer, { timeout: 2500 }); };
    if (!calme) {
      if (document.readyState === "complete") auRepos(); else addEventListener("load", auRepos, { once: true });
    }
  }
})();
