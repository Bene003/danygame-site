/* Le PANIER COMMUN de popndance.com et danygamecollection.com (08/12/2026, Lucas ; plan approuvé, QG 390-391).
   Si on ajoute Toby sur popndance puis qu'on va sur danygame, le panier contient Toby (et inversement).
   - Chaque site garde SON panier dans le navigateur (rien ne change pour le paiement) ; ce script le synchronise avec un
     panier commun (Magivie → Supabase), identifié par un jeton aléatoire. Aucune donnée personnelle, aucun témoin.
   - Les liens vers l'autre site emportent le jeton (#ppd=…), que le site d'arrivée retire aussitôt de l'adresse.
   - Fusion : pour chaque article, la quantité la plus récente gagne ; 10 au plus.
   - Si Magivie ne répond pas (1,5 s), chaque site garde son panier local, sans rien afficher.
   - Passage fluide : connexion ouverte d'avance vers l'autre site, et son accueil préchargé au survol du lien.
   Le même fichier sert les deux sites (le site est dit par son adaptateur : window.PanierCommunAdaptateur). */
(function (racine) {
  "use strict";
  var API = "https://novabellaadmin.com/api/panier-commun";
  var SITES = { popndance: "https://www.popndance.com", danygame: "https://www.danygamecollection.com" };
  var HOTES = { popndance: /(^|\.)popndance\.com$|(^|\.)novabellax7\.com$/, danygame: /(^|\.)danygamecollection\.com$/ };
  // essais sur la machine (localhost seulement) : une autre adresse d'API et d'autres sites
  var essai = racine.location && /^(localhost|127\.0\.0\.1)$/.test(racine.location.hostname) && racine.PanierCommunEssai;
  var VRAIS = SITES;
  if (essai) { API = essai.api || API; SITES = essai.sites || SITES; }
  var CLE_J = "ppd_jeton_panier", CLE_T = "ppd_panier_t", CLE_VU = "ppd_panier_vu";
  var RE_JETON = /^[A-Za-z0-9_-]{22,64}$/, DELAI = 1500, ATTENTE = 300;   // 09/12 : les ajouts rapides (sélecteur de quantité) partent en UN envoi

  // ---------------------------------------------------------------- fonctions pures (testées : tests/js)
  function nouveauJeton(aleatoire) {
    var b = aleatoire || new Uint8Array(18), s = "";
    if (!aleatoire) racine.crypto.getRandomValues(b);
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");       // 24 caractères, 144 bits
  }
  function jetonValide(j) { return typeof j === "string" && RE_JETON.test(j); }
  /** Le jeton porté par une adresse (#ppd=… ou ?p=…), et l'adresse sans lui. */
  function jetonDeAdresse(href) {
    var u = new URL(href), j = null;
    var h = u.hash.replace(/^#/, "").split("&"), reste = [];
    h.forEach(function (x) { if (x.indexOf("ppd=") === 0) j = decodeURIComponent(x.slice(4)); else if (x) reste.push(x); });
    if (!j && u.searchParams.get("p")) j = u.searchParams.get("p");
    u.searchParams.delete("p");
    u.hash = reste.length ? "#" + reste.join("&") : "";
    return { jeton: jetonValide(j) ? j : null, propre: u.pathname + u.search + u.hash };
  }
  /** Un lien vers l'autre site, avec le jeton dans le fragment (le fragment ne gêne pas le préchargement). */
  function lienAvecJeton(href, jeton) {
    var u = new URL(href);
    var h = u.hash.replace(/^#/, "").split("&").filter(function (x) { return x && x.indexOf("ppd=") !== 0; });
    if (jetonValide(jeton)) h.push("ppd=" + jeton);
    u.hash = h.length ? "#" + h.join("&") : "";
    return u.href;
  }
  /** L'état local → ce qu'on envoie : {cle: {n, t}}. Un article qui a changé depuis la dernière synchronisation
      (ajouté, changé, retiré) prend le moment présent ; les autres gardent leur moment. */
  function versServeur(actuel, vu, t, maintenant) {
    var cles = {}, sortie = {}, nt = {};
    [actuel, vu, t].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { cles[k] = 1; }); });
    Object.keys(cles).forEach(function (k) {
      var n = Math.max(0, Math.min(10, parseInt((actuel || {})[k], 10) || 0));
      var avant = Math.max(0, parseInt((vu || {})[k], 10) || 0);
      var moment = (t || {})[k];
      if (n === 0 && avant === 0) return;    // inconnu ici (ex. un jeu que ce site ne vend pas) : on n'y touche pas
      if (n !== avant || (moment == null && n > 0)) moment = maintenant;
      if (moment == null) return;
      nt[k] = moment;
      sortie[k] = { n: n, t: moment };
    });
    return { articles: sortie, t: nt };
  }
  /** La réponse du serveur → {panier: {cle: n>0}, t: {cle: moment}}. */
  function depuisServeur(articles) {
    var panier = {}, t = {};
    Object.keys(articles || {}).forEach(function (k) {
      var v = articles[k] || {}, n = Math.max(0, Math.min(10, parseInt(v.n, 10) || 0));
      if (v.t != null) t[k] = v.t;
      if (n > 0) panier[k] = n;
    });
    return { panier: panier, t: t };
  }
  function pareil(a, b) {
    var ka = Object.keys(a || {}).filter(function (k) { return a[k] > 0; }).sort();
    var kb = Object.keys(b || {}).filter(function (k) { return b[k] > 0; }).sort();
    return ka.join() === kb.join() && ka.every(function (k) { return +a[k] === +b[k]; });
  }

  var P = { nouveauJeton: nouveauJeton, jetonValide: jetonValide, jetonDeAdresse: jetonDeAdresse,
            lienAvecJeton: lienAvecJeton, versServeur: versServeur, depuisServeur: depuisServeur, pareil: pareil };
  racine.PanierCommunPur = P;
  if (typeof document === "undefined" || !racine.localStorage || !racine.fetch) return;

  // ---------------------------------------------------------------- le branchement sur le panier d'un site
  var ad = null, jeton = null, minuterie = null, enCours = false, encore = false;
  function lireJson(cle) { try { var o = JSON.parse(localStorage.getItem(cle) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  function garderJson(cle, o) { try { localStorage.setItem(cle, JSON.stringify(o)); } catch (e) {} }
  function garderJeton(j) { jeton = j; try { localStorage.setItem(CLE_J, j); } catch (e) {} }
  function autre() { return ad.site === "danygame" ? "popndance" : "danygame"; }

  function synchroniser(garde) {
    if (!ad || !jeton) return;
    if (enCours) { encore = true; return; }
    enCours = true;
    var actuel = ad.lire(), env = versServeur(actuel, lireJson(CLE_VU), lireJson(CLE_T), Date.now());
    var corps = JSON.stringify({ jeton: jeton, articles: env.articles });
    var arret = racine.AbortController ? new AbortController() : null, chrono = arret && setTimeout(function () { arret.abort(); }, DELAI);
    // text/plain : pas de « preflight » CORS (un aller-retour de moins) ; keepalive : finit même si on change de page
    fetch(API, { method: "POST", body: corps, headers: { "Content-Type": "text/plain" }, keepalive: !!garde,
                 signal: arret ? arret.signal : undefined, credentials: "omit", mode: "cors" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.articles) return;
        // 09/12 (bug d'une cliente : 3 peluches voulues, 2 payées) : si le panier a changé PENDANT l'envoi (un ajout,
        // une quantité), la réponse est déjà périmée : on ne l'applique JAMAIS (elle effacerait l'ajout) ; on renvoie
        // plutôt l'état le plus récent juste après.
        if (!pareil(ad.lire(), actuel)) { encore = true; return; }
        var s = depuisServeur(d.articles);
        if (!pareil(s.panier, ad.lire())) ad.ecrire(s.panier);
        garderJson(CLE_T, s.t);
        garderJson(CLE_VU, ad.lire());                // ce que le site a vraiment gardé (un article en rupture est retiré)
      })
      .catch(function () { /* Magivie absent : le panier local reste, sans rien afficher */ })
      .then(function () {
        if (chrono) clearTimeout(chrono);
        enCours = false;
        if (encore) { encore = false; synchroniser(); }
      });
  }

  function changement() {
    if (!ad) return;
    if (!jeton) {
      if (!Object.keys(ad.lire()).length) return;      // rien à partager tant que le panier est vide
      garderJeton(nouveauJeton());
    }
    clearTimeout(minuterie);
    minuterie = setTimeout(synchroniser, ATTENTE);
  }

  // ---------------------------------------------------------------- passage fluide vers l'autre site
  function precharger() {
    if (precharger.fait) return;
    precharger.fait = true;
    var accueil = SITES[autre()] + "/";
    try {        // Speculation Rules : précharger l'accueil de l'autre site (le prerender entre domaines n'existe pas)
      if (HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules")) {
        var s = document.createElement("script"); s.type = "speculationrules";
        s.textContent = JSON.stringify({ prefetch: [{ urls: [accueil], requires: [] }] });
        document.head.appendChild(s);
      } else {
        var l = document.createElement("link"); l.rel = "prefetch"; l.href = accueil; document.head.appendChild(l);
      }
    } catch (e) {}
  }
  function versAutre(a) {
    try {
      var u = new URL(a.href, location.href);
      return HOTES[autre()].test(u.hostname) || (essai && u.host === new URL(SITES[autre()]).host);
    } catch (e) { return false; }
  }
  function brancherLiens() {
    [[SITES[autre()], ""], [API.replace(/\/api\/.*$/, ""), "anonymous"]].forEach(function (x) {
      var l = document.createElement("link"); l.rel = "preconnect"; l.href = x[0];
      if (x[1]) l.crossOrigin = x[1];
      document.head.appendChild(l);
    });
    var pres = function (ev) { var a = ev.target.closest && ev.target.closest("a[href]"); if (a && versAutre(a)) precharger(); };
    document.addEventListener("pointerover", pres, { passive: true });
    document.addEventListener("touchstart", pres, { passive: true });
    document.addEventListener("focusin", pres);
    // au clic : le jeton part avec le lien (et le panier est envoyé tout de suite, même si la page se ferme)
    document.addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest("a[href]");
      if (!a || !versAutre(a)) return;
      if (!jeton && Object.keys(ad.lire()).length) garderJeton(nouveauJeton());
      if (!jeton) return;
      clearTimeout(minuterie);
      synchroniser(true);
      var cible = new URL(a.href, location.href).href;
      if (essai) cible = cible.replace(VRAIS[autre()], SITES[autre()]);     // essai local : le site local, pas le vrai
      a.href = lienAvecJeton(cible, jeton);
    }, true);
  }

  function brancher(adaptateur) {
    if (ad || !adaptateur) return;
    ad = adaptateur;
    var arrivee = jetonDeAdresse(location.href);
    try { jeton = localStorage.getItem(CLE_J); } catch (e) {}
    if (!jetonValide(jeton)) jeton = null;
    if (arrivee.jeton) {
      garderJeton(arrivee.jeton);
      try { history.replaceState(history.state, "", arrivee.propre); } catch (e) {}
    }
    brancherLiens();
    if (jeton) {
      synchroniser();
      if (arrivee.jeton) setTimeout(synchroniser, 1500);   // le panier de l'autre site a pu arriver juste après
    }
    addEventListener("pageshow", function (e) { if (e.persisted && jeton) synchroniser(); });   // retour arrière
  }

  // Relecture de Sam : pendant le PAIEMENT (étape 2 du panneau), le panier affiché ne doit pas changer (la session
  // Stripe garde l'ancien). Le site dit « plus tard » ; à la sortie de l'étape 2, il dit « reprendre » : on relit alors
  // le panier commun (le serveur fait foi ; un paiement réussi a vidé le panier, et ce retrait est le plus récent).
  var enAttente = false;
  function plusTard() { enAttente = true; }
  function reprendre() { if (enAttente) { enAttente = false; synchroniser(); } }
  racine.PanierCommun = { brancher: brancher, changement: changement, synchroniser: synchroniser, plusTard: plusTard,
                          reprendre: reprendre };
  if (racine.PanierCommunAdaptateur) brancher(racine.PanierCommunAdaptateur);
})(typeof globalThis !== "undefined" ? globalThis : this);
