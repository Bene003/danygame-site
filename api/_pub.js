// Publicité : l'achat payé envoyé à Meta (API Conversions), côté serveur — 22/12 (Superviseur, QG 1730), PRÉPARÉ, ÉTEINT.
// Le pixel de danygame est À PART (choix de l'utilisateur) : « Dany Game » 1110249528698616, JAMAIS celui de Pop’nDance.
// Éteint tant que META_CAPI_TOKEN n'est pas dans le projet Vercel danygame (l'utilisateur le colle lui-même).
// Seulement les commandes de Dany Game, et seulement si le client a ACCEPTÉ les témoins sur le site (metadata.pub === "oui").
// Données personnelles hachées en SHA-256 (jamais en clair), comme Pop’nDance. Même event_id que le pixel du navigateur
// (« achat-» + 12 derniers caractères de la session, assets/merci.js et assets/panneau.js) : Meta ne compte l'achat qu'une fois.
// Variables Vercel : META_CAPI_TOKEN ; META_TEST_CODE (facultatif : les « événements test » du gestionnaire).
const crypto = require("crypto");

const PIXEL_ID = "1110249528698616";
const PIXEL_POPNDANCE = "1188225317049441";
const env = (k) => String(process.env[k] || "").trim();
const hache = (v) => (v ? crypto.createHash("sha256").update(String(v).trim().toLowerCase(), "utf8").digest("hex") : undefined);
const chiffres = (v) => String(v || "").replace(/\D/g, "");
const idEvenement = (id) => "achat-" + String(id || "").slice(-12);

// La session Stripe payée → l'achat (valeur hors taxes et livraison, comme le pixel ; lots de jeux compris).
function achat(s) {
  const det = s.customer_details || {};
  const liv = s.shipping_details || (s.collected_information && s.collected_information.shipping_details) || {};
  const a = liv.address || det.address || {};
  const nom = String(liv.name || det.name || "").trim().split(/\s+/);
  const articles = ((s.line_items && s.line_items.data) || []).map((l) => {
    const p = l.price && typeof l.price.product === "object" ? l.price.product : {};
    return { id: (p.metadata && p.metadata.id) || "", qte: l.quantity || 1, prix: (l.price && l.price.unit_amount || 0) / 100 };
  });
  return {
    id: idEvenement(s.id), quand: s.created || Math.floor(Date.now() / 1000),
    valeur: (s.amount_subtotal || 0) / 100, devise: String(s.currency || "cad").toUpperCase(), articles,
    courriel: det.email, tel: chiffres(det.phone), prenom: nom[0] || "", nom: nom.length > 1 ? nom[nom.length - 1] : "",
    ville: String(a.city || "").replace(/\s+/g, ""), province: a.state, cp: String(a.postal_code || "").replace(/\s+/g, ""),
    pays: a.country, ip: (s.metadata && s.metadata.ip) || undefined, agent: (s.metadata && s.metadata.ua) || undefined,
  };
}

function corpsMeta(x) {
  const ids = x.articles.map((a) => a.id).filter(Boolean);
  const corps = { data: [{
    event_name: "Purchase", event_time: x.quand, event_id: x.id, action_source: "website",
    event_source_url: "https://www.danygamecollection.com/",
    user_data: { em: [hache(x.courriel)].filter(Boolean), ph: [hache(x.tel)].filter(Boolean), fn: [hache(x.prenom)].filter(Boolean),
      ln: [hache(x.nom)].filter(Boolean), ct: [hache(x.ville)].filter(Boolean), st: [hache(x.province)].filter(Boolean),
      zp: [hache(x.cp)].filter(Boolean), country: [hache(x.pays)].filter(Boolean), client_ip_address: x.ip, client_user_agent: x.agent },
    custom_data: { currency: x.devise, value: x.valeur, content_type: "product", content_ids: ids,
      contents: x.articles.map((a) => ({ id: a.id, quantity: a.qte, item_price: a.prix })), num_items: x.articles.reduce((t, a) => t + a.qte, 0) },
  }] };
  if (env("META_TEST_CODE")) corps.test_event_code = env("META_TEST_CODE");
  return corps;
}

// Envoie l'achat ; ne lève jamais d'erreur (la pub ne doit pas bloquer un reçu ni un ticket).
async function envoyerAchat(s, boutique) {
  try {
    const m = (s && s.metadata) || {};
    if (String(m.boutique || "").trim().toLowerCase() !== boutique) return "meta: autre boutique";
    if (m.pub !== "oui") return "meta: témoins refusés";
    if (!env("META_CAPI_TOKEN")) return "meta: non branché";
    if (PIXEL_ID === PIXEL_POPNDANCE) return "meta: mauvais pixel";
    const r = await fetch(`https://graph.facebook.com/v21.0/${PIXEL_ID}/events?access_token=${encodeURIComponent(env("META_CAPI_TOKEN"))}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpsMeta(achat(s))) });
    if (!r.ok) return "meta: " + r.status;
    return "meta: ok";
  } catch (e) {
    return "meta: " + String(e && e.message || e).slice(0, 120);
  }
}

module.exports = { envoyerAchat, achat, corpsMeta, idEvenement, PIXEL_ID };
