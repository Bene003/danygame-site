// Réglages de la boutique Dany Game Collection.
// ⚠️ Tout ce qui est marqué « À CONFIRMER » attend la réponse de l'utilisateur (livraison, poids, stock, DNS).
// Tant que VENTE_OUVERTE vaut false : aucune session Stripe n'est créée, le panier affiche « bientôt disponible ».

module.exports = {
  // Marque posée sur chaque session Stripe (même compte Stripe que Pop’nDance) : sépare les ventes, les reçus,
  // les compteurs et les statistiques. Le webhook Dany Game ignore toute session qui ne la porte pas.
  BOUTIQUE: "danygame",

  // À CONFIRMER : ouvrir la vente seulement après les réponses de l'utilisateur ET le paiement d'essai remboursé.
  VENTE_OUVERTE: false,

  // À CONFIRMER : le site actuel dit « livraison incluse dans le prix, Québec seulement ».
  // Stripe Checkout ne filtre que par pays : une adresse hors Québec est signalée dans le reçu boutique.
  LIVRAISON: { montant: 0, libelle: "Livraison incluse (Québec)", pays: ["CA"], provinces: ["QC"], aConfirmer: true },

  // À CONFIRMER : poids d'une boîte de jeu emballée, en grammes, pour l'étiquette Chit Chats.
  // Tant que c'est null, aucune étiquette n'est créée automatiquement (le reçu boutique part quand même).
  POIDS_G: { dragonsdeal: null, "runner-100": null, "poulet-bbq": null, "miss-cucaracha": null },

  // À CONFIRMER : le stock vient d'outils/contenu.py (Poulet BBQ en rupture le 04/12). Pas de compteur de stock en ligne.
  STOCK_SUIVI: false,

  // À CONFIRMER : Chit Chats (étiquettes, numéro de suivi). Tant que c'est false, la page /suivi/ montre seulement
  // « en préparation » et aucun courriel de suivi ne part. Passer à true seulement avec les poids confirmés.
  CHITCHATS_ACTIF: false,

  MAX_PAR_JEU: 10,
};
