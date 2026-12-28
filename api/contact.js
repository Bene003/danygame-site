// POST /api/contact { nom, courriel, message, site } → envoie le message à la boutique par Brevo, avec « répondre à » =
// la personne. 14/12 : à TOUTES les adresses de COURRIEL_BOUTIQUE, une par une (BOUTIQUES()) : depuis le 07/12 il y en a
// deux, et « a@x.ca, b@y.ca » envoyé comme une seule adresse était refusé, donc aucun message n'arrivait.
// « site » est un piège à robots : rempli → on fait semblant d'accepter.
// Rien n'est gardé ni écrit dans les journaux (ni nom, ni courriel, ni message).
//
// 28/12 : les autres formulaires PUBLICS passent aussi par ici (api/ a déjà 12 fonctions Vercel : aucune de plus).
// Tous éteints sans leur variable Vercel ; les réponses ne disent que ok / un état, jamais un courriel ni une raison.
//   GET  ?action=etat[&garde=1][&nouveautes=1] → { garde, nouveautes } : le lien « Garder mon panier » et la case
//        « nouveaux jeux » sont-ils allumés ? (1 = la page a été ouverte avec ?garde=essai ou ?nouveautes=essai)
//   POST ?action=garde      { courriel, accord: true, texte, panier, page, site_web } → { ok }   (api/_garde.js)
//   POST ?action=nouveautes { courriel, accord: true, texte, page, site_web }         → { ok }   (api/_listes.js)
//   POST ?action=stop&jeton=…  le désabonnement en un clic (la page /desabonnement/, ou le bouton de Gmail et d'Apple
//        Mail, RFC 8058). Marche TOUJOURS, même éteint. GET ouvre seulement la page : les antivirus visitent les liens.
const { fetchReessai } = require("./_reessai.js");
const { BOUTIQUES } = require("./_recu_boutique.js");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function valider(d) {
  const nom = String((d && d.nom) || "").trim().slice(0, 100);
  const courriel = String((d && d.courriel) || "").trim().slice(0, 200);
  const message = String((d && d.message) || "").trim().slice(0, 3000);
  if (!nom || !message || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(courriel)) return null;
  return { nom: nom.replace(/[\r\n]+/g, " "), courriel, message };
}

// Au plus 3 demandes par heure et par adresse IP (garde, nouveautes). Gardé seulement en mémoire, jamais écrit ni
// journalisé. Une copie par serveur : c'est un frein ; le vrai plafond est de 40 nouvelles personnes par jour (_listes.js).
const HEURE = 3600 * 1000, PAR_HEURE = 3, VUS = new Map();
function tropSouvent(req) {
  const ip = String((req.headers || {})["x-forwarded-for"] || "").split(",")[0].trim() || "?", t = Date.now();
  for (const [k, v] of VUS) if (t - v[v.length - 1] > HEURE) VUS.delete(k);       // on oublie après une heure
  const v = (VUS.get(ip) || []).filter((x) => t - x < HEURE);
  if (v.length >= PAR_HEURE) { VUS.set(ip, v); return true; }
  v.push(t); VUS.set(ip, v);
  return false;
}

async function formulaires(action, req, res, d) {
  const garde = require("./_garde.js"), listes = require("./_listes.js"), q = req.query || {};
  if (action === "etat") {
    if (req.method !== "GET") return res.status(405).json({ ok: false });
    return res.json({ garde: garde.visible(String(q.garde || "") === "1"), nouveautes: listes.nouveautesVisible(String(q.nouveautes || "") === "1") });
  }
  if (action === "stop") {
    const j = String(q.jeton || d.jeton || "");
    if (req.method === "GET") return res.redirect(303, "/desabonnement/?jeton=" + encodeURIComponent(j));
    if (req.method !== "POST") return res.status(405).json({ ok: false });
    const courriel = require("./_jeton.js").lire("stop", j);
    if (!courriel) return res.status(400).json({ erreur: "lien" });
    try { await listes.desabonner(courriel); } catch (e) {
      console.error("stop: Brevo", e.statut || "");
      return res.status(502).json({ erreur: "réessayer" });
    }
    return res.json({ ok: true });
  }
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (tropSouvent(req)) return res.status(429).json({ ok: false });
  const maintenant = Math.floor(Date.now() / 1000);
  try {
    const r = action === "garde"
      ? await garde.garder({ courriel: d.courriel, accord: d.accord, texte: d.texte, panier: d.panier, page: d.page, site_web: d.site_web, maintenant })
      : await listes.inscrireNouveautes({ courriel: d.courriel, accord: d.accord, texte: d.texte, page: d.page, site_web: d.site_web, maintenant });
    return res.status(r.ok ? 200 : 400).json({ ok: r.ok });          // jamais la raison : on ne dit pas qui est désabonné
  } catch (e) {
    console.error(action + ":", e.statut || "erreur");
    return res.status(502).json({ ok: false });
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  let d = req.body || {};
  if (typeof d === "string") { try { d = JSON.parse(d || "{}"); } catch (e) { d = {}; } }
  const action = String((req.query && req.query.action) || "").trim();
  if (["etat", "garde", "nouveautes", "stop"].includes(action)) return formulaires(action, req, res, d);
  // ---- le message du formulaire de contact (inchangé) : il n'ajoute personne à aucune liste
  if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
  if (d.site) return res.json({ ok: true });
  const v = valider(d);
  if (!v) return res.status(400).json({ erreur: "format" });
  const dests = BOUTIQUES(), exp = String(process.env.BREVO_EXPEDITEUR || "").trim();
  if (!dests.length || !exp || !process.env.BREVO_API_KEY) return res.status(503).json({ erreur: "inactif" });
  try {
    const r = await fetchReessai("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": String(process.env.BREVO_API_KEY).trim(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "Dany Game Collection · site", email: exp }, to: dests.map((email) => ({ email })),
        replyTo: { email: v.courriel, name: v.nom },
        subject: `✉️ Message du site · ${v.nom}`,
        htmlContent: `<p><b>${esc(v.nom)}</b> (${esc(v.courriel)}) a écrit depuis le formulaire de contact :</p><p style="white-space:pre-wrap">${esc(v.message)}</p>`,
        textContent: `${v.nom} (${v.courriel}) a écrit depuis le formulaire de contact :\n\n${v.message}`,
        tags: ["dg-contact"],
      }),
    }, { essais: 3, limite: 6000 });
    if (!r.ok) throw new Error("Brevo " + r.status);
    return res.json({ ok: true });
  } catch (e) {
    console.error("contact:", e.message);
    return res.status(502).json({ erreur: "envoi" });
  }
};
module.exports.valider = valider;
