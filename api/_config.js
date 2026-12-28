// Réglages de la boutique Dany Game Collection.
// ⚠️ Tout ce qui est marqué « À CONFIRMER » attend la réponse de l'utilisateur (livraison, poids, stock, DNS).
// Tant que VENTE_OUVERTE vaut false : aucune session Stripe n'est créée, le panier affiche « bientôt disponible ».
// 07/12 : VENTE_OUVERTE se règle dans Vercel (variable VENTE_OUVERTE = true ou 1, puis Redeploy). Sans la variable : FERMÉE.

// Le seul interrupteur de la vente : la variable d'environnement Vercel, fermée par défaut.
function venteOuverte() {
  return ["true", "1", "oui"].includes(String(process.env.VENTE_OUVERTE || "").trim().toLowerCase());
}

module.exports = {
  // Marque posée sur chaque session Stripe (même compte Stripe que Pop’nDance) : sépare les ventes, les reçus,
  // les compteurs et les statistiques. Le webhook Dany Game ignore toute session qui ne la porte pas.
  BOUTIQUE: "danygame",

  // Ouverte seulement si Vercel a VENTE_OUVERTE=true (ou 1). Lu au démarrage de la fonction.
  VENTE_OUVERTE: venteOuverte(),

  // Livraison (décidé le 04/12 ; seuil 35 $ le 22/12) : partout au Canada, 5,99 $, gratuite dès 35 $ (sous-total avant taxes) —
  // réglée dans outils/contenu.py (LIVRAISON), recopiée dans api/_livraison.js.
  LIVRAISON: Object.assign({ pays: ["CA"] }, require("./_livraison.js")),

  // Poids d'une boîte de jeu (Store API WooCommerce, 04/12 : weight « .150 » kg, 31 × 25 × 1.9 cm).
  POIDS_G: { dragonsdeal: 150, "runner-100": 150, "poulet-bbq": 150, "miss-cucaracha": 150 },
  DIMENSIONS_CM: [31, 25, 1.9],

  // Stock : pas de compteur en ligne (« on fabrique tout nous-mêmes », 06/12) ; tout est en vente.
  STOCK_SUIVI: false,

  // 07/12 (l'utilisateur) : l'étiquette Chit Chats, comme Pop’nDance (même compte : CHITCHATS_CLIENT_ID et
  // CHITCHATS_ACCESS_TOKEN dans Vercel). À chaque vente : UN envoi pour tout le colis (jeux + peluches), l'étiquette
  // achetée (le moins cher avec suivi) et jointe au reçu boutique. CHITCHATS_ACHAT=manuel dans Vercel : l'envoi est
  // créé SANS acheter l'étiquette (rien n'est payé ; on la paie dans Chit Chats), utile pour un essai.
  // Sans les variables Chit Chats dans Vercel, rien n'est créé (comme avant).
  CHITCHATS_ACTIF: true,

  // Le colis (api/_colis.js). ⚠️ À AJUSTER après une vraie pesée : le poids de l'emballage surtout.
  COLIS: {
    poids_jeu_g: 150,                   // boîte de jeu (Store API)
    poids_peluche_g: 60,                // une peluche, comme Pop’nDance (fiche technique)
    emballage_g: 50,                    // l'emballage, comme Pop’nDance
    boite_jeu_cm: [31, 25, 1.9],        // une boîte de jeu ; les jeux s'empilent (épaisseur × nombre)
    peluche: { haut_cm: 13, cote_cm: 9, marge_cm: 2, par_rangee: 3 },   // la boîte des peluches de Pop’nDance
  },

  // 15/12 : les demandes d'avis pour les jeux (api/_demande_avis.js). false = RIEN ne part. À allumer seulement après le
  // oui de l'utilisateur sur le courriel, et quand Magivie accepte les avis des 4 jeux.
  // 28/12 (l'utilisateur) : ALLUMÉ, mais rien n'est lu ni envoyé avant AVIS_DES : le 4/01/2027 à 0 h, heure de Montréal
  // (les commandes livrées en décembre ont leur demande à partir du 4 janvier).
  AVIS_ACTIF: true,
  AVIS_DES: 1799038800,

  MAX_PAR_JEU: 10,
};
