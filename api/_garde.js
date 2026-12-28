// 28/12 (l'utilisateur, par Sam) : « Garder mon panier » sur Dany Game, comme popndance (approuvé le 21/12, api/_garde.js là-bas).
// Sous « Continuer vers le paiement », le client laisse son courriel et COCHE la case « Oui, rappelez-moi mon panier par
// courriel (2 rappels au plus). ». Sans case cochée : rien n'est gardé, rien ne part.
//  - garder()  : POST /api/contact?action=garde. Garde dans Brevo (liste « Paniers gardés Dany Game ») le courriel, le panier,
//                la date et la PREUVE de l'accord (clé du texte, date et heure, page, texte exact). N'envoie rien.
//  - rappels() : la tâche /api/registre?action=rappels, chaque heure de 8 h à 18 h (Montréal, hiver). Rappel 1 dès 1 h après
//                la demande, rappel 2 environ 2 jours après le 1er, puis on efface. Rien si la personne a acheté entre-temps
//                ou s'est désabonnée. Tout est effacé après 30 jours au plus.
// Garde-fous (_envois.js) : interrupteur COURRIELS_PANIER + COURRIELS_CLE, essai = COURRIELS_ESSAI seulement, plafond du jour,
// 3 refus de suite = arrêt, jours de fête, désabonnement en un clic dans chaque rappel, jamais deux fois le même rappel.
const envois = require("./_envois.js");
const L = require("./_listes.js");
const { brevo, net, courrielValide } = require("./_brevo_contacts.js");
const courriels = require("./_courriels.js");
const jeton = require("./_jeton.js");
const { CATALOGUE } = require("./_catalogue.js");

const J = 86400, GARDE = 30 * J, RAPPEL1 = 3600, RAPPEL2 = 2 * J - 2 * 3600, MAX_PAR_ARTICLE = 10;
const ACCORDS = { "dg-panier-28dec": "Oui, rappelez-moi mon panier par courriel (2 rappels au plus)." };

const actif = () => envois.allume("COURRIELS_PANIER");
const essai = () => envois.mode("COURRIELS_PANIER") === "essai";
// Pendant l'essai, le public ne voit pas le lien : seulement avec ?garde=essai.
const visible = (apercu) => actif() && (!essai() || apercu === true);

// « runner-100-2.peluche-toby-1 » → [{ id, qte }] : seulement ce qui se vend (en stock), 10 au plus par article
function lirePanier(txt) {
  const vu = {};
  return String(txt || "").split(".").map((x) => {
    const i = x.lastIndexOf("-"), id = i > 0 ? x.slice(0, i) : "", q = parseInt(x.slice(i + 1), 10);
    return { id, qte: Math.min(MAX_PAR_ARTICLE, q) };
  }).filter((a) => a.id && Number.isInteger(a.qte) && a.qte > 0 && !vu[a.id] && (vu[a.id] = true) &&
    Object.prototype.hasOwnProperty.call(CATALOGUE, a.id) && CATALOGUE[a.id].stock === true).slice(0, 12);
}
const ecrirePanier = (arts) => arts.map((a) => `${a.id}-${a.qte}`).join(".");

async function garder({ courriel, accord, texte, panier, page, site_web, maintenant }) {
  if (!actif()) return { ok: false, raison: "éteint" };
  if (accord !== true || !ACCORDS[texte]) return { ok: false, raison: "sans accord" };
  if (site_web) return { ok: true };                                     // le piège à robots : rien gardé, rien dit
  const c = net(courriel);
  if (!courrielValide(c) || c.length > 120) return { ok: false, raison: "courriel" };
  if (essai() && c !== envois.adresseEssai()) return { ok: false, raison: "essai" };
  const arts = lirePanier(panier);
  if (!arts.length) return { ok: false, raison: "panier vide" };
  if (await envois.desabonne(c)) return { ok: true };                    // jamais à une personne désabonnée
  const id = await L.liste("panier", true);
  if (L.plein(await L.tousLesContacts(id), c, "DG_PANIER_DATE", maintenant)) return { ok: false, raison: "plein" };
  await brevo("POST", "contacts", { email: c, listIds: [id], updateEnabled: true, attributes: {
    DG_PANIER: ecrirePanier(arts), DG_PANIER_DATE: String(maintenant), DG_PANIER_ACCORD: L.preuve(texte, ACCORDS[texte], maintenant, page),
    DG_PANIER_RAPPELS: "" } });
  return { ok: true };
}

const VIDE = L.CHAMPS.panier.reduce((o, k) => Object.assign(o, { [k]: "" }), {});
const effacer = (c, id) => brevo("PUT", "contacts/" + encodeURIComponent(c), { attributes: VIDE, unlinkListIds: [id] });

