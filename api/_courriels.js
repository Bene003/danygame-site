// Courriels de suivi Dany Game Collection (à l'image du reçu). PRÊTS MAIS INACTIFS : rien ne les envoie tant que
// CHITCHATS_ACTIF=false (api/_config.js). Le jour où Chit Chats est confirmé, le webhook appelle envoyerSuivi()
// une seule fois par commande (marque metadata.suivi_envoye sur le paiement).
// Fonction pure : suivi({ prenom, commande, numero, lien, site }) → { sujet, html, texte }.
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function suivi({ prenom, commande, numero, lien, site }) {
  const S = String(site || "").replace(/\/$/, "");
  const sujet = `Votre jeu est en route · ${commande} 📦`;
  const titre = prenom ? `${prenom}, votre colis est prêt!` : "Votre colis est prêt!";
  const intro = "Votre colis a son étiquette. Livraison en 3 à 7 jours ouvrables ; le suivi s'active dès le premier scan du colis.";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><title>${esc(sujet)}</title></head>
<body style="margin:0;padding:0;background:#0b0a09;font-family:Sen,'Segoe UI',Helvetica,Arial,sans-serif;color:#ece6da">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0a09"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td align="center" style="padding:0 0 18px"><img src="${S}/img/logo-240.png" width="96" alt="Dany Game Collection" style="display:block;border:0;width:96px;height:auto"></td></tr>
  <tr><td style="background:#1c1b1a;border:1px solid #3a362e;border-radius:22px;padding:30px 26px">
    <div style="display:inline-block;background:#3a2d12;color:#f6c25a;font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;border-radius:999px;padding:6px 12px">Commande ${esc(commande)}</div>
    <h1 style="margin:16px 0 8px;font-size:26px;color:#fff8e7">${esc(titre)}</h1>
    <p style="margin:0 0 18px;font-size:16px;line-height:1.5;color:#b9b0a0">${esc(intro)}</p>
    ${numero ? `<p style="margin:0 0 18px;font-size:14px;color:#b9b0a0">Numéro de suivi<br><b style="font-size:18px;color:#fff8e7;letter-spacing:.5px">${esc(numero)}</b></p>` : ""}
    <a href="${esc(lien)}" style="display:inline-block;background:#eea81f;color:#1a1408;font-weight:800;font-size:16px;text-decoration:none;border-radius:999px;padding:12px 24px">📦 Suivre mon colis</a>
  </td></tr>
  <tr><td style="padding:20px 10px 0;text-align:center;font-size:14px;color:#b9b0a0">Une question? Répondez simplement à ce courriel.</td></tr>
</table></td></tr></table></body></html>`;
  const texte = [titre, intro, "", `Commande ${commande}`, numero ? `Numéro de suivi : ${numero}` : "", `Suivre mon colis : ${lien}`, "",
    "Une question? Répondez simplement à ce courriel."].filter((x) => x !== "").join("\n");
  return { sujet, html, texte };
}

// 15/12 (l'utilisateur) : la demande d'avis, aux couleurs de Dany Game. Cinq étoiles, chacune ouvre /avis/ avec sa note.
// La même demande pour tout le monde. `livre` : vrai seulement si le transporteur dit « livré ». null si la commande n'a
// aucun jeu (les peluches ont leur demande aux couleurs Pop’nDance). Envoyée par _demande_avis.js (éteint : AVIS_ACTIF).
const JEUX = { dragonsdeal: "Dragons Deal", "runner-100": "RUNNER 100", "miss-cucaracha": "Miss Cucaracha", "poulet-bbq": "Poulet BBQ" };
const ENTREPRISE = "Dany Game Collection · Ready Go Game (10985139 Canada Inc.), 1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6";
// stop : l'adresse de la boutique (réglage Vercel), où arrivent les « STOP »
function avis({ prenom, articles, site, livre, generique, stop }) {
  const STOP = String(stop || "info@novabellax7.com");
  const jeux = (articles || []).filter((a) => JEUX[a.id]);
  if (!jeux.length && !generique) return null;                         // generique : ancienne boutique, jeu inconnu ici
  const S = String(site || "").replace(/\/$/, ""), l = jeux.map((a) => JEUX[a.id]);
  const noms = l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "votre jeu";
  const page = `${S}/avis/?${jeux.length ? `jeu=${jeux[0].id}&` : ""}utm_source=courriel&utm_campaign=avis`, lienNote = (k) => `${page}&note=${k}`;
  const sujet = `Votre avis sur ${noms} ?`, titre = prenom ? `Merci ${prenom} !` : "Merci !";
  const intro = livre ? `Votre colis est livré. ${jeux.length ? `Comment se passent vos parties de ${noms}` : "Comment se passent vos parties"} ?`
    : `Vous avez commandé ${noms} il y a quelques jours. Si votre colis est arrivé, dites-nous ce que vous en pensez. S'il n'est pas encore là, répondez à ce courriel et nous regarderons ça avec vous.`;
  const choisir = "Touchez une étoile pour donner votre note", tous = "Nous lisons tous les avis, les bons comme les moins bons. Ils aident les autres familles à choisir.";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><title>${esc(sujet)}</title></head>
<body style="margin:0;padding:0;background:#0b0a09;font-family:Sen,'Segoe UI',Helvetica,Arial,sans-serif;color:#ece6da">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0a09"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td align="center" style="padding:0 0 18px"><img src="${S}/img/logo-240.png" width="96" alt="Dany Game Collection" style="display:block;border:0;width:96px;height:auto"></td></tr>
  <tr><td align="center" style="background:#1c1b1a;border:1px solid #3a362e;border-radius:22px;padding:30px 22px;text-align:center">
    <h1 style="margin:0 0 10px;font-size:26px;color:#fff8e7">${esc(titre)}</h1>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.5;color:#b9b0a0">${esc(intro)}</p>
    <p style="margin:0 0 8px;font-size:15px;font-weight:700;color:#fff8e7">${esc(choisir)}</p>
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 20px"><tr>${[1, 2, 3, 4, 5].map((k) => `
      <td align="center" style="padding:0 1px"><a href="${esc(lienNote(k))}" title="${k} sur 5" aria-label="${k} sur 5" style="display:block;padding:4px 7px;text-decoration:none;color:#eea81f;font-size:38px;line-height:1">★<span style="display:block;margin-top:4px;font-size:14px;font-weight:700;color:#b9b0a0">${k}</span></a></td>`).join("")}</tr></table>
    <a href="${esc(page)}" style="display:inline-block;background:#eea81f;color:#1a1408;font-weight:800;font-size:16px;text-decoration:none;border-radius:999px;padding:12px 24px">Écrire mon avis</a>
    <p style="margin:18px 0 0;font-size:14px;line-height:1.5;color:#b9b0a0">${esc(tous)}</p>
  </td></tr>
  <tr><td style="padding:20px 10px 0;text-align:center;font-size:13px;line-height:1.6;color:#b9b0a0">Une question ? Répondez simplement à ce courriel.<br>Vous ne voulez plus recevoir ce genre de courriel ? <a href="mailto:${STOP}?subject=STOP" style="color:#f6c25a">Écrivez-nous STOP</a><br>${esc(ENTREPRISE)}</td></tr>
</table></td></tr></table></body></html>`;
  const texte = [titre, "", intro, "", choisir + " :", ...[5, 4, 3, 2, 1].map((k) => `${"★".repeat(k)} ${k} sur 5 : ${lienNote(k)}`), "", `Écrire mon avis : ${page}`, "", tous, "",
    "Une question ? Répondez simplement à ce courriel.", `Vous ne voulez plus recevoir ce genre de courriel ? Écrivez-nous STOP : ${STOP}`, ENTREPRISE].join("\n");
  return { sujet, html, texte };
}


