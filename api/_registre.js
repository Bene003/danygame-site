// REGISTRE DES COMMANDES (Google Sheet), Sara, 08/12/2026. Une ligne par commande : Pop’nDance et Dany Game (le même
// compte Stripe, metadata.boutique) et les 25 commandes WooCommerce reprises le 07/12. La feuille appartient au compte
// Google de l'utilisateur ; le compte de service n'y écrit que parce qu'elle lui est partagée en Éditeur.
//
// Ce fichier : des fonctions PURES (session Stripe ou ligne WooCommerce → ligne du registre ; état Chit Chats → colonnes
// Expédié / Livraison / Note) et l'écriture dans Google Sheets par l'API REST (jeton JWT signé avec crypto, sans
// dépendance). Toute erreur Google remonte à l'appelant : c'est api/registre.js et ajouterAuRegistre qui décident
// (jamais bloquant pour une vente).
//
// Variables Vercel : GOOGLE_SERVICE_ACCOUNT_JSON (la même que Magivie), REGISTRE_FEUILLE_ID.

const FUSEAU = "America/Toronto";
const ONGLET = "Commandes", RECHERCHE = "Recherche", ARTICLES = "Articles";
const ENTETE = 2, PREMIERE = 3;                     // ligne 1 : titre + compteur ; ligne 2 : en-tête ; données dès 3

// L'ordre des colonnes de l'onglet « Commandes ». Les 2 dernières sont masquées (clé unique, envoi Chit Chats).
const COLONNES = ["N° commande", "Date", "Site", "Statut", "Traitement", "Prénom", "Nom", "Courriel", "Téléphone",
  "Adresse", "Ville", "Province", "Code postal", "Articles", "Nb articles", "Sous-total", "Taxes", "Livraison ($)",
  "Total", "Reçu envoyé", "Étiquette Chit Chats", "Expédié", "Livraison", "Note", "Clé", "Envoi Chit Chats"];
const COL = {};
COLONNES.forEach((n, i) => { COL[n] = i; });
const LETTRE = (i) => String.fromCharCode(65 + i);                 // 26 colonnes au plus : A à Z
const DERNIERE = LETTRE(COLONNES.length - 1);
const ARGENT = ["Sous-total", "Taxes", "Livraison ($)", "Total"];
const ARTICLES_COLONNES = ["N° commande", "Date", "Site", "Statut", "Produit", "Quantité", "Montant", "Clé"];

const TRAITEMENTS = ["En traitement", "Traité", "Test"];
const LIVRAISONS = ["Livré", "Non livré", "Problème"];
const SEPT_JOURS = 7 * 86400;

// ------------------------------------------------------------------------------------------------ petites aides
function dateLocale(secondes) {
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false });
  return f.format(new Date(Number(secondes) * 1000)).replace(",", "");
}
const jour = (secondes) => dateLocale(secondes).slice(0, 10);
const dollars = (cents) => Math.round(Number(cents) || 0) / 100;
const propre = (t, max = 200) => String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, max);

