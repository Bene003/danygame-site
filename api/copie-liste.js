// POST /api/copie-liste — 15/12 (l'utilisateur : garder sur son Mac une copie de secours de toutes les commandes).
// LECTURE SEULE. Rien n'est lisible sans la clé PRIVÉE, qui ne quitte jamais le Mac (liste-clients/.cle/mac.pem) :
//   - la demande { moment } doit être signée par ce Mac et dater de moins de 5 minutes, sinon 404 (la route « n'existe pas ») ;
//   - la réponse est chiffrée : seul ce Mac peut l'ouvrir. La clé ci-dessous est PUBLIQUE, ce n'est pas un secret.
// Contenu : les envois Chit Chats (tous les états) et les ventes payées des deux sites. Rien n'est gardé ni journalisé.
const crypto = require("crypto");
const W = require("./stripe-webhook.js");
const R = require("./_registre.js");
const chitchats = require("./_chitchats.js");

const CLE_PUBLIQUE = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAssFyVCZS3R3i+dVwV8xN
tuOl9lwRf50juOxgpCPmDaJagE8gBDfyGwJMfKtbhMfrVyz0lCWE/7wGkiL2eNGq
8zg7lHmdJSug5KjEnYj9F+u7aASKZd0st+5AcOOxVz2Ozrm4txSpgxTHTBr4KuA5
tF+0LvWI0V1uqjkm1IqlNyUMJVNVp6ULL6MNJGYAhD1eSholj3Vh+HMGyMb2b5Z1
GZRabfH5X5lXTrwXCh1ClwZRWlbceb2t6XVDdq0/uI01dxEtpGa23i9h1Lz/P9zB
t3f7Y6XRf2VuXeAZLu6mv/+j3QE9pQ+IFpTsJ9S0R8UBuuDWHh6KBtakhXDtlhrm
6mPR5tDZ00XPERFJHP0Yn3zJTNia0aKqIyWAZz0TCM/5/lgaZu5pQ/T41rYp0ZeW
B3cSa2EJwSYuYuPJxwxjsf/ScmkC3OK1MpHjX739VRe4OBFn37uFFIYjnIRwOfJt
+Sw6qyTIagLBV5DducTg0mmFb3WwX3bwXwYJs6bGTur9AgMBAAE=
-----END PUBLIC KEY-----`;
const DEBUT = "2026-10-01", DELAI = 300;

function demandeValide(b, maintenant, cle = CLE_PUBLIQUE) {
  const m = String((b && b.moment) || ""), s = String((b && b.signature) || "");
  if (!/^\d{10}$/.test(m) || !/^[A-Za-z0-9+/=]{100,1000}$/.test(s) || Math.abs(maintenant - Number(m)) > DELAI) return false;
  try { return crypto.createVerify("RSA-SHA256").update("copie-liste:" + m).verify(cle, s, "base64"); } catch (e) { return false; }
}
function chiffrer(texte, cle = CLE_PUBLIQUE) {
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(16), c = crypto.createCipheriv("aes-256-cbc", k, iv);
  return { cle: crypto.publicEncrypt(cle, k).toString("base64"), iv: iv.toString("hex"), corps: Buffer.concat([c.update(texte, "utf8"), c.final()]).toString("base64") };
}

async function ventes() {
  const l = [];
  let apres = null;
  for (let i = 0; i < 20; i++) {
    const p = [["status", "complete"], ["created[gte]", String(Date.parse(DEBUT) / 1000)], ["limit", "100"], ["expand[]", "data.line_items"], ["expand[]", "data.payment_intent.latest_charge"]];
    if (apres) p.push(["starting_after", apres]);
    const r = await W.stripe("checkout/sessions", p), d = (r && r.data) || [];
    l.push(...d);
    if (!r.has_more) return l;
    if (!d.length) break;
    apres = d[d.length - 1].id;
  }
  throw new Error("liste Stripe incomplète");
}
function vente(s) {
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : {}, det = s.customer_details || {};
  const liv = s.shipping_details || (s.collected_information && s.collected_information.shipping_details) || {}, a = liv.address || det.address || {};
  return { numero: R.numeroDe(s), creee: new Date(s.created * 1000).toISOString(), envoi: String((pi.metadata || {}).chitchats || ""),
    etat: R.estTest(det.name, liv.name) || s.livemode === false ? "Test" : R.rembourse(pi) ? "Remboursée" : "Payée",
    nom: liv.name || det.name || "", courriel: det.email || "", telephone: det.phone || liv.phone || "",
    adresse: [a.line1, a.line2].filter(Boolean).join(", "), ville: a.city || "", province: a.state || "", code_postal: a.postal_code || "",
    articles: ((s.line_items && s.line_items.data) || []).map((x) => (x.quantity || 1) + " x " + (x.description || "")).join(", "), valeur: ((s.amount_subtotal || 0) / 100).toFixed(2) };
}
const CHAMPS = ["id", "status", "order_id", "name", "to_name", "email", "to_email", "phone", "to_phone", "address_1", "to_address_1", "address_2", "to_address_2", "city", "to_city",
  "province_code", "to_province_code", "postal_code", "to_postal_code", "description", "value", "created_at", "ship_date", "carrier_tracking_code", "tracking_url", "purchase_amount"];
const envoi = (e) => CHAMPS.reduce((o, c) => { if (e[c] != null && e[c] !== "") o[c] = String(e[c]); return o; }, {});

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  let b = null;
  try { b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body; } catch (e) { /* refusée plus bas */ }
  if (req.method !== "POST" || !demandeValide(b, Math.floor(Date.now() / 1000))) return res.status(404).json({ erreur: "introuvable" });
  try {
    const [s, e] = await Promise.all([ventes(), chitchats.listerEnvois(DEBUT)]);
    const nous = s.filter((x) => x.payment_status === "paid" && ["", "popndance", "danygame"].includes(String((x.metadata && x.metadata.boutique) || "").trim().toLowerCase()));
    return res.json(chiffrer(JSON.stringify({ lu_le: new Date().toISOString(), envois: e.map(envoi), ventes: nous.map(vente) })));
  } catch (err) {
    console.error("copie-liste:", W.propre(err.message));
    return res.status(502).json({ erreur: "lecture impossible" });
  }
};
Object.assign(module.exports, { demandeValide, chiffrer, vente, envoi });
