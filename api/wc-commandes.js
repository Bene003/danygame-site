// POST /api/wc-commandes — 08/12 (l'utilisateur, étape 2 du tri) : les commandes de l'ANCIENNE boutique WooCommerce.
// PROTÉGÉ par DIAG_CLE (sans DIAG_CLE : 404). UNE commande par appel (le script local ~/Pipeline_video/danygame/
// etape2-commandes.sh les fait une par une). Les données des clients arrivent dans le corps, JAMAIS dans le code ni
// les journaux.
//   { action: "recu", commande }     → le reçu (gabarit du 4177), UNE seule fois (étiquette Brevo « dg-recu-wc-<n°> »
//                                      vérifiée avant ; si Brevo ne peut pas répondre, rien ne part) ; copie cachée
//                                      aux adresses boutique ; totaux recalculés au cent près (taxes LIGNE PAR LIGNE,
//                                      comme WooCommerce) : si le total ne tombe pas juste, rien ne part.
//   { action: "preparer", commande } → l'envoi Chit Chats (n° « WC-<n°> »), créé UNE fois (on le cherche d'abord), avec
//                                      le poids et la taille des boîtes de jeux, et son tarif. AUCUN ACHAT.
//   { action: "acheter", commande, id, prix_max } → achète l'étiquette de CET envoi seulement si le tarif ne dépasse
//                                      pas prix_max (le prix montré à l'utilisateur), puis le courriel de suivi au
//                                      client (une seule fois, « dg-suivi-wc-<n°> »).
//   { action: "suivi", commande, id } → le courriel de suivi, si l'étiquette existe et qu'il n'est pas encore parti.
// Commandes exclues d'office : 4177 (reçu déjà envoyé), 4173 (test de Daniel) ; étiquettes déjà faites : 4194, 4187.
const { autorise } = require("./diag-webhook.js");
const W = require("./stripe-webhook.js");
const { construire } = require("./_recu.js");
const { CATALOGUE } = require("./_catalogue.js");
const boutique = require("./_recu_boutique.js");
const chitchats = require("./_chitchats.js");
const colis = require("./_colis.js");
const courriels = require("./_courriels.js");
const { fetchReessai, attendre } = require("./_reessai.js");

const EXCLUES = { "4173": "test de Daniel" };
const SANS_RECU = { "4177": "reçu déjà envoyé" };        // 08/12 : 4177 a besoin d'une ÉTIQUETTE, pas d'un 2e reçu
const ETIQUETTE_FAITE = { "4194": 1, "4187": 1, "4173": 1 };
const ENTREPRISE = { nom: "Ready Go Game (10985139 Canada Inc.)", adresse: "1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6" };
const IMAGES = "https://danygame-site.vercel.app";
const PHOTOS = { "runner-100": "/img/courriel/runner-100.png" };
const courrielValide = (s) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(String(s || ""));
const PRIX_JEU_WOOCOMMERCE = 1895;              // le prix d'un jeu sur l'ancienne boutique WooCommerce
const nomVersId = (n) => Object.keys(CATALOGUE).find((k) => CATALOGUE[k].nom.toLowerCase() === String(n || "").trim().toLowerCase());

// Montants d'une commande WooCommerce : prix du catalogue, TPS 5 % et TVQ 9,975 % arrondies LIGNE PAR LIGNE.
function montants(produits, livraison = 0) {
  const articles = [];
  let tps = 0, tvq = 0;
  for (const p of produits || []) {
    const id = nomVersId(p.nom), q = Number(p.qte);
    if (!id || !Number.isInteger(q) || q < 1 || q > 20) return { erreur: "produit inconnu : " + String(p.nom).slice(0, 40) };
    // 22/12 : les jeux passent à 24,95 $, mais une commande WooCommerce a été PAYÉE 18,95 $ le jeu : son prix d'alors
    const ligne = (CATALOGUE[id].type === "peluche" ? CATALOGUE[id].prix : PRIX_JEU_WOOCOMMERCE) * q;
    articles.push({ id, nom: CATALOGUE[id].nom, qte: q, total: ligne, image: PHOTOS[id] ? IMAGES + PHOTOS[id] : undefined });
    tps += Math.round(ligne * 5 / 100);
    tvq += Math.round(ligne * 9975 / 100000);
  }
  if (!articles.length) return { erreur: "aucun produit" };
  const sous = articles.reduce((t, a) => t + a.total, 0);
  return { articles, sous_total: sous, livraison, taxes: [{ nom: "TPS (5 %)", montant: tps }, { nom: "TVQ (9,975 %)", montant: tvq }], total: sous + livraison + tps + tvq };
}

