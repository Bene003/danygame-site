// POST /api/copie-recu — 08/12 (l'utilisateur, URGENT : « envoie-moi le reçu » d'une cliente). PROTÉGÉ par DIAG_CLE
// (sans DIAG_CLE : 404). Le nom ou la session arrivent dans le CORPS (jamais dans l'adresse) ; rien n'est journalisé.
//   { chercher: "Prénom Nom" } → les ventes PAYÉES depuis le 04/12 (popndance ET danygame, même compte Stripe) dont le
//                                nom contient tous ces mots, avec : boutique, numéro, total, reçu marqué envoyé ?, et ce
//                                que Brevo a fait des courriels envoyés à cette cliente (envoyé, remis, rejeté…).
//   { copie: "cs_live_…" }     → le reçu EXACT de cette vente (gabarit de sa boutique), envoyé SEULEMENT à
//                                info@novabellax7.com (jamais à la cliente), et rendu en HTML pour en faire une image.
const { autorise } = require("./diag-webhook.js");
const W = require("./stripe-webhook.js");
const { construire } = require("./_recu.js");
const recuPop = require("./_recu_popndance.js");
const { fetchReessai } = require("./_reessai.js");

const COPIE = "info@novabellax7.com";
const DEBUT = Math.floor(Date.UTC(2026, 11, 4, 5) / 1000);
const ENTREPRISE = { nom: "Ready Go Game (10985139 Canada Inc.)", adresse: "1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6" };
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const boutiqueDe = (s) => (String((s.metadata && s.metadata.boutique) || "").trim().toLowerCase() === "danygame" ? "danygame" : "popndance");

async function ventes(pages = 6) {
  const toutes = [];
  let apres = null;
  for (let i = 0; i < pages; i++) {
    const p = [["status", "complete"], ["created[gte]", String(DEBUT)], ["limit", "100"], ["expand[]", "data.payment_intent"]];
    if (apres) p.push(["starting_after", apres]);
    const l = await W.stripe("checkout/sessions", p);
    const d = (l && l.data) || [];
    toutes.push(...d.filter((s) => s.payment_status === "paid"));
    if (!l.has_more || !d.length) break;
    apres = d[d.length - 1].id;
  }
  return toutes;
}

async function brevoPour(courriel) {
  const cle = String(process.env.BREVO_API_KEY || "").trim();
  if (!cle || !courriel) return { erreur: "pas de clé ou pas de courriel" };
  const fin = new Date().toISOString().slice(0, 10);
  const r = await fetchReessai(`https://api.brevo.com/v3/smtp/statistics/events?limit=100&email=${encodeURIComponent(courriel)}&startDate=2026-12-04&endDate=${fin}&sort=desc`,
    { headers: { "api-key": cle, Accept: "application/json" } }, { essais: 2, limite: 9000 });
  if (!r.ok) return { erreur: "Brevo " + r.status };
  return (((await r.json()) || {}).events || []).map((e) => ({ evenement: e.event, sujet: e.subject || "", date: e.date, raison: e.reason || "", etiquettes: e.tags || [] }));
}

// 09/12 (URGENT, « 3 peluches voulues, 2 débitées ») : TOUTES les sessions d'une cliente (payées, abandonnées, expirées)
// depuis son courriel, avec le panier envoyé au paiement (metadata.panier), les lignes Stripe, le montant, l'heure, et
// l'envoi Chit Chats (poids, contenu). Seulement des numéros et des quantités en sortie de route.
async function sessionsDe(courriel) {
  if (!courriel) return [];
  const l = await W.stripe("checkout/sessions", [["customer_details[email]", courriel], ["limit", "20"], ["expand[]", "data.line_items"]]);
  return ((l && l.data) || []).filter((s) => s.created >= DEBUT).map((s) => ({
    session: s.id, numero: (boutiqueDe(s) === "danygame" ? "DG-" : "NB-") + s.id.slice(-8).toUpperCase(), boutique: boutiqueDe(s),
    statut: s.status, paiement: s.payment_status, date: new Date(s.created * 1000).toISOString(), total: s.amount_total,
    panier: (s.metadata && s.metadata.panier) || "",
    lignes: ((s.line_items && s.line_items.data) || []).map((x) => ({ article: x.description, qte: x.quantity, montant: x.amount_total })) }));
}
async function envoiCC(numero) {
  try {
    const cc = require("./_chitchats.js");
    if (!cc.actif()) return null;
    const e = (await cc.listerEnvois("2026-12-07")).find((x) => String(x.order_id || "") === numero);
    return e ? { id: e.id, statut: e.status, poids_g: e.weight, contenu: e.description || e.package_contents || "", etiquette: !!e.postage_label_pdf_url } : null;
  } catch (x) { return { erreur: String(x.message).slice(0, 120) }; }
}

