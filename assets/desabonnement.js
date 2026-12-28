/* 28/12 : la page /desabonnement/?jeton=… : le bouton envoie le désabonnement (POST, api/contact.js action=stop). */
(function () {
  "use strict";
  var j = new URLSearchParams(location.search).get("jeton") || "", b = document.querySelector("[data-stop-ok]"), etat = document.querySelector("[data-stop-etat]");
  if (!b) return;
  if (!/^[\w-]{20,600}$/.test(j)) { b.hidden = true; etat.textContent = "Ce lien est incomplet. Écrivez-nous STOP en répondant à notre courriel."; return; }
  b.addEventListener("click", function () {
    b.disabled = true; etat.textContent = "";
    fetch("/api/contact?action=stop&jeton=" + encodeURIComponent(j), { method: "POST" }).then(function (r) {
      if (r.ok) { b.hidden = true; etat.textContent = "✓ C’est fait : vous êtes désabonné."; return; }
      etat.textContent = r.status === 400 ? "Ce lien ne marche pas. Écrivez-nous STOP en répondant à notre courriel." : "Oups, ça n’a pas marché. Réessayez dans un moment.";
      b.disabled = false;
    }).catch(function () { etat.textContent = "Oups, ça n’a pas marché. Réessayez dans un moment."; b.disabled = false; });
  });
})();
