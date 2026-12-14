// Le prix des peluches Pop’nDance vendues avec les jeux. 14/12 (l'utilisateur) : UN seul prix, 19,99 $, écrit dans le
// catalogue ; plus de « promo » ni de prix habituel barré, donc aucun autre prix ne peut être affiché ou facturé.
// Le mécanisme d'avant reste au cas où (il ne sert que si un article du catalogue a un champ « promo ») :
//  - promo active (GET https://www.popndance.com/api/promo → actif: true) : le prix « promo » du catalogue ;
//  - promo finie, ou compteur injoignable / réponse illisible : le prix normal. Jamais un prix promis non confirmé.
// Lu au plus une fois par minute et par instance de fonction (le compteur de Pop’nDance est lui-même en cache 60 s).
const { fetchReessai } = require("./_reessai.js");

const URL_PROMO = () => (process.env.POPNDANCE_URL || "https://www.popndance.com").replace(/\/$/, "") + "/api/promo";
const DUREE_MS = 60 * 1000;
let memo = null;                                    // { t, actif }

// 08/12 (l'utilisateur, via le Superviseur) : le prix des peluches RESTE à 19,99 $ ici comme sur popndance, même quand
// le compteur de la promo atteint son plafond : aucun prix ne change tout seul, l'utilisateur décide. SUIVRE_COMPTEUR
// = true remettrait l'ancien comportement (le prix suit « actif » du compteur).
const SUIVRE_COMPTEUR = false;

async function promoActive(lire) {
  if (!SUIVRE_COMPTEUR) return true;
  if (memo && Date.now() - memo.t < DUREE_MS) return memo.actif;
  let actif = false;
  try {
    const delai = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined;   // 4 s au plus
    const r = await (lire || ((u) => fetchReessai(u, { headers: { Accept: "application/json" }, signal: delai }, { essais: 1, limite: 4000 })))(URL_PROMO());
    const d = r && r.ok ? await r.json() : null;
    actif = !!(d && d.actif === true);
    memo = { t: Date.now(), actif };
  } catch (e) {
    actif = false;                                  // pas mémorisé : on réessaiera au prochain paiement
  }
  return actif;
}

// Le prix (cents) d'un article du catalogue : les peluches selon la promo, les jeux au prix du catalogue.
function prixDe(article, actif) {
  return article.type === "peluche" && actif && article.promo ? article.promo : article.prix;
}

function oublier() { memo = null; }

module.exports = { promoActive, prixDe, oublier, URL_PROMO, SUIVRE_COMPTEUR };
