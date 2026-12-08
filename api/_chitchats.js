// Copie du module Chit Chats de Pop’nDance (même compte). Pour Dany Game, il ne sert qu'à LIRE un envoi (page de suivi)
// et seulement si api/_config.js dit CHITCHATS_ACTIF=true (À CONFIRMER : poids des boîtes, colis, tarif).
// Chit Chats (notre distributeur, dépôt local) : chaque commande payée devient un envoi dans notre compte Chit Chats,
// et l'étiquette est ACHETÉE tout de suite (décision d'Eben, 11/11) : le tarif le moins cher AVEC suivi, payé avec le
// solde Chit Chats. Il reste à imprimer l'étiquette et déposer le colis. CHITCHATS_ACHAT=manuel → l'envoi est créé
// sans étiquette (on choisit et on paie dans Chit Chats). CHITCHATS_TARIF (facultatif) impose un postage_type.
// Variables d'environnement Vercel :
//   CHITCHATS_CLIENT_ID, CHITCHATS_ACCESS_TOKEN (Chit Chats → Settings → Developer → API Access Tokens),
//   CHITCHATS_STAGING=1 (facultatif : le site d'essai staging.chitchats.com),
//   CHITCHATS_COLIS (facultatif, « 30x20x15 » en cm : une boîte fixe), CHITCHATS_POIDS_G (facultatif : grammes par
//   peluche), CHITCHATS_EMBALLAGE_G (facultatif : grammes de l'emballage).
// Par défaut, la fiche technique : une peluche fait 13 × 9 × 9 cm et 60 g. La boîte grandit avec le nombre de
// peluches (3 côte à côte par rangée, 2 cm de marge) : 1 → 15 × 11 × 11 cm, 3 → 15 × 29 × 11, 5 → 15 × 29 × 20.
const PELUCHE = { haut: 13, cote: 9 }, MARGE = 2, PAR_RANGEE = 3, POIDS_DEFAUT = 60, EMBALLAGE_DEFAUT = 50;

function boite(nb) {
  const fixe = String(process.env.CHITCHATS_COLIS || "").split(/[x×*]/i).map((n) => Number(n) || 0);
  if (fixe.length === 3 && fixe.every((n) => n > 0)) return fixe;
  return [PELUCHE.haut + MARGE, PELUCHE.cote * Math.min(nb, PAR_RANGEE) + MARGE,
          PELUCHE.cote * Math.ceil(nb / PAR_RANGEE) + MARGE];
}

function actif() {
  return !!(String(process.env.CHITCHATS_CLIENT_ID || "").trim() && String(process.env.CHITCHATS_ACCESS_TOKEN || "").trim());
}

function base() {
  const hote = ["1", "true"].includes(String(process.env.CHITCHATS_STAGING || "").trim().toLowerCase())
    ? "https://staging.chitchats.com" : "https://chitchats.com";
  return `${hote}/api/v1/clients/${encodeURIComponent(String(process.env.CHITCHATS_CLIENT_ID).trim())}`;
}

// La commande (celle du reçu, plus l'adresse brute de Stripe) → le corps de l'envoi Chit Chats.
function envoi(c, a, nom, telephone) {
  const nb = c.articles.reduce((s, x) => s + (x.qte || 1), 0) || 1;
  const [sx, sy, sz] = boite(nb);
  const poids = nb * (Number(process.env.CHITCHATS_POIDS_G) || POIDS_DEFAUT) +
    (Number(process.env.CHITCHATS_EMBALLAGE_G) || EMBALLAGE_DEFAUT);
  const contenu = c.articles.map((x) => `${x.qte} × ${x.nom}`).join(", ");
  return {
    name: nom || c.nom || "Client",
    address_1: a.line1 || "", address_2: a.line2 || undefined, city: a.city || "",
    province_code: a.state || undefined, postal_code: a.postal_code || undefined, country_code: a.country || "CA",
    phone: telephone || undefined, email: c.courriel || undefined,
    package_contents: "merchandise",
    description: ("Peluches Pop’nDance : " + contenu).slice(0, 250),
    value: (c.sous_total / 100).toFixed(2), value_currency: "cad",
    order_id: c.numero, order_store: "other",
    package_type: "parcel", size_unit: "cm", size_x: sx, size_y: sy, size_z: sz,
    weight_unit: "g", weight: poids,
    postage_type: "unknown",
    ship_date: "today",                                                // sans date, Chit Chats ne propose aucun tarif
  };
}

const { fetchReessai, seul429, attendre } = require("./_reessai.js");

