// Paiement Dany Game Collection (fonction Vercel), étape 2 du panier : session Stripe Checkout intégrée à la page.
//  GET  /api/paiement                  → { ouvert, cle } : la vente est-elle ouverte, et la clé PUBLIQUE Stripe
//  POST /api/paiement { articles }     → { clientSecret, cle } ; 503 { erreur: "bientot" } tant que la vente est fermée
//  GET  /api/paiement?session_id=…     → { statut, numero } pour la page de remerciement (sessions Dany Game seulement)
// Les prix et le stock viennent de api/_catalogue.js, JAMAIS du navigateur. Chaque session porte metadata.boutique=danygame.
// 05/12 : les peluches Pop’nDance s'achètent aussi ici, avec les jeux (même session, même colis). Leur prix suit la promo
// réelle de Pop’nDance (api/_peluches.js) ; metadata.peluches = nombre de peluches (pour le compteur de la promo).
// Variables Vercel : STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_TAXES=1 (Stripe Tax, même réglage que Pop’nDance).
// 29/12 : DG_CODES_LIVRAISON = les codes « livraison gratuite » (séparés par des virgules). Voir codesLivraison plus bas.
//  POST /api/paiement { action: "code", code } → { ok, message } : le code est-il bon ? (rien n'est créé)
//  POST /api/paiement { articles, code }       → la session au port 0 $ si le code est (encore) bon, sinon au prix normal
const crypto = require("crypto");
const { fetchReessai } = require("./_reessai.js");
const { CATALOGUE } = require("./_catalogue.js");
const CONFIG = require("./_config.js");
const { frais, LIVRAISON } = require("./_livraison.js");
const PELUCHES = require("./_peluches.js");
const LOTS = require("./_lots_jeux.js");