// « 2026-12-07 15:42:55 » (heure de Montréal, hiver : UTC−5) → secondes.
function date(t) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(t || ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 5, +m[5]) / 1000 : Math.floor(Date.now() / 1000);
}

function lireCommande(b) {
  const c = b && b.commande;
  if (!c || !/^\d{3,6}$/.test(String(c.numero || ""))) return { erreur: "numéro de commande" };
  if (EXCLUES[c.numero]) return { erreur: "exclue : " + EXCLUES[c.numero], exclue: true };
  if (!courrielValide(c.courriel) || !String(c.prenom || "").trim()) return { erreur: "cliente incomplète" };
  const a = c.adresse || {};
  if (!a.line1 || !a.city || !a.postal_code) return { erreur: "adresse incomplète" };
  const m = montants(c.produits, Number(c.livraison) || 0);
  if (m.erreur) return m;
  if (m.total !== Number(c.total)) return { erreur: "le calcul ne tombe pas sur le total", calcule: m.total, paye: Number(c.total) };
  const prenom = String(c.prenom).trim().slice(0, 60), nom = (prenom + " " + String(c.nom || "").trim()).trim().slice(0, 120);
  return { c: Object.assign({ numero: String(c.numero), date: date(c.date), prenom, nom, courriel: String(c.courriel).trim(),
    telephone: String(c.telephone || "").slice(0, 30),
    adresse: [nom, a.line1, a.line2, `${a.city} ${a.state || ""} ${a.postal_code}`.replace(/\s+/g, " ").trim(), "Canada"].filter(Boolean).map((l) => String(l).slice(0, 120)) }, m),
    brute: { line1: String(a.line1).slice(0, 120), line2: a.line2 ? String(a.line2).slice(0, 120) : "", city: String(a.city).slice(0, 80),
      state: String(a.state || "QC").slice(0, 3), postal_code: String(a.postal_code).slice(0, 10), country: "CA" } };
}

async function dejaEnvoye(etiquette) {
  const r = await fetchReessai("https://api.brevo.com/v3/smtp/statistics/events?limit=10&days=90&tags=" + encodeURIComponent(etiquette),
    { headers: { "api-key": String(process.env.BREVO_API_KEY || "").trim(), Accept: "application/json" } }, { essais: 2, limite: 8000 });
  if (!r.ok) throw new Error("Brevo ne peut pas dire si le courriel est déjà parti (" + r.status + ") : rien n'est envoyé");
  return ((await r.json()).events || []).length > 0;
}

const expediteur = () => String(process.env.BREVO_EXPEDITEUR || "").trim();

async function recu(c) {
  const tag = "dg-recu-wc-" + c.numero;
  if (await dejaEnvoye(tag)) return { etat: "déjà envoyé" };
  const r = construire({ commande: c, site: IMAGES, entreprise: Object.assign({ tps: process.env.NUMERO_TPS, tvq: process.env.NUMERO_TVQ }, ENTREPRISE) });
  const copies = boutique.BOUTIQUES().filter((x) => x.toLowerCase() !== c.courriel.toLowerCase());
  await W.brevo({ sender: { name: "Dany Game Collection", email: expediteur() }, to: [{ email: c.courriel, name: c.nom || undefined }],
    bcc: copies.length ? copies.map((email) => ({ email })) : undefined,
    replyTo: { email: boutique.BOUTIQUE() || expediteur(), name: "Dany Game Collection" },
    subject: r.sujet, htmlContent: r.html, textContent: r.texte, tags: ["dg-recu-wc", tag] });
  return { etat: "envoyé", total: c.total, copies: copies.length };
}

// L'envoi « WC-<n°> » s'il existe déjà (on ne crée jamais un 2e envoi pour la même commande).
async function envoiExistant(numero) {
  const l = await chitchats.listerEnvois("2026-12-04");
  return l.find((e) => String(e.order_id || "") === "WC-" + numero) || null;
}

function tarifDe(e) {
  const t = chitchats.choisirTarif(e.rates);
  const r = (e.rates || []).find((x) => x.postage_type === t) || {};
  return { postage_type: t, description: r.postage_description || t, prix: Number(r.payment_amount || r.purchase_amount) || null };
}

