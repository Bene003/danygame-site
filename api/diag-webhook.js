// GET/POST /api/diag-webhook — diagnostic des reçus Dany Game (07/12, achat test sans courriel).
// PROTÉGÉ : mot de passe = variable Vercel DIAG_CLE (le navigateur le demande : nom d'utilisateur au choix). Sans
// DIAG_CLE, la page n'existe pas (404). Ne montre AUCUNE donnée personnelle ni clé : seulement des oui/non, des adresses de
// webhook, des numéros de commande et des identifiants de session.
//   GET  → réglages vus, points de webhook Stripe (adresse, état, événements), 5 dernières ventes Dany Game (payée ?
//          reçus envoyés ?), événements Stripe encore en attente de livraison, état de Brevo (clé, expéditeur validé).
//   POST { rejouer: "cs_live_…" } → rejoue le traitement de CETTE session (reçus manquants seulement : les marques
//          « une seule fois » empêchent tout doublon), sans nouveau paiement.
//   POST { rejouer: "cs_live_…", forcer: true } → renvoie les reçus même si la marque dit « déjà envoyé » (cas d'un
//          courriel accepté par Brevo mais jamais arrivé).
const W = require("./stripe-webhook.js");
const { fetchReessai } = require("./_reessai.js");
const CONFIG = require("./_config.js");

// base64 → texte, sans Buffer (pareil partout) ; comparaison à temps constant, sans crypto (pareil partout).
function de64(b) {
  const T = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let bits = 0, n = 0, octets = [];
  for (const ch of String(b).replace(/=+$/, "")) {
    const v = T.indexOf(ch); if (v < 0) return "";
    bits = (bits << 6) | v; n += 6;
    if (n >= 8) { n -= 8; octets.push((bits >> n) & 255); }
  }
  try { return decodeURIComponent(octets.map((o) => "%" + o.toString(16).padStart(2, "0")).join("")); } catch (e) { return ""; }
}
function egal(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

function autorise(req) {
  const cle = String(process.env.DIAG_CLE || "").trim();
  if (cle.length < 12) return null;                                  // désactivé tant qu'il n'y a pas de vraie clé
  const h = String((req.headers && req.headers.authorization) || "");
  let donne = "";
  if (/^Basic /i.test(h)) donne = de64(h.slice(6).trim()).split(":").slice(1).join(":");
  else if (/^Bearer /i.test(h)) donne = h.slice(7).trim();
  return !!donne && egal(donne, cle);
}

const numero = (id) => "DG-" + String(id || "").slice(-8).toUpperCase();

async function brevoEtat() {
  const cle = String(process.env.BREVO_API_KEY || "").trim(), exp = String(process.env.BREVO_EXPEDITEUR || "").trim().toLowerCase();
  if (!cle) return { cle: false };
  try {
    const r = await fetchReessai("https://api.brevo.com/v3/senders", { headers: { "api-key": cle, Accept: "application/json" } }, { essais: 1, limite: 6000 });
    if (!r.ok) return { cle: true, reponse: r.status, cle_acceptee: false };
    const d = await r.json();
    const s = (d.senders || []).find((x) => String(x.email || "").toLowerCase() === exp);
    return { cle: true, cle_acceptee: true, expediteur_connu: !!s, expediteur_actif: !!(s && s.active) };
  } catch (e) { return { cle: true, erreur: "Brevo injoignable" }; }
}

async function etat(req) {
  const sortie = { reglages: require("./paiement.js").etatReglages(), hote: req.headers.host || "" };
  try {
    const w = await W.stripe("webhook_endpoints", [["limit", "20"]]);
    sortie.points_webhook = (w.data || []).map((x) => ({
      url: x.url, statut: x.status, evenements: x.enabled_events,
      vers_ce_site: /\/api\/stripe-webhook\/?$/.test(x.url) && x.url.indexOf("//" + (req.headers.host || "?") + "/") > 0,
      dany_game: /danygame/.test(x.url),
    }));
  } catch (e) { sortie.points_webhook = { erreur: W.propre(e.message) }; }
  try {
    const l = await W.stripe("checkout/sessions", [["limit", "30"], ["expand[]", "data.payment_intent"]]);
    sortie.ventes = (l.data || []).filter(W.pourNous).slice(0, 5).map((s) => {
      const m = (s.payment_intent && s.payment_intent.metadata) || {};
      return { numero: numero(s.id), session: s.id, statut: s.status, payee: s.payment_status === "paid",
        cree_le: new Date((s.created || 0) * 1000).toISOString(),
        recu_client: !!m.recu_envoye, recu_boutique: !!m.recu_boutique, recu_client_popndance: !!m.recu_envoye_nb, recu_boutique_popndance: !!m.recu_boutique_nb,
        chitchats_envoi: m.chitchats || null, chitchats_etiquette: !!m.chitchats_etiquette, etiquette_envoyee: !!m.etiquette_envoyee, suivi_client: !!m.suivi_envoye };
    });
  } catch (e) { sortie.ventes = { erreur: W.propre(e.message) }; }
  try {
    const ev = await W.stripe("events", [["limit", "20"], ["type", "checkout.session.completed"]]);
    sortie.evenements = (ev.data || []).filter((e) => W.pourNous(e.data && e.data.object)).slice(0, 5)
      .map((e) => ({ numero: numero(e.data.object.id), en_attente_de_livraison: e.pending_webhooks || 0, cree_le: new Date((e.created || 0) * 1000).toISOString() }));
  } catch (e) { sortie.evenements = { erreur: W.propre(e.message) }; }
  sortie.brevo = await brevoEtat();
  const cc = require("./_chitchats.js");
  sortie.chitchats = { actif_config: CONFIG.CHITCHATS_ACTIF === true, cles: cc.actif(), achat: cc.achatAuto() ? "automatique (étiquette payée)" : "manuel (rien n'est payé)" };
  sortie.boutique = { adresses: require("./_recu_boutique.js").BOUTIQUES().length };
  return sortie;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const ok = autorise(req);
  if (ok === null) return res.status(404).json({ erreur: "introuvable" });
  if (!ok) { res.setHeader("WWW-Authenticate", 'Basic realm="diagnostic Dany Game", charset="UTF-8"'); return res.status(401).json({ erreur: "mot de passe" }); }
  try {
    if (req.method === "GET") return res.json(await etat(req));
    if (req.method === "POST") {
      const corps = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      const id = String(corps.rejouer || "");
      if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(id)) return res.status(400).json({ erreur: "session" });
      const r = await W.traiter(id, { forcer: corps.forcer === true });
      return res.json(r.ignore ? { ignore: r.ignore } : r);
    }
    return res.status(405).json({ erreur: "méthode" });
  } catch (e) {
    return res.status(500).json({ erreur: W.propre(e.message) });
  }
};
module.exports.autorise = autorise;
