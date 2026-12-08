// 05/12 : une commande Dany Game avec des jeux ET des peluches Pop’nDance = UN paiement Stripe, mais DEUX reçus
// (l'utilisateur : « tu feras par contre des reçus séparés, et ça partira sûrement dans le même colis ») :
//   - reçu Dany Game Collection : les jeux + la livraison, numéro DG-XXXXXXXX ;
//   - reçu Pop’nDance : les peluches, numéro NB-XXXXXXXX (mêmes 8 caractères : on retrouve l'une avec l'autre).
// Chacun a son sous-total et sa part de TPS/TVQ ; les deux totaux additionnés = le montant payé, AU CENT PRÈS.
// Une commande seulement de jeux → un reçu Dany Game ; seulement de peluches → un reçu Pop’nDance (avec la livraison).
// Fonction pure : partager(commande) → [{ marque: "danygame" | "popndance", commande, autre }]
//   autre = le numéro de l'autre reçu du même colis (ou null).

const estPeluche = (a) => /^peluche-/.test(String((a && a.id) || ""));
const somme = (l, f) => l.reduce((t, x) => t + (Number(f(x)) || 0), 0);

// Répartit `montant` (cents, entier) entre des poids, en entiers, sans perdre un cent (plus forts restes).
function repartir(montant, poids) {
  const total = somme(poids, (p) => p);
  if (!total) return poids.map((_, i) => (i === 0 ? montant : 0));
  const bruts = poids.map((p) => (montant * p) / total);
  const parts = bruts.map(Math.floor);
  let reste = montant - somme(parts, (p) => p);
  bruts.map((b, i) => [b - Math.floor(b), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (reste > 0) { parts[i] += 1; reste -= 1; } });
  return parts;
}

// 08/12 (l'utilisateur, il ANNULE les reçus séparés du 05/12) : jeux ET peluches dans la même commande = UN SEUL reçu
// Dany Game, avec tous les articles, les taxes et la livraison combinée, et UNE étiquette. RECUS_SEPARES = false.
// Le découpage en deux (plus bas) reste là, au cas où on y reviendrait : il suffit de remettre true.
const RECUS_SEPARES = false;

function partager(c) {
  const jeux = (c.articles || []).filter((a) => !estPeluche(a));
  const peluches = (c.articles || []).filter(estPeluche);
  const suffixe = String(c.numero || "").replace(/^DG-/, "");
  if (!peluches.length) return [{ marque: "danygame", commande: c, autre: null }];
  if (!jeux.length) return [{ marque: "popndance", commande: Object.assign({}, c, { numero: "NB-" + suffixe }), autre: null }];
  if (!RECUS_SEPARES) return [{ marque: "danygame", commande: c, autre: null }];

  const sousD = somme(jeux, (a) => a.total), sousP = somme(peluches, (a) => a.total);
  const taxes = c.taxes || [];
  const taxeTotale = somme(taxes, (t) => t.montant);
  // La taxe des peluches : celle que Stripe a calculée ligne par ligne quand elle est connue (amount_tax) ;
  // sinon une part proportionnelle (les jeux portent aussi la livraison, taxable).
  const connue = peluches.every((a) => Number.isInteger(a.taxe));
  const taxeP = Math.min(taxeTotale, connue ? somme(peluches, (a) => a.taxe)
    : repartir(taxeTotale, [sousD + (c.livraison || 0), sousP])[1]);
  // Chaque taux (TPS, TVQ…) est partagé au prorata, et la part Pop’nDance tombe pile sur taxeP.
  const partsP = taxeTotale ? repartir(taxeP, taxes.map((t) => t.montant)) : taxes.map(() => 0);
  const taxesP = taxes.map((t, i) => ({ nom: t.nom, montant: partsP[i] })).filter((t) => t.montant > 0);
  const taxesD = taxes.map((t, i) => ({ nom: t.nom, montant: t.montant - partsP[i] })).filter((t) => t.montant > 0);
  const totalP = sousP + taxeP;
  const totalD = (c.total || 0) - totalP;            // la somme des deux = le montant payé, toujours

  const numeroP = "NB-" + suffixe;
  return [
    { marque: "danygame", autre: numeroP,
      commande: Object.assign({}, c, { articles: jeux, sous_total: sousD, taxes: taxesD, total: totalD }) },
    { marque: "popndance", autre: c.numero,
      commande: Object.assign({}, c, { numero: numeroP, articles: peluches, sous_total: sousP, livraison: 0, taxes: taxesP, total: totalP }) },
  ];
}

module.exports = { partager, repartir, estPeluche, RECUS_SEPARES };
