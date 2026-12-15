// 15/12 (l'utilisateur : écrire à tous les clients d'il y a 5 jours ou plus pour demander un avis). Le COMPTE avant tout
// envoi, en LECTURE SEULE, pour popndance ET danygame (même compte Stripe, Brevo et Chit Chats). Aucun envoi, aucune
// marque posée. La sortie ne contient QUE des nombres et des dates : jamais un nom, un courriel ni un n° de commande.
// Appelé par /api/diag-commandes?avis=1 (protégé par DIAG_CLE).
const W = require("./stripe-webhook.js");
const R = require("./_registre.js");
const chitchats = require("./_chitchats.js");
const boutique = require("./_recu_boutique.js");
const { fetchReessai } = require("./_reessai.js");

const JOUR = 86400;
const DEBUT = "2026-10-01";                              // avant l'ouverture des deux sites en code
const net = (c) => String(c || "").trim().toLowerCase();

async function ventes() {
  const toutes = [];
  let apres = null, complet = false;
  for (let i = 0; i < 20; i++) {
    const p = [["status", "complete"], ["created[gte]", String(Date.parse(DEBUT) / 1000)], ["limit", "100"], ["expand[]", "data.payment_intent.latest_charge"]];
    if (apres) p.push(["starting_after", apres]);
    const l = await W.stripe("checkout/sessions", p), d = (l && l.data) || [];
    toutes.push(...d);
    if (!l.has_more || !d.length) { complet = true; break; }
    apres = d[d.length - 1].id;
  }
  return { toutes, complet };
}

async function lireBrevo(chemin) {
  const r = await fetchReessai("https://api.brevo.com/v3/" + chemin,
    { headers: { "api-key": String(process.env.BREVO_API_KEY || "").trim(), Accept: "application/json" } }, { essais: 2, limite: 9000 });
  if (!r.ok) throw new Error("Brevo " + r.status);
  return (await r.json()) || {};
}
async function evenements(filtre, depuis, fin) {
  const tous = [];
  for (let off = 0; off < 25000; off += 2500) {
    const l = (await lireBrevo(`smtp/statistics/events?limit=2500&offset=${off}&startDate=${depuis}&endDate=${fin}&sort=desc&${filtre}`)).events || [];
    tous.push(...l);
    if (l.length < 2500) break;
  }
  return tous;
}
// Ceux à qui Brevo n'écrit plus (désabonnés, plaintes, adresses mortes). Un « STOP » répondu par courriel arrive dans la
// boîte info@ : il n'est PAS ici, il faut le chercher à la main.
async function bloques() {
  const s = new Set();
  for (let off = 0; off < 5000; off += 100) {
    const l = (await lireBrevo(`smtp/blockedContacts?limit=100&offset=${off}`)).contacts || [];
    l.forEach((c) => s.add(net(c.email)));
    if (l.length < 100) break;
  }
  return s;
}