// Une valeur qui commence par = + - @ deviendrait une FORMULE dans Sheets : on la protège (injection de formule).
function texte(t, max) {
  const v = propre(t, max);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

// Les commandes de Daniel Dubé (ou Dube) sont des tests (règle permanente de l'utilisateur, 08/12).
function estTest(...noms) {
  // pas de \b après « é » (ce n'est pas un caractère de mot pour \b) : on regarde la lettre suivante à la main
  return noms.some((n) => /(^|[^\p{L}])daniel\s+dub[eé](?![\p{L}])/iu.test(String(n || "").normalize("NFC")));
}
function contientLeon(articles) {
  return (articles || []).some((a) => /(^|[^\p{L}])l[ée]on(?![\p{L}])/iu.test(String(a.nom || "").normalize("NFC")));
}
function texteArticles(articles) {
  return (articles || []).map((a) => `${propre(a.nom, 60)} x${a.qte || 1}`).join(" ; ");
}
function decouperNom(complet) {
  const mots = propre(complet, 120).split(" ").filter(Boolean);
  return mots.length > 1 ? [mots[0], mots.slice(1).join(" ")] : [mots[0] || "", ""];
}

// ------------------------------------------------------------------------------------------------ Stripe → ligne
function siteDe(s) {
  const b = String((s && s.metadata && s.metadata.boutique) || "").trim().toLowerCase();
  return b === "danygame" ? "Dany Game" : "Pop’nDance";
}
function numeroDe(s) {
  return (siteDe(s) === "Dany Game" ? "DG-" : "NB-") + String((s && s.id) || "").slice(-8).toUpperCase();
}
function rembourse(pi) {
  const ch = pi && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  return !!(ch && (ch.refunded || (ch.amount_refunded > 0 && ch.amount_refunded >= ch.amount)));
}

// La session Stripe (avec line_items, total_details et payment_intent.latest_charge développés) → la ligne.
// `passe` : true au remplissage du passé (Traitement : LÉON → « En traitement », sinon « Traité »).
function ligneSession(s, { passe = false } = {}) {
  const det = s.customer_details || {};
  const liv = s.shipping_details || (s.collected_information && s.collected_information.shipping_details) || {};
  const a = liv.address || det.address || {};
  const nomComplet = liv.name || det.name || "";
  const [prenom, nom] = decouperNom(nomComplet);
  // 22/12 (Superviseur 1700) : le cahier de coloriages de popndance est un PDF (metadata.type=numerique) : marqué
  // « numérique » dans le registre, pour que personne ne cherche à l'emballer.
  const numerique = (l) => { const pr = l.price && l.price.product; return !!(pr && typeof pr === "object" && pr.metadata && pr.metadata.type === "numerique"); };
  const articles = ((s.line_items && s.line_items.data) || []).map((l) => ({
    nom: (l.description || (l.price && l.price.product && l.price.product.name) || "") + (numerique(l) ? " (numérique)" : ""),
    qte: l.quantity || 1,
    montant: l.amount_total != null ? l.amount_total : l.amount_subtotal || 0 }));
  const pi = typeof s.payment_intent === "object" && s.payment_intent ? s.payment_intent : {};
  const meta = pi.metadata || {};
  const test = estTest(nomComplet, det.name) || s.livemode === false;
  const statut = test ? "Test" : rembourse(pi) ? "Remboursée" : "Payée";
  const td = s.total_details || {};
  const c = {
    cle: s.id, numero: numeroDe(s), date: dateLocale(s.created), site: siteDe(s), statut,
    traitement: test ? "Test" : passe ? (contientLeon(articles) ? "En traitement" : "Traité") : "En traitement",
    prenom, nom, courriel: det.email || "", telephone: det.phone || liv.phone || "",
    adresse: [a.line1, a.line2].filter(Boolean).join(", "), ville: a.city || "", province: a.state || "",
    code_postal: a.postal_code || "", articles,
    sous_total: s.amount_subtotal || 0, taxes: td.amount_tax || 0, livraison: td.amount_shipping || 0, total: s.amount_total || 0,
    recu: meta.recu_envoye ? "Oui " + (/^\d{9,}$/.test(String(meta.recu_envoye)) ? jour(meta.recu_envoye) : "") : "Non",
    envoi: meta.chitchats || "", etiquette: "",          // le n° de suivi est écrit par le cron (lecture Chit Chats)
  };
  c.recu = c.recu.trim();
  return construire(c);
}

// Une commande WooCommerce reprise (le script local lit le CSV et envoie ces champs ; seulement pour une clé WC-<n°>).
function ligneWC(w) {
  const numero = String(w.commande || "").replace(/\D/g, "");
  if (!numero) throw new Error("commande WooCommerce sans numéro");
  const articles = (w.articles || []).map((x) => ({ nom: x.nom, qte: Number(x.qte) || 1, montant: Math.round(Number(x.montant || 0)) }));
  const test = estTest([w.prenom, w.nom].join(" "));
  return construire({
    cle: "WC-" + numero, numero: "WC-" + numero, date: propre(w.date, 16), site: "WooCommerce",
    statut: test ? "Test" : "Payée", traitement: test ? "Test" : contientLeon(articles) ? "En traitement" : "Traité",
    prenom: w.prenom, nom: w.nom, courriel: w.courriel, telephone: w.telephone, adresse: w.adresse, ville: w.ville,
    province: w.province, code_postal: w.code_postal, articles,
    sous_total: Math.round(Number(w.sous_total || 0)), taxes: Math.round(Number(w.taxes || 0)),
    livraison: Math.round(Number(w.livraison || 0)), total: Math.round(Number(w.total || 0)),
    recu: w.recu ? "Oui " + propre(w.recu, 10) : "Non", envoi: w.envoi || "", etiquette: w.etiquette || "",
  });
}

function construire(c) {
  const v = new Array(COLONNES.length).fill("");
  const mettre = (col, val) => { v[COL[col]] = val; };
  mettre("N° commande", c.numero); mettre("Date", c.date); mettre("Site", c.site); mettre("Statut", c.statut);
  mettre("Traitement", c.traitement); mettre("Prénom", texte(c.prenom, 60)); mettre("Nom", texte(c.nom, 80));
  mettre("Courriel", texte(c.courriel, 120)); mettre("Téléphone", texte(c.telephone, 30));
  mettre("Adresse", texte(c.adresse, 160)); mettre("Ville", texte(c.ville, 60)); mettre("Province", texte(c.province, 20));
  mettre("Code postal", texte(String(c.code_postal || "").toUpperCase(), 12)); mettre("Articles", texte(texteArticles(c.articles), 400));
  mettre("Nb articles", (c.articles || []).reduce((n, a) => n + (a.qte || 1), 0));
  mettre("Sous-total", dollars(c.sous_total)); mettre("Taxes", dollars(c.taxes));
  mettre("Livraison ($)", dollars(c.livraison)); mettre("Total", dollars(c.total));
  mettre("Reçu envoyé", c.recu || "Non"); mettre("Étiquette Chit Chats", texte(c.etiquette, 60));
  mettre("Expédié", "Non"); mettre("Livraison", c.statut === "Test" ? "" : "Non livré"); mettre("Note", "");
  mettre("Clé", c.cle); mettre("Envoi Chit Chats", texte(c.envoi, 40));
  const articles = (c.articles || []).map((a) => [c.numero, c.date, c.site, c.statut, texte(a.nom, 80), a.qte || 1,
    dollars(a.montant), c.cle]);
  return { cle: c.cle, numero: c.numero, valeurs: v, articles };
}

// ------------------------------------------------------------------------------------------------ Chit Chats → suivi
// L'envoi Chit Chats (GET /shipments/:id : status, tracking_events, carrier_tracking_code) → Expédié / Livraison / Note.
// Règle de l'utilisateur (08/12) : livré → Livré ; retour à l'expéditeur, adresse introuvable, colis perdu ou endommagé,
// ou AUCUN mouvement depuis plus de 7 jours (une fois parti) → Problème, avec la raison ; sinon → Non livré.
const PROBLEMES = [
  [/return(ed)?\s*to\s*sender|retour(n[ée])?\s*(à|a)\s*l'?exp[ée]diteur|\breturn/i, "Retour à l'expéditeur"],
  [/address|adresse|undeliverable|introuvable|cannot be delivered|ne peut (pas )?être livr/i, "Adresse introuvable"],
  [/\blost\b|perdu|missing/i, "Colis perdu"],
  [/damage|endommag/i, "Colis endommagé"],
  [/exception|cancel|annul|void/i, "Problème signalé par le transporteur"],
];
function suiviColis(e, maintenant) {
  const statut = String((e && e.status) || "").toLowerCase();
  const evts = (e && Array.isArray(e.tracking_events) ? e.tracking_events : [])
    .map((v) => ({ t: Date.parse(v && v.created_at) / 1000 || 0, txt: [v && v.title, v && v.subtitle, v && v.status].filter(Boolean).join(" ") }))
    .sort((x, y) => y.t - x.t);
  const parti = /in_transit|transit|received|inducted|released|resolved|shipped|delivered/.test(statut) || evts.length > 0;
  const premier = evts.length ? evts[evts.length - 1].t : 0;
  const expedie = parti ? "Oui" + (premier ? " " + jour(premier) : "") : "Non";
  if (statut === "delivered" || evts.some((v) => /\bdelivered\b|\blivr[ée]\b/i.test(v.txt) && !/not|pas|tent/i.test(v.txt))) {
    return { expedie, livraison: "Livré", note: "" };
  }
  for (const [motif, raison] of PROBLEMES) {
    if (motif.test(statut) || evts.slice(0, 3).some((v) => motif.test(v.txt))) return { expedie, livraison: "Problème", note: raison };
  }
  const dernier = evts.length ? evts[0].t : 0;
  if (parti && dernier && maintenant - dernier > SEPT_JOURS) {
    return { expedie, livraison: "Problème", note: `Aucun mouvement depuis le ${jour(dernier)}` };
  }
  return { expedie, livraison: "Non livré", note: "" };
}

// ------------------------------------------------------------------------------------------------ Google : jeton
function b64url(chaine) {
  return btoa(unescape(encodeURIComponent(chaine))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function compteDeService() {
  const brut = String(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!brut) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON absente");
  const sa = JSON.parse(brut);
  if (!sa.client_email || !sa.private_key) throw new Error("compte de service incomplet");
  return sa;
}
function signerRS256(donnees, cle) {
  return require("crypto").createSign("RSA-SHA256").update(donnees).sign(cle, "base64");
}
// Le JWT d'accès à Sheets (portée : feuilles seulement), valable 1 h.
function jwt(sa, maintenant, signer = signerRS256) {
  const entete = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corps = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token", iat: maintenant, exp: maintenant + 3600 }));
  const sig = signer(entete + "." + corps, sa.private_key).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return entete + "." + corps + "." + sig;
}
let jetonCache = null;
async function jeton(maintenant = Math.floor(Date.now() / 1000), signer) {
  if (jetonCache && jetonCache.fin > maintenant + 60) return jetonCache.valeur;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + jwt(compteDeService(), maintenant, signer) });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error("Google jeton " + r.status);
  jetonCache = { valeur: d.access_token, fin: maintenant + (Number(d.expires_in) || 3600) };
  return jetonCache.valeur;
}

// ------------------------------------------------------------------------------------------------ Google : feuille
function feuilleId() {
  const id = String(process.env.REGISTRE_FEUILLE_ID || "").trim();
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(id)) throw new Error("REGISTRE_FEUILLE_ID absente ou invalide");
  return id;
}
async function sheets(chemin, methode = "GET", corps) {
  const r = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + feuilleId() + chemin, { method: methode,
    headers: { Authorization: "Bearer " + await jeton(), "Content-Type": "application/json" },
    body: corps ? JSON.stringify(corps) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Sheets " + r.status + " " + propre(d && d.error && d.error.message, 120));
  return d;
}
const plage = (onglet, a1) => "/values/" + encodeURIComponent(`'${onglet}'!${a1}`);
const cellule = (v) => (typeof v === "number" ? { userEnteredValue: { numberValue: v } } : { userEnteredValue: { stringValue: String(v) } });

async function idsOnglets() {
  const d = await sheets("?fields=sheets.properties(sheetId,title)");
  const ids = {};
  (d.sheets || []).forEach((s) => { ids[s.properties.title] = s.properties.sheetId; });
  return ids;
}

// Les clés déjà présentes → numéro de ligne (1 = première ligne de la feuille). Une seule lecture de la colonne.
async function lireCles() {
  const d = await sheets(plage(ONGLET, `${LETTRE(COL["Clé"])}${PREMIERE}:${LETTRE(COL["Clé"])}`) + "?majorDimension=COLUMNS");
  const col = (d.values && d.values[0]) || [];
  const cles = new Map();
  col.forEach((cle, i) => { if (cle && !cles.has(cle)) cles.set(cle, PREMIERE + i); });
  return cles;
}

// Ajoute la ligne EN HAUT (ligne 3) si sa clé n'existe pas ; sinon met à jour seulement les colonnes automatiques
// (Statut, Reçu envoyé, Étiquette, Envoi Chit Chats) : Traitement, Expédié, Livraison et Note restent tels quels.
// Une seule requête batchUpdate pour l'insertion et les valeurs : deux ventes au même moment ne se mélangent pas.
async function ecrire(ligne, { cles, ids } = {}) {
  cles = cles || await lireCles();
  ids = ids || await idsOnglets();
  if (!(ONGLET in ids)) throw new Error("onglet « Commandes » absent : lancer l'installation");
  const existante = cles.get(ligne.cle);
  if (existante) {
    const donnees = ["Statut", "Reçu envoyé", "Étiquette Chit Chats", "Envoi Chit Chats"]
      .filter((c) => ligne.valeurs[COL[c]] !== "" && !(c === "Reçu envoyé" && ligne.valeurs[COL[c]] === "Non"))
      .map((c) => ({ range: `'${ONGLET}'!${LETTRE(COL[c])}${existante}`, values: [[ligne.valeurs[COL[c]]]] }));
    if (donnees.length) await sheets("/values:batchUpdate", "POST", { valueInputOption: "RAW", data: donnees });
    return { cle: ligne.cle, action: "mise à jour", ligne: existante };
  }
  const requetes = [
    { insertDimension: { range: { sheetId: ids[ONGLET], dimension: "ROWS", startIndex: PREMIERE - 1, endIndex: PREMIERE }, inheritFromBefore: false } },
    { updateCells: { start: { sheetId: ids[ONGLET], rowIndex: PREMIERE - 1, columnIndex: 0 },
      rows: [{ values: ligne.valeurs.map(cellule) }], fields: "userEnteredValue" } },
  ];
  if (ligne.articles.length && ARTICLES in ids) {
    requetes.push({ appendCells: { sheetId: ids[ARTICLES], rows: ligne.articles.map((a) => ({ values: a.map(cellule) })), fields: "userEnteredValue" } });
  }
  await sheets(":batchUpdate", "POST", { requests: requetes });
  // les lignes existantes ont toutes glissé d'un cran vers le bas
  for (const [k, n] of cles) cles.set(k, n + 1);
  cles.set(ligne.cle, PREMIERE);
  return { cle: ligne.cle, action: "ajoutée", ligne: PREMIERE };
}

// Le suivi d'une ligne : Expédié, Livraison et Note (Note seulement si c'est un problème, ou pour effacer une ancienne raison).
async function ecrireSuivi(numLigne, s) {
  const d = [
    { range: `'${ONGLET}'!${LETTRE(COL["Expédié"])}${numLigne}:${LETTRE(COL["Livraison"])}${numLigne}`, values: [[s.expedie, s.livraison]] },
  ];
  if (s.livraison === "Problème" || s.effacerNote) d.push({ range: `'${ONGLET}'!${LETTRE(COL["Note"])}${numLigne}`, values: [[s.note || ""]] });
  if (s.numero) d.push({ range: `'${ONGLET}'!${LETTRE(COL["Étiquette Chit Chats"])}${numLigne}`, values: [[texte(s.numero, 60)]] });
  await sheets("/values:batchUpdate", "POST", { valueInputOption: "RAW", data: d });
}

// Les lignes à suivre (pas Test, pas encore Livré, avec un envoi Chit Chats) : [{ ligne, envoi, livraison, note }].
async function lignesASuivre() {
  const d = await sheets(plage(ONGLET, `A${PREMIERE}:${DERNIERE}`));
  return (d.values || []).map((v, i) => ({ ligne: PREMIERE + i, statut: v[COL["Statut"]], livraison: v[COL["Livraison"]] || "",
    note: v[COL["Note"]] || "", envoi: v[COL["Envoi Chit Chats"]] || "" }))
    .filter((x) => x.envoi && x.statut !== "Test" && x.livraison !== "Livré");
}

// ------------------------------------------------------------------------------------------------ installation
// Crée les 3 onglets (s'ils manquent), l'en-tête figée, le filtre, les listes et couleurs, le compteur de Problèmes,
// la recherche (UN seul FILTER) et masque les 2 colonnes techniques. Sans danger si on la relance.
async function installer() {
  let ids = await idsOnglets();
  const manquants = [ONGLET, RECHERCHE, ARTICLES].filter((t) => !(t in ids));
  if (manquants.length) {
    await sheets(":batchUpdate", "POST", { requests: manquants.map((title) => ({ addSheet: { properties: { title } } })) });
    ids = await idsOnglets();
  }
  const s = ids[ONGLET], col = (n) => ({ sheetId: s, startRowIndex: PREMIERE - 1, startColumnIndex: COL[n], endColumnIndex: COL[n] + 1 });
  const couleur = (r, g, b) => ({ red: r / 255, green: g / 255, blue: b / 255 });
  const regle = (n, valeur, fond) => ({ addConditionalFormatRule: { index: 0, rule: { ranges: [col(n)],
    booleanRule: { condition: { type: "TEXT_EQ", values: [{ userEnteredValue: valeur }] }, format: { backgroundColor: fond } } } } });
  const requetes = [
    // formules écrites avec des virgules : la feuille est mise en anglais (Canada), dollars canadiens, heure de Toronto
    { updateSpreadsheetProperties: { properties: { locale: "en_CA", timeZone: FUSEAU }, fields: "locale,timeZone" } },
    { updateSheetProperties: { properties: { sheetId: s, index: 0, gridProperties: { frozenRowCount: ENTETE, columnCount: COLONNES.length } },
      fields: "index,gridProperties.frozenRowCount,gridProperties.columnCount" } },
    { updateCells: { start: { sheetId: s, rowIndex: 0, columnIndex: 0 }, fields: "userEnteredValue,userEnteredFormat.textFormat",
      rows: [
        { values: [{ userEnteredValue: { stringValue: "Registre des commandes" }, userEnteredFormat: { textFormat: { bold: true, fontSize: 14 } } },
          { userEnteredValue: { formulaValue: `="Problèmes : "&COUNTIF(${LETTRE(COL["Livraison"])}${PREMIERE}:${LETTRE(COL["Livraison"])},"Problème")` },
            userEnteredFormat: { textFormat: { bold: true, foregroundColor: couleur(192, 0, 0) } } }] },
        { values: COLONNES.map((n) => ({ userEnteredValue: { stringValue: n }, userEnteredFormat: { textFormat: { bold: true } } })) },
      ] } },
    { setBasicFilter: { filter: { range: { sheetId: s, startRowIndex: ENTETE - 1, startColumnIndex: 0, endColumnIndex: COLONNES.length } } } },
    { setDataValidation: { range: col("Traitement"), rule: { condition: { type: "ONE_OF_LIST", values: TRAITEMENTS.map((v) => ({ userEnteredValue: v })) }, showCustomUi: true, strict: false } } },
    { setDataValidation: { range: col("Livraison"), rule: { condition: { type: "ONE_OF_LIST", values: LIVRAISONS.map((v) => ({ userEnteredValue: v })) }, showCustomUi: true, strict: false } } },
    { setDataValidation: { range: col("Expédié"), rule: { condition: { type: "ONE_OF_LIST", values: ["Oui", "Non"].map((v) => ({ userEnteredValue: v })) }, showCustomUi: true, strict: false } } },
    regle("Traitement", "En traitement", couleur(255, 229, 180)), regle("Traitement", "Traité", couleur(200, 235, 200)),
    regle("Livraison", "Livré", couleur(200, 235, 200)), regle("Livraison", "Non livré", couleur(230, 230, 230)),
    regle("Livraison", "Problème", couleur(255, 199, 199)),
    { repeatCell: { range: { sheetId: s, startRowIndex: PREMIERE - 1, startColumnIndex: COL["Sous-total"], endColumnIndex: COL["Total"] + 1 },
      cell: { userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: "#,##0.00 $" } } }, fields: "userEnteredFormat.numberFormat" } },
    { updateDimensionProperties: { range: { sheetId: s, dimension: "COLUMNS", startIndex: COL["Clé"], endIndex: COLONNES.length },
      properties: { hiddenByUser: true }, fields: "hiddenByUser" } },
    // Recherche : une case (B1) et UN seul FILTER (nom, courriel, code postal, numéro, téléphone)
    { updateCells: { start: { sheetId: ids[RECHERCHE], rowIndex: 0, columnIndex: 0 }, fields: "userEnteredValue",
      rows: [{ values: [{ userEnteredValue: { stringValue: "Chercher (nom, courriel, code postal, n° ou téléphone) :" } }, { userEnteredValue: { stringValue: "" } }] },
        { values: [] },
        { values: [{ userEnteredValue: { formulaValue: rechercheFormule() } }] }] } },
    { updateCells: { start: { sheetId: ids[ARTICLES], rowIndex: 0, columnIndex: 0 }, fields: "userEnteredValue",
      rows: [{ values: ARTICLES_COLONNES.map((n) => ({ userEnteredValue: { stringValue: n } })) }] } },
    { updateSheetProperties: { properties: { sheetId: ids[ARTICLES], gridProperties: { frozenRowCount: 1 } }, fields: "gridProperties.frozenRowCount" } },
  ];
  await sheets(":batchUpdate", "POST", { requests: requetes });
  return { onglets: [ONGLET, RECHERCHE, ARTICLES], ajoutes: manquants };
}
function rechercheFormule() {
  const c = (n) => `${ONGLET}!${LETTRE(COL[n])}${PREMIERE}:${LETTRE(COL[n])}`;
  const champs = ["N° commande", "Prénom", "Nom", "Courriel", "Téléphone", "Code postal"].map(c).join("&\" \"&");
  return `=IF(LEN(B1)<2,"Tape au moins 2 caractères en B1",IFERROR(FILTER(${ONGLET}!A${PREMIERE}:${LETTRE(COL["Note"])},` +
    `ISNUMBER(SEARCH(TRIM(B1),${champs}))),"Aucune commande trouvée"))`;
}

module.exports = {
  COLONNES, COL, ONGLET, RECHERCHE, ARTICLES, PREMIERE, ARTICLES_COLONNES,
  dateLocale, estTest, rembourse, contientLeon, texteArticles, decouperNom, texte, siteDe, numeroDe,
  ligneSession, ligneWC, suiviColis, b64url, jwt, jeton, sheets, lireCles, ecrire, ecrireSuivi, lignesASuivre,
  installer, rechercheFormule, idsOnglets,
  _reinitialiser: () => { jetonCache = null; },
};
