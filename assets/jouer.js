/* 22/12 (l'utilisateur, QG 1725 ; Edith) : page d'arrivée des pubs (/jouer/<jeu>/). Une barre d'achat collée en bas
   apparaît quand le bouton « Ajouter au panier » du haut sort de l'écran ; elle montre le même prix (lot compris).
   Après l'ajout, son bouton devient « Voir le panier et payer → » (le panier s'ouvre seulement si le client touche :
   règle du 08/12, le panier ne s'ouvre jamais tout seul). */
(function () {
  "use strict";
  var bas = document.querySelector(".lp-bas"), form = document.getElementById("lp-achat");
  if (!bas || !form) return;
  var haut = form.querySelector("[type=submit]"), grand = document.querySelector("[data-px-grand]"),
      px = bas.querySelector("[data-px-bas]"), bouton = bas.querySelector(".btn");
  function prix() { if (grand && px) px.textContent = grand.textContent; }
  prix();                                   // dès le chargement : le prix du choix coché d'avance
  if (grand && window.MutationObserver) new MutationObserver(prix).observe(grand, { childList: true, characterData: true, subtree: true });
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (e) {
      var cache = !e[0].isIntersecting;   // MAQUETTE 28/12 (point 4) : aussi quand le bouton est PLUS BAS (fiche /produit/)
      bas.hidden = !cache; document.body.classList.toggle("lp-bas-on", cache);
    }).observe(haut);
  }
  var fait = false;
  form.addEventListener("submit", function () {
    if (fait) return; fait = true;
    setTimeout(function () {
      bouton.textContent = "Voir le panier et payer →";
      bouton.removeAttribute("form"); bouton.type = "button";
      bouton.addEventListener("click", function () { if (window.DGPanneau) window.DGPanneau.ouvrir(1); else location.href = "/panier/"; });
    }, 0);
  });
})();