// Fonction pure : tout ce qui a été lu → les nombres.
function compter({ sessions, envois, avis, recusWC, stop, maintenant }) {
  const parId = {}, parWC = {};
  envois.forEach((e) => {
    parId[String(e.id)] = e;
    const m = /^(?:WC-)?(\d{3,6})$/.exec(String(e.order_id || "").trim());
    if (m) parWC[m[1]] = parWC[m[1]] && parWC[m[1]].status === "delivered" ? parWC[m[1]] : e;
  });
  const etapeDe = (e) => (e ? chitchats.etape(e.status) : "sans_envoi");
  const demandes = new Set(avis.filter((e) => e.event === "requests").map((e) => net(e.email)));
  const ecartes = { tests: 0, remboursees: 0, sans_courriel: 0, moins_de_5_jours: 0 };
  const commandes = [];
  for (const s of sessions) {
    if (s.payment_status !== "paid") continue;
    const det = s.customer_details || {}, pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : {}, m = pi.metadata || {};
    if (s.livemode === false || R.estTest(det.name, s.shipping_details && s.shipping_details.name)) { ecartes.tests++; continue; }
    if (R.rembourse(pi)) { ecartes.remboursees++; continue; }
    if (!net(det.email)) { ecartes.sans_courriel++; continue; }
    if (maintenant - s.created < 5 * JOUR) { ecartes.moins_de_5_jours++; continue; }
    const panier = String((s.metadata && s.metadata.panier) || ""), pop = R.siteDe(s) !== "Dany Game";
    const peluche = pop ? /(^|\.)(toby|bongo|bamboo|leon|missbella)-/.test(panier) : /(^|\.)peluche-/.test(panier);
    const jeu = /(^|\.)(dragonsdeal|runner-100|miss-cucaracha|poulet-bbq)-/.test(panier);
    commandes.push({ client: net(det.email), site: pop ? "popndance" : "danygame", jours: Math.floor((maintenant - s.created) / JOUR),
      genre: peluche && jeu ? "mixte" : peluche ? "peluches" : jeu ? "jeux" : "inconnu", demande: !!m.avis_demande,
      etape: etapeDe(m.chitchats && m.chitchats !== "cree" ? parId[String(m.chitchats)] : null) });
  }
  // l'ancienne boutique WooCommerce (avant le 07/12) : connue seulement par les reçus envoyés, étiquette dg-recu-wc-<n°>
  const vusWC = new Set(), anous = new Set([...boutique.BOUTIQUES(), process.env.BREVO_EXPEDITEUR, "info@novabellax7.com"].map(net).filter(Boolean));
  for (const e of recusWC) {
    // Brevo rend les étiquettes tantôt en liste (tags), tantôt en un seul texte (tag : '["dg-recu-wc","dg-recu-wc-4180"]')
    const t = /dg-recu-wc-(\d{3,6})(?!\d)/.exec(JSON.stringify([e.tags || "", e.tag || ""]));
    if (!t || vusWC.has(t[1]) || t[1] === "4173" || !net(e.email) || anous.has(net(e.email))) continue;      // la boutique reçoit une copie cachée de chaque reçu
    vusWC.add(t[1]);
    commandes.push({ client: net(e.email), site: "danygame", jours: null, genre: "jeux", demande: false, ancienne: true, etape: etapeDe(parWC[t[1]]) });
  }
  // les clients dont l'étiquette est achetée mais à qui le numéro de suivi n'a jamais été envoyé (metadata.suivi_envoye)
  const sansSuivi = { popndance: 0, danygame: 0 };
  for (const s of sessions) {
    const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : {}, m = pi.metadata || {}, det = s.customer_details || {};
    if (s.payment_status !== "paid" || s.livemode === false || R.estTest(det.name, s.shipping_details && s.shipping_details.name) || R.rembourse(pi)) continue;
    if (m.chitchats_etiquette && !m.suivi_envoye) sansSuivi[R.siteDe(s) === "Dany Game" ? "danygame" : "popndance"]++;
  }
  const groupe = (l) => {
    const clients = new Map();
    l.forEach((c) => { if (!clients.has(c.client)) clients.set(c.client, []); clients.get(c.client).push(c); });
    const n = { commandes: l.length, clients: clients.size, clients_tout_livre: 0, clients_une_partie_livree: 0, clients_rien_livre: 0,
      deja_demande: 0, stop_ou_bloques: 0, a_ecrire: 0, a_ecrire_dont_livres: 0, a_ecrire_dont_pas_livres: 0 };
    for (const [c, cs] of clients) {
      const livres = cs.filter((x) => x.etape === "livre").length;
      n[livres === cs.length ? "clients_tout_livre" : livres ? "clients_une_partie_livree" : "clients_rien_livre"]++;
      const deja = demandes.has(c) || cs.some((x) => x.demande);
      if (deja) n.deja_demande++;
      else if (stop.has(c)) n.stop_ou_bloques++;
      else { n.a_ecrire++; n[livres ? "a_ecrire_dont_livres" : "a_ecrire_dont_pas_livres"]++; }
    }
    n.etapes = {};
    l.forEach((c) => { n.etapes[c.etape] = (n.etapes[c.etape] || 0) + 1; });
    return n;
  };
  const genres = (site) => ["peluches", "jeux", "mixte", "inconnu"].reduce((o, g) => {
    const l = commandes.filter((c) => c.site === site && c.genre === g);
    if (l.length) o[g] = groupe(l);
    return o;
  }, {});
  const messages = (type) => new Set(avis.filter((e) => type.includes(e.event)).map((e) => e.messageId || net(e.email))).size;
  const parJour = {};
  avis.filter((e) => e.event === "requests").forEach((e) => { const j = String(e.date || "").slice(0, 10); parJour[j] = (parJour[j] || 0) + 1; });
  return {
    demandes_avis: { envoyees: messages(["requests"]), remises: messages(["delivered"]), ouvertes: messages(["opened", "loadedByProxy", "uniqueOpened"]),
      cliquees: messages(["clicks"]), refusees: messages(["hardBounces", "softBounces", "blocked", "invalid", "spam", "error"]), par_jour: parJour,
      notees_sur_stripe: sessions.filter((s) => s.payment_intent && s.payment_intent.metadata && s.payment_intent.metadata.avis_demande).length },
    ecartes,
    numero_de_suivi_jamais_envoye: sansSuivi,
    recus_ancienne_boutique_lus: recusWC.length,
    ensemble: groupe(commandes),
    popndance: Object.assign(groupe(commandes.filter((c) => c.site === "popndance")), { par_genre: genres("popndance") }),
    danygame: Object.assign(groupe(commandes.filter((c) => c.site === "danygame")), { par_genre: genres("danygame"),
      dont_ancienne_boutique: commandes.filter((c) => c.ancienne).length }),
    plus_de_21_jours_jamais_demandes: new Set(commandes.filter((c) => c.jours > 21 && !c.demande && !demandes.has(c.client)).map((c) => c.client)).size,
  };
}

async function compteAvis(maintenant = Math.floor(Date.now() / 1000)) {
  const fin = new Date(maintenant * 1000).toISOString().slice(0, 10);
  const [v, envois, avis, recusWC, stop, relance2] = await Promise.all([
    ventes(), chitchats.actif() ? chitchats.listerEnvois(DEBUT) : [], evenements("tags=avis", "2026-12-01", fin),
    evenements("tags=dg-recu-wc&event=requests", "2026-12-01", fin), bloques(),
    evenements("tags=relance2&event=requests", "2026-12-01", fin)]);
  const jours = new Set(relance2.map((e) => String(e.date || "").slice(0, 10)));
  return Object.assign({ lu_le: new Date(maintenant * 1000).toISOString(), stripe_complet: v.complet, envois_chitchats: envois.length },
    compter({ sessions: v.toutes, envois, avis, recusWC, stop, maintenant }),
    { robot: { relances2_envoyees: relance2.length, jours_avec_relance2: [...jours].sort() } });
}

module.exports = { compter, compteAvis };
