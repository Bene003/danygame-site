// 15/12 (l'utilisateur) : la demande d'avis pour les JEUX Dany Game, envoyée chaque jour par le cron (registre?action=avis).
// ÉTEINTE tant que AVIS_ACTIF vaut false dans _config.js : rien n'est lu, rien ne part.
//   - commandes payées il y a 5 à 45 jours, dès que le colis est livré (Chit Chats) ; jamais confirmé livré : 30 jours
//     après l'achat, avec un texte qui ne dit pas « livré » ;
//   - une commande avec une peluche est laissée au robot de Pop’nDance (il lit aussi les ventes d'ici) ;
//   - l'ancienne boutique WooCommerce : les reçus « dg-recu-wc-<n°> », seulement quand le colis « WC-<n°> » est livré ;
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

async function droit(courriel) {
  const r = await lireBrevo("smtp/statistics/events?limit=5&days=90&tags=avis&email=" + encodeURIComponent(courriel));
  if (!r.ok) throw new Error("Brevo " + r.status);
  if ((((await r.json()) || {}).events || []).length) return "deja";
  const c = await lireBrevo("contacts/" + encodeURIComponent(courriel));
  if (c.status === 404) return "oui";
  if (!c.ok) throw new Error("Brevo " + c.status);
  return ((await c.json()) || {}).emailBlacklisted ? "stop" : "oui";
}

// Le courriel de chaque commande WC : d'abord celui du SUIVI (envoyé à la cliente seule ; seul repère pour 4177, dont le reçu
// est parti à la main), sinon celui du reçu. Jamais une adresse de la boutique (elle reçoit des copies des reçus).
async function courrielsWC() {
  const par = {}, anous = new Set([...boutique.BOUTIQUES(), process.env.BREVO_EXPEDITEUR, "info@novabellax7.com"].map(net).filter(Boolean));
  for (const genre of ["dg-suivi-wc", "dg-recu-wc"]) {
    const r = await lireBrevo("smtp/statistics/events?limit=2500&days=90&event=requests&tags=" + genre);
    if (!r.ok) throw new Error("Brevo " + r.status);
    for (const e of ((await r.json()) || {}).events || []) {
      const t = new RegExp(genre + "-(\\d{3,6})(?!\\d)").exec(JSON.stringify([e.tags || "", e.tag || ""])), c = net(e.email);
      if (t && c && !anous.has(c) && !par["WC-" + t[1]]) par["WC-" + t[1]] = c;
    }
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
  const wc = await courrielsWC();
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
      const d = await droit(x.courriel);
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

module.exports = { demandesAvis, droit, net, courrielsWC };
