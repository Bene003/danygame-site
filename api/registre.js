// /api/registre : le REGISTRE DES COMMANDES (Google Sheet), Sara, 08/12/2026. Voir api/_registre.js.
// PROTÉGÉ : « Authorization: Bearer <REGISTRE_CLE> » (les webhooks des 2 sites, le script local) ; le cron quotidien de
// Vercel envoie « Bearer <CRON_SECRET> » (actions suivi et avis seulement). Sans la bonne clé : 404 (la route « n'existe pas »).
// La route ne fait JAMAIS confiance aux données d'une vente envoyées : pour « ajouter » elle ne reçoit qu'un session_id
// et relit tout chez Stripe. Seule « importer_wc » reçoit des lignes (les 25 commandes WooCommerce du CSV, clés WC-<n°>).
// Les réponses ne contiennent AUCUNE donnée personnelle : des clés, des numéros DG-/NB-/WC- et des compteurs.
//
//   POST { action: "ajouter", session_id }   une vente payée (appelé par ajouterAuRegistre dans les 2 webhooks)
//   POST { action: "installer" }             crée / remet les onglets, l'en-tête, les filtres, les couleurs
//   POST { action: "remplir", apres? }       le passé depuis le 04/12 : UNE page Stripe (100 sessions) par appel
//   POST { action: "importer_wc", commandes } les commandes WooCommerce (25 au plus par appel)
//   GET|POST action=avis                     cron : les demandes d'avis des jeux (éteint : AVIS_ACTIF, _config.js)
//   GET|POST action=suivi                    cron : les 3 derniers jours resynchronisés + le suivi Chit Chats
//   GET|POST action=rappels                  cron (28/12), chaque heure de 8 h à 18 h : les rappels de « Garder mon panier »
//                                            (api/_garde.js ; éteint sans COURRIELS_PANIER). Des nombres seulement.
const crypto = require("crypto");
const R = require("./_registre.js");
const chitchats = require("./_chitchats.js");
const { fetchReessai } = require("./_reessai.js");

// Début du registre : le 04/12/2026 à 00 h, heure de Toronto (05 h UTC).
const DEBUT = 1796360400;
const SUIVI_MAX = 60;                                  // envois Chit Chats lus par passage du cron

function egal(a, b) {
  const x = String(a || ""), y = String(b || "");
  if (!x || !y || x.length !== y.length) return false;
  if (crypto.timingSafeEqual) return crypto.timingSafeEqual(Buffer.from(x), Buffer.from(y));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
function cleRecue(req) {
  const h = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
function autorise(req, action) {
  const recue = cleRecue(req);
  const registre = String(process.env.REGISTRE_CLE || "").trim();
  const cron = String(process.env.CRON_SECRET || "").trim();
  return (registre.length >= 24 && egal(recue, registre)) || (["suivi", "avis", "rappels"].includes(action) && cron.length >= 16 && egal(recue, cron));
}

async function stripe(chemin, params) {
  const corps = params ? new URLSearchParams(params).toString() : "";
  const r = await fetchReessai("https://api.stripe.com/v1/" + chemin + (corps ? "?" + corps : ""), {
    headers: { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY } }, { limite: 8000 });
  const d = await r.json();
  if (!r.ok) throw new Error((d.error && d.error.message) || "Stripe " + r.status);
  return d;
}
const EXPAND = [["expand[]", "line_items"], ["expand[]", "payment_intent.latest_charge"]];
const EXPAND_LISTE = [["expand[]", "data.line_items"], ["expand[]", "data.payment_intent.latest_charge"]];
const payee = (s) => !!s && s.status === "complete" && s.payment_status === "paid";
// Seulement nos 2 boutiques (sans métadonnée = Pop’nDance, comme partout ailleurs).
const nosBoutiques = (s) => ["", "popndance", "danygame"].includes(String((s.metadata && s.metadata.boutique) || "").trim().toLowerCase());

// 28/12 : la personne a-t-elle payé une commande Dany Game depuis qu'elle a gardé son panier ? (rappels de « Garder mon panier »)
async function achatDepuis(courriel, depuis) {
  const l = await stripe("checkout/sessions", [["customer_details[email]", courriel], ["status", "complete"], ["created[gte]", String(depuis)], ["limit", "20"]]);
  return (l.data || []).some((x) => x.created >= depuis && x.payment_status === "paid" && R.siteDe(x) === "Dany Game");
}

async function corpsJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return {};
}

async function ajouter(sessionId) {
  if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(String(sessionId || ""))) return { ignore: "session_id invalide" };
  const s = await stripe("checkout/sessions/" + encodeURIComponent(sessionId), EXPAND);
  if (!payee(s) || !nosBoutiques(s)) return { ignore: "pas une vente payée de nos boutiques" };
  const r = await R.ecrire(R.ligneSession(s));
  return { numero: R.numeroDe(s), action: r.action };
}

