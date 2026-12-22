// Paiement Dany Game Collection (fonction Vercel), étape 2 du panier : session Stripe Checkout intégrée à la page.
//  GET  /api/paiement                  → { ouvert, cle } : la vente est-elle ouverte, et la clé PUBLIQUE Stripe
//  POST /api/paiement { articles }     → { clientSecret, cle } ; 503 { erreur: "bientot" } tant que la vente est fermée
//  GET  /api/paiement?session_id=…     → { statut, numero } pour la page de remerciement (sessions Dany Game seulement)
// Les prix et le stock viennent de api/_catalogue.js, JAMAIS du navigateur. Chaque session porte metadata.boutique=danygame.
// 05/12 : les peluches Pop’nDance s'achètent aussi ici, avec les jeux (même session, même colis). Leur prix suit la promo
// réelle de Pop’nDance (api/_peluches.js) ; metadata.peluches = nombre de peluches (pour le compteur de la promo).
// Variables Vercel : STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_TAXES=1 (Stripe Tax, même réglage que Pop’nDance).
const crypto = require("crypto");
const { fetchReessai } = require("./_reessai.js");
const { CATALOGUE } = require("./_catalogue.js");
const CONFIG = require("./_config.js");
const { frais, LIVRAISON } = require("./_livraison.js");
const PELUCHES = require("./_peluches.js");
const LOTS = require("./_lots_jeux.js");

async function stripe(chemin, params, methode = "POST") {
  const corps = params ? new URLSearchParams(params).toString() : undefined;
  const entetes = { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded" };
  if (methode === "POST") entetes["Idempotency-Key"] = crypto.randomUUID();
  const r = await fetchReessai("https://api.stripe.com/v1/" + chemin + (methode === "GET" && corps ? "?" + corps : ""), {
    method: methode, headers: entetes, body: methode === "POST" ? corps : undefined,
  }, { essais: 6, limite: 20000 });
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
  }
  for (const k of ["utm_source", "utm_campaign", "utm_content"]) {
    // un nom de pub Meta peut avoir des espaces ou des accents (« Runner Noël 1 ») : ramené à « Runner-Noel-1 »
    const v = typeof pub[k] === "string" ? pub[k].normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\w.\-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) : "";
    if (v) m[`metadata[${k}]`] = v;
  }
  return m;
}

function parametres(articles, hote, taxes, promo = false, pub = null, req = null) {
  const L = CONFIG.LIVRAISON;
  const prix = (id) => PELUCHES.prixDe(CATALOGUE[id], promo);
  // 22/12 : les jeux en lots automatiques (api/_lots_jeux.js) : une ligne par jeu, au prix réparti du lot ; puis les peluches
  const unites = [];
  articles.filter((a) => !estPeluche(a.id)).forEach((a) => { for (let k = 0; k < a.qte; k++) unites.push(a.id); });
  const ventes = LOTS.lignes(unites).concat(articles.filter((a) => estPeluche(a.id)).map((a) => ({ id: a.id, qte: a.qte, prix: prix(a.id), lot: 0 })));
  const sousTotal = ventes.reduce((s, v) => s + v.prix * v.qte, 0);   // jeux + peluches, avant taxes
  const port = frais(sousTotal);                       // 5,99 $ sous le seuil (35 $ depuis le 22/12), 0 $ à partir du seuil (avant taxes)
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
    "shipping_options[0][shipping_rate_data][display_name]": port ? `Livraison standard (gratuite dès ${LIVRAISON.gratuit_des / 100} $)` : "Livraison gratuite",
    "phone_number_collection[enabled]": "true",
    "metadata[boutique]": CONFIG.BOUTIQUE,
    "metadata[panier]": articles.map((a) => `${a.id}-${a.qte}`).join("."),
    "metadata[peluches]": String(articles.filter((a) => estPeluche(a.id)).reduce((t, a) => t + a.qte, 0)),
    ...provenance(pub, req),
    "payment_intent_data[metadata][boutique]": CONFIG.BOUTIQUE,
    "payment_intent_data[description]": "Dany Game Collection",
    expires_at: String(Math.floor(Date.now() / 1000) + 3600),
  };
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
    if (req.method === "GET") {
      const promo = await PELUCHES.promoActive();     // le prix des peluches à afficher dans le panier
      const exemple = Object.values(CATALOGUE).find((c) => c.type === "peluche");
      return res.json({ ouvert, cle: ouvert ? process.env.STRIPE_PUBLISHABLE_KEY : null,
        peluche: exemple ? { prix: PELUCHES.prixDe(exemple, promo) } : null,
        etat: etatReglages() });
    }
    if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
    if (!ouvert) return res.status(503).json({ erreur: "bientot" });

    const corps = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const n = nettoyer(corps.articles);
    if (n.erreur) return res.status(400).json({ erreur: n.erreur, message: n.message, id: n.id });
    const hote = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
    const promo = n.articles.some((a) => estPeluche(a.id)) ? await PELUCHES.promoActive() : false;
    const p = parametres(n.articles, hote, ["1", "true"].includes(String(process.env.STRIPE_TAXES || "").trim().toLowerCase()), promo, corps.pub, req);
    let s;
    try {
      s = await stripe("checkout/sessions", p);
    } catch (e) {
      if (!/ui_mode/i.test(e.message)) throw e;            // version d'API plus ancienne : « embedded »
      s = await stripe("checkout/sessions", { ...p, ui_mode: "embedded" });
    }
    return res.json({ clientSecret: s.client_secret, cle: process.env.STRIPE_PUBLISHABLE_KEY });
  } catch (e) {
    console.error("paiement:", e.message);
    return res.status(500).json({ erreur: "Le paiement n'a pas pu démarrer." });
  }
};
module.exports.nettoyer = nettoyer;
module.exports.provenance = provenance;
module.exports.parametres = parametres;
module.exports.etatReglages = etatReglages;
