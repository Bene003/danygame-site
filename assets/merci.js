/* Page de remerciement : vide le panier seulement si Stripe confirme que la session est payée. */
(function () {
  "use strict";
  var id = new URLSearchParams(location.search).get("session_id");
  if (!id || !/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return;
  fetch("/api/paiement?session_id=" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
    if (d.statut === "complete" && window.DGPanier) window.DGPanier.garder({});
    var p = document.querySelector("[data-merci]");
    if (d.statut === "complete" && d.numero && p) p.textContent = "Votre paiement est confirmé (commande " + d.numero + "). Vous recevrez votre reçu par courriel dans quelques minutes.";
  }).catch(function () {});
})();
