// GET /api/diag-commandes — 08/12 (l'utilisateur, URGENT) : TRI des 25 commandes WooCommerce « En cours » avant d'envoyer
// reçus et étiquettes. LECTURE SEULE : aucun envoi, aucun achat, aucune écriture.
// PROTÉGÉ par DIAG_CLE (comme /api/diag-webhook ; sans DIAG_CLE la route n'existe pas : 404). Réponse no-store.
// Rend, depuis ?depuis=AAAA-MM-JJ (défaut 2026-12-04) :
//   - chitchats : les envois existants (id, statut, n° de commande, nom et code postal du destinataire, suivi, date, prix) ;
//   - brevo : les courriels transactionnels ENVOYÉS (destinataire, sujet, date, étiquettes).
// Ces données servent au script local ~/Pipeline_video/danygame/tri-commandes.sh, qui les compare au fichier CSV sur le
// Mac et n'écrit que des numéros de commande. Rien n'est gardé ici ni écrit dans les journaux.
const { autorise } = require("./diag-webhook.js");
const chitchats = require("./_chitchats.js");
const { fetchReessai } = require("./_reessai.js");

const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function brevoEnvoyes(depuis) {
  const cle = String(process.env.BREVO_API_KEY || "").trim();
  if (!cle) return { erreur: "pas de clé Brevo" };
  const fin = new Date().toISOString().slice(0, 10), tous = [];
  for (let off = 0; off < 10000; off += 2500) {
    const r = await fetchReessai(`https://api.brevo.com/v3/smtp/statistics/events?limit=2500&offset=${off}&event=requests&startDate=${depuis}&endDate=${fin}&sort=desc`,
      { headers: { "api-key": cle, Accept: "application/json" } }, { essais: 2, limite: 9000 });
    if (!r.ok) return { erreur: "Brevo " + r.status };
    const l = ((await r.json()) || {}).events || [];
    l.forEach((e) => tous.push({ courriel: e.email, sujet: e.subject || "", date: e.date, etiquettes: e.tags || (e.tag ? [e.tag] : []) }));
    if (l.length < 2500) break;
  }
  return tous;
}

// 08/12 : ?boutique=1 — ce que Brevo a fait des courriels envoyés aux adresses de la boutique (copies des reçus) :
// tous les événements (envoyé, remis, rejeté, bloqué, indésirable…) avec la raison, pour savoir pourquoi rien n'arrive.
async function brevoBoutique(depuis) {
  const cle = String(process.env.BREVO_API_KEY || "").trim();
  const fin = new Date().toISOString().slice(0, 10), sortie = {};
  for (const adr of require("./_recu_boutique.js").BOUTIQUES()) {
    const r = await fetchReessai(`https://api.brevo.com/v3/smtp/statistics/events?limit=500&email=${encodeURIComponent(adr)}&startDate=${depuis}&endDate=${fin}&sort=desc`,
      { headers: { "api-key": cle, Accept: "application/json" } }, { essais: 2, limite: 9000 });
    if (!r.ok) { sortie[adr] = { erreur: "Brevo " + r.status }; continue; }
    const l = ((await r.json()) || {}).events || [];
    const compte = {};
    l.forEach((e) => { compte[e.event] = (compte[e.event] || 0) + 1; });
    sortie[adr] = { compte, derniers: l.slice(0, 12).map((e) => ({ evenement: e.event, sujet: e.subject || "", date: e.date, raison: e.reason || "" })) };
  }
  return sortie;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const ok = autorise(req);
  if (ok === null) return res.status(404).json({ erreur: "introuvable" });
  if (!ok) return res.status(401).json({ erreur: "mot de passe" });
  if (req.method !== "GET") return res.status(405).json({ erreur: "méthode" });
  const depuis = DATE.test(String((req.query && req.query.depuis) || "")) ? req.query.depuis : "2026-12-04";
  const sortie = { depuis, lu_le: new Date().toISOString() };
  // 15/12 : ?avis=1 — combien de clients peuvent recevoir une demande d'avis (seulement des nombres, voir _compte_avis.js)
  if (/^(1|oui)$/.test(String((req.query && req.query.avis) || ""))) {
    try { return res.json(await require("./_compte_avis.js").compteAvis()); }
    catch (e) { return res.status(502).json({ erreur: String(e.message).replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[courriel]").slice(0, 160) }); }
  }
  if (/^(1|oui)$/.test(String((req.query && req.query.boutique) || ""))) {
    try { sortie.boutique = await brevoBoutique(depuis); } catch (e) { sortie.boutique = { erreur: String(e.message).slice(0, 200) }; }
    return res.json(sortie);
  }
  try {
    sortie.chitchats = chitchats.actif() ? (await chitchats.listerEnvois(depuis)).map((e) => ({
      id: e.id, statut: e.status, commande: e.order_id || "", nom: e.name || e.to_name || "", code_postal: e.postal_code || e.to_postal_code || "",
      suivi: e.carrier_tracking_code || e.tracking_code || "", cree: e.created_at || "", prix: e.postage_fee || e.purchase_amount || "",
      etiquette: !!e.postage_label_pdf_url })) : { erreur: "Chit Chats pas configuré" };
  } catch (e) { sortie.chitchats = { erreur: String(e.message).slice(0, 200) }; }
  try { sortie.brevo = await brevoEnvoyes(depuis); } catch (e) { sortie.brevo = { erreur: String(e.message).slice(0, 200) }; }
  return res.json(sortie);
};
