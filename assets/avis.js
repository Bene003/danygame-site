/* « Votre avis » (page /avis/) : la note et le jeu arrivent du courriel (?jeu=…&note=1 à 5). Envoi vers /api/avis : l'avis
   attend l'approbation de l'équipe dans Magivie avant d'être publié. */
(function () {
  "use strict";
  var f = document.querySelector("[data-avis]"); if (!f) return;
  var etat = f.querySelector(".etat"), b = f.querySelector("button[type=submit]"), bs = [].slice.call(f.querySelectorAll("[data-note]")), note = 0;
  function choisir(n) {
    note = n;
    bs.forEach(function (x, i) { x.classList.toggle("on", i < n); x.setAttribute("aria-pressed", i === n - 1 ? "true" : "false"); });
  }
  bs.forEach(function (x, i) { x.addEventListener("click", function () { choisir(i + 1); }); });
  var q = location.search, jeu = (/[?&]jeu=([a-z0-9-]+)/.exec(q) || [])[1], n = parseInt((/[?&]note=([1-5])(?:&|$)/.exec(q) || [])[1], 10);
  if (jeu && [].some.call(f.jeu.options, function (o) { return o.value === jeu; })) f.jeu.value = jeu;
  if (n) choisir(n);
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!note) { etat.textContent = "Choisissez une note de 1 à 5 étoiles."; return; }
    if (f.texte.value.trim().length < 4) { etat.textContent = "Écrivez quelques mots."; f.texte.focus(); return; }
    b.disabled = true; etat.textContent = "Envoi…";
    fetch("/api/avis", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid: f.jeu.value, note: note, texte: f.texte.value, prenom: f.prenom.value, langue: "fr", site: f.site.value }) })
      .then(function (r) {
        if (!r.ok) throw r.status;
        f.texte.value = ""; choisir(0);
        etat.textContent = "Merci ! Notre équipe va lire votre avis avant de le publier.";
      })
      .catch(function (s) { etat.textContent = s === 429 ? "Vous avez déjà envoyé plusieurs avis. Réessayez plus tard." : "L’envoi n’a pas marché. Réessayez dans un instant."; })
      .then(function () { b.disabled = false; });
  });
})();
