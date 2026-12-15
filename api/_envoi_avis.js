// 15/12 (l'utilisateur) : L'ENVOI UNIQUE des demandes d'avis aux clients dont le colis est livré (popndance, danygame et
// ancienne boutique). Appelé par /api/wc-commandes { action: "avis", numeros: ["NB-…","DG-…","WC-…"], envoyer: true|false }
// ou { action: "avis", exemple: true } (les 2 modèles à notre boîte seulement),
// protégé par DIAG_CLE, depuis ~/Pipeline_video/danygame/envoi-avis.sh.
//   - ESSAI par défaut : sans « envoyer: true » exactement, rien ne part et rien n'est marqué ;
//   - le Mac n'envoie que des NUMÉROS ; la cliente est retrouvée ici (Stripe, ou le reçu Brevo et Chit Chats pour « WC ») ;
//   - revérifié ici pour chaque commande : payée, 5 jours ou plus, pas un test, pas remboursée, colis LIVRÉ ;
//   - une seule fois par personne, jamais après un STOP noté dans Brevo ; si Brevo ne répond pas, rien ne part ;
//   - marqué (étiquette Brevo « avis » + metadata.avis_demande) : les robots quotidiens ne lui réécriront pas.
// La réponse : des numéros de commande et des états, jamais un nom ni un courriel.
const W = require("./stripe-webhook.js");
const R = require("./_registre.js");
const chitchats = require("./_chitchats.js");
const dany = require("./_courriels.js");
const pop = require("./_courriels_popndance.js");
const boutique = require("./_recu_boutique.js");
const { fetchReessai, seul429 } = require("./_reessai.js");
const { dejaDemandes, droit, net, courrielsWC } = require("./_demande_avis.js");

const JOUR = 86400, NUMERO = /^(?:(?:NB|DG)-[A-Z0-9]{8}|WC-\d{3,6})$/;
const EXCLUS = { "WC-4173": "test" };
// 15/12 (l'utilisateur) : le domaine du courriel de cette commande est mal écrit ; corrigé pour cet envoi seulement.
const DOMAINE_CORRIGE = { "WC-4190": "videotron.ca" };
const LANGUES_APPROUVEES = ["fr"];                        // 15/12 : l'utilisateur a vu et approuvé les modèles français seulement
const PELUCHES = ["toby", "bongo", "bamboo", "leon", "missbella"];
const JEUX = [["dragonsdeal", /dragons? ?deal/i], ["runner-100", /runner ?100/i], ["miss-cucaracha", /cucaracha/i], ["poulet-bbq", /poulet/i]];
const prenomDe = (n) => String(n || "").trim().split(/\s+/)[0] || "";

async function ventes(maintenant) {
  const par = {};
  let apres = null;
  for (let i = 0; i < 10; i++) {
    const p = [["status", "complete"], ["created[gte]", String(maintenant - 60 * JOUR)], ["limit", "100"], ["expand[]", "data.payment_intent.latest_charge"]];
    if (apres) p.push(["starting_after", apres]);
    const l = await W.stripe("checkout/sessions", p), d = (l && l.data) || [];
    d.filter((s) => ["", "popndance", "danygame"].includes(String((s.metadata && s.metadata.boutique) || "").trim().toLowerCase())).forEach((s) => { par[R.numeroDe(s)] = s; });
    if (!l.has_more || !d.length) break;
    apres = d[d.length - 1].id;
  }
  return par;
}

// Une commande → { etat } si on n'écrit pas, ou { courriel, pi, marque, m } (le message prêt).
function preparer(n, { stripe, wc, envois, maintenant }) {
  if (EXCLUS[n]) return { etat: "écartée : " + EXCLUS[n] };
  const SITE = "https://www.danygamecollection.com", POP = "https://www.popndance.com";
  if (n.startsWith("WC-")) {
    const e = envois.find((x) => String(x.order_id || "").trim().replace(/^WC-/, "") === n.slice(3) && x.status === "delivered");
    if (!wc[n]) return { etat: "introuvable" };
    if (!e) return { etat: "pas livrée" };
    const contenu = String(e.description || e.package_contents || ""), articles = JEUX.filter((j) => j[1].test(contenu)).map((j) => ({ id: j[0] }));
    if (R.estTest(e.to_name, e.name)) return { etat: "écartée : test" };
    const courriel = DOMAINE_CORRIGE[n] ? wc[n].split("@")[0] + "@" + DOMAINE_CORRIGE[n] : wc[n];
    return { courriel, marque: "dany", quoi: articles.map((a) => a.id).join("+") || "jeu inconnu", m: dany.avis({ prenom: prenomDe(e.to_name || e.name), articles, generique: true, livre: true, site: SITE, stop: boutique.BOUTIQUE() }) };
  }
  const s = stripe[n];
  if (!s) return { etat: "introuvable" };
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null, det = s.customer_details || {}, meta = (pi && pi.metadata) || {};
  if (!pi || s.payment_status !== "paid" || s.livemode === false) return { etat: "pas payée" };
  if (R.estTest(det.name, s.shipping_details && s.shipping_details.name)) return { etat: "écartée : test" };
  if (R.rembourse(pi)) return { etat: "écartée : remboursée" };
  if (maintenant - s.created < 5 * JOUR) return { etat: "moins de 5 jours" };
  if (meta.avis_demande) return { etat: "déjà demandé" };
  if (!envois.some((e) => String(e.id) === String(meta.chitchats || "-") && e.status === "delivered")) return { etat: "pas livrée" };
  if (!net(det.email)) return { etat: "sans courriel" };
  const articles = String((s.metadata && s.metadata.panier) || "").split(".").map((x) => ({ id: x.slice(0, x.lastIndexOf("-")).replace(/^peluche-/, ""), qte: parseInt(x.slice(x.lastIndexOf("-") + 1), 10) || 1 }));
  const prenom = prenomDe(det.name), base = { courriel: net(det.email), pi: pi.id };
  // une peluche dans la commande → le courriel Pop’nDance (même règle que les robots), sinon celui de Dany Game
  if (articles.some((a) => PELUCHES.includes(a.id))) {
    const lang = ["en", "es"].includes(s.metadata && s.metadata.langue) ? s.metadata.langue : "fr";
    if (!LANGUES_APPROUVEES.includes(lang)) return { etat: "en attente : modèle " + lang + " pas encore approuvé" };
    return Object.assign(base, { marque: "pop", quoi: articles.map((a) => a.id).join("+") + (lang === "fr" ? "" : ", " + lang), m: pop.avis({ lang, prenom, articles, site: POP, livre: true }) });
  }
  return Object.assign(base, { marque: "dany", quoi: articles.map((a) => a.id).join("+"), m: dany.avis({ prenom, articles, livre: true, site: SITE, stop: boutique.BOUTIQUE() }) });
}

