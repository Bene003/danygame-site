/* Où trouver nos jeux : carte interactive + liste synchronisée.
   - La liste vient de la même Google Sheet qu'avant (servie par /api/magasins, en cache 1 h).
   - La carte (MapLibre + fond OpenFreeMap « positron », clair, données OpenStreetMap ; libre, sans clé, usage commercial permis ;
     regroupement des points proches) se charge DÈS l'ouverture, en parallèle de la liste. 05/12 : l'ancien chargement
     « quand la carte arrive à l'écran » (IntersectionObserver) restait bloqué sur « La carte se charge… » si la page
     s'ouvrait en arrière-plan ou si la 1re mesure se faisait avant la mise en page (vu chez l'utilisateur et reproduit).
   - Si le fond de carte ne répond pas (bloqueur, réseau) : message clair et bouton « Réessayer » ; la liste reste là.
   - Clic sur un point = fiche du magasin + itinéraire ; clic dans la liste = la carte va au magasin.
   - « Les plus proches de moi » : la position est demandée au clic seulement et n'est JAMAIS envoyée (calcul ici). */
(function () {
  "use strict";
  var z = document.querySelector("[data-magasins]"); if (!z) return;
  var champ = z.querySelector("input"), etat = z.querySelector(".etat"), ol = z.querySelector(".liste"), boite = z.querySelector("[data-carte]");
  var tous = [], visibles = [], ici = null, carte = null, prete = false, moi = null, choisi = null, bulle = null;
  var CDN = "https://cdnjs.cloudflare.com/ajax/libs/";
  var FICHIERS = [
    ["css", CDN + "maplibre-gl/4.7.1/maplibre-gl.min.css", "sha384-K282sW/zFjTkrjR/+yr1H+gCukuy4OEYrkXRybV88g7pk+kZZYpNV6SAV59NcgFg"],
    ["js", CDN + "maplibre-gl/4.7.1/maplibre-gl.min.js", "sha384-KKgyz2mG25bKJ1O2PyqTJPlAF8Kw2BpDmsLTNBXslICOBvhTAyF5F0XhLWF2ZovY"]
  ];
  var STYLE = "https://tiles.openfreemap.org/styles/positron";   // style clair, assorti à la page blanche
  var OR = "#eea81f", ENCRE = "#16161a", ORANGE = "#e8521f";
  var esc = function (s) { return String(s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var sans = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
  function km(a, b) {
    var r = Math.PI / 180, dl = (b.lat - a.lat) * r, dg = (b.lng - a.lng) * r;
    var h = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dg / 2) * Math.sin(dg / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  function itineraire(m) { return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(m.lat + "," + m.lng); }
  function fiche(m) {
    return "<b>" + esc(m.nom) + "</b><br>" + esc(m.adresse) + (m.ville ? ", " + esc(m.ville) : "") +
      (m.description ? "<br><em>" + esc(m.description) + "</em>" : "") + (m.jeux && m.jeux.length ? "<br>🎲 " + esc(m.jeux.join(" · ")) : "") +
      '<br><a href="' + esc(itineraire(m)) + '" target="_blank" rel="noopener">Itinéraire →</a>';
  }

  // ---- la liste
  function rendre() {
    var q = sans(champ.value).trim();
    visibles = tous.filter(function (m) { return !q || m._q.indexOf(q) >= 0; });
    if (ici) visibles = visibles.map(function (m) { m._d = km(ici, m); return m; }).sort(function (a, b) { return a._d - b._d; });
    var montres = ici && !q ? visibles.slice(0, 20) : visibles;
    etat.textContent = (ici ? "Les plus proches de vous" : visibles.length + " point" + (visibles.length > 1 ? "s" : "") + " de vente") +
      (q ? " pour « " + champ.value.trim() + " »" : "") + ".";
    ol.innerHTML = montres.map(function (m) {
      return '<li data-i="' + m._i + '"' + (choisi === m._i ? ' class="on"' : "") + ">" +
        (ici ? '<span class="dist">' + m._d.toFixed(m._d < 10 ? 1 : 0).replace(".", ",") + " km</span>" : "") +
        "<b>" + esc(m.nom) + "</b><small>" + esc(m.adresse) + (m.ville ? ", " + esc(m.ville) : "") + "</small>" +
        (m.description ? "<small>" + esc(m.description) + "</small>" : "") +
        (m.jeux && m.jeux.length ? '<span class="jeux-l">' + esc(m.jeux.join(" · ")) + "</span><br>" : "") +
        '<a href="' + esc(itineraire(m)) + '" target="_blank" rel="noopener">Itinéraire →</a></li>';
    }).join("");
    filtrerCarte();
  }
  function choisir(i, depuisCarte) {
    choisi = i;
    ol.querySelectorAll("li").forEach(function (li) { li.classList.toggle("on", +li.dataset.i === i); });
    var li = ol.querySelector('li[data-i="' + i + '"]');
    if (li && depuisCarte) li.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    var m = tous[i];
    if (prete && m) {
      carte.setFilter("choisi", ["==", ["get", "i"], i]);
      carte.flyTo({ center: [m.lng, m.lat], zoom: Math.max(carte.getZoom(), 14), essential: true });
      ouvrirBulle(m);
    }
  }
  ol.addEventListener("click", function (e) {
    if (e.target.closest("a")) return;
    var li = e.target.closest("li[data-i]"); if (!li) return;
    choisir(+li.dataset.i, false);
    if (carte && innerWidth < 980) boite.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  champ.addEventListener("input", rendre);

  // ---- la carte
  function charger(f) {
    return new Promise(function (ok, ko) {
      var e = document.createElement(f[0] === "css" ? "link" : "script");
      if (f[0] === "css") { e.rel = "stylesheet"; e.href = f[1]; } else { e.src = f[1]; e.async = false; }
      e.integrity = f[2]; e.crossOrigin = "anonymous"; e.referrerPolicy = "no-referrer";
      e.onload = ok; e.onerror = ko; document.head.appendChild(e);
    });
  }
  function geojson(liste) {
    return { type: "FeatureCollection", features: liste.map(function (m) {
      return { type: "Feature", geometry: { type: "Point", coordinates: [m.lng, m.lat] }, properties: { i: m._i } };
    }) };
  }
  function filtrerCarte() { if (prete) carte.getSource("magasins").setData(geojson(visibles)); }
  function ouvrirBulle(m) {
    if (bulle) bulle.remove();
    bulle = new window.maplibregl.Popup({ offset: 14, maxWidth: "280px" }).setLngLat([m.lng, m.lat]).setHTML(fiche(m)).addTo(carte);
  }
  // Le cadre de départ : 90 % des points (on laisse de côté les 5 % les plus éloignés de chaque côté), pour ne pas
  // ouvrir la carte sur tout le Québec à cause de quelques points isolés.
  function cadre(liste) {
    var la = liste.map(function (m) { return m.lat; }).sort(function (a, b) { return a - b; });
    var lo = liste.map(function (m) { return m.lng; }).sort(function (a, b) { return a - b; });
    var k = Math.floor(liste.length * 0.05), n = liste.length - 1 - k;
    return [[lo[k], la[k]], [lo[n], la[n]]];
  }
  var DELAI_CARTE_MS = 15000;
  function enPanne(texte) {
    if (carte) { try { carte.remove(); } catch (e) { /* déjà retirée */ } }
    carte = null; prete = false;
    boite.innerHTML = '<div class="carte-panne"><p>' + esc(texte) + '</p><button type="button" class="btn" data-reessayer>Réessayer</button>' +
      "<p><small>La liste des points de vente reste disponible juste en dessous.</small></p></div>";
    boite.querySelector("[data-reessayer]").addEventListener("click", function () { boite.innerHTML = "<p>La carte se charge…</p>"; demarrer(); });
  }
  function creerCarte() {
    var ml = window.maplibregl;
    boite.innerHTML = "";
    try {
      carte = new ml.Map({ container: boite, style: STYLE, center: [-73.6, 45.6], zoom: 8.5, cooperativeGestures: true,
        attributionControl: { compact: false } });
    } catch (e) {                                   // pas de WebGL (mode Isolement de l'iPhone, vieux navigateur)
      enPanne("Votre navigateur ne peut pas afficher la carte.");
      return;
    }
    // Veille de 15 s. Un onglet caché ne dessine rien (la carte attend d'être vue) et un style déjà reçu veut dire que
    // seules les tuiles traînent : dans ces deux cas, on patiente au lieu d'afficher une fausse panne.
    var veille;
    (function surveiller() {
      veille = setTimeout(function () {
        if (prete || carte === null) return;
        if (document.hidden || carte.isStyleLoaded()) return surveiller();
        enPanne("La carte ne répond pas pour le moment.");
      }, DELAI_CARTE_MS);
    })();
    carte.on("error", function (e) { if (!prete && !(e && e.sourceId)) {   // le style lui-même (pas une tuile isolée)
       clearTimeout(veille); enPanne("Le fond de carte n’a pas pu se charger."); } });
    carte.addControl(new ml.NavigationControl({ showCompass: false }), "top-left");
    carte.on("load", function () {
      clearTimeout(veille);
      carte.addSource("magasins", { type: "geojson", data: geojson(visibles), cluster: true, clusterRadius: 45, clusterMaxZoom: 13 });
      carte.addLayer({ id: "grappes", type: "circle", source: "magasins", filter: ["has", "point_count"],
        paint: { "circle-color": OR, "circle-radius": ["step", ["get", "point_count"], 17, 10, 21, 30, 26],
                 "circle-stroke-width": 3, "circle-stroke-color": ENCRE } });
      carte.addLayer({ id: "grappes-nb", type: "symbol", source: "magasins", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 13 },
        paint: { "text-color": "#1a1408" } });
      carte.addLayer({ id: "points", type: "circle", source: "magasins", filter: ["!", ["has", "point_count"]],
        paint: { "circle-color": OR, "circle-radius": 8, "circle-stroke-width": 3, "circle-stroke-color": ENCRE } });
      carte.addLayer({ id: "choisi", type: "circle", source: "magasins", filter: ["==", ["get", "i"], -1],
        paint: { "circle-color": ORANGE, "circle-radius": 11, "circle-stroke-width": 3, "circle-stroke-color": "#fff" } });
      carte.on("click", "grappes", function (e) {
        var f = e.features[0];
        carte.getSource("magasins").getClusterExpansionZoom(f.properties.cluster_id).then(function (z) {
          carte.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3 });
        });
      });
      carte.on("click", "points", function (e) { choisir(e.features[0].properties.i, true); });
      ["grappes", "points"].forEach(function (c) {
        carte.on("mouseenter", c, function () { carte.getCanvas().style.cursor = "pointer"; });
        carte.on("mouseleave", c, function () { carte.getCanvas().style.cursor = ""; });
      });
      prete = true;
      if (tous.length) carte.fitBounds(cadre(tous), { padding: 40, duration: 0 });   // l'essentiel des points
      if (ici) centrerSurMoi();
      else if (choisi !== null) choisir(choisi, false);          // un magasin cliqué pendant le chargement
    });
  }
  function centrerSurMoi() {
    if (!prete || !ici) return;
    var ml = window.maplibregl;
    if (moi) moi.remove();
    var el = document.createElement("div"); el.className = "mk-moi"; el.title = "Vous êtes ici";
    moi = new ml.Marker({ element: el }).setLngLat([ici.lng, ici.lat]).addTo(carte);
    var b = new ml.LngLatBounds([ici.lng, ici.lat], [ici.lng, ici.lat]);
    visibles.slice(0, 5).forEach(function (m) { b.extend([m.lng, m.lat]); });
    carte.fitBounds(b, { padding: 50, maxZoom: 14 });
  }
  // Bibliothèque (CSS + JS en parallèle) et liste en même temps ; la carte est créée quand les deux sont là.
  var biblio = null, liste = null;
  function chargerBiblio() {
    if (window.maplibregl) return Promise.resolve();
    if (!biblio) biblio = Promise.all(FICHIERS.map(charger)).catch(function (e) { biblio = null; throw e; });
    return biblio;
  }
  function demarrer() {
    Promise.all([chargerBiblio(), liste]).then(creerCarte)
      .catch(function () { enPanne("La carte n’a pas pu se charger."); });
  }

  z.querySelector("[data-proches]").addEventListener("click", function () {
    if (!navigator.geolocation) { etat.textContent = "Votre appareil ne donne pas sa position. Cherchez par ville."; return; }
    etat.textContent = "Recherche de votre position…";
    navigator.geolocation.getCurrentPosition(function (p) {
      ici = { lat: p.coords.latitude, lng: p.coords.longitude }; rendre(); centrerSurMoi();
    }, function () { etat.textContent = "Position refusée ou introuvable. Cherchez par ville."; }, { timeout: 10000, maximumAge: 600000 });
  });

  liste = fetch("/api/magasins").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    tous = (d.magasins || []).map(function (m, i) {
      m._i = i; m._q = sans([m.nom, m.adresse, m.ville, m.description, (m.jeux || []).join(" ")].join(" ")); return m;
    });
    rendre();
  });
  liste.catch(function () { etat.textContent = "La liste n’a pas pu se charger. Réessayez dans un instant."; });
  demarrer();
})();