// Limite de Chit Chats : 2 000 appels par 5 minutes. Au-delà (429), on attend un peu et on réessaie ; si ça dure,
// l'erreur remonte et Stripe renverra la commande plus tard (rien n'est refait deux fois).
async function appel(chemin, methode, corps) {
  const r = await fetchReessai(base() + chemin, {
    method: methode,
    headers: { Authorization: String(process.env.CHITCHATS_ACCESS_TOKEN).trim(), "Content-Type": "application/json; charset=utf-8",
               Accept: "application/json" },
    body: corps ? JSON.stringify(corps) : undefined,
  }, methode === "POST" ? { essais: 3, base: 1000, limite: 6000, reessayer: seul429 }   // jamais deux envois
    : { essais: 3, base: 1000, limite: 6000 });
  const texte = await r.text();
  if (!r.ok) throw new Error("Chit Chats " + r.status + " " + texte.slice(0, 300));
  let d = {};
  try { d = JSON.parse(texte); } catch (e) { /* réponse vide */ }
  return { d: d.shipment || d, r };
}

function achatAuto() {
  return !["manuel", "manual", "0", "false", "non"].includes(String(process.env.CHITCHATS_ACHAT || "").trim().toLowerCase());
}

// Le tarif : celui imposé (CHITCHATS_TARIF), sinon le moins cher qui a un SUIVI (le client suit son colis),
// sinon le moins cher tout court.
function choisirTarif(rates) {
  const impose = String(process.env.CHITCHATS_TARIF || "").trim();
  if (impose) return impose;
  const prix = (t) => Number(t.payment_amount || t.purchase_amount) || Infinity;
  const tous = (rates || []).filter((t) => t && t.postage_type && t.postage_type !== "unknown").sort((a, b) => prix(a) - prix(b));
  const suivis = tous.filter((t) => !/no tracking|untracked|sans suivi|aucun suivi|^none$/i.test(String(t.tracking_type_description || "")));
  return ((suivis[0] || tous[0]) || {}).postage_type || "";
}

// Crée l'envoi ; en mode automatique, achète l'étiquette et attend (quelques secondes) qu'elle soit prête.
// Renvoie { id, lien, statut, tarif, prix, etiquette, suivi, erreurAchat }.
const lienEnvoi = (id) => `https://chitchats.com/clients/${encodeURIComponent(String(process.env.CHITCHATS_CLIENT_ID).trim())}/shipments/${id}`;

// Achète l'étiquette d'un envoi qui existe : les tarifs (rafraîchis avec la date du jour s'il n'y en a pas), le moins
// cher avec suivi, l'achat, puis quelques secondes d'attente pour le PDF. Renvoie { tarif, prix, etiquette, suivi,
// statut, erreurAchat }.
async function acheter(id, colis) {
  const sortie = { id, lien: lienEnvoi(id) };
  try {
    let envoi = (await appel("/shipments/" + id, "GET")).d;
    if (envoi.postage_label_pdf_url || envoi.postage_label_png_url) {        // déjà achetée (à la main ou avant)
      return Object.assign(sortie, { etiquette: envoi.postage_label_pdf_url || envoi.postage_label_png_url,
        suivi: envoi.tracking_url || "", numero: numeroSuivi(envoi), statut: envoi.status, tarif: envoi.postage_type,
        prix: envoi.payment_amount || "" });
    }
    for (let i = 0; i < 3 && !(envoi.rates && envoi.rates.length) && !process.env.CHITCHATS_TARIF; i++) {
      const maj = Object.assign({ ship_date: "today" }, colis || {});
      envoi = (await appel("/shipments/" + id + "/refresh", "PATCH", maj)).d;
      if (!(envoi.rates && envoi.rates.length)) {
        await attendre(1000);
        envoi = (await appel("/shipments/" + id, "GET")).d;
      }
    }
    const tarif = choisirTarif(envoi.rates);
    if (!tarif) throw new Error("aucun tarif proposé pour ce colis (poids " + envoi.weight + " " + envoi.weight_unit +
      ", " + [envoi.size_x, envoi.size_y, envoi.size_z].join(" × ") + " " + envoi.size_unit + ")");
    const choisi = (envoi.rates || []).find((t) => t.postage_type === tarif) || {};
    sortie.tarif = choisi.postage_description || tarif;
    sortie.prix = choisi.payment_amount || choisi.purchase_amount || "";
    await appel("/shipments/" + id + "/buy", "PATCH", { postage_type: tarif });
    for (let i = 0; i < 6; i++) {                                    // l'achat est traité en quelques secondes
      await attendre(1000);
      const e = (await appel("/shipments/" + id, "GET")).d;
      sortie.statut = e.status || sortie.statut;
      if (e.status === "postage_purchase_failed") throw new Error("achat de l'étiquette refusé par Chit Chats (solde ?)");
      if (e.postage_label_pdf_url || e.postage_label_png_url || e.status === "ready") {
        sortie.etiquette = e.postage_label_pdf_url || e.postage_label_png_url || "";
        sortie.suivi = e.tracking_url || "";
        sortie.numero = numeroSuivi(e);
        sortie.prix = e.payment_amount || e.purchase_amount || sortie.prix;
        break;
      }
    }
  } catch (e) {
    sortie.erreurAchat = e.message.slice(0, 250);
  }
  return sortie;
}

