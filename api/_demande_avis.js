// 15/12 (l'utilisateur) : la demande d'avis pour les JEUX Dany Game, envoyée chaque jour par le cron (registre?action=avis).
// ÉTEINTE tant que AVIS_ACTIF vaut false dans _config.js, et avant AVIS_DES (4/01/2027) : rien n'est lu, rien ne part.
//   - commandes payées il y a 5 à 45 jours, dès que le colis est livré (Chit Chats) ; jamais confirmé livré : 30 jours
//     après l'achat, avec un texte qui ne dit pas « livré » ;
//   - une commande avec une peluche est laissée au robot de Pop’nDance (il lit aussi les ventes d'ici) ;
//   - l'ancienne boutique WooCommerce : seulement quand le colis « WC-<n°> » est livré ;
//   - UNE demande par personne pour les deux sites (étiquette Brevo « avis »), jamais après un STOP noté dans Brevo, ni pour
//     un test ou une commande remboursée. Si Brevo ne répond pas, rien ne part : on réessaie le lendemain.
const W = require("./stripe-webhook.js");
const R = require("./_registre.js");
const CONFIG = require("./_config.js");
const chitchats = require("./_chitchats.js");
const courriels = require("./_courriels.js");
const boutique = require("./_recu_boutique.js");
const { fetchReessai } = require("./_reessai.js");

const JOUR = 86400, SITE = "https://www.danygamecollection.com", MAX = 40;      // 40 courriels au plus par jour
const net = (c) => String(c || "").trim().toLowerCase();
const lireBrevo = (chemin) => fetchReessai("https://api.brevo.com/v3/" + chemin,
  { headers: { "api-key": String(process.env.BREVO_API_KEY || "").trim(), Accept: "application/json" } }, { essais: 2, limite: 8000 });

// Toutes les personnes déjà sollicitées depuis 90 jours, en UNE lecture. Brevo n'accepte que 5 lectures de cet historique
// par MINUTE (developers.brevo.com/docs/api-limits) : une lecture par cliente bloquait l'essai du 15/12 après 3 clientes.
async function dejaDemandes() {
  const r = await lireBrevo("smtp/statistics/events?limit=2500&days=90&tags=avis");
  if (!r.ok) throw new Error("Brevo " + r.status + " (historique des courriels)");
  const l = ((await r.json()) || {}).events || [];
  if (l.length >= 2500) throw new Error("historique Brevo trop long : lecture incomplète");
  return new Set(l.map((e) => net(e.email)));
}
async function droit(courriel, deja) {
  if (deja.has(courriel)) return "deja";
  const c = await lireBrevo("contacts/" + encodeURIComponent(courriel));
  if (c.status === 404) return "oui";
  if (!c.ok) throw new Error("Brevo " + c.status + " (contact)");
  const x = (await c.json()) || {};
  return x.emailBlacklisted || (x.attributes || {}).DG_STOP ? "stop" : "oui";          // 28/12 : aussi le STOP Dany Game seulement
}

// Le courriel de chaque commande de l'ancienne boutique : celui de son colis Chit Chats (aucune lecture Brevo).
function courrielsWC(envois) {
  const par = {};
  for (const e of envois) {
    const m = /^(?:WC-)?(\d{3,6})$/.exec(String(e.order_id || "").trim()), c = net(e.to_email || e.email);
    if (m && c) par["WC-" + m[1]] = c;
  }
  return par;
}

async function ventes(maintenant) {
  const toutes = [];
  let apres = null;
  for (let i = 0; i < 10; i++) {
    const p = [["status", "complete"], ["created[gte]", String(maintenant - 45 * JOUR)], ["created[lt]", String(maintenant - 5 * JOUR)], ["limit", "100"], ["expand[]", "data.payment_intent.latest_charge"]];
    if (apres) p.push(["starting_after", apres]);
    const l = await W.stripe("checkout/sessions", p), d = (l && l.data) || [];
    toutes.push(...d);
    if (!l.has_more || !d.length) break;
    apres = d[d.length - 1].id;
  }
  return toutes.filter((s) => R.siteDe(s) === "Dany Game" && s.payment_status === "paid" && s.livemode !== false);
}

async function demandesAvis(maintenant = Math.floor(Date.now() / 1000)) {
  if (CONFIG.AVIS_ACTIF !== true) return { etat: "éteint" };
  if (!(maintenant >= CONFIG.AVIS_DES)) return { etat: "attente", des: new Date((CONFIG.AVIS_DES - 5 * 3600) * 1000).toISOString().slice(0, 10) };
  const bilan = { envoyees: 0, deja: 0, stop: 0, pas_livrees: 0, erreurs: 0 }, vus = new Set(), aFaire = [];
  const envois = await chitchats.listerEnvois(new Date((maintenant - 50 * JOUR) * 1000).toISOString().slice(0, 10));
  const livre = (e) => !!e && e.status === "delivered";
  for (const s of await ventes(maintenant)) {
    const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null, det = s.customer_details || {};
    const panier = String((s.metadata && s.metadata.panier) || "");
    if (!pi || !net(det.email) || (pi.metadata || {}).avis_demande || /(^|\.)peluche-/.test(panier)) continue;
    if (R.estTest(det.name, s.shipping_details && s.shipping_details.name) || R.rembourse(pi)) continue;
    const ok = livre(envois.find((e) => String(e.id) === String((pi.metadata || {}).chitchats || "-")));
    if (!ok && maintenant - s.created < 30 * JOUR) { bilan.pas_livrees++; continue; }
    const articles = panier.split(".").map((x) => ({ id: x.slice(0, x.lastIndexOf("-")) })).filter((a) => a.id);
    aFaire.push({ courriel: net(det.email), pi: pi.id, m: { prenom: String(det.name || "").trim().split(/\s+/)[0] || "", articles, livre: ok } });
  }
  const wc = courrielsWC(envois), deja = await dejaDemandes();
  for (const n of Object.keys(wc)) {
    if (n === "WC-4173") continue;                                                         // 4173 : un test de Daniel
    if (!envois.some((x) => livre(x) && "WC-" + String(x.order_id || "").trim().replace(/^WC-/, "") === n)) { bilan.pas_livrees++; continue; }
    aFaire.push({ courriel: wc[n], pi: null, m: { prenom: "", articles: [], generique: true, livre: true } });
  }
  for (const x of aFaire) {
    if (bilan.envoyees >= MAX) break;
    if (vus.has(x.courriel)) { bilan.deja++; continue; }
    vus.add(x.courriel);
    try {
      const d = await droit(x.courriel, deja);
      if (d !== "oui") { bilan[d]++; continue; }
      const c = courriels.avis(Object.assign({ site: SITE, stop: boutique.BOUTIQUE() || process.env.BREVO_EXPEDITEUR }, x.m));
      if (!c) continue;
      const exp = String(process.env.BREVO_EXPEDITEUR || "").trim();
      await W.brevo({ sender: { name: "Dany Game Collection", email: exp }, to: [{ email: x.courriel }],
        replyTo: { email: boutique.BOUTIQUE() || exp, name: "Dany Game Collection" },
        subject: c.sujet, htmlContent: c.html, textContent: c.texte, tags: ["avis", "dg-avis"] });
      bilan.envoyees++;
      if (x.pi) await W.stripe("payment_intents/" + x.pi, { "metadata[avis_demande]": String(maintenant) }, "POST");
    } catch (e) { bilan.erreurs++; }
  }
  return bilan;
}

module.exports = { demandesAvis, dejaDemandes, droit, net, courrielsWC };
