/* 28/12 (l'utilisateur, par Sam) : la case « nouveaux jeux » et l'état des formulaires courriel, sur toutes les pages.
   - DGCourriels.etat() : GET /api/contact?action=etat → { garde, nouveautes } (une seule lecture par page). Tout est
     ÉTEINT tant que Vercel n'a pas COURRIELS_PANIER / NOUVEAUTES : rien ne s'affiche. Pendant un essai, la page s'ouvre
     avec ?garde=essai ou ?nouveautes=essai (gardé pour la visite, dans sessionStorage).
   - Les formulaires [data-nj] (pied de page, page merci, panneau à l'étape merci) restent cachés si c'est éteint.
     La case n'est JAMAIS cochée d'avance : seul le client la coche. Le texte exact est la preuve (api/_listes.js). */
(function () {
  "use strict";
  var TEXTE = "Oui, prévenez-moi par courriel quand un nouveau jeu Dany Game sort.";
  var SOUS = "Pas plus d'un courriel par mois. Dany Game Collection. Vous pouvez retirer votre accord à tout moment, en un clic.";
  var Q = new URLSearchParams(location.search);
  function apercu(nom) {
    var oui = Q.get(nom) === "essai";
    try { if (oui) sessionStorage.setItem("dg-apercu-" + nom, "1"); oui = oui || sessionStorage.getItem("dg-apercu-" + nom) === "1"; } catch (e) {}
    return oui;
  }
  var apercuGarde = apercu("garde"), apercuNj = apercu("nouveautes"), lu = null;
  function etat() {
    if (!lu) lu = fetch("/api/contact?action=etat" + (apercuGarde ? "&garde=1" : "") + (apercuNj ? "&nouveautes=1" : ""), { cache: "no-store" })
      .then(function (r) { return r.json(); }).then(function (d) { return { garde: !!(d && d.garde), nouveautes: !!(d && d.nouveautes) }; })
      .catch(function () { return { garde: false, nouveautes: false }; });
    return lu;
  }
  function html(lieu) {
    return '<form class="dg-nj" data-nj="' + lieu + '" novalidate><label class="dg-nj-c"><span>Votre courriel</span>' +
      '<input type="email" name="courriel" autocomplete="email" inputmode="email" maxlength="120" required></label>' +
      '<input class="dg-piege" name="site_web" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<label class="dg-case"><input type="checkbox" name="oui"><span>' + TEXTE + "</span></label>" +
      '<small>' + SOUS + ' <a href="/politique-de-confidentialite/">Confidentialité</a></small>' +
      '<button type="submit" class="btn">Me prévenir</button><p class="dg-nj-msg" role="status"></p></form>';
  }
  // l'inscription : seulement si la case est cochée. page = la page et l'endroit (pied, merci, panier…), pour la preuve.
  function inscrire(courriel, lieu) {
    return fetch("/api/contact?action=nouveautes", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courriel: courriel, accord: true, texte: "dg-nj-28dec", page: location.pathname + "#" + lieu }) })
      .then(function (r) { return r.json().then(function (d) { return r.ok && d && d.ok === true; }); }).catch(function () { return false; });
  }
  document.addEventListener("submit", function (e) {
    var f = e.target; if (!f.classList || !f.classList.contains("dg-nj")) return;
    e.preventDefault();
    var c = f.querySelector("[name=courriel]").value.trim(), oui = f.querySelector("[name=oui]").checked, msg = f.querySelector(".dg-nj-msg"), b = f.querySelector("button");
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(c)) { msg.textContent = "Vérifiez votre courriel."; return; }
    if (!oui) { msg.textContent = "Cochez la case pour qu’on puisse vous écrire."; return; }
    if (f.querySelector(".dg-piege").value) { msg.textContent = "C’est noté!"; return; }
    b.disabled = true; msg.textContent = "";
    inscrire(c, f.dataset.nj).then(function (ok) {
      if (ok) { f.innerHTML = '<p class="dg-nj-fait" role="status">✓ C’est noté! Nous vous écrirons quand un nouveau jeu sortira.</p>'; return; }
      msg.textContent = "Oups, ça n’a pas marché. Réessayez dans un moment."; b.disabled = false;
    });
  });
  etat().then(function (d) { if (d.nouveautes) document.querySelectorAll("form.dg-nj[hidden]").forEach(function (f) { f.hidden = false; }); });
  window.DGCourriels = { etat: etat, html: html, inscrire: inscrire, TEXTE: TEXTE, SOUS: SOUS };
})();