// 28/12 (l'utilisateur, par Sam) : les 2 rappels de « Garder mon panier » (api/_garde.js), aux couleurs de Dany Game, au
// vouvoiement. Fonction pure : panier({ articles: [{ id, qte }], site, n: 1 ou 2, lienStop }) → { sujet, html, texte } ou null.
// Les prix sont ceux du panier : les jeux en lots automatiques (api/_lots_jeux.js, le même calcul que le paiement), les
// peluches à leur prix. Le lien rouvre le panier rempli (assets/panneau.js lit ?panier=…#panier).
const LIVRAISON_DG = require("./_livraison.js").LIVRAISON;
const argent = (c) => (c / 100).toFixed(2).replace(".", ",") + " $";
const TEXTES_PANIER = {
  1: { sujet: (noms, pl) => `${noms} ${pl ? "sont" : "est"} encore dans votre panier`, titre: "Votre panier est gardé",
    intro: "Vous nous avez demandé de vous le rappeler. Reprenez où vous étiez, quand vous voulez.", bouton: "Reprendre mon panier" },
  2: { sujet: () => "Dernier rappel pour votre panier", titre: "Vous hésitez encore ?",
    intro: "C'est normal de vouloir réfléchir. Voici ce qu'on nous demande souvent.", bouton: "Revoir mon panier",
    fin: "C'est notre dernier rappel pour ce panier.",
    // Lucas (28/12) : l'annulation dit la même chose que la FAQ (« tant que celle-ci n'a pas encore été remise au transporteur »)
    points: [["Expédié du Québec", "En 3 à 7 jours ouvrables, avec Postes Canada."],
      [`Livraison gratuite dès ${LIVRAISON_DG.gratuit_des / 100} $`, `Sinon ${argent(LIVRAISON_DG.prix)}.`],
      ["Annulation possible", "Tant que votre commande n'a pas encore été remise au transporteur."]] },
};
const RAISON_PANIER = "Vous recevez ce courriel parce que vous nous avez demandé de garder votre panier.";
const QUESTION = "Une question ? Répondez simplement à ce courriel.";
const etListe = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "");

