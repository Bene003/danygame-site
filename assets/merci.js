/* Page de remerciement : vide le panier seulement si Stripe confirme que la session est payée. */
(function () {
  "use strict";
  var id = new URLSearchParams(location.search).get("session_id");
  if (!id || !/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return;
  fetch("/api/paiement?session_id=" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
    if (d.statut === "complete" && window.DGPanier) window.DGPanier.garder({});
    var deja = null; try { deja = localStorage.getItem("dg-achat-" + id.slice(-12)); } catch (e) {}
    if (d.statut === "complete" && !deja && window.dgSuivi) {          // une seule fois par commande, même si on recharge
      window.dgSuivi("achat", { nb: d.nb || 0, montant: d.valeur || 0, cmd: id.slice(-12) });
      try { localStorage.setItem("dg-achat-" + id.slice(-12), "1"); } catch (e) {}
    }
    var p = document.querySelector("[data-merci]");
    if (d.statut === "complete" && d.numero && p) p.textContent = "Votre paiement est confirmé (commande " + d.numero + "). Vous recevrez votre reçu par courriel dans quelques minutes.";
  }).catch(function () {});
})();