async function preparer(c, brute) {
  if (ETIQUETTE_FAITE[c.numero]) return { etat: "étiquette déjà faite (exclue)" };
  const ce = Object.assign({}, c, { numero: "WC-" + c.numero });
  const corps = colis.envoi(ce, brute, c.nom, c.telephone);
  let e = await envoiExistant(c.numero), cree = false;
  if (!e) {
    const { d, r } = await chitchats.appel("/shipments", "POST", corps);
    const id = d.id || String(r.headers.get("location") || "").split("/").pop();
    e = await chitchats.lireEnvoi(id);
    cree = true;
  }
  if (e.postage_label_pdf_url || e.postage_label_png_url) return { etat: "étiquette déjà achetée", id: e.id, suivi: chitchats.numeroSuivi(e) };
  if (!(e.rates && e.rates.length)) {
    const dims = { ship_date: "today", weight_unit: corps.weight_unit, weight: corps.weight, size_unit: corps.size_unit,
      size_x: corps.size_x, size_y: corps.size_y, size_z: corps.size_z, package_type: corps.package_type };
    e = (await chitchats.appel("/shipments/" + e.id + "/refresh", "PATCH", dims)).d;
    if (!(e.rates && e.rates.length)) e = await chitchats.lireEnvoi(e.id);
  }
  const t = tarifDe(e);
  return { etat: cree ? "envoi créé, PAS acheté" : "envoi existant, PAS acheté", id: e.id, tarif: t.description, prix: t.prix,
    poids_g: corps.weight, taille_cm: [corps.size_x, corps.size_y, corps.size_z] };
}

async function suivi(c, e) {
  const numero = chitchats.numeroSuivi(e);
  if (!numero) return { etat: "pas encore de numéro de suivi" };
  const tag = "dg-suivi-wc-" + c.numero;
  if (await dejaEnvoye(tag)) return { etat: "suivi déjà envoyé", numero };
  const m = courriels.suivi({ prenom: c.prenom, commande: c.numero, numero, lien: chitchats.lienSuivi(e, "fr"), site: IMAGES });
  await W.brevo({ sender: { name: "Dany Game Collection", email: expediteur() }, to: [{ email: c.courriel, name: c.nom || undefined }],
    replyTo: { email: boutique.BOUTIQUE() || expediteur(), name: "Dany Game Collection" },
    subject: m.sujet, htmlContent: m.html, textContent: m.texte, tags: ["dg-suivi-wc", tag] });
  return { etat: "suivi envoyé", numero };
}

async function acheter(c, id, prixMax) {
  if (ETIQUETTE_FAITE[c.numero]) return { etat: "étiquette déjà faite (exclue)" };
  let e = await chitchats.lireEnvoi(id);
  if (String(e.order_id || "") !== "WC-" + c.numero) return { etat: "refusé : cet envoi n'est pas celui de la commande" };
  if (!(e.postage_label_pdf_url || e.postage_label_png_url)) {
    const t = tarifDe(e);
    if (!t.postage_type || !t.prix) return { etat: "refusé : pas de tarif (refaire « preparer »)" };
    if (!(Number(prixMax) > 0) || t.prix > Number(prixMax) + 0.001) return { etat: "refusé : le tarif a changé", prix: t.prix, prix_max: Number(prixMax) };
    await chitchats.appel("/shipments/" + id + "/buy", "PATCH", { postage_type: t.postage_type });
    for (let i = 0; i < 5; i++) {
      await attendre(1000);
      e = await chitchats.lireEnvoi(id);
      if (e.status === "postage_purchase_failed") return { etat: "achat refusé par Chit Chats (solde ?)" };
      if (e.postage_label_pdf_url || e.postage_label_png_url) break;
    }
  }
  const achetee = !!(e.postage_label_pdf_url || e.postage_label_png_url);
  const s = achetee ? await suivi(c, e).catch((x) => ({ etat: "suivi : " + W.propre(x.message) })) : { etat: "étiquette en cours" };
  return { etat: achetee ? "étiquette achetée" : "achat envoyé, étiquette pas encore prête", id, prix: Number(e.payment_amount || e.purchase_amount) || null, suivi: s };
}