async function stripe(chemin, params, methode = "POST", reessai = { essais: 6, limite: 20000 }) {
  const corps = params ? new URLSearchParams(params).toString() : undefined;
  const entetes = { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded" };
  if (methode === "POST") entetes["Idempotency-Key"] = crypto.randomUUID();
  const r = await fetchReessai("https://api.stripe.com/v1/" + chemin + (methode === "GET" && corps ? "?" + corps : ""), {
    method: methode, headers: entetes, body: methode === "POST" ? corps : undefined,
  }, reessai);
  const d = await r.json();
  if (!r.ok) throw new Error((d.error && d.error.message) || "Stripe " + r.status);
  return d;
}

// Le panier du navigateur → les lignes valides : produit connu, en stock, quantité entière de 1 à MAX_PAR_JEU,
// un même jeu une seule fois. Renvoie { articles } ou { erreur }.
function nettoyer(brut) {
  const vu = {}, articles = [];
  for (const a of Array.isArray(brut) ? brut.slice(0, 20) : []) {
    if (!a || typeof a.id !== "string" || !Object.prototype.hasOwnProperty.call(CATALOGUE, a.id) || vu[a.id]) continue;
    const qte = Number(a.qte);
    if (!Number.isInteger(qte) || qte < 1) continue;
    if (!CATALOGUE[a.id].stock) return { erreur: "rupture", id: a.id,                       // 08/12 : message clair
      message: CATALOGUE[a.id].nom + " : " + (CATALOGUE[a.id].rupture || "rupture de stock").replace(/^Rupture/, "rupture") +
        ". Retirez-le du panier pour payer le reste." };
    vu[a.id] = true;
    articles.push({ id: a.id, qte: Math.min(qte, CONFIG.MAX_PAR_JEU) });
  }
  return articles.length ? { articles } : { erreur: "panier vide" };
}

const estPeluche = (id) => CATALOGUE[id] && CATALOGUE[id].type === "peluche";

// ---- 29/12 (Sam) : les codes promo « livraison gratuite ».
// Les codes sont dans la variable Vercel DG_CODES_LIVRAISON, séparés par des virgules ; majuscules/minuscules et espaces
// ne comptent pas. Sans variable : pas de case dans le panier. Le navigateur ne voit JAMAIS la liste : il envoie ce que
// le client a tapé, le serveur répond oui ou non, et refait la vérification au moment de créer la session.
// Un code ne sert qu'UNE fois : refusé si un paiement RÉUSSI le porte déjà (recherche Stripe des PaymentIntents).
const FORME_CODE = /^[A-Z0-9_-]{3,40}$/;           // lettres, chiffres, - et _ : rien qui casse la recherche Stripe
const normaliser = (v) => (typeof v === "string" ? v : "").replace(/\s+/g, "").toUpperCase();
function codesLivraison() {
  return String(process.env.DG_CODES_LIVRAISON || "").split(",").map(normaliser).filter((c) => FORME_CODE.test(c));
}
// Comparaison à temps constant : on compare les EMPREINTES (même longueur), octet par octet, sans s'arrêter au 1er écart.
const empreinte = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
function pareil(a, b) {
  const x = empreinte(a), y = empreinte(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i % y.length);
  return d === 0;
}
function codeConnu(saisi) {
  const s = normaliser(saisi);
  let trouve = null;
  for (const c of codesLivraison()) if (pareil(s, c) && FORME_CODE.test(s)) trouve = c;   // on passe toute la liste
  return trouve;
}
// Le frein contre les essais au hasard : 5 essais ratés par 10 minutes par adresse IP (en mémoire de la fonction).
const ESSAIS_MAX = 5, FENETRE_MS = 10 * 60 * 1000, rates = new Map();
const ipDe = (req) => String(((req && req.headers) || {})["x-forwarded-for"] || "").split(",")[0].trim() || "?";
function recents(ip) {
  const t = Date.now(), l = (rates.get(ip) || []).filter((x) => t - x < FENETRE_MS);
  if (l.length) rates.set(ip, l); else rates.delete(ip);
  if (rates.size > 5000) rates.clear();              // garde-fou mémoire
  return l;
}
// Deux paiements en même temps avec le même code : on regarde aussi les sessions Checkout des 2 dernières heures
// (une session expire après 1 h) : OUVERTES (quelqu'un est en train de payer avec ce code) et PAYÉES (la recherche
// Stripe des paiements peut avoir jusqu'à une minute de retard). Le filtre sur metadata.code se fait ici.
// remplace : la session que CE client a ouverte avant (← Panier puis repayer) ; elle seule peut être ignorée, et
// seulement si on arrive à la fermer (expirer). Renvoie { bloque, aFermer } ; lève une erreur si Stripe ne répond pas.
const RE_SESSION = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;
async function sessionsAvecCode(code, remplace) {
  const depuis = String(Math.floor(Date.now() / 1000) - 2 * 3600);
  let bloque = false, aFermer = null;
  for (const statut of ["open", "complete"]) {
    let apres = null, pages = 0;
    for (;;) {
      const l = await stripe("checkout/sessions", { status: statut, "created[gte]": depuis, limit: "100", ...(apres ? { starting_after: apres } : {}) },
        "GET", { essais: 2, limite: 4000 });
      const data = (l && Array.isArray(l.data)) ? l.data : null;
      if (!data) throw new Error("liste des sessions illisible");
      for (const x of data) {
        if (!x || !x.metadata || x.metadata.code !== code) continue;
        if (statut === "open" && remplace && x.id === remplace) aFermer = x.id; else bloque = true;
      }
      if (!l.has_more || !data.length) break;
      if (++pages >= 5) throw new Error("trop de sessions à relire");   // > 500 sessions en 2 h : prudence, code refusé
      apres = data[data.length - 1].id;
    }
  }
  return { bloque, aFermer };
}

// Le code est-il bon ET pas encore utilisé ? → le code (forme propre) ou null. Si Stripe ne répond pas : null (on ne
// donne pas un code peut-être déjà pris) ; le paiement reste possible au prix normal.
// fermer = true seulement au moment de créer la session : on ferme alors l'ancienne session de ce client (remplace).
async function codeValable(saisi, req, remplace = null, fermer = false) {
  if (!codesLivraison().length) return null;
  const ip = ipDe(req);
  if (recents(ip).length >= ESSAIS_MAX) return null;  // trop d'essais ratés : refusé sans rien regarder
  const code = codeConnu(saisi);
  if (!code) { rates.set(ip, recents(ip).concat([Date.now()])); return null; }
  try {
    const r = await stripe("payment_intents/search", { query: `metadata['code']:'${code}' AND status:'succeeded'`, limit: "1" },
      "GET", { essais: 2, limite: 4000 });
    if (!r || !Array.isArray(r.data)) return null;
    if (r.data.length) { rates.set(ip, recents(ip).concat([Date.now()])); return null; }   // déjà utilisé
    const v = await sessionsAvecCode(code, typeof remplace === "string" && RE_SESSION.test(remplace) ? remplace : null);
    if (v.bloque) return null;                         // une autre session (ouverte ou payée) porte déjà ce code
    if (v.aFermer && fermer) await stripe("checkout/sessions/" + encodeURIComponent(v.aFermer) + "/expire", {}, "POST", { essais: 2, limite: 4000 });
    return code;
  } catch (e) {
    console.error("paiement: code promo non vérifié (Stripe)", e.message);
    return null;
  }
}

// Les paramètres de la session Stripe (fonction pure, testée). promo : la promo Pop’nDance est-elle active (peluches).
// 22/12 (QG 1729, campagne des jeux) : la pub d'où vient l'acheteur, jointe à la commande (metadata Stripe), pour le
// relevé par pub. Seulement des noms de pub (lettres, chiffres, - _ .), jamais de donnée personnelle.
function provenance(pub, req) {
  const m = {};
  if (!pub || typeof pub !== "object") return m;
  // 22/12 : témoins acceptés sur le site → l'achat pourra aller à Meta (api/_pub.js), avec l'adresse IP et le navigateur
  // (comme Pop’nDance) ; refusés ou pas de choix → rien de cela n'est gardé.
  if (pub.temoins === "oui") {
    m["metadata[pub]"] = "oui";
    const h = (req && req.headers) || {};
    const ip = String(h["x-forwarded-for"] || "").split(",")[0].trim(), ua = String(h["user-agent"] || "").slice(0, 400);
    if (/^[\d.:a-fA-F]{3,45}$/.test(ip)) m["metadata[ip]"] = ip;
    if (ua) m["metadata[ua]"] = ua;
    // 29/12 : accord donné au bandeau qui nommait aussi TikTok → l'achat pourra aussi aller à TikTok (api/_pub.js)
    if (pub.tiktok === "oui") m["metadata[pub_tt]"] = "oui";
  }
  for (const k of ["utm_source", "utm_campaign", "utm_content"]) {
    // un nom de pub Meta peut avoir des espaces ou des accents (« Runner Noël 1 ») : ramené à « Runner-Noel-1 »
    const v = typeof pub[k] === "string" ? pub[k].normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\w.\-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) : "";
    if (v) m[`metadata[${k}]`] = v;
  }
  return m;
}