// Un exemplaire de chaque modèle, SEULEMENT à notre propre boîte, pour le regarder avant l'envoi (prénom inventé).
async function exemples() {
  const A = "info@novabellax7.com", exp = String(process.env.BREVO_EXPEDITEUR || A).trim();
  const l = [["Pop’nDance", pop.avis({ lang: "fr", prenom: "Julie", articles: [{ id: "toby", qte: 1 }], site: "https://www.popndance.com", livre: true })],
    ["Dany Game Collection", dany.avis({ prenom: "Julie", articles: [{ id: "runner-100" }], site: "https://www.danygamecollection.com", livre: true, stop: boutique.BOUTIQUE() })]];
  for (const [nom, m] of l) {
    await W.brevo({ sender: { name: nom, email: exp }, to: [{ email: A }], subject: "Exemple · " + m.sujet, htmlContent: m.html, textContent: m.texte, tags: ["exemple-avis"] });
  }
  return { exemples: l.length };
}

// UNE seule tentative (W.brevo réessaie après une panne : un courriel déjà accepté partirait deux fois). On ne réessaie que
// sur 429 : Brevo a refusé, rien n'est parti. Panne 5xx ou réseau : on ne sait pas, donc INCERTAIN et on s'arrête.
async function envoyerUneFois(message) {
  let r;
  try {
    r = await fetchReessai("https://api.brevo.com/v3/smtp/email", { method: "POST", body: JSON.stringify(message),
      headers: { "api-key": String(process.env.BREVO_API_KEY || "").trim(), "Content-Type": "application/json", Accept: "application/json" } }, { essais: 3, limite: 8000, reessayer: seul429 });
  } catch (e) { return "INCERTAIN : pas de réponse de Brevo"; }
  if (r.ok) return "envoyé";
  return r.status >= 500 ? "INCERTAIN : Brevo " + r.status : "pas envoyé : refusé par Brevo (" + r.status + ")";
}

async function envoiAvis({ numeros, envoyer, exemple }, maintenant = Math.floor(Date.now() / 1000)) {
  if (exemple === true) return exemples();
  const l = [...new Set((Array.isArray(numeros) ? numeros : []).map(String))];
  if (!l.length || l.length > 15 || l.some((n) => !NUMERO.test(n))) return { erreur: "1 à 15 numéros NB-, DG- ou WC-" };
  const vrai = envoyer === true, vus = new Set(), etats = {};
  let stripe, envois, deja;
  try { [stripe, envois, deja] = [await ventes(maintenant), await chitchats.listerEnvois("2026-11-01"), await dejaDemandes()]; }
  catch (e) { return { erreur: W.propre(e.message), rien_parti: true }; }                // avant tout envoi : on peut relancer
  const wc = courrielsWC(envois);
  for (const n of l) {
    let parti = false;
    try {
      const x = preparer(n, { stripe, wc, envois, maintenant });
      if (x.etat || !x.m) { etats[n] = x.etat || "rien à demander"; continue; }
      if (vus.has(x.courriel)) { etats[n] = "même personne"; continue; }
      vus.add(x.courriel);
      const d = await droit(x.courriel, deja);
      if (d !== "oui") { etats[n] = d === "deja" ? "déjà demandé" : "STOP"; continue; }
      const nom = x.marque === "pop" ? "Pop’nDance" : "Dany Game Collection", exp = String(process.env.BREVO_EXPEDITEUR || "info@novabellax7.com").trim();
      if (!vrai) { etats[n] = "à envoyer (" + nom + " : " + x.quoi + ")"; continue; }
      parti = true;
      const r = await envoyerUneFois({ sender: { name: nom, email: exp }, to: [{ email: x.courriel }],
        replyTo: { email: x.marque === "pop" ? "info@novabellax7.com" : boutique.BOUTIQUE() || exp, name: nom },
        subject: x.m.sujet, htmlContent: x.m.html, textContent: x.m.texte, tags: ["avis", "avis-unique"] });
      if (r !== "envoyé") { etats[n] = r; if (r.startsWith("INCERTAIN")) break; continue; }
      etats[n] = "envoyé (" + nom + " : " + x.quoi + ")";
      if (x.pi) await W.stripe("payment_intents/" + x.pi, { "metadata[avis_demande]": String(maintenant) }, "POST").catch(() => { etats[n] += ", marque Stripe manquante"; });
    } catch (e) { etats[n] = (parti ? "INCERTAIN : " : "pas envoyé : ") + W.propre(e.message); if (parti) break; }
  }
  return { essai: !vrai, etats };
}

module.exports = { envoiAvis };
