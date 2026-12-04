// GET /api/magasins → { magasins: [{ nom, adresse, ville, lat, lng, description, jeux: [] }], lu_le }
// Source : la même Google Sheet publiée en CSV qu'avant (l'utilisateur la tient à jour). Lue côté serveur et gardée
// 1 h en cache CDN (puis servie « périmée » le temps de relire) : la page reste instantanée, même si Google est lent.
const CSV = "https://docs.google.com/spreadsheets/d/e/2PACX-1vROVyW6BWWGu2fRJ2kusIPqhVI_FFWJZ3x0PJkAMSkyJVwz1o5UZyBjUsFuVlLN5YZMaM9idi4y5WHN/pub?output=csv";

// Petit lecteur CSV (champs entre guillemets, guillemets doublés, retours de ligne dans un champ).
function lireCsv(texte) {
  const lignes = [];
  let ligne = [], champ = "", guil = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guil) {
      if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += c;
    } else if (c === '"') guil = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (champ.length || ligne.length) { ligne.push(champ); lignes.push(ligne); }
      champ = ""; ligne = [];
      if (c === "\r" && texte[i + 1] === "\n") i++;
    } else champ += c;
  }
  if (champ.length || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes;
}

// Coordonnées de secours pour les lignes sans latitude/longitude (outils/geocoder.py, géocodées une fois hors ligne).
let GEO = {};
try { GEO = require("./_geocodage.json"); } catch (e) { GEO = {}; }
const cleGeo = (adresse, ville) => `${adresse}, ${ville}`.toLowerCase().split(/\s+/).filter(Boolean).join(" ");

function magasins(texte, geo = GEO) {
  const l = lireCsv(String(texte || "").replace(/^﻿/, ""));
  if (!l.length) return [];
  const t = l[0].map((h) => h.trim());
  const col = (r, nom) => String(r[t.indexOf(nom)] || "").trim();
  const nombre = (v) => parseFloat(String(v).replace(",", "."));
  return l.slice(1).filter((r) => r.length > 1 && String(r[0] || "").trim()).map((r) => ({
    nom: col(r, "Nom").slice(0, 120), adresse: col(r, "Adresse").slice(0, 200), ville: col(r, "Ville").slice(0, 80),
    lat: nombre(col(r, "Latitude")) || ((geo[cleGeo(col(r, "Adresse"), col(r, "Ville"))] || [])[0]),
    lng: nombre(col(r, "Longitude")) || ((geo[cleGeo(col(r, "Adresse"), col(r, "Ville"))] || [])[1]),
    description: col(r, "Description").slice(0, 300),
    jeux: col(r, "Jeux").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10),
  })).filter((m) => isFinite(m.lat) && isFinite(m.lng) && Math.abs(m.lat) <= 90 && Math.abs(m.lng) <= 180);
}

module.exports = async (req, res) => {
  try {
    const r = await fetch(CSV, { redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("Google " + r.status);
    const liste = magasins(await r.text());
    if (!liste.length) throw new Error("liste vide");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=604800");
    return res.json({ magasins: liste, lu_le: new Date().toISOString() });
  } catch (e) {
    console.error("magasins:", e.message);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ erreur: "liste indisponible" });
  }
};
module.exports.magasins = magasins;
module.exports.lireCsv = lireCsv;