// 29/12 : l'identifiant du pixel TikTok (variable Vercel TIKTOK_PIXEL_ID) ; vide ou douteux = TikTok éteint (null).
function tiktokId() {
  const id = String(process.env.TIKTOK_PIXEL_ID || "").trim();
  return /^[A-Za-z0-9]{8,40}$/.test(id) ? id : null;
}

function parametres(articles, hote, taxes, promo = false, pub = null, req = null, code = null) {
  const L = CONFIG.LIVRAISON;
  const prix = (id) => PELUCHES.prixDe(CATALOGUE[id], promo);
  // 22/12 : les jeux en lots automatiques (api/_lots_jeux.js) : une ligne par jeu, au prix réparti du lot ; puis les peluches
  const unites = [];
  articles.filter((a) => !estPeluche(a.id)).forEach((a) => { for (let k = 0; k < a.qte; k++) unites.push(a.id); });
  const ventes = LOTS.lignes(unites).concat(articles.filter((a) => estPeluche(a.id)).map((a) => ({ id: a.id, qte: a.qte, prix: prix(a.id), lot: 0 })));
  const sousTotal = ventes.reduce((s, v) => s + v.prix * v.qte, 0);   // jeux + peluches, avant taxes
  // 5,99 $ sous le seuil (35 $ depuis le 22/12), 0 $ à partir du seuil (avant taxes) ; 0 $ avec un code promo valable (29/12)
  const port = code ? 0 : frais(sousTotal);
  const p = {
    mode: "payment",
    ui_mode: "embedded_page",
    locale: "fr-CA",
    // 07/12 : le paiement se termine DANS le panneau (onComplete, assets/panneau.js) ; /merci/ ne sert que si un moyen
    // de paiement exige une redirection.
    redirect_on_completion: "if_required",
    return_url: hote + "/merci/?session_id={CHECKOUT_SESSION_ID}",
    "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
    "shipping_options[0][shipping_rate_data][fixed_amount][amount]": String(port),
    "shipping_options[0][shipping_rate_data][fixed_amount][currency]": "cad",
    "shipping_options[0][shipping_rate_data][display_name]": code ? "Livraison gratuite (code promo)"
      : port ? `Livraison standard (gratuite dès ${LIVRAISON.gratuit_des / 100} $)` : "Livraison gratuite",
    "phone_number_collection[enabled]": "true",
    "metadata[boutique]": CONFIG.BOUTIQUE,
    "metadata[panier]": articles.map((a) => `${a.id}-${a.qte}`).join("."),
    "metadata[peluches]": String(articles.filter((a) => estPeluche(a.id)).reduce((t, a) => t + a.qte, 0)),
    ...provenance(pub, req),
    "payment_intent_data[metadata][boutique]": CONFIG.BOUTIQUE,
    "payment_intent_data[description]": "Dany Game Collection",
    expires_at: String(Math.floor(Date.now() / 1000) + 3600),
  };
  if (code) { p["metadata[code]"] = code; p["payment_intent_data[metadata][code]"] = code; }   // usage unique
  L.pays.forEach((c, i) => { p[`shipping_address_collection[allowed_countries][${i}]`] = c; });
  if (taxes) {
    p["automatic_tax[enabled]"] = "true";
    p["shipping_options[0][shipping_rate_data][tax_behavior]"] = "exclusive";
  }
  const euros = (c) => (c / 100).toFixed(2).replace(".", ",") + " $";
  ventes.forEach((a, i) => {
    const c = CATALOGUE[a.id];
    p[`line_items[${i}][quantity]`] = String(a.qte);
    p[`line_items[${i}][price_data][currency]`] = "cad";
    p[`line_items[${i}][price_data][unit_amount]`] = String(a.prix);
    p[`line_items[${i}][price_data][product_data][name]`] = c.nom + (a.lot ? ` (lot de ${a.lot} jeux)` : "");
    p[`line_items[${i}][price_data][product_data][description]`] = estPeluche(a.id)
      ? "Peluche Pop’nDance : elle prend vie dans l’appli (code QR sur la peluche)"
      : a.lot ? `Lot de ${a.lot} jeux : ${euros(LOTS.PRIX[a.lot])} au lieu de ${euros(LOTS.PRIX[1] * a.lot)}` : "Jeu de société Dany Game Collection";
    if (a.lot) p[`line_items[${i}][price_data][product_data][metadata][lot_jeux]`] = String(a.lot);
    if (estPeluche(a.id)) p[`line_items[${i}][price_data][product_data][metadata][type]`] = "peluche";
    p[`line_items[${i}][price_data][product_data][metadata][id]`] = a.id;
    p[`line_items[${i}][price_data][product_data][metadata][boutique]`] = CONFIG.BOUTIQUE;
    if (taxes) p[`line_items[${i}][price_data][tax_behavior]`] = "exclusive";
  });
  return p;
}