const PAUSE = (ms) => new Promise((ok) => setTimeout(ok, ms));
// achatDepuis(courriel, date) : la personne a-t-elle acheté sur Dany Game depuis ? (Stripe, branché par api/registre.js)
async function rappels(maintenant, { achatDepuis, dejaEnvoyes = 0, pause = PAUSE }) {
  const mode = envois.mode("COURRIELS_PANIER"), bilan = { mode, gardes: 0, rappel1: 0, rappel2: 0, achete: 0, efface: 0, echecs: 0 };
  if (mode === "arret") return bilan;
  const enEssai = mode === "essai";
  if (!actif() || !String(process.env.BREVO_EXPEDITEUR || "").trim()) return Object.assign(bilan, { erreur: "réglage manquant : rien envoyé" });
  if (envois.jourSansEnvoi(maintenant)) return Object.assign(bilan, { erreur: "jour de fête : rien envoyé" });
  const id = await L.liste("panier", false);
  if (!id) return bilan;
  const tous = await L.tousLesContacts(id);
  bilan.gardes = tous.length;
  // en essai : MAX_ESSAI par passage, à une seule adresse ; en marche : le plafond du jour de Dany Game
  let reste = enEssai ? envois.MAX_ESSAI - dejaEnvoyes : envois.PLAFOND - (await envois.envoyesAujourdhui(maintenant)) - dejaEnvoyes;
  const tache = jeton.hasard(), arretA = Date.now() + 40000;   // la tâche a 60 s ; le reste part à l'heure suivante
  let refus = 0;
  for (const x of tous) {
    if (Date.now() > arretA) break;
    const c = net(x.email), a = x.attributes || {}, date = Number(a.DG_PANIER_DATE) || 0;
    if (enEssai && c !== envois.adresseEssai()) continue;                // en essai : personne d'autre
    if (x.emailBlacklisted || a.DG_STOP || !a.DG_PANIER || !date || maintenant - date > GARDE) { await effacer(c, id); bilan.efface++; continue; }
    const avant = String(a.DG_PANIER_RAPPELS || ""), n = parseInt(avant, 10) || 0, t = Number(avant.split("|")[2]) || 0;
    if (n >= 2) { await effacer(c, id); bilan.efface++; continue; }
    if (n === 0 ? maintenant - date < RAPPEL1 : maintenant - t < RAPPEL2) continue;
    let achete;
    try { achete = await achatDepuis(c, date); } catch (e) { continue; }   // Stripe muet : on attend le prochain passage
    if (achete) { bilan.achete++; await effacer(c, id); bilan.efface++; continue; }
    if (reste <= 0) break;
    // jamais deux fois (Lucas, 1429) : 1) relire la personne juste avant d'écrire, et laisser si une autre tâche est passée ;
    // 2) écrire notre marque ; 3) attendre un peu, puis relire : si une autre tâche a écrit après nous, c'est elle qui envoie
    const avantEcrire = await brevo("GET", "contacts/" + encodeURIComponent(c));
    if (!avantEcrire || !avantEcrire.attributes || String(avantEcrire.attributes.DG_PANIER_RAPPELS || "") !== avant) continue;
    const mien = `${n + 1}|${tache}|${maintenant}`;
    await brevo("PUT", "contacts/" + encodeURIComponent(c), { attributes: { DG_PANIER_RAPPELS: mien } });
    await pause(1000);
    const relu = await brevo("GET", "contacts/" + encodeURIComponent(c));
    if (!relu || !relu.attributes || relu.attributes.DG_PANIER_RAPPELS !== mien) continue;   // une autre tâche s'en occupe
    const j = envois.jetonStop(c);
    const m = courriels.panier({ articles: lirePanier(a.DG_PANIER), site: envois.SITE, n: n + 1, lienStop: envois.lienStop(j) });
    if (!m) { await effacer(c, id); bilan.efface++; continue; }
    try {
      await envois.envoyer({ a: enEssai ? envois.adresseEssai() : c, m, type: "panier" + (n + 1), j, essai: enEssai });
      reste--; refus = 0; bilan["rappel" + (n + 1)]++;
      if (n + 1 >= 2) { await effacer(c, id); bilan.efface++; }          // plus rien à faire : on efface tout de suite
    } catch (e) {
      bilan.echecs++;
      // Brevo a refusé pour un temps (rien n'est parti) : on remet la marque d'avant, le prochain passage réessaie
      if ([401, 402, 403, 429].includes(envois.statutDe(e))) await brevo("PUT", "contacts/" + encodeURIComponent(c), { attributes: { DG_PANIER_RAPPELS: avant } });
      if (++refus >= envois.MAX_REFUS) break;
    }
  }
  return bilan;
}

module.exports = { ACCORDS, actif, visible, garder, rappels, lirePanier };
