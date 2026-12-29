// POST /api/stripe-webhook ← Stripe (checkout.session.completed, checkout.session.async_payment_succeeded).
// Même compte Stripe que Pop’nDance : on ne traite QUE les sessions metadata.boutique=danygame. Toute autre session
// (Pop’nDance) est ignorée avec un 200, AVANT toute lecture chez Stripe et tout envoi.
// Pour une vente Dany Game payée :
//   1) le reçu au client (une fois : metadata.recu_envoye sur le paiement) ;
//   1 bis) 21/12 : le TICKET de commande (api/_ticket.js, même format que Pop’nDance) à info@ SEULEMENT (une fois :
//      recu_boutique). S'il rate : le registre s'écrit quand même et on répond 500, Stripe renvoie, seul le ticket repart.
//   2) 07/12 : Chit Chats, comme Pop’nDance : UN envoi pour le colis (jeux + peluches, api/_colis.js), l'étiquette achetée
//      (ou pas : CHITCHATS_ACHAT=manuel) et JOINTE au reçu boutique ; si elle arrive plus tard, « 🖨️ Étiquette prête ».
//      Une seule fois (metadata.chitchats, chitchats_etiquette, etiquette_envoyee). Si Chit Chats ne répond pas, tout
//      le reste est fait et le webhook répond 500 : Stripe renverra l'événement, seule cette étape sera reprise.
// Variables Vercel : STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (le secret du point de webhook Dany Game, pas celui de
// Pop’nDance), BREVO_API_KEY, BREVO_EXPEDITEUR, NUMERO_TPS, NUMERO_TVQ (21/12 : COURRIEL_BOUTIQUE ne sert plus, tout va à info@).
const crypto = require("crypto");
const { construire } = require("./_recu.js");
const recuPop = require("./_recu_popndance.js");
const { partager } = require("./_partage.js");
const { ajouterAuRegistre } = require("./_registre_client.js");
const courriels = require("./_courriels.js");
const boutique = require("./_recu_boutique.js");
const T = require("./_ticket.js");
const { fetchReessai } = require("./_reessai.js");
const CONFIG = require("./_config.js");
const chitchats = require("./_chitchats.js");
const colis = require("./_colis.js");
const pub = require("./_pub.js");
const listes = require("./_listes.js");
const R = require("./_registre.js");

const ENTREPRISE = { nom: "Ready Go Game (10985139 Canada Inc.)", adresse: "1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6" };
const SITE = "https://www.danygamecollection.com";

function corpsBrut(req) {
  return new Promise((ok, ko) => {
    const morceaux = [];
    req.on("data", (m) => morceaux.push(Buffer.isBuffer(m) ? m : Buffer.from(m)));
    req.on("end", () => ok(Buffer.concat(morceaux)));
    req.on("error", ko);
  });
}

// Signature Stripe : t=…,v1=… ; HMAC-SHA256 de « t.corps » avec le secret du webhook, 5 min de tolérance.
function signatureValide(brut, entete, secret) {
  if (!entete || !secret) return false;
  const parts = String(entete).split(",").map((p) => p.trim().split("="));
  const t = (parts.find((p) => p[0] === "t") || [])[1];
  const v1 = parts.filter((p) => p[0] === "v1").map((p) => p[1]);
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const attendu = Buffer.from(crypto.createHmac("sha256", secret).update(t + "." + brut.toString("utf8"), "utf8").digest("hex"));
  return v1.some((s) => {
    const b = Buffer.from(String(s));
    return b.length === attendu.length && crypto.timingSafeEqual(b, attendu);
  });
}

// Une session à nous ? Seulement si elle porte metadata.boutique=danygame.
function pourNous(s) {
  return !!(s && s.metadata && String(s.metadata.boutique || "").trim().toLowerCase() === CONFIG.BOUTIQUE);
}