// 07/12 : ce que la fonction VOIT dans les réglages Vercel, en oui/non seulement (jamais une valeur ni un bout de clé),
// pour vérifier la configuration sans rien afficher de secret. « mode » dit si les clés Stripe sont de test ou réelles.
function etatReglages() {
  const e = process.env, a = (k) => !!String(e[k] || "").trim();
  const sk = String(e.STRIPE_SECRET_KEY || "").trim();
  return {
    vente_ouverte: CONFIG.VENTE_OUVERTE === true,
    cles_stripe: a("STRIPE_SECRET_KEY") && a("STRIPE_PUBLISHABLE_KEY"),
    mode_stripe: /^sk_live_/.test(sk) || /^rk_live_/.test(sk) ? "reel" : /^(sk|rk)_test_/.test(sk) ? "test" : null,
    taxes: ["1", "true"].includes(String(e.STRIPE_TAXES || "").trim().toLowerCase()),
    webhook_secret: a("STRIPE_WEBHOOK_SECRET"),
    brevo: a("BREVO_API_KEY") && a("BREVO_EXPEDITEUR"),
    courriel_boutique: a("COURRIEL_BOUTIQUE"),
    numeros_taxes: a("NUMERO_TPS") && a("NUMERO_TVQ"),
    chitchats: a("CHITCHATS_CLIENT_ID") && a("CHITCHATS_ACCESS_TOKEN"),
    chitchats_achat: ["manuel", "manual", "0", "false", "non"].includes(String(e.CHITCHATS_ACHAT || "").trim().toLowerCase()) ? "manuel" : "automatique",
    adresses_boutique: String(e.COURRIEL_BOUTIQUE || "").split(/[,;]/).filter((x) => /@/.test(x)).length,
  };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const cles = !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PUBLISHABLE_KEY);
  const ouvert = CONFIG.VENTE_OUVERTE === true && cles;
  try {
    if (req.method === "GET" && req.query && req.query.session_id) {
      const id = String(req.query.session_id);
      if (!cles || !/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(id)) return res.status(400).json({ erreur: "session" });
      const s = await stripe("checkout/sessions/" + encodeURIComponent(id), null, "GET");
      if (!s.metadata || s.metadata.boutique !== CONFIG.BOUTIQUE) return res.status(404).json({ erreur: "introuvable" });
      const nb = String(s.metadata.panier || "").split(".").reduce((t, x) => t + (parseInt(x.split("-").pop(), 10) || 0), 0);
      return res.json({ statut: s.status, numero: "DG-" + s.id.slice(-8).toUpperCase(), nb, valeur: (s.amount_subtotal || 0) / 100 });
    }
    // 29/12 : la question courte de assets/pixel.js : TikTok est-il branché ? Rien d'autre, aucun appel extérieur.
    if (req.method === "GET" && req.query && req.query.pub) {
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.json({ tiktok: tiktokId() });
    }
    if (req.method === "GET") {
      const promo = await PELUCHES.promoActive();     // le prix des peluches à afficher dans le panier
      const exemple = Object.values(CATALOGUE).find((c) => c.type === "peluche");
      return res.json({ ouvert, cle: ouvert ? process.env.STRIPE_PUBLISHABLE_KEY : null,
        peluche: exemple ? { prix: PELUCHES.prixDe(exemple, promo) } : null,
        etat: etatReglages(), ...(tiktokId() ? { tiktok: tiktokId() } : {}),   // 29/12 : absent = TikTok éteint (réponse d'avant)
        ...(ouvert && codesLivraison().length ? { code_promo: true } : {}) });
    }
    if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
    if (!ouvert) return res.status(503).json({ erreur: "bientot" });

    const corps = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    if (corps.action === "code") {                         // 29/12 : la case « Code promo » du panier
      const ok = !!(await codeValable(corps.code, req, corps.remplace, false));
      return res.json({ ok, message: ok ? "Code appliqué : livraison gratuite" : "Code non valide" });
    }
    const n = nettoyer(corps.articles);
    if (n.erreur) return res.status(400).json({ erreur: n.erreur, message: n.message, id: n.id });
    const hote = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
    const promo = n.articles.some((a) => estPeluche(a.id)) ? await PELUCHES.promoActive() : false;
    // 29/12 : le code est revérifié ICI (jamais la parole du navigateur) ; refusé → prix normal, le paiement continue
    const code = corps.code ? await codeValable(corps.code, req, corps.remplace, true) : null;
    const p = parametres(n.articles, hote, ["1", "true"].includes(String(process.env.STRIPE_TAXES || "").trim().toLowerCase()), promo, corps.pub, req, code);
    let s;
    try {
      s = await stripe("checkout/sessions", p);
    } catch (e) {
      if (!/ui_mode/i.test(e.message)) throw e;            // version d'API plus ancienne : « embedded »
      s = await stripe("checkout/sessions", { ...p, ui_mode: "embedded" });
    }
    return res.json({ clientSecret: s.client_secret, cle: process.env.STRIPE_PUBLISHABLE_KEY, ...(corps.code ? { code: !!code } : {}) });
  } catch (e) {
    console.error("paiement:", e.message);
    return res.status(500).json({ erreur: "Le paiement n'a pas pu démarrer." });
  }
};
module.exports.nettoyer = nettoyer;
module.exports.provenance = provenance;
module.exports.parametres = parametres;
module.exports.etatReglages = etatReglages;
module.exports.codesLivraison = codesLivraison;
