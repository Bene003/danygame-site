// 28/12 : les listes Brevo de Dany Game, À PART de celles de popndance (même compte Brevo). Rien n'envoie d'annonce ici.
//   « Paniers gardés Dany Game »     : « Garder mon panier » (api/_garde.js), accord exprès, effacé après 30 jours au plus
//   « Acheteurs Dany Game (tacite) » : chaque achat payé et réel (webhook Stripe), DG_DERNIER_ACHAT = AAAA-MM-JJ ;
//                                      on peut leur écrire 2 ans après leur dernier achat (dansFenetre). Interrupteur LISTE_ACHETEURS.
//   « Nouveaux jeux (accord) »       : la case « prévenez-moi quand un nouveau jeu sort », accord exprès. Interrupteur NOUVEAUTES.
// Les champs sont préfixés DG_ : un même contact peut avoir un panier gardé chez popndance (PANIER…), sans mélange.
// desabonner() : un clic dans un courriel → retiré des 3 listes, panier effacé, et un STOP DANY GAME SEULEMENT (28/12,
// l'utilisateur) : liste « Désabonnés Dany Game » + DG_STOP = date et heure. Pas de STOP général dans Brevo : le compte est
// commun, popndance garde ses propres courriels. Tous les envois de Dany Game lisent DG_STOP (et le STOP général).
const { brevo, net, courrielValide } = require("./_brevo_contacts.js");
const envois = require("./_envois.js");

const LISTES = { panier: "Paniers gardés Dany Game", acheteurs: "Acheteurs Dany Game (tacite)", nouveautes: "Nouveaux jeux (accord)", stop: "Désabonnés Dany Game" };
const CHAMPS = {
  panier: ["DG_PANIER", "DG_PANIER_DATE", "DG_PANIER_ACCORD", "DG_PANIER_RAPPELS"],
  acheteurs: ["DG_DERNIER_ACHAT"],
  nouveautes: ["DG_NJ_DATE", "DG_NJ_ACCORD"],
  stop: ["DG_STOP"],
};
const JOUR = 86400, NOUVEAUX_JOUR = 40;       // Lucas (1429, popndance) : au plus 40 NOUVELLES personnes par 24 h et par liste

// Le texte EXACT montré à côté de la case (assets/panneau.js, assets/courriels.js, outils/construire.py).
// Un nouveau texte = une nouvelle clé : la preuve dit lequel a été montré.
const ACCORD_NOUVEAUTES = { "dg-nj-28dec": "Oui, prévenez-moi par courriel quand un nouveau jeu Dany Game sort." };