async function stripe(chemin, params, methode = "GET") {
  const corps = params ? new URLSearchParams(params).toString() : "";
  const r = await fetchReessai("https://api.stripe.com/v1/" + chemin + (methode === "GET" && corps ? "?" + corps : ""), {
    method: methode,
    headers: { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded" },
    body: methode === "POST" ? corps : undefined,
  }, { limite: 8000 });
  const d = await r.json();
  if (!r.ok) throw new Error((d.error && d.error.message) || "Stripe " + r.status);
  return d;
}

function pourcentage(p) {
  return String(Math.round(Number(p) * 1000) / 1000).replace(".", ",") + " %";
}

// L'adresse brute de Stripe (pour Chit Chats).
function adresseStripe(s) {
  const det = s.customer_details || {};
  const liv = s.shipping_details || (s.collected_information && s.collected_information.shipping_details) || {};
  return { a: liv.address || det.address || {}, nom: liv.name || det.name || "", telephone: det.phone || liv.phone || "" };
}

// La session Stripe → la commande du reçu.
function commande(s) {
  const det = s.customer_details || {};
  const liv = s.shipping_details || (s.collected_information && s.collected_information.shipping_details) || {};
  const a = liv.address || det.address || {};
  const nom = liv.name || det.name || "";
  const adresse = [nom, a.line1, a.line2, [a.city, a.state ? `(${a.state})` : "", a.postal_code].filter(Boolean).join(" "),
    a.country === "CA" ? "Canada" : a.country || ""].filter(Boolean);
  const articles = ((s.line_items && s.line_items.data) || []).map((l) => {
    const prod = l.price && typeof l.price.product === "object" ? l.price.product : {};
    return { id: (prod.metadata && prod.metadata.id) || "", nom: l.description || prod.name || "", qte: l.quantity || 1,
             total: l.amount_subtotal != null ? l.amount_subtotal : l.amount_total,
             taxe: Number.isInteger(l.amount_tax) ? l.amount_tax : null };          // pour partager les reçus (05/12)
  });
  const td = s.total_details || {};
  let taxes = ((td.breakdown && td.breakdown.taxes) || []).filter((x) => x.amount > 0).map((x) => ({
    nom: x.rate ? `${x.rate.display_name || ""} ${x.rate.percentage != null ? pourcentage(x.rate.percentage) : ""}`.trim() : null,
    montant: x.amount }));
  if (!taxes.length && td.amount_tax > 0) taxes = [{ nom: null, montant: td.amount_tax }];
  return {
    numero: "DG-" + String(s.id || "").slice(-8).toUpperCase(),
    session: s.id || "",
    date: s.created || Math.floor(Date.now() / 1000),
    prenom: String(det.name || nom || "").trim().split(/\s+/)[0] || "",
    courriel: det.email,
    telephone: det.phone || liv.phone || "",            // pour le transporteur (bon d'expédition seulement)
    nom: det.name || nom,
    province: a.state || "",
    pays: a.country || "",
    articles,
    sous_total: s.amount_subtotal || 0,
    livraison: td.amount_shipping || 0,
    taxes,
    total: s.amount_total || 0,
    adresse,
    // 29/12 : le code promo « livraison gratuite » de la session (api/paiement.js), seulement s'il y en a un
    ...(s.metadata && /^[A-Z0-9_-]{3,40}$/.test(String(s.metadata.code || "")) ? { code_promo: String(s.metadata.code) } : {}),
  };
}

// 29/12 : le ticket boutique (api/_ticket.js, fichier PARTAGÉ avec popndance, donc pas touché) dit « Livraison gratuite » ;
// avec un code promo, on y ajoute le code, pour la boutique seulement (le client ne le voit pas dans son reçu).
function avecCodePromo(b, c) {
  if (!c || !c.code_promo) return b;
  const t = "Livraison gratuite (code promo " + c.code_promo + ")";       // code : lettres, chiffres, - et _ seulement
  return Object.assign({}, b, { texte: b.texte.split("Livraison gratuite").join(t), html: b.html.split("Livraison gratuite").join(t) });
}

async function brevo(message) {
  const r = await fetchReessai("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": String(process.env.BREVO_API_KEY || "").trim(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(message),
  }, { essais: 4, limite: 8000 });
  if (!r.ok) throw new Error("Brevo " + r.status + " " + (await r.text()).slice(0, 200));
  return r.json();
}

// « Votre jeu est en route » au client, une seule fois (metadata.suivi_envoye). PRÊT MAIS INACTIF : appelé seulement
// quand CHITCHATS_ACTIF=true et qu'un numéro de suivi existe (lot Chit Chats, À CONFIRMER). Renvoie ce qui s'est passé.
async function envoyerSuivi({ c, numero, fait, noter }) {
  if (CONFIG.CHITCHATS_ACTIF !== true) return "inactif";
  if ((fait || {}).suivi_envoye) return "déjà envoyé";
  if (!c.courriel || !numero) return "pas de numéro";
  const lien = `${SITE}/suivi/?s=${encodeURIComponent(c.session)}`;
  const m = courriels.suivi({ prenom: c.prenom, commande: c.numero, numero, lien, site: SITE });
  await brevo({ sender: { name: "Dany Game Collection", email: String(process.env.BREVO_EXPEDITEUR || "").trim() },
    to: [{ email: c.courriel, name: c.nom || undefined }],
    replyTo: { email: boutique.BOUTIQUE() || String(process.env.BREVO_EXPEDITEUR || "").trim(), name: "Dany Game Collection" },
    subject: m.sujet, htmlContent: m.html, textContent: m.texte, tags: ["dg-suivi"] });
  await noter("suivi_envoye", Math.floor(Date.now() / 1000));
  return "envoyé";
}

// 07/12 : le traitement d'une session payée, séparé du webhook pour pouvoir le REJOUER sans nouveau paiement
// (api/diag-webhook.js). Les marques « une seule fois » (metadata du paiement) empêchent tout doublon.
// Renvoie { numero, etapes } (sans donnée personnelle) ou { ignore }.
async function traiter(sessionId, options) {
  const forcer = !!(options && options.forcer);       // diagnostic seulement : renvoyer même si la marque dit « déjà envoyé »
  const etapes = [];
  {
    const s = await stripe("checkout/sessions/" + encodeURIComponent(sessionId), [
      ["expand[]", "line_items.data.price.product"], ["expand[]", "total_details.breakdown"], ["expand[]", "payment_intent.latest_charge"]]);
    if (!pourNous(s)) return { ignore: "autre boutique" };
    const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
    const fait = forcer ? {} : (pi && pi.metadata) || {};
    if (forcer) etapes.push("renvoi forcé (marques ignorées)");
    const noter = (cle, valeur) => pi ? stripe("payment_intents/" + pi.id, { [`metadata[${cle}]`]: String(valeur) }, "POST")
      .catch((e) => console.error("commande: marque non posée", cle, e.message)) : Promise.resolve();
    const c = commande(s);
    const expediteur = String(process.env.BREVO_EXPEDITEUR || "").trim();
    const reponse = boutique.BOUTIQUE() || expediteur;
    const entreprise = Object.assign({ tps: process.env.NUMERO_TPS, tvq: process.env.NUMERO_TVQ }, ENTREPRISE);
    const charge = pi && pi.latest_charge && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
    const lienSuivi = `${SITE}/suivi/?s=${encodeURIComponent(c.session)}`;
    const colisComplet = boutique.aExpedier(c.articles);

    // 2) Chit Chats : l'envoi du colis (une seule fois), et son étiquette.
    let envoiCC = fait.chitchats ? { id: fait.chitchats } : null, erreurCC = "";
    if (CONFIG.CHITCHATS_ACTIF === true && chitchats.actif()) {
      try {
        const { a, nom, telephone } = adresseStripe(s);
        const corps = colis.envoi(c, a, nom, telephone);
        const taille = { weight_unit: "g", weight: corps.weight, size_unit: "cm", size_x: corps.size_x, size_y: corps.size_y,
          size_z: corps.size_z, package_type: "parcel" };
        if (!envoiCC) {
          envoiCC = await chitchats.creerEnvoi(corps, (id) => noter("chitchats", id));
          etapes.push("Chit Chats : envoi créé n° " + envoiCC.id);
        } else if (fait.chitchats_etiquette) {
          // étiquette déjà achetée : on la RELIT seulement (jamais un 2e achat), si elle doit encore partir quelque part
          if (!fait.etiquette_envoyee || !fait.suivi_envoye) {
            const e = await chitchats.lireEnvoi(fait.chitchats);
            envoiCC = { id: fait.chitchats, etiquette: e.postage_label_pdf_url || e.postage_label_png_url || "", numero: chitchats.numeroSuivi(e),
              suivi: e.tracking_url || "", tarif: e.postage_description || e.postage_type || "" };
          }
        } else if (fait.chitchats !== "cree" && chitchats.achatAuto()) {
          envoiCC = await chitchats.acheter(fait.chitchats, taille);   // l'envoi existe, son étiquette reste à acheter
        }
        if (envoiCC.etiquette && !fait.chitchats_etiquette) await noter("chitchats_etiquette", envoiCC.tarif || "achetee");
        if (envoiCC.etiquette) etapes.push("Chit Chats : étiquette prête" + (envoiCC.tarif ? " (" + envoiCC.tarif + ")" : ""));
        if (envoiCC.erreurAchat) { erreurCC = envoiCC.erreurAchat; etapes.push("Chit Chats : étiquette pas encore achetée : " + propre(erreurCC)); }
      } catch (e) {
        erreurCC = e.message; etapes.push("Chit Chats : envoi pas encore créé : " + propre(e.message));
      }
    }
    const etiquette = !envoiCC ? null : {
      pdf: envoiCC.etiquette || "", lien: envoiCC.lien || "",
      texte: envoiCC.etiquette ? "✅ Étiquette Chit Chats jointe à ce courriel" + (envoiCC.tarif ? " (" + envoiCC.tarif + (envoiCC.prix ? ", " + envoiCC.prix + " $" : "") + ")" : "") + " : imprime-la, colle-la et dépose le colis."
        : chitchats.achatAuto() ? "⏳ Envoi Chit Chats n° " + envoiCC.id + " créé, étiquette pas encore achetée : nouvel essai automatique ; un courriel « Étiquette prête » suivra."
        : "Envoi Chit Chats n° " + envoiCC.id + " créé : choisis le tarif et paie l'étiquette dans Chit Chats (CHITCHATS_ACHAT=manuel).",
    };
    const pieceJointe = envoiCC && envoiCC.etiquette
      ? [{ url: envoiCC.etiquette, name: "etiquette-" + c.numero + (/\.png(\?|$)/i.test(envoiCC.etiquette) ? ".png" : ".pdf") }] : null;
    let etiquetteJointe = false;

    if (!c.courriel) etapes.push("pas de courriel client dans la session : pas de reçu client");
    let erreurTicket = "";
    // 05/12 : jeux + peluches = deux reçus (Dany Game et Pop’nDance), chacun avec ses marques « une seule fois ».
    // 11/12 (DG-S7PWFEKW, 3 peluches) : l'étiquette du colis part avec le bon de la part qui PORTE le colis : la part
    // Dany Game s'il y en a une, sinon la seule part (commande de peluches seulement, marque popndance).
    const parts = partager(c);
    const porteur = parts.find((x) => x.marque !== "popndance") || parts[0];
    const kPorteur = porteur.marque === "popndance" ? "_nb" : "";
    for (const part of parts) {
      const pop = part.marque === "popndance";
      const k = pop ? "_nb" : "";                                   // recu_envoye / recu_envoye_nb, etc.
      const nom = pop ? "Pop’nDance" : "Dany Game Collection";
      const recu = pop
        ? recuPop.construire({ commande: part.commande, lang: "fr", site: "https://www.popndance.com", entreprise, lienSuivi,
            note: part.autre ? `Livrée dans le même colis que ta commande Dany Game ${part.autre}.` : null })
        : construire({ commande: part.commande, site: SITE, entreprise,
            note: part.autre ? `Vos peluches Pop’nDance (commande ${part.autre}) arrivent dans le même colis ; leur reçu suit dans un courriel séparé.` : null });

      // 1) Le client : ce reçu, une seule fois.
      if (!fait["recu_envoye" + k] && c.courriel) {
        await brevo({
          sender: { name: nom, email: expediteur },
          to: [{ email: c.courriel, name: c.nom || undefined }],
          replyTo: { email: reponse, name: nom },
          subject: recu.sujet, htmlContent: recu.html, textContent: recu.texte, tags: [pop ? "dg-recu-nb" : "dg-recu"],
        });
        await noter("recu_envoye" + k, Math.floor(Date.now() / 1000));
        console.log("recu envoyé", part.commande.numero);            // jamais le courriel du client
        etapes.push("reçu client envoyé " + part.commande.numero);
      }
      // 1 bis) Nous : le TICKET (= bon d'expédition + copie du reçu), à info@, une seule fois. Un échec ne bloque rien
      // d'autre ; il fait répondre 500 à la fin (Stripe renvoie, la marque « recu_boutique » évite tout doublon).
      if (!fait["recu_boutique" + k] && part !== porteur) {
        // 21/12 (Lucas, 1659) : commande mixte = UN SEUL ticket, celui du porteur, qui liste tout le colis. L'autre part
        // ne s'envoie pas : sa marque est seulement posée (le registre, lui, inscrit toute la commande plus bas).
        await noter("recu_boutique" + k, Math.floor(Date.now() / 1000));
        etapes.push("ticket : " + part.commande.numero + " est dans le ticket " + porteur.commande.numero);
      } else if (!fait["recu_boutique" + k]) {
        try {
          const avecEtiquette = part === porteur;                  // l'étiquette du colis va avec le bon qui porte le colis
          const genre = (x) => ({ qte: x.qte, nom: x.nom, genre: /^peluche-/.test(String(x.id || "")) ? "peluche" : "jeu" });
          const tout = part.autre ? c.articles : part.commande.articles;   // le porteur liste tout le colis
          const b = avecCodePromo(T.ticket({ boutique: pop ? "popndance" : "danygame", commande: part.commande, colis: tout.map(genre),
            telephone: c.telephone, paiement: pi && pi.id,
            etiquette }), part.commande);
          const message = { sender: { name: nom + " · commandes", email: expediteur }, to: [{ email: T.INTERNE }],
            subject: b.sujet, htmlContent: b.html, textContent: b.texte, tags: [pop ? "dg-ticket-nb" : "dg-ticket"] };
          if (avecEtiquette && pieceJointe) {
            try { await brevo(Object.assign({}, message, { attachment: pieceJointe })); etiquetteJointe = true; }
            catch (e) { console.error("ticket: étiquette non jointe", propre(e.message)); await brevo(message); }
          } else await brevo(message);
          await noter("recu_boutique" + k, Math.floor(Date.now() / 1000));
          console.log("ticket envoyé", part.commande.numero);
          etapes.push("ticket envoyé " + part.commande.numero);
        } catch (e) {
          erreurTicket = propre(e.message);
          console.error("ticket: non envoyé", part.commande.numero, erreurTicket);
          etapes.push("ticket NON envoyé " + part.commande.numero + " : " + erreurTicket);
        }
      }
    }
    if (fait.recu_envoye && fait.recu_boutique) etapes.push("reçus déjà envoyés (marques posées)");

    // 3) L'étiquette arrivée APRÈS le reçu boutique : « 🖨️ Étiquette prête », une seule fois, avec l'étiquette jointe.
    if (etiquetteJointe) await noter("etiquette_envoyee", Math.floor(Date.now() / 1000));
    else if (pieceJointe && fait["recu_boutique" + kPorteur] && !fait.etiquette_envoyee) {
      const genre = (x) => ({ qte: x.qte, nom: x.nom, genre: /^peluche-/.test(String(x.id || "")) ? "peluche" : "jeu" });
      const m = T.etiquettePrete({ boutique: porteur.marque === "popndance" ? "popndance" : "danygame", commande: c,
        colis: c.articles.map(genre), etiquette });
      try {
        await brevo({ sender: { name: "Dany Game Collection · commandes", email: expediteur }, to: [{ email: T.INTERNE }],
          subject: m.sujet, htmlContent: m.html, textContent: m.texte, attachment: pieceJointe, tags: ["dg-etiquette"] });
        await noter("etiquette_envoyee", Math.floor(Date.now() / 1000));
        etapes.push("étiquette prête envoyée " + c.numero);
      } catch (e) { etapes.push("étiquette prête NON envoyée : " + propre(e.message)); }
    }
    // 4) Le client : son numéro de suivi, dès que l'étiquette est achetée (une fois).
    if (envoiCC && envoiCC.etiquette && envoiCC.numero && !fait.suivi_envoye) {
      const r = await envoyerSuivi({ c, numero: envoiCC.numero, fait, noter }).catch((e) => "erreur " + propre(e.message));
      etapes.push("suivi client : " + r);
    }
    // 5) 08/12 (Sara) : le registre des commandes (Google Sheet). Ne lève jamais d'erreur, au plus 3 s, et ne change
    // JAMAIS la réponse du webhook ; un oubli est rattrapé par le cron quotidien du registre.
    const reg = await ajouterAuRegistre({ session_id: s.id || sessionId });
    etapes.push("registre : " + (reg.ok ? reg.action || "ok" : reg.raison));
    // 28/12 : la liste « Acheteurs Dany Game (tacite) » (api/_listes.js), seulement un achat payé et réel. Éteint sans
    // LISTE_ACHETEURS=marche. Ne lève jamais d'erreur, 4 s au plus : si Brevo ne répond pas, la vente continue.
    const acheteur = await listes.ajouterAcheteur(s, R);
    if (acheteur !== "éteint") etapes.push("liste acheteurs : " + acheteur);   // rien à dire si c'est éteint
    // 22/12 : l'achat à Meta (API Conversions), une seule fois par commande ; éteint sans META_CAPI_TOKEN
    if (!fait.pub_meta) {
      const r = await pub.envoyerAchat(s, CONFIG.BOUTIQUE);
      if (!/^meta: (non branché|témoins refusés|autre boutique)$/.test(r)) etapes.push(r);   // rien à dire s'il n'y avait rien à envoyer
      if (r === "meta: ok") await noter("pub_meta", Math.floor(Date.now() / 1000));
    }
    // 29/12 : l'achat à TikTok (Events API), une seule fois ; éteint sans TIKTOK_PIXEL_ID + TIKTOK_EVENTS_TOKEN.
    // Ne lève jamais d'erreur : une panne de TikTok n'empêche ni le reçu, ni le ticket, ni Meta.
    if (!fait.pub_tiktok) {
      const t = await pub.envoyerTiktok(s, CONFIG.BOUTIQUE);
      if (!/^tiktok: (non branché|témoins refusés|autre boutique)$/.test(t)) etapes.push(t);
      if (t === "tiktok: ok") await noter("pub_tiktok", Math.floor(Date.now() / 1000));
    }
    return { numero: c.numero, etapes, erreurCC, erreurTicket };
  }
}

// Un message d'erreur sans adresse courriel (Brevo peut citer l'adresse refusée).
function propre(m) { return String(m || "").replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[courriel]").slice(0, 160); }

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
  const brut = await corpsBrut(req);
  if (!signatureValide(brut, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET)) {
    console.error("webhook: signature refusée", req.headers["stripe-signature"] ? "(en-tête présent)" : "(pas d'en-tête)");
    return res.status(400).json({ erreur: "signature" });
  }
  let ev;
  try { ev = JSON.parse(brut.toString("utf8")); } catch (e) { return res.status(400).json({ erreur: "json" }); }
  const objet = ev.data && ev.data.object;
  if (!pourNous(objet)) {
    console.log("webhook:", ev.type, "ignoré : boutique =", JSON.stringify(String((objet && objet.metadata && objet.metadata.boutique) || "").slice(0, 20)));
    return res.json({ ok: true, ignore: "autre boutique" });   // Pop’nDance : son webhook s'en charge
  }
  const paye = (ev.type === "checkout.session.completed" && objet.payment_status === "paid") ||
               ev.type === "checkout.session.async_payment_succeeded";
  console.log("webhook:", ev.type, "DG-" + String(objet.id || "").slice(-8).toUpperCase(), paye ? "payée" : "pas encore payée");
  if (!paye) return res.json({ ok: true, ignore: ev.type, paiement: objet.payment_status || null });
  try {
    const r = await traiter(objet.id);
    if (r.ignore) return res.json({ ok: true, ignore: r.ignore });
    console.log("webhook: fini", r.numero, r.etapes.join(" | "));
    // le détail (sans donnée personnelle) apparaît dans Stripe → Webhooks → l'événement → « Réponse ».
    // Chit Chats en retard : tout le reste est fait et noté ; 500 pour que Stripe renvoie (seule l'étiquette est reprise).
    if (r.erreurCC || r.erreurTicket) return res.status(500).json({ erreur: r.erreurCC ? "chitchats" : "ticket", reessai: true, numero: r.numero, etapes: r.etapes });
    return res.json({ ok: true, numero: r.numero, etapes: r.etapes });
  } catch (e) {
    console.error("recu:", propre(e.message));
    return res.status(500).json({ erreur: "reçu non envoyé" });     // Stripe réessaiera
  }
};

module.exports.config = { api: { bodyParser: false } };
module.exports.signatureValide = signatureValide;
module.exports.pourNous = pourNous;
module.exports.commande = commande;
module.exports.envoyerSuivi = envoyerSuivi;
module.exports.traiter = traiter;
module.exports.stripe = stripe;
module.exports.propre = propre;
module.exports.adresseStripe = adresseStripe;
module.exports.brevo = brevo;
