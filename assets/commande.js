/* Page /suivi/ : « Suivre ma commande ». Lien direct (?s=cs_…) depuis le reçu, sinon numéro DG- + courriel. */
(function () {
  "use strict";
  var z = document.querySelector("[data-suivi]"); if (!z) return;
  var f = z.querySelector("form"), etat = z.querySelector(".etat"), res = z.querySelector(".s-res");
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var TEXTES = {
    preparation: "Nous préparons votre colis. Il part dans les 24 à 48 heures ouvrables (du lundi au vendredi).",
    prete: "L’étiquette est prête. Le suivi s’active dès que Postes Canada scanne le colis.",
    poste: "Postes Canada a votre colis. Il part bientôt vers chez vous.",
    route: "Votre colis est en route avec Postes Canada.",
    livre: "Votre colis est livré. Bonne partie!",
    probleme: "Il y a un souci avec la livraison. Écrivez-nous avec votre numéro de commande : nous nous en occupons."
  };
  var RANG = { preparation: 0, prete: 0, poste: 1, route: 1, livre: 2, probleme: 1 };
  function jour(t) { try { return new Date(t * 1000).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return ""; } }
  function montrer(d) {
    var e = TEXTES[d.etape] ? d.etape : "preparation", r = RANG[e];
    var barre = ["Préparation", "En route", "Livré"].map(function (n, i) { return '<li class="' + (i < r ? "ok" : i === r ? "ici" : "") + '">' + n + "</li>"; }).join("");
    var art = (d.articles || []).map(function (a) { return esc(a.qte + " × " + a.nom); }).join(", ");
    var scans = (d.evenements || []).map(function (v) { return "<li><b>" + esc(v.titre) + "</b>" + (v.lieu ? " · " + esc(v.lieu) : "") + (v.date ? "<small>" + esc(jour(v.date)) + "</small>" : "") + "</li>"; }).join("");
    res.innerHTML = '<div class="tete-c"><span>Commande <b>' + esc(d.commande) + "</b></span><span>du " + esc(jour(d.date)) + "</span></div>" +
      (art ? "<p>" + art + "</p>" : "") + '<ol class="s-barre">' + barre + "</ol><p>" + esc(TEXTES[e]) + "</p>" +
      (d.numero ? '<p>Numéro de suivi : <b>' + esc(d.numero) + "</b>" + (d.lien ? ' · <a href="' + esc(d.lien) + '" target="_blank" rel="noopener">Voir chez Postes Canada</a>' : "") + "</p>" : "") +
      (scans ? '<ul class="s-scans">' + scans + "</ul>" : "");
    res.hidden = false; etat.textContent = ""; f.hidden = true;
  }
  function erreur(code) {
    etat.textContent = code === 404 ? "Nous ne trouvons pas cette commande. Vérifiez le numéro (dans votre reçu) et le courriel utilisé pour l’achat."
      : code === 400 ? "Vérifiez le numéro de commande (DG- suivi de 8 caractères) et le courriel."
      : "Le suivi ne répond pas pour le moment. Réessayez dans un instant.";
  }
  function demander(url, opt) {
    etat.textContent = "Nous cherchons votre commande…";
    return fetch(url, opt).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw r.status; montrer(d); }); })
      .catch(function (c) { erreur(typeof c === "number" ? c : 0); });
  }
  var s = new URLSearchParams(location.search).get("s");
  if (s && /^cs_(live|test)_[A-Za-z0-9]+$/.test(s)) demander("/api/suivi?s=" + encodeURIComponent(s));
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    demander("/api/suivi", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commande: f.commande.value.trim(), courriel: f.courriel.value.trim() }) });
  });
})();
