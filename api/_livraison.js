// GÉNÉRÉ par outils/construire.py depuis outils/contenu.py (LIVRAISON) — ne pas modifier à la main.
// prix et gratuit_des en cents (sous-total avant taxes) ; zone « QC » (Québec seulement) ou « CA » (tout le Canada).
const LIVRAISON = {"prix": 399, "gratuit_des": 3000, "zone": "QC"};
// Les frais pour un sous-total donné (cents) : gratuits dès le seuil, sinon le prix.
const frais = (sousTotal) => (sousTotal >= LIVRAISON.gratuit_des ? 0 : LIVRAISON.prix);
module.exports = { LIVRAISON, frais };