// La page où l'accord a été donné : un chemin du site seulement (rien d'autre n'est gardé), sinon « ? »
// (avec l'endroit après « # » : pied, merci, panneau-merci, panier)
const page = (p) => (/^\/[\w\-./]{0,80}(#[a-z-]{1,20})?$/.test(String(p || "")) && !/\.\./.test(p) ? String(p) : "?");
// La preuve d'un accord : clé du texte | date et heure (UTC) | page | texte exact
const preuve = (cle, texte, maintenant, p) => [cle, new Date(maintenant * 1000).toISOString().replace(/\.\d{3}Z$/, "Z"), page(p), texte].join("|");

// La liste (et ses champs) : créée UNE fois, seulement quand quelqu'un s'inscrit. ecrire=false : null si elle n'existe pas.
const ids = {};
async function liste(quoi, ecrire) {
  if (ids[quoi]) return ids[quoi];
  const l = ((await brevo("GET", "contacts/lists?limit=50")).lists || []).find((x) => x.name === LISTES[quoi]);
  if (!l && !ecrire) return null;
  let id = l && l.id;
  if (!id) {
    const dossier = ((await brevo("GET", "contacts/folders?limit=10")).folders || [])[0];
    id = (await brevo("POST", "contacts/lists", { name: LISTES[quoi], folderId: dossier.id })).id;
  }
  if (ecrire) {
    const connus = new Set(((await brevo("GET", "contacts/attributes")).attributes || []).map((a) => a.name));
    for (const c of CHAMPS[quoi]) if (!connus.has(c)) await brevo("POST", "contacts/attributes/normal/" + c, { type: "text" });
  }
  return (ids[quoi] = id);
}

// Toute la liste, page après page (20 pages de 500 au plus)
async function tousLesContacts(id) {
  const tous = [];
  for (let off = 0, i = 0; i < 20; i++) {
    const c = (await brevo("GET", `contacts/lists/${id}/contacts?limit=500&offset=${off}`)).contacts || [];
    if (!c.length) break;
    tous.push(...c); off += c.length;
  }
  return tous;
}
// Un robot ne doit pas pouvoir inscrire des centaines d'inconnus : 40 nouvelles personnes par 24 h. Une personne déjà là passe.
function plein(deja, c, champDate, maintenant) {
  if (deja.some((x) => net(x.email) === c)) return false;
  return deja.filter((x) => maintenant - (Number((x.attributes || {})[champDate]) || 0) < JOUR).length >= NOUVEAUX_JOUR;
}

// ---- « Nouveaux jeux (accord) »
const nouveautesActif = () => envois.allume("NOUVEAUTES");
// Pendant l'essai, la case ne se voit qu'avec ?nouveautes=essai (comme ?garde=essai).
const nouveautesVisible = (apercu) => nouveautesActif() && (envois.mode("NOUVEAUTES") === "marche" || apercu === true);

async function inscrireNouveautes({ courriel, accord, texte, page: p, site_web, maintenant }) {
  if (!nouveautesActif()) return { ok: false, raison: "éteint" };
  if (accord !== true || !ACCORD_NOUVEAUTES[texte]) return { ok: false, raison: "sans accord" };
  if (site_web) return { ok: true };                                   // le piège à robots : rien gardé, rien dit
  const c = net(courriel);
  if (!courrielValide(c) || c.length > 120) return { ok: false, raison: "courriel" };
  if (envois.mode("NOUVEAUTES") === "essai" && c !== envois.adresseEssai()) return { ok: false, raison: "essai" };
  if (await envois.desabonne(c)) return { ok: true };                  // un STOP reste un STOP
  const id = await liste("nouveautes", true);
  if (plein(await tousLesContacts(id), c, "DG_NJ_DATE", maintenant)) return { ok: false, raison: "plein" };
  await brevo("POST", "contacts", { email: c, listIds: [id], updateEnabled: true, attributes: {
    DG_NJ_DATE: String(maintenant), DG_NJ_ACCORD: preuve(texte, ACCORD_NOUVEAUTES[texte], maintenant, p) } });
  return { ok: true };
}

// ---- « Acheteurs Dany Game (tacite) »
const acheteursActif = () => envois.mode("LISTE_ACHETEURS") === "marche";
// AAAA-MM-JJ à Montréal
function jourMontreal(t) {
  try { return new Date(t * 1000).toLocaleDateString("en-CA", { timeZone: "America/Toronto" }); }
  catch (e) { return new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10); }
}
// Encore dans la fenêtre de 2 ans après le dernier achat (Loi canadienne anti-pourriel : relation d'affaires en cours) ?
function dansFenetre(dernierAchat, maintenant) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dernierAchat || ""));
  if (!m) return false;
  const debut = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000, fin = Date.UTC(+m[1] + 2, +m[2] - 1, +m[3]) / 1000;
  return maintenant >= debut - JOUR && maintenant < fin;
}
// Un achat payé et RÉEL (mêmes filtres que api/_demande_avis.js) : pas un test, pas remboursé, pas en mode test.
function achatReel(s, R) {
  const pi = s && s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null, det = (s && s.customer_details) || {};
  return !!(s && s.payment_status === "paid" && s.livemode !== false && net(det.email) && !R.estTest(det.name, s.shipping_details && s.shipping_details.name) && !R.rembourse(pi));
}
// Appelé par le webhook. NE LÈVE JAMAIS d'erreur et n'attend pas plus de 4 s : une vente n'échoue jamais à cause de Brevo.
async function ajouterAcheteur(s, R, delaiMs = 4000) {
  if (!acheteursActif()) return "éteint";
  try {
    if (!achatReel(s, R)) return "pas un achat réel";
    const c = net(s.customer_details.email);
    if (!courrielValide(c)) return "courriel illisible";
    let minuterie;
    const travail = (async () => {
      if (await envois.desabonne(c)) return "désabonné";                // 28/12 : un nouvel achat ne remet pas un STOP dans la liste
      const id = await liste("acheteurs", true);
      await brevo("POST", "contacts", { email: c, listIds: [id], updateEnabled: true, attributes: { DG_DERNIER_ACHAT: jourMontreal(s.created) } });
      return "ajouté";
    })();
    const delai = new Promise((ok) => { minuterie = setTimeout(() => ok("délai dépassé"), delaiMs); });
    const r = await Promise.race([travail.catch((e) => "Brevo " + (e.statut || "injoignable")), delai]);
    if (typeof clearTimeout === "function") clearTimeout(minuterie);
    return r;
  } catch (e) { return "erreur"; }
}

// ---- Le désabonnement en un clic : les 3 listes, le panier gardé effacé, et le STOP Dany Game (DG_STOP). Marche toujours (même éteint).
async function desabonner(courriel) {
  const c = net(courriel), deListes = [];
  for (const q of Object.keys(LISTES)) { if (q === "stop") continue; const id = await liste(q, false); if (id) deListes.push(id); }
  const stop = await liste("stop", true);                                                          // d'abord le STOP Dany Game
  await brevo("POST", "contacts", { email: c, listIds: [stop], updateEnabled: true,
    attributes: { DG_STOP: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") } });
  // les champs du panier n'existent que si sa liste existe (créés ensemble)
  const vide = ids.panier ? CHAMPS.panier.reduce((o, k) => Object.assign(o, { [k]: "" }), {}) : undefined;
  if (deListes.length) await brevo("PUT", "contacts/" + encodeURIComponent(c), Object.assign({ unlinkListIds: deListes }, vide ? { attributes: vide } : {}))
    .catch((e) => { if (e.statut !== 404) throw e; });
  return true;
}

module.exports = { LISTES, CHAMPS, ACCORD_NOUVEAUTES, NOUVEAUX_JOUR, page, preuve, liste, tousLesContacts, plein,
  nouveautesActif, nouveautesVisible, inscrireNouveautes, acheteursActif, jourMontreal, dansFenetre, achatReel, ajouterAcheteur, desabonner };
