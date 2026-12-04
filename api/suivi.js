// « Suivre ma commande » (page /suivi/).
//  GET  /api/suivi?s=cs_live_… → lien direct du reçu et du courriel de suivi (l'id de session Stripe est long et
//       impossible à deviner). Gardé 5 min par le CDN.
//  POST /api/suivi { commande: "DG-1A2B3C4D", courriel } → pour ceux qui n'ont pas le lien. Il faut LES DEUX :
//       même réponse « introuvable » si l'un des deux est faux, ou si la commande n'est pas une commande Dany Game.
// Réponse : { commande, date, articles: [{ nom, qte }], etape, numero, lien, evenements } — jamais d'adresse ni de courriel.
// Tant que CHITCHATS_ACTIF=false (api/_config.js, À CONFIRMER), l'étape reste « preparation » : rien n'est lu chez Chit Chats.
const chitchats = require("./_chitchats.js");
const { CATALOGUE } = require("./_catalogue.js");
const CONFIG = require("./_config.js");
const { fetchReessai } = require("./_reessai.js");

async function stripe(chemin, params) {
  const corps = params ? new URLSearchParams(params).toString() : "";
  const r = await fetchReessai("https://api.stripe.com/v1/" + chemin + (corps ? "?" + corps : ""), {
    method: "GET", headers: { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY },
  }, { limite: 8000 });
  const d = await r.json();
  if (!r.ok) throw new Error((d.error && d.error.message) || "Stripe " + r.status);
  return d;
}

const actif = () => CONFIG.CHITCHATS_ACTIF === true && chitchats.actif();
const nous = (s) => !!(s && s.metadata && s.metadata.boutique === CONFIG.BOUTIQUE && s.status === "complete" && s.payment_status === "paid");

function articles(s) {
  return String((s.metadata && s.metadata.panier) || "").split(".").filter(Boolean).map((x) => {
    const i = x.lastIndexOf("-"), id = x.slice(0, i), qte = parseInt(x.slice(i + 1), 10) || 1;
    return { nom: (CATALOGUE[id] && CATALOGUE[id].nom) || id, qte };
  });
}

async function reponse(s) {
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
  const m = (pi && pi.metadata) || {};
  const sortie = { commande: "DG-" + String(s.id).slice(-8).toUpperCase(), date: s.created, articles: articles(s),
    etape: "preparation", numero: "", lien: "", evenements: [] };
  if (actif() && m.chitchats && m.chitchats !== "cree") {
    const e = await chitchats.lireEnvoi(m.chitchats).catch(() => null);
    if (e) {
      sortie.etape = chitchats.etape(e.status);
      sortie.numero = chitchats.numeroSuivi(e);
      sortie.lien = sortie.numero || e.tracking_url ? chitchats.lienSuivi(e, "fr") : "";
      sortie.evenements = chitchats.evenements(e);
      if (sortie.etape === "preparation" && sortie.numero) sortie.etape = "prete";
    }
  }
  return sortie;
}

module.exports = async (req, res) => {
  const q = req.query || {};
  let corps = req.body || {};
  if (typeof corps === "string") { try { corps = JSON.parse(corps || "{}"); } catch (e) { corps = {}; } }
  if (req.method === "GET") {
    const id = String(q.s || "").trim();
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(id)) { res.setHeader("Cache-Control", "no-store"); return res.status(400).json({ erreur: "format" }); }
    if (!process.env.STRIPE_SECRET_KEY) { res.setHeader("Cache-Control", "no-store"); return res.status(503).json({ erreur: "inactif" }); }
    try {
      const s = await stripe("checkout/sessions/" + id, { "expand[]": "payment_intent" }).catch((e) => { if (/no such/i.test(e.message)) return null; throw e; });
      if (!nous(s)) { res.setHeader("Cache-Control", "public, s-maxage=60"); return res.status(404).json({ erreur: "introuvable" }); }
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=60");
      return res.json(await reponse(s));
    } catch (e) {
      console.error("suivi:", e.message);
      res.setHeader("Cache-Control", "no-store");
      return res.status(500).json({ erreur: "serveur" });
    }
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
  const code = String(corps.commande || "").trim().toUpperCase().replace(/^#?\s*DG\s*-?\s*/, "").replace(/\s+/g, "");
  const courriel = String(corps.courriel || "").trim().slice(0, 200);
  if (!/^[A-Z0-9]{8}$/.test(code) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel)) return res.status(400).json({ erreur: "format" });
  if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ erreur: "inactif" });
  try {
    let s = null;
    for (const e of [...new Set([courriel, courriel.toLowerCase()])]) {
      const l = await stripe("checkout/sessions", { "customer_details[email]": e, status: "complete", limit: "100", "expand[]": "data.payment_intent" });
      s = (l.data || []).find((x) => String(x.id).slice(-8).toUpperCase() === code && nous(x));
      if (s) break;
    }
    if (!s) return res.status(404).json({ erreur: "introuvable" });
    return res.json(await reponse(s));
  } catch (e) {
    console.error("suivi:", e.message);
    return res.status(500).json({ erreur: "serveur" });
  }
};
module.exports.articles = articles;
module.exports.nous = nous;
module.exports.actif = actif;
