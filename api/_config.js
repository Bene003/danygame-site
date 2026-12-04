// Réglages de la boutique Dany Game Collection.
// ⚠️ Tout ce qui est marqué « À CONFIRMER » attend la réponse de l'utilisateur (livraison, poids, stock, DNS).
// Tant que VENTE_OUVERTE vaut false : aucune session Stripe n'est créée, le panier affiche « bientôt disponible ».

module.exports = {
  // Marque posée sur chaque session Stripe (même compte Stripe que Pop’nDance) : sépare les ventes, les reçus,
  // les compteurs et les statistiques. Le webhook Dany Game ignore toute session qui ne la porte pas.
  BOUTIQUE: "danygame",

  // À CONFIRMER : ouvrir la vente seulement après les réponses de l'utilisateur ET le paiement d'essai remboursé.
  VENTE_OUVERTE: false,

  // Livraison (décidé le 04/12) : partout au Canada, 3,99 $, gratuite dès 30 $ d'achat (sous-total avant taxes) —
  // réglée dans outils/contenu.py (LIVRAISON), recopiée dans api/_livraison.js.
  LIVRAISON: Object.assign({ pays: ["CA"] }, require("./_livraison.js")),

  // Poids d'une boîte de jeu, en grammes, pour l'étiquette Chit Chats. Source : Store API WooCommerce (weight « .150 » kg,
  // dimensions 31 × 25 × 1.9 cm), relevé le 04/12/2026 sur le site d'origine. À CONFIRMER : le poids de l'EMBALLAGE
  // (enveloppe ou boîte d'envoi) n'y est pas ; il s'ajoute au moment de créer l'étiquette.
  POIDS_G: { dragonsdeal: 150, "runner-100": 150, "poulet-bbq": 150, "miss-cucaracha": 150 },
  DIMENSIONS_CM: [31, 25, 1.9],

  // Stock : outils/contenu.py, d'après la Store API (is_in_stock) le 04/12 : Poulet BBQ en rupture, les 3 autres en stock.
  // WooCommerce ne gère aucune quantité (low_stock_remaining vide) : pas de compteur de stock en ligne ici non plus.
  STOCK_SUIVI: false,

  // À CONFIRMER : Chit Chats (étiquettes, numéro de suivi). Tant que c'est false, la page /suivi/ montre seulement
  // « en préparation » et aucun courriel de suivi ne part. Passer à true seulement avec les poids confirmés.
  CHITCHATS_ACTIF: false,

  MAX_PAR_JEU: 10,
};