async function remplir(apres) {
  const params = [["limit", "100"], ["created[gte]", String(DEBUT)], ["status", "complete"], ...EXPAND_LISTE];
  if (apres) params.push(["starting_after", String(apres)]);
  const l = await stripe("checkout/sessions", params);
  const ctx = { cles: await R.lireCles(), ids: await R.idsOnglets() };
  const bilan = { lues: (l.data || []).length, ajoutees: 0, mises_a_jour: 0, ignorees: 0 };
  // de la plus ancienne à la plus récente : chaque insertion se fait en haut, la plus récente finit en haut
  for (const s of (l.data || []).slice().reverse()) {
    if (!payee(s) || !nosBoutiques(s)) { bilan.ignorees++; continue; }
    const r = await R.ecrire(R.ligneSession(s, { passe: true }), ctx);
    if (r.action === "ajoutée") bilan.ajoutees++; else bilan.mises_a_jour++;
  }
  const dernier = l.data && l.data.length ? l.data[l.data.length - 1].id : null;
  return Object.assign(bilan, { suite: l.has_more ? dernier : null });
}

async function importerWC(commandes) {
  if (!Array.isArray(commandes) || !commandes.length || commandes.length > 25) throw new Error("1 à 25 commandes par appel");
  const ctx = { cles: await R.lireCles(), ids: await R.idsOnglets() };
  // l'envoi Chit Chats de chaque commande, trouvé ICI (lecture seule) : order_id « WC-<n°> » (achetés le 08/12) ou « <n°> »
  const envois = {};
  try {
    for (const e of await chitchats.listerEnvois("2026-12-04")) {
      const m = /^(?:WC-)?(\d{3,6})$/.exec(String(e.order_id || "").trim());
      if (m && e.id && !envois[m[1]] && !/cancel|void/i.test(String(e.status || ""))) envois[m[1]] = String(e.id);
    }
  } catch (e) { /* Chit Chats injoignable : les lignes sont écrites sans envoi, le cron ne pourra pas les suivre */ }
  const fait = [];
  // triées par numéro croissant : la plus récente (le plus grand numéro) finit en haut
  for (const w of commandes.slice().sort((a, b) => Number(a.commande) - Number(b.commande))) {
    const n = String(w.commande || "").replace(/\D/g, "");
    const r = await R.ecrire(R.ligneWC(Object.assign({}, w, { envoi: envois[n] || "" })), ctx);
    fait.push(r.cle + " " + r.action);
  }
  return { fait };
}

async function suivi(maintenant) {
  const bilan = { resynchronisees: 0, suivies: 0, livrees: 0, problemes: 0, erreurs: 0 };
  // 1) les 3 derniers jours : une vente dont l'ajout aurait échoué est rattrapée (jamais de doublon : clé unique)
  const l = await stripe("checkout/sessions", [["limit", "100"], ["created[gte]", String(maintenant - 3 * 86400)], ["status", "complete"], ...EXPAND_LISTE]);
  const ctx = { cles: await R.lireCles(), ids: await R.idsOnglets() };
  for (const s of (l.data || []).slice().reverse()) {
    if (!payee(s) || !nosBoutiques(s)) continue;
    await R.ecrire(R.ligneSession(s), ctx);
    bilan.resynchronisees++;
  }
  // 2) le suivi Chit Chats (lecture seule, jamais d'achat) des colis pas encore livrés
  for (const x of (await R.lignesASuivre()).slice(0, SUIVI_MAX)) {
    try {
      const e = await chitchats.lireEnvoi(x.envoi);
      const etat = R.suiviColis(e, maintenant);
      etat.effacerNote = x.livraison === "Problème" && etat.livraison !== "Problème";
      etat.numero = chitchats.numeroSuivi(e);
      await R.ecrireSuivi(x.ligne, etat);
      bilan.suivies++;
      if (etat.livraison === "Livré") bilan.livrees++;
      if (etat.livraison === "Problème") bilan.problemes++;
    } catch (err) {
      bilan.erreurs++;
    }
  }
  return bilan;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const corps = req.method === "POST" ? await corpsJson(req) : {};
  const action = String(corps.action || (req.query && req.query.action) || "").trim();
  if (!autorise(req, action)) return res.status(404).json({ erreur: "introuvable" });
  try {
    const maintenant = Math.floor(Date.now() / 1000);
    if (action === "ajouter") return res.json(await ajouter(corps.session_id));
    if (action === "installer") return res.json(await R.installer());
    if (action === "remplir") return res.json(await remplir(corps.apres));
    if (action === "importer_wc") return res.json(await importerWC(corps.commandes));
    if (action === "suivi") return res.json(await suivi(maintenant));
    if (action === "rappels") return res.json(await require("./_garde.js").rappels(maintenant, { achatDepuis }));
    if (action === "avis") return res.json(await require("./_demande_avis.js").demandesAvis(maintenant));
    return res.status(400).json({ erreur: "action inconnue" });
  } catch (e) {
    // jamais de donnée personnelle ni de clé dans la réponse : le message d'erreur est nettoyé
    const m = String((e && e.message) || "erreur").replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[courriel]").slice(0, 160);
    console.error("registre:", action, m);
    return res.status(502).json({ erreur: m });
  }
};
module.exports.DEBUT = DEBUT;
module.exports.autorise = autorise;
module.exports.ajouter = ajouter;
module.exports.remplir = remplir;
module.exports.suivi = suivi;
module.exports.importerWC = importerWC;
module.exports.achatDepuis = achatDepuis;
