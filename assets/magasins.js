/* Où trouver nos jeux : la liste vient de la même Google Sheet qu'avant (servie par /api/magasins, en cache 1 h).
   Recherche (nom, ville, adresse, jeux, description) et « les plus proches de moi » (position demandée au clic seulement,
   jamais envoyée : le calcul se fait dans le navigateur). Itinéraire : lien Google Maps, sans clé ni carte chargée d'avance. */
(function () {
  "use strict";
  var z = document.querySelector("[data-magasins]"); if (!z) return;
  var champ = z.querySelector("input"), etat = z.querySelector(".etat"), ol = z.querySelector(".liste"), tous = [], ici = null;
  var esc = function (s) { return String(s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var sans = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
  function km(a, b) {
    var r = Math.PI / 180, dl = (b.lat - a.lat) * r, dg = (b.lng - a.lng) * r;
    var h = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dg / 2) * Math.sin(dg / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  function rendre() {
    var q = sans(champ.value).trim(), l = tous.filter(function (m) { return !q || m._q.indexOf(q) >= 0; });
    if (ici) l = l.map(function (m) { m._d = km(ici, m); return m; }).sort(function (a, b) { return a._d - b._d; }).slice(0, q ? 200 : 20);
    etat.textContent = (ici ? "Les plus proches de vous" : l.length + " point" + (l.length > 1 ? "s" : "") + " de vente") + (q ? " pour « " + champ.value.trim() + " »" : "") + ".";
    ol.innerHTML = l.map(function (m) {
      var it = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(m.lat + "," + m.lng);
      return "<li>" + (ici ? '<span class="dist">' + m._d.toFixed(m._d < 10 ? 1 : 0).replace(".", ",") + " km</span>" : "") +
        "<b>" + esc(m.nom) + "</b><small>" + esc(m.adresse) + (m.ville ? ", " + esc(m.ville) : "") + "</small>" +
        (m.description ? "<small>" + esc(m.description) + "</small>" : "") +
        (m.jeux && m.jeux.length ? '<span class="jeux-l">' + esc(m.jeux.join(" · ")) + "</span><br>" : "") +
        '<a href="' + esc(it) + '" target="_blank" rel="noopener">Itinéraire →</a></li>';
    }).join("");
  }
  champ.addEventListener("input", rendre);
  z.querySelector("[data-proches]").addEventListener("click", function () {
    if (!navigator.geolocation) { etat.textContent = "Votre appareil ne donne pas sa position. Cherchez par ville."; return; }
    etat.textContent = "Recherche de votre position…";
    navigator.geolocation.getCurrentPosition(function (p) { ici = { lat: p.coords.latitude, lng: p.coords.longitude }; rendre(); },
      function () { etat.textContent = "Position refusée ou introuvable. Cherchez par ville."; }, { timeout: 10000, maximumAge: 600000 });
  });
  fetch("/api/magasins").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    tous = (d.magasins || []).map(function (m) { m._q = sans([m.nom, m.adresse, m.ville, m.description, (m.jeux || []).join(" ")].join(" ")); return m; });
    rendre();
  }).catch(function () { etat.textContent = "La liste n’a pas pu se charger. Réessayez dans un instant."; });
})();