// Crée l'envoi ; en mode automatique, achète aussi l'étiquette. `surCree(id)` est appelé dès que l'envoi existe,
// AVANT l'achat : si la fonction est coupée pendant l'achat, Stripe réessaie sans créer un deuxième envoi.
async function creerEnvoi(corps, surCree) {
  const { d, r } = await appel("/shipments", "POST", corps);
  const id = d.id || String(r.headers.get("location") || "").split("/").pop();
  if (surCree) await surCree(id || "cree");
  if (!id) return { id, statut: d.status || "" };
  if (!achatAuto()) return { id, statut: d.status || "", lien: lienEnvoi(id) };
  const colis = { weight_unit: corps.weight_unit, weight: corps.weight, size_unit: corps.size_unit,
                  size_x: corps.size_x, size_y: corps.size_y, size_z: corps.size_z, package_type: corps.package_type };
  return acheter(id, colis);
}

// Le numéro de suivi du transporteur (Postes Canada…) et le lien pour le suivre.
function numeroSuivi(e) {
  return String((e && (e.carrier_tracking_code || e.tracking_code || e.tracking_number)) || "").trim();
}
function lienSuivi(e, lang) {
  if (e && e.tracking_url) return e.tracking_url;
  const n = numeroSuivi(e);
  return n ? `https://www.canadapost-postescanada.ca/track-reperage/${lang === "fr" ? "fr" : "en"}#/search?searchFor=` + encodeURIComponent(n) : "";
}
// Où en est le colis, pour l'animation de la page « Suivre mon colis » (la peluche avance d'arrêt en arrêt).
function etape(statut) {
  const s = String(statut || "").toLowerCase();
  if (s === "delivered") return "livre";
  if (/exception|return|cancel|void|lost/.test(s)) return "probleme";
  if (/in_transit|released|resolved|transit|shipped/.test(s)) return "route";
  if (/received|inducted/.test(s)) return "poste";
  if (s === "ready") return "prete";
  return "preparation";
}
// Les scans Chit Chats (tracking_events), du plus récent au plus ancien : { date (secondes), titre, lieu, etape }.
function evenements(e) {
  const l = (e && Array.isArray(e.tracking_events) ? e.tracking_events : []).map((v) => {
    const t = Date.parse(v && v.created_at);
    return { date: isNaN(t) ? 0 : Math.floor(t / 1000), titre: String((v && (v.title || v.subtitle)) || "").slice(0, 140),
      lieu: String((v && v.location_description) || "").slice(0, 80), etape: etape(v && v.status) };
  }).filter((v) => v.titre || v.lieu);
  return l.sort((a, b) => b.date - a.date).slice(0, 20);
}

// L'état d'un envoi (pour la demande d'avis après livraison) : { status, tracking_url, tracking_events… }.
async function lireEnvoi(id) {
  return (await appel("/shipments/" + encodeURIComponent(id), "GET")).d;
}

// 08/12 : la liste des envois depuis une date (AAAA-MM-JJ), en LECTURE (tri des commandes WooCommerce). Jamais d'achat.
async function listerEnvois(depuis, pages = 5) {
  const tous = [];
  for (let p = 1; p <= pages; p++) {
    const { d } = await appel(`/shipments?limit=1000&page=${p}&from_date=${encodeURIComponent(depuis)}`, "GET");
    const l = Array.isArray(d) ? d : (d && d.shipments) || [];
    tous.push(...l);
    if (l.length < 1000) break;
  }
  return tous;
}

module.exports = { actif, envoi, creerEnvoi, acheter, lireEnvoi, choisirTarif, achatAuto, numeroSuivi, lienSuivi, etape, evenements, listerEnvois, appel };