function panier({ articles, site, n, lienStop }) {
  const { CATALOGUE } = require("./_catalogue.js"), LOTS = require("./_lots_jeux.js");
  const t = TEXTES_PANIER[n === 2 ? 2 : 1], S = String(site || "").replace(/\/$/, "");
  const arts = (articles || []).filter((a) => a && CATALOGUE[a.id] && a.qte > 0).map((a) => ({ id: a.id, qte: Math.min(10, a.qte | 0) || 1 }));
  if (!arts.length) return null;
  const peluche = (id) => CATALOGUE[id].type === "peluche";
  // le prix de chaque ligne, le lot réparti comme sur Stripe (même ordre que le panneau, prixLignes)
  const prix = {}, unites = [];
  arts.forEach((a) => { if (peluche(a.id)) prix[a.id] = CATALOGUE[a.id].prix * a.qte; else for (let i = 0; i < a.qte; i++) unites.push(a.id); });
  LOTS.lignes(unites).forEach((l) => { prix[l.id] = (prix[l.id] || 0) + l.prix * l.qte; });
  const lots = LOTS.groupes(unites.length).filter((g) => g > 1).map((g) => `Lot de ${g} jeux : ${argent(LOTS.PRIX[g])} au lieu de ${argent(LOTS.PRIX[1] * g)}`);
  const total = arts.reduce((s, a) => s + prix[a.id], 0);
  const livraison = total >= LIVRAISON_DG.gratuit_des ? "Livraison gratuite" : `Livraison gratuite dès ${LIVRAISON_DG.gratuit_des / 100} $ d'achat`;
  const nom = (a) => CATALOGUE[a.id].nom + (a.qte > 1 ? ` × ${a.qte}` : "");
  const sujet = t.sujet(etListe(arts.map((a) => CATALOGUE[a.id].nom)), arts.length > 1);
  const lien = `${S}/?panier=${encodeURIComponent(arts.map((a) => `${a.id}-${a.qte}`).join("."))}&utm_source=courriel&utm_campaign=relance#panier`;
  const stop = lienStop ? `<a href="${esc(lienStop)}" style="color:#f6c25a;display:inline-block;padding:6px 0">Me désabonner</a>` : "";
  const lignes = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0;background:#0b0a09;border:1px solid #3a362e;border-radius:16px;text-align:left">${arts.map((a) => `
      <tr><td style="padding:12px 14px;font-size:14px;line-height:1.4;color:#b9b0a0"><b style="font-size:16px;color:#fff8e7">${esc(CATALOGUE[a.id].nom)}${a.qte > 1 ? `&nbsp;×&nbsp;${a.qte}` : ""}</b><br>${peluche(a.id) ? "Peluche Pop’nDance" : "Jeu de société"}</td>
      <td align="right" style="padding:12px 14px;font-size:16px;font-weight:800;color:#fff8e7;white-space:nowrap">${argent(prix[a.id])}</td></tr>`).join("")}</table>
    ${lots.map((l) => `<p style="margin:10px 0 0;font-size:14px;color:#f6c25a">🎲 ${esc(l)}</p>`).join("")}
    <p style="margin:10px 0 20px;font-size:14px;color:#b9b0a0">${esc(livraison)}.<br>Prix avant taxes.</p>`;
  const points = t.points ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 14px;text-align:left">${t.points.map((p) => `
      <tr><td width="40" valign="top" style="padding:0 0 14px"><div style="width:28px;height:28px;border-radius:50%;background:#eea81f;color:#1a1408;font-size:15px;font-weight:800;line-height:28px;text-align:center">✓</div></td>
      <td valign="top" style="padding:2px 0 14px;font-size:15px;line-height:1.5;color:#b9b0a0"><b style="color:#fff8e7;font-size:16px">${esc(p[0])}</b><br>${esc(p[1])}</td></tr>`).join("")}</table>` : "";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><title>${esc(sujet)}</title></head>
<body style="margin:0;padding:0;background:#0b0a09;font-family:Sen,'Segoe UI',Helvetica,Arial,sans-serif;color:#ece6da">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(t.intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0a09"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td align="center" style="padding:0 0 18px"><img src="${S}/img/logo-240.png" width="96" alt="Dany Game Collection" style="display:block;border:0;width:96px;height:auto"></td></tr>
  <tr><td align="center" style="background:#1c1b1a;border:1px solid #3a362e;border-radius:22px;padding:30px 22px;text-align:center">
    <h1 style="margin:0 0 10px;font-size:26px;color:#fff8e7">${esc(t.titre)}</h1>
    <p style="margin:0;font-size:16px;line-height:1.5;color:#b9b0a0">${esc(t.intro)}</p>${lignes}${points}
    <a href="${esc(lien)}" style="display:inline-block;background:#eea81f;color:#1a1408;font-weight:800;font-size:16px;text-decoration:none;border-radius:999px;padding:12px 24px">${esc(t.bouton)}</a>
    ${t.fin ? `<p style="margin:18px 0 0;font-size:14px;line-height:1.5;color:#b9b0a0">${esc(t.fin)}</p>` : ""}
  </td></tr>
  <tr><td style="padding:20px 10px 0;text-align:center;font-size:13px;line-height:1.6;color:#b9b0a0">${esc(RAISON_PANIER)}<br>${stop}${stop ? "<br>" : ""}${esc(QUESTION)}<br>${esc(ENTREPRISE)}</td></tr>
</table></td></tr></table></body></html>`;
  const texte = [t.titre, "", t.intro, "", ...arts.map((a) => `- ${nom(a)} : ${argent(prix[a.id])}`), ...lots, `${livraison}.`, "Prix avant taxes.",
    ...(t.points ? ["", ...t.points.map((p) => `- ${p[0]} : ${p[1]}`)] : []), "", `${t.bouton} : ${lien}`, ...(t.fin ? ["", t.fin] : []), "",
    RAISON_PANIER, ...(lienStop ? [`Me désabonner : ${lienStop}`] : []), QUESTION, ENTREPRISE].join("\n");
  return { sujet, html, texte };
}

module.exports = { suivi, avis, panier };
