/* Formulaire de contact → /api/contact (envoi par Brevo à la boîte de la boutique). */
(function () {
  "use strict";
  var f = document.querySelector("[data-contact]"); if (!f) return;
  var etat = f.querySelector(".etat"), b = f.querySelector("button[type=submit]");
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    var d = { nom: f.nom.value.trim(), courriel: f.courriel.value.trim(), message: f.message.value.trim(), site: f.site.value };
    b.disabled = true; etat.textContent = "Envoi…";
    fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) })
      .then(function (r) { if (!r.ok) throw r.status; f.reset(); etat.textContent = "Merci! Votre message est envoyé. Nous vous répondrons bientôt."; })
      .catch(function () { etat.textContent = "Le message n’a pas pu partir. Écrivez-nous directement par courriel."; })
      .then(function () { b.disabled = false; });
  });
})();
