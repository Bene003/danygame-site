// POST /api/recu-manuel — reçu de paiement d'une commande de l'ANCIENNE boutique WooCommerce (07/12, l'utilisateur
// via le superviseur). PROTÉGÉ par DIAG_CLE (comme /api/diag-webhook ; sans DIAG_CLE la route n'existe pas : 404).
// - Seulement les commandes de la liste COMMANDES ci-dessous (articles, livraison, total payé et date fixés ici) :
//   impossible d'envoyer autre chose. Prix du catalogue, TPS 5 % et TVQ 9,975 % recalculés ; si le total ne tombe pas
//   EXACTEMENT sur le total payé, rien ne part.
// - Aucun paiement, aucune étiquette Chit Chats : un courriel Brevo, c'est tout.
// - Les données de la cliente (nom, courriel, adresse) arrivent dans le corps de la demande, JAMAIS dans le code ni
//   dans les journaux.
// - Une seule fois : chaque commande a sa clé d'idempotence, posée en étiquette Brevo (« dg-recu-manuel-<clé> »). Avant
//   d'envoyer, on demande à Brevo si un courriel porte déjà cette étiquette ; si oui, ou si Brevo ne peut pas répondre,
//   rien ne part.
// Corps : { cle, prenom, nom, courriel, adresse: [lignes], numero? (numéro WooCommerce), essai?: true (aperçu sans envoi) }
const { autorise } = require("./diag-webhook.js");
const W = require("./stripe-webhook.js");
const { construire } = require("./_recu.js");
const { CATALOGUE } = require("./_catalogue.js");
const boutique = require("./_recu_boutique.js");
const { fetchReessai } = require("./_reessai.js");

const PRIX_JEU_WOOCOMMERCE = 1895;              // le prix d'un jeu sur l'ancienne boutique (jusqu'au 22/12 sur le nouveau site aussi)
const COMMANDES = {
  "wc-2026-12-04-runner100x2": { articles: [{ id: "runner-100", qte: 2, image: "/img/courriel/runner-100.png" }], livraison: 0, total: 4358, date: Date.UTC(2026, 11, 4, 17) / 1000 },
};
const ENTREPRISE = { nom: "Ready Go Game (10985139 Canada Inc.)", adresse: "1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6" };
// Logo, photos et liens du courriel : l'adresse Vercel, qui répond tout de suite, même pendant la bascule du domaine.
const IMAGES = "https://danygame-site.vercel.app";
const courrielValide = (s) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(String(s || ""));

// La commande complète, avec taxes recalculées en cents entiers (TPS 5 %, TVQ 9,975 %, arrondi au cent).
function montants(def) {
  // 22/12 : les jeux passent à 24,95 $, mais ces commandes WooCommerce ont été PAYÉES 18,95 $ : leur prix d'alors
  const prixAlors = (id) => (CATALOGUE[id].type === "peluche" ? CATALOGUE[id].prix : PRIX_JEU_WOOCOMMERCE);
  const articles = def.articles.map((a) => ({ id: a.id, nom: CATALOGUE[a.id].nom, qte: a.qte, total: prixAlors(a.id) * a.qte,
    image: a.image ? IMAGES + a.image : undefined }));
  const sous = articles.reduce((t, a) => t + a.total, 0);
  const base = sous + def.livraison;
  const tps = Math.round(base * 5 / 100), tvq = Math.round(base * 9975 / 100000);
  return { articles, sous_total: sous, livraison: def.livraison, taxes: [{ nom: "TPS (5 %)", montant: tps }, { nom: "TVQ (9,975 %)", montant: tvq }], total: base + tps + tvq };
}

async function dejaEnvoye(etiquette) {
  const cle = String(process.env.BREVO_API_KEY || "").trim();
  const r = await fetchReessai("https://api.brevo.com/v3/smtp/statistics/events?limit=10&days=90&tags=" + encodeURIComponent(etiquette),
    { headers: { "api-key": cle, Accept: "application/json" } }, { essais: 2, limite: 8000 });
  if (!r.ok) throw new Error("Brevo ne peut pas dire si le reçu est déjà parti (" + r.status + ") : rien n'est envoyé");
  const d = await r.json();
  return (d.events || []).length > 0;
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
  const def = COMMANDES[String(b.cle || "")];
  if (!def) return res.status(400).json({ erreur: "commande inconnue" });
  const m = montants(def);
  if (m.total !== def.total) return res.status(409).json({ erreur: "le calcul ne tombe pas sur le total payé", calcule: m.total, paye: def.total });
  if (!courrielValide(b.courriel) || !String(b.prenom || "").trim() || !Array.isArray(b.adresse) || !b.adresse.length)
    return res.status(400).json({ erreur: "cliente incomplète (prénom, courriel, adresse)" });
  const numero = /^\d{1,10}$/.test(String(b.numero || "")) ? String(b.numero) : "du 4 décembre 2026";
  const c = Object.assign({ numero, date: def.date, prenom: String(b.prenom).trim().slice(0, 60), nom: String(b.nom || "").trim().slice(0, 120),
    courriel: String(b.courriel).trim(), adresse: b.adresse.map((l) => String(l).slice(0, 120)).slice(0, 8) }, m);
  const entreprise = Object.assign({ tps: process.env.NUMERO_TPS, tvq: process.env.NUMERO_TVQ }, ENTREPRISE);
  const recu = construire({ commande: c, site: IMAGES, entreprise });   // logo et liens : l'adresse Vercel (301 vers le domaine après la bascule)
  const etiquette = "dg-recu-manuel-" + b.cle;
  const copies = boutique.BOUTIQUES().filter((x) => x.toLowerCase() !== c.courriel.toLowerCase());
  if (b.essai === true) return res.json({ essai: true, sujet: recu.sujet, total: m.total, taxes: m.taxes, copies: copies.length, html: recu.html });
  try {
    if (await dejaEnvoye(etiquette)) return res.status(409).json({ erreur: "déjà envoyé", cle: b.cle });
    const expediteur = String(process.env.BREVO_EXPEDITEUR || "").trim();
    await W.brevo({ sender: { name: "Dany Game Collection", email: expediteur }, to: [{ email: c.courriel, name: c.nom || undefined }],
      bcc: copies.length ? copies.map((email) => ({ email })) : undefined,
      replyTo: { email: boutique.BOUTIQUE() || expediteur, name: "Dany Game Collection" },
      subject: recu.sujet, htmlContent: recu.html, textContent: recu.texte, tags: ["dg-recu-manuel", etiquette] });
    console.log("recu-manuel: envoyé", b.cle, "copies:", copies.length);
    return res.json({ ok: true, envoye: true, cle: b.cle, total: m.total, copies: copies.length });
  } catch (e) {
    console.error("recu-manuel:", W.propre(e.message));
    return res.status(500).json({ erreur: W.propre(e.message) });
  }
};
module.exports.montants = montants;
module.exports.COMMANDES = COMMANDES;
