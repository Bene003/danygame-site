// Le prix des peluches Pop’nDance vendues avec les jeux (05/12) : il suit la VRAIE promo de Pop’nDance.
//  - promo active (GET https://www.popndance.com/api/promo → actif: true) : 19,99 $ (prix « promo » du catalogue) ;
//  - promo finie, ou compteur injoignable / réponse illisible : 24,95 $ (prix habituel). Jamais un prix promis non confirmé.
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
