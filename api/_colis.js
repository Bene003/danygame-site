// Le colis Dany Game pour Chit Chats (07/12, l'utilisateur : « l'étiquette Chit Chats, comme sur popndance »).
// UN SEUL colis par commande, jeux ET peluches ensemble. Les valeurs viennent de api/_config.js (COLIS, « à ajuster »).
// Le reste de l'envoi (adresse, valeur, numéro de commande, tarif…) est fait par api/_chitchats.js, copie exacte de
// celui de Pop’nDance (même compte Chit Chats) : on n'y touche pas, on remplace seulement le poids, la taille et la
// description.
const CONFIG = require("./_config.js");
const chitchats = require("./_chitchats.js");

const estPeluche = (a) => /^peluche-/.test(String((a && a.id) || ""));
const arrondi = (n) => Math.round(n * 10) / 10;

// La boîte des peluches, comme Pop’nDance : 3 côte à côte par rangée, 2 cm de marge.
function boitePeluches(n) {
  const P = CONFIG.COLIS.peluche;
  return [P.haut_cm + P.marge_cm, P.cote_cm * Math.min(n, P.par_rangee) + P.marge_cm, P.cote_cm * Math.ceil(n / P.par_rangee) + P.marge_cm];
}

// Poids (g) et taille (cm) du colis.
//  - jeux seuls : la boîte de jeu (31 × 25 cm), épaisseur × nombre de jeux (empilés) ;
//  - peluches seules : la boîte de Pop’nDance ;
//  - les deux : 08/12 (l'utilisateur) « un seul colis normal, sans additionner deux boîtes » : le poids total, et pour la
//    taille la plus grande mesure de chaque côté (boîte de jeux ou boîte des peluches), sans empiler les deux.
function mesures(articles) {
  const C = CONFIG.COLIS;
  let jeux = 0, peluches = 0;
  (articles || []).forEach((a) => { if (estPeluche(a)) peluches += a.qte || 1; else jeux += a.qte || 1; });
  const poids = jeux * C.poids_jeu_g + peluches * C.poids_peluche_g + C.emballage_g;
  const [jx, jy, jz] = C.boite_jeu_cm;
  let taille;
  if (!peluches) taille = [jx, jy, arrondi(jz * Math.max(1, jeux))];
  else if (!jeux) taille = boitePeluches(peluches);
  else {
    const b = boitePeluches(peluches);
    taille = [Math.max(jx, b[0]), Math.max(jy, b[1]), Math.max(arrondi(jz * jeux), b[2])];
  }
  return { poids_g: poids, taille_cm: taille, jeux, peluches };
}

// L'envoi Chit Chats de la commande : celui de Pop’nDance, avec notre poids, notre taille et notre description.
function envoi(c, adresse, nom, telephone) {
  const m = mesures(c.articles);
  const contenu = (c.articles || []).map((x) => `${x.qte} × ${x.nom}`).join(", ");
  return Object.assign(chitchats.envoi(c, adresse, nom, telephone), {
    description: ("Dany Game Collection : " + contenu).slice(0, 250),
    size_x: m.taille_cm[0], size_y: m.taille_cm[1], size_z: m.taille_cm[2], weight: m.poids_g,
  });
}

module.exports = { mesures, envoi, boitePeluches };