async function chercher(nom) {
  const mots = norm(nom).split(" ").filter((m) => m.length > 1);
  if (!mots.length) return { erreur: "nom vide" };
  const l = (await ventes()).filter((s) => {
    const n = norm(((s.customer_details && s.customer_details.name) || "") + " " + ((s.shipping_details && s.shipping_details.name) || ""));
    return mots.every((m) => n.includes(m));
  });
  const sortie = [];
  for (const s of l) {
    const b = boutiqueDe(s), pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : {};
    const m = pi.metadata || {};
    sortie.push({ session: s.id, boutique: b, numero: (b === "danygame" ? "DG-" : "NB-") + s.id.slice(-8).toUpperCase(),
      total: s.amount_total, date: new Date(s.created * 1000).toISOString(), recu_marque: m.recu_envoye || m.recu_envoye_nb || null,
      panier: (s.metadata && s.metadata.panier) || "",
      brevo: await brevoPour(s.customer_details && s.customer_details.email),
      toutes_ses_sessions: await sessionsDe(s.customer_details && s.customer_details.email),
      chitchats: await envoiCC((b === "danygame" ? "DG-" : "NB-") + s.id.slice(-8).toUpperCase()) });
  }
  return { ventes: sortie };
}

async function copie(id) {
  const s = await W.stripe("checkout/sessions/" + encodeURIComponent(id), [
    ["expand[]", "line_items.data.price.product"], ["expand[]", "total_details.breakdown"]]);
  if (!(s.status === "complete" && s.payment_status === "paid")) return { erreur: "vente non payée" };
  const b = boutiqueDe(s), c = W.commande(s);
  const entreprise = Object.assign({ tps: process.env.NUMERO_TPS, tvq: process.env.NUMERO_TVQ }, ENTREPRISE);
  const lang = ["en", "es"].includes(s.metadata && s.metadata.langue) ? s.metadata.langue : "fr";
  const recu = b === "danygame"
    ? construire({ commande: c, site: "https://www.danygamecollection.com", entreprise })
    : recuPop.construire({ commande: Object.assign({}, c, { numero: "NB-" + s.id.slice(-8).toUpperCase() }), lang, site: "https://www.popndance.com", entreprise });
  await W.brevo({ sender: { name: b === "danygame" ? "Dany Game Collection" : "Pop’nDance", email: String(process.env.BREVO_EXPEDITEUR || COPIE).trim() },
    to: [{ email: COPIE }], subject: "Copie · " + recu.sujet, htmlContent: recu.html, textContent: recu.texte, tags: ["copie-recu"] });
  return { etat: "copie envoyée à " + COPIE, boutique: b, sujet: recu.sujet, html: recu.html };
}

// 09/12 (URGENT, bug du panier commun en ligne depuis 7 h 18) : TOUTES les ventes payées depuis un moment, sur les 2 sites,
// avec le panier payé et, pour chacune, les autres sessions de la même cliente (abandonnées ou expirées) dans les 3 h
// d'avant : si l'une avait PLUS d'articles que la vente payée, la vente est marquée « à vérifier ». Rien de personnel en
// sortie : numéros, heures, articles et quantités seulement.
const nbArticles = (panier) => String(panier || "").split(".").reduce((t, x) => { const i = x.lastIndexOf("-"); const n = i > 0 ? parseInt(x.slice(i + 1), 10) : 0; return t + (n > 0 ? n : 0); }, 0);
async function listeDepuis(depuis) {
  const t0 = Math.floor(Date.parse(depuis) / 1000);
  if (!t0) return { erreur: "date" };
  const sortie = [];
  for (const s of (await ventes()).filter((x) => x.created >= t0)) {
    const b = boutiqueDe(s), courriel = s.customer_details && s.customer_details.email;
    const autres = courriel ? (await sessionsDe(courriel)).filter((x) => x.session !== s.id && Date.parse(x.date) / 1000 >= s.created - 3 * 3600 && Date.parse(x.date) / 1000 <= s.created) : [];
    const n = nbArticles(s.metadata && s.metadata.panier);
    const plus = autres.filter((x) => nbArticles(x.panier) > n);
    sortie.push({ numero: (b === "danygame" ? "DG-" : "NB-") + s.id.slice(-8).toUpperCase(), boutique: b, heure: new Date(s.created * 1000).toISOString(),
      panier: (s.metadata && s.metadata.panier) || "", articles: n, total: s.amount_total,
      autres_sessions: autres.map((x) => ({ numero: x.numero, statut: x.statut, heure: x.date, panier: x.panier, articles: nbArticles(x.panier) })),
      a_verifier: plus.length > 0 });
  }
  return { depuis: new Date(t0 * 1000).toISOString(), ventes: sortie };
}