async function envoyerEtiquettes() {
  if (!chitchats.actif()) return { erreur: "Chit Chats pas configuré" };
  const l = (await chitchats.listerEnvois("2026-12-04"))
    .filter((e) => /^WC-\d+$/.test(String(e.order_id || "")) && (e.postage_label_pdf_url || e.postage_label_png_url))
    .sort((a, b) => String(b.order_id).localeCompare(String(a.order_id)));
  if (!l.length) return { etat: "aucune étiquette WC achetée" };
  const dests = boutique.BOUTIQUES();
  if (!dests.length) return { erreur: "COURRIEL_BOUTIQUE vide" };
  const lignes = l.map((e) => `${e.order_id} : ${e.postage_label_pdf_url || e.postage_label_png_url}`);
  const texte = [`${l.length} étiquettes Chit Chats des commandes WooCommerce, à imprimer (une par colis).`, "",
    "Les PDF sont joints. Si une pièce jointe manque, le lien de chaque étiquette :", ...lignes].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#222;max-width:620px"><h2 style="margin:0 0 10px">🖨️ ${l.length} étiquettes à imprimer</h2>
<p>Commandes WooCommerce, une étiquette par colis. Les PDF sont joints ; sinon, les liens :</p><ul>${l.map((e) =>
    `<li>${e.order_id} : <a href="${e.postage_label_pdf_url || e.postage_label_png_url}">étiquette</a></li>`).join("")}</ul></div>`;
  await W.brevo({ sender: { name: "Dany Game Collection", email: expediteur() }, to: dests.map((email) => ({ email })),
    subject: `🖨️ ${l.length} étiquettes Chit Chats à imprimer (commandes WooCommerce)`, htmlContent: html, textContent: texte,
    attachment: l.map((e) => ({ url: e.postage_label_pdf_url || e.postage_label_png_url, name: `etiquette-${e.order_id}.pdf` })),
    tags: ["dg-etiquettes-wc"] });
  return { etat: "envoyé", etiquettes: l.length, commandes: l.map((e) => e.order_id), destinataires: dests.length };
}

// 11/12 (l'utilisateur : « renvoie l'étiquette de <cliente> dans notre boîte mail ») : retrouve, par le NOM du
// destinataire (envoyé dans le corps, jamais dans l'adresse), les envois Chit Chats depuis le 04/12 (popndance, danygame
// ou WooCommerce) et renvoie le PDF des étiquettes DÉJÀ achetées, avec le suivi, SEULEMENT aux adresses de la boutique.
// Aucun achat, rien à la cliente. En sortie : numéros de commande et états seulement (aucune donnée personnelle).
const sansAccent = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
async function etiquetteDe(nom) {
  if (!chitchats.actif()) return { erreur: "Chit Chats pas configuré" };
  const mots = sansAccent(nom).split(" ").filter((m) => m.length > 1);
  if (!mots.length) return { erreur: "nom vide" };
  const l = (await chitchats.listerEnvois("2026-12-04")).filter((e) => {
    const n = sansAccent([e.name, e.recipient_name, e.to_name].filter(Boolean).join(" "));
    return mots.every((m) => n.includes(m));
  });
  if (!l.length) return { etat: "aucun envoi Chit Chats à ce nom" };
  const avec = l.filter((e) => e.postage_label_pdf_url || e.postage_label_png_url);
  const resume = l.map((e) => ({ commande: String(e.order_id || ""), statut: e.status || "", etiquette: !!(e.postage_label_pdf_url || e.postage_label_png_url) }));
  if (!avec.length) return { etat: "AUCUNE étiquette achetée (rien envoyé, rien acheté)", envois: resume };
  const dests = boutique.BOUTIQUES();
  if (!dests.length) return { erreur: "COURRIEL_BOUTIQUE vide" };
  const lien = (e) => e.postage_label_pdf_url || e.postage_label_png_url;
  const ligne = (e) => `${e.order_id || e.id} : étiquette ${lien(e)}${chitchats.numeroSuivi(e) ? " · suivi " + chitchats.numeroSuivi(e) : ""}${chitchats.lienSuivi(e, "fr") ? " (" + chitchats.lienSuivi(e, "fr") + ")" : ""}`;
  const texte = ["Étiquette Chit Chats demandée, à imprimer.", "", ...avec.map(ligne)].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#222;max-width:620px"><h2 style="margin:0 0 10px">🖨️ Étiquette à imprimer</h2>
<p>Le PDF est joint. Sinon, le lien :</p><ul>${avec.map((e) => `<li>${e.order_id || e.id} : <a href="${lien(e)}">étiquette</a>${chitchats.numeroSuivi(e) ? ` · suivi ${chitchats.numeroSuivi(e)}` : ""}${chitchats.lienSuivi(e, "fr") ? ` (<a href="${chitchats.lienSuivi(e, "fr")}">suivre</a>)` : ""}</li>`).join("")}</ul></div>`;
  await W.brevo({ sender: { name: "Dany Game Collection", email: expediteur() }, to: dests.map((email) => ({ email })),
    subject: `🖨️ Étiquette Chit Chats à imprimer · ${avec.map((e) => e.order_id || e.id).join(", ")}`, htmlContent: html, textContent: texte,
    attachment: avec.map((e) => ({ url: lien(e), name: `etiquette-${e.order_id || e.id}.pdf` })), tags: ["etiquette-boutique"] });
  return { etat: "envoyé aux adresses de la boutique", destinataires: dests.length, envois: resume };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const ok = autorise(req);
  if (ok === null) return res.status(404).json({ erreur: "introuvable" });
  if (!ok) return res.status(401).json({ erreur: "mot de passe" });
  if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
  let b;
  try { b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}; } catch (e) { return res.status(400).json({ erreur: "json" }); }
  // 08/12 (l'utilisateur : « envoie-moi les étiquettes par courriel ») : UN courriel aux adresses de la boutique avec
  // les PDF des étiquettes « WC-… » déjà achetées (pièces jointes + liens dans le texte). Aucun achat.
  if (b.action === "envoyer_etiquettes") {
    try { return res.json(await envoyerEtiquettes()); }
    catch (e) { console.error("wc-commandes: étiquettes", W.propre(e.message)); return res.status(500).json({ erreur: W.propre(e.message) }); }
  }
  if (b.action === "etiquette_de") {
    try { return res.json(await etiquetteDe(String(b.nom || "").slice(0, 80))); }
    catch (e) { console.error("wc-commandes: étiquette", W.propre(e.message)); return res.status(500).json({ erreur: W.propre(e.message) }); }
  }
  // 15/12 : l'envoi unique des demandes d'avis (ESSAI sans « envoyer: true »). Voir _envoi_avis.js.
  if (b.action === "avis") {
    try { return res.json(await require("./_envoi_avis.js").envoiAvis(b)); }
    catch (e) { console.error("wc-commandes: avis", W.propre(e.message)); return res.status(500).json({ erreur: W.propre(e.message) }); }
  }
  const l = lireCommande(b);
  if (l.erreur) return res.status(l.exclue ? 409 : 400).json({ erreur: l.erreur, calcule: l.calcule, paye: l.paye });
  const n = l.c.numero;
  try {
    // 08/12 (l'utilisateur) : une COPIE du reçu exact, envoyée SEULEMENT à info@novabellax7.com (jamais à la cliente)
    if (b.action === "copie") {
      const r = construire({ commande: l.c, site: IMAGES, entreprise: Object.assign({ tps: process.env.NUMERO_TPS, tvq: process.env.NUMERO_TVQ }, ENTREPRISE) });
      await W.brevo({ sender: { name: "Dany Game Collection", email: expediteur() }, to: [{ email: "info@novabellax7.com" }],
        subject: "Copie · " + r.sujet, htmlContent: r.html, textContent: r.texte, tags: ["copie-recu"] });
      return res.json({ numero: n, etat: "copie envoyée à info@novabellax7.com", sujet: r.sujet, html: r.html });
    }
    if (b.action === "recu") {
      if (SANS_RECU[n]) return res.status(409).json({ numero: n, erreur: "exclue : " + SANS_RECU[n] });
      return res.json(Object.assign({ numero: n }, await recu(l.c)));
    }
    if (!chitchats.actif()) return res.status(503).json({ numero: n, erreur: "Chit Chats pas configuré" });
    if (b.action === "preparer") return res.json(Object.assign({ numero: n }, await preparer(l.c, l.brute)));
    if (b.action === "acheter") return res.json(Object.assign({ numero: n }, await acheter(l.c, String(b.id || ""), b.prix_max)));
    if (b.action === "suivi") return res.json(Object.assign({ numero: n }, await suivi(l.c, await chitchats.lireEnvoi(String(b.id || "")))));
    return res.status(400).json({ erreur: "action" });
  } catch (e) {
    console.error("wc-commandes:", n, b.action, W.propre(e.message));
    return res.status(500).json({ numero: n, erreur: W.propre(e.message) });
  }
};
module.exports.montants = montants;
module.exports.lireCommande = lireCommande;