// 11/12 (URGENT, « on a reçu le reçu mais PAS l'étiquette ») : pour CHAQUE vente payée depuis une date (2 sites), en
// LECTURE SEULE : les marques posées par le webhook (reçu, reçu boutique, envoi et étiquette Chit Chats, avis de
// commande), l'état réel de l'envoi chez Chit Chats (statut, étiquette, tarifs proposés) et ce que Brevo a fait des
// courriels envoyés AUX ADRESSES DE LA BOUTIQUE pour cette commande (étiquette, évènement, raison). Aucun achat, aucun
// envoi. Sortie : numéros, heures, articles et états seulement.
const MARQUES = ["recu_envoye", "recu_envoye_nb", "recu_boutique", "recu_boutique_nb", "chitchats", "chitchats_etiquette",
  "commande_signalee", "etiquette_envoyee", "suivi_envoye"];
async function brevoBoutique(depuis) {
  const cle = String(process.env.BREVO_API_KEY || "").trim(), sortie = [];
  if (!cle) return sortie;
  const fin = new Date().toISOString().slice(0, 10);
  for (const adr of require("./_recu_boutique.js").BOUTIQUES().concat(["info@novabellax7.com"]).filter((x, i, l) => l.indexOf(x) === i)) {
    const r = await fetchReessai(`https://api.brevo.com/v3/smtp/statistics/events?limit=2500&email=${encodeURIComponent(adr)}&startDate=${depuis}&endDate=${fin}&sort=desc`,
      { headers: { "api-key": cle, Accept: "application/json" } }, { essais: 2, limite: 9000 });
    if (!r.ok) continue;
    (((await r.json()) || {}).events || []).forEach((e) => sortie.push({ a: adr === "info@novabellax7.com" ? "info" : "autre", evenement: e.event,
      sujet: e.subject || "", raison: e.reason || "", etiquettes: e.tags || [], date: e.date }));
  }
  return sortie;
}
async function etiquettesDepuis(depuis) {
  const t0 = Math.floor(Date.parse(depuis) / 1000);
  if (!t0) return { erreur: "date" };
  const cc = require("./_chitchats.js");
  const evts = await brevoBoutique(new Date(t0 * 1000).toISOString().slice(0, 10)).catch(() => []);
  const sortie = [];
  for (const s of (await ventes()).filter((x) => x.created >= t0)) {
    const b = boutiqueDe(s), numero = (b === "danygame" ? "DG-" : "NB-") + s.id.slice(-8).toUpperCase();
    const m = (s.payment_intent && typeof s.payment_intent === "object" && s.payment_intent.metadata) || {};
    const marques = {};
    MARQUES.forEach((k) => { if (m[k]) marques[k] = k === "chitchats" ? (m[k] === "cree" ? "cree" : "id") : /^\d{9,}$/.test(m[k]) ? "oui" : String(m[k]).slice(0, 40); });
    let envoi = null;
    if (m.chitchats && m.chitchats !== "cree" && cc.actif()) {
      try {
        const e = await cc.lireEnvoi(m.chitchats);
        envoi = { statut: e.status, etiquette: !!(e.postage_label_pdf_url || e.postage_label_png_url), tarif: e.postage_type || "",
          prix: e.payment_amount || e.purchase_amount || "", poids_g: e.weight, tarifs_proposes: (e.rates || []).length, commande: e.order_id || "" };
      } catch (x) { envoi = { erreur: W.propre(String(x.message)).slice(0, 160) }; }
    }
    const courriels = evts.filter((e) => e.sujet.includes(numero)).map((e) => ({ a: e.a, evenement: e.evenement, raison: e.raison.slice(0, 120),
      etiquettes: e.etiquettes, date: e.date, sujet_type: /Étiquette prête/.test(e.sujet) ? "etiquette" : /Copie/.test(e.sujet) ? "copie" : "recu/commande" }));
    sortie.push({ numero, boutique: b, heure: new Date(s.created * 1000).toISOString(), panier: (s.metadata && s.metadata.panier) || "",
      total: s.amount_total, marques, envoi, courriels_boutique: courriels });
  }
  return { depuis: new Date(t0 * 1000).toISOString(), achat_auto: cc.achatAuto(), ventes: sortie };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const ok = autorise(req);
  if (ok === null) return res.status(404).json({ erreur: "introuvable" });
  if (!ok) return res.status(401).json({ erreur: "mot de passe" });
  if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
  let b;
  try { b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}; } catch (e) { return res.status(400).json({ erreur: "json" }); }
  try {
    if (b.chercher) return res.json(await chercher(String(b.chercher).slice(0, 80)));
    if (b.etiquettes_depuis) return res.json(await etiquettesDepuis(String(b.etiquettes_depuis).slice(0, 40)));
    if (b.depuis) return res.json(await listeDepuis(String(b.depuis).slice(0, 40)));
    if (/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(String(b.copie || ""))) return res.json(await copie(b.copie));
    return res.status(400).json({ erreur: "demande" });
  } catch (e) {
    return res.status(500).json({ erreur: W.propre(e.message) });
  }
};
module.exports.COPIE = COPIE;
