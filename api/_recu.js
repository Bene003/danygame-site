// Reçu Dany Game Collection : le courriel envoyé au client après un achat (HTML aux couleurs du site + texte).
// Fonction pure : construire({ commande, site, entreprise }) → { sujet, html, texte }. Français seulement (comme le site).
// commande : { numero, date (s), prenom, nom, courriel, articles: [{ id, nom, qte, total }], sous_total, livraison,
//              taxes: [{ nom, montant }], total, adresse: [lignes] }
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const argent = (c) => (Math.round(c || 0) / 100).toFixed(2).replace(".", ",") + " $";
function jour(ts) {
  const d = new Date(ts * 1000);
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const ETAPES = [
  "Nous préparons votre colis et le remettons à Postes Canada dans un délai de 24 à 48 heures ouvrables (du lundi au vendredi).",
  "Si votre envoi a un numéro de suivi, nous vous l’envoyons par courriel dès que votre colis est parti.",
  "Le transport prend généralement 2 à 5 jours ouvrables au Québec. Bonne partie!",
];

// 05/12 : une commande peut contenir des peluches Pop’nDance (id « peluche-… ») : libellé et étape de plus.
const estPeluche = (a) => /^peluche-/.test(String((a && a.id) || ""));
const ETAPE_PELUCHE = "Pour votre peluche Pop’nDance : à l’arrivée, scannez le code QR de son étiquette. Elle prend vie dans l’appli (histoires, jeux et chansons).";

function construire({ commande: c, site, entreprise, note }) {
  const S = String(site || "").replace(/\/$/, "");
  const etapesCmd = (c.articles || []).some(estPeluche) ? ETAPES.concat([ETAPE_PELUCHE]) : ETAPES;
  const sujet = `Votre reçu Dany Game Collection · commande ${c.numero}`;
  const lignes = (c.articles || []).map((a) => `
      <tr><td style="padding:12px 0;border-bottom:1px solid #3a362e;color:#fff8e7;font-size:16px;font-weight:700">${/^https:\/\//.test(a.image || "") ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="width:59px;padding-right:12px;vertical-align:middle"><img src="${esc(a.image)}" width="59" height="80" alt="${esc(a.nom)}" style="display:block;border:0;width:59px;height:80px;border-radius:6px"></td>
        <td style="vertical-align:middle;color:#fff8e7;font-size:16px;font-weight:700">` : ""}${esc(a.nom)}
        <div style="font-size:13px;font-weight:400;color:#b9b0a0">${estPeluche(a) ? "Peluche Pop’nDance" : "Jeu de société"} · Qté ${a.qte}</div>${/^https:\/\//.test(a.image || "") ? "</td></tr></table>" : ""}</td>
      <td style="padding:12px 0;border-bottom:1px solid #3a362e;text-align:right;color:#fff8e7;font-weight:700;white-space:nowrap">${argent(a.total)}</td></tr>`).join("");
  const ligne = (lib, val, fort) => `<tr><td style="padding:5px 0;color:${fort ? "#fff8e7" : "#b9b0a0"};font-size:${fort ? 18 : 15}px;font-weight:${fort ? 800 : 500}">${esc(lib)}</td>
      <td style="padding:5px 0;text-align:right;color:${fort ? "#eea81f" : "#fff8e7"};font-size:${fort ? 20 : 15}px;font-weight:${fort ? 800 : 600};white-space:nowrap">${val}</td></tr>`;
  const totaux = [ligne("Sous-total", argent(c.sous_total)), ligne("Livraison", c.livraison ? argent(c.livraison) : "Gratuite")]
    .concat((c.taxes || []).map((x) => ligne(x.nom || "Taxes", argent(x.montant)))).join("") +
    `<tr><td colspan="2" style="padding:6px 0"><div style="height:2px;background:#eea81f"></div></td></tr>` + ligne("Total payé", argent(c.total), true);
  const etapes = etapesCmd.map((e, i) => `<tr><td style="width:34px;vertical-align:top;padding:6px 0"><div style="width:26px;height:26px;border-radius:50%;background:#eea81f;color:#1a1408;font-weight:800;font-size:13px;line-height:26px;text-align:center">${i + 1}</div></td>
      <td style="padding:6px 0 6px 6px;color:#ece6da;font-size:15px;line-height:1.45">${esc(e)}</td></tr>`).join("");
  const numeros = [entreprise.tps && `TPS ${esc(entreprise.tps)}`, entreprise.tvq && `TVQ ${esc(entreprise.tvq)}`].filter(Boolean);
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><title>${esc(sujet)}</title></head>
<body style="margin:0;padding:0;background:#0b0a09;font-family:Sen,'Segoe UI',Helvetica,Arial,sans-serif;color:#ece6da">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Merci pour votre commande ${esc(c.numero)}. Voici votre reçu.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0a09"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td align="center" style="padding:0 0 18px"><a href="${S}/" style="text-decoration:none"><img src="${S}/img/logo-240.png" width="96" height="95" alt="Dany Game Collection" style="display:block;border:0;width:96px;height:auto"></a></td></tr>
  <tr><td style="background:#1c1b1a;border:1px solid #3a362e;border-radius:22px;padding:30px 26px 24px">
    <div style="display:inline-block;background:#3a2d12;color:#f6c25a;font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;border-radius:999px;padding:6px 12px">Commande ${esc(c.numero)}</div>
    <h1 style="margin:16px 0 6px;font-size:28px;line-height:1.15;color:#fff8e7">${esc(c.prenom ? `Merci ${c.prenom}!` : "Merci!")}</h1>
    <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#b9b0a0">Votre commande est confirmée. Voici votre reçu.</p>
    ${note ? `<p style="margin:-8px 0 18px;padding:10px 14px;background:#26241f;border-radius:12px;font-size:14px;line-height:1.45;color:#ece6da">📦 ${esc(note)}</p>` : ""}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#26241f;border-radius:14px"><tr>
      <td style="padding:14px 16px;font-size:13px;color:#b9b0a0">Date<br><b style="color:#fff8e7;font-size:15px">${esc(jour(c.date))}</b></td>
      <td style="padding:14px 16px;font-size:13px;color:#b9b0a0;text-align:right">Payé par carte<br><b style="color:#fff8e7;font-size:15px">${argent(c.total)}</b></td></tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px">${lignes}</table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">${totaux}</table>
    ${c.adresse && c.adresse.length ? `<div style="margin-top:20px;padding:14px 16px;border:1px solid #3a362e;border-radius:14px">
      <div style="font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#eea81f">Livré à</div>
      <div style="margin-top:6px;font-size:15px;line-height:1.5;color:#fff8e7">${c.adresse.map(esc).join("<br>")}</div></div>` : ""}
  </td></tr>
  <tr><td style="height:12px"></td></tr>
  <tr><td style="background:#1c1b1a;border:1px solid #3a362e;border-radius:22px;padding:22px 26px">
    <div style="font-size:19px;font-weight:800;color:#fff8e7;margin-bottom:8px">Et maintenant?</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${etapes}</table>
    ${c.session ? `<div style="margin-top:14px"><a href="${S}/suivi/?s=${encodeURIComponent(c.session)}" style="display:inline-block;background:#eea81f;color:#1a1408;font-weight:800;font-size:15px;text-decoration:none;border-radius:999px;padding:11px 22px">📦 Suivre ma commande</a></div>` : ""}</td></tr>
  <tr><td style="padding:20px 10px 4px;text-align:center;font-size:14px;color:#b9b0a0;line-height:1.6">
    Une question? Répondez simplement à ce courriel.<br>
    <a href="${S}/politique-de-retour/" style="color:#f6c25a;font-weight:700">Politique de retour</a> ·
    <a href="${S}/faq/" style="color:#f6c25a;font-weight:700">FAQ</a> ·
    <a href="${S}/videohowtoplay1/" style="color:#f6c25a;font-weight:700">Comment jouer</a></td></tr>
  <tr><td style="padding:10px 10px 0;text-align:center;font-size:12px;color:#7d766a;line-height:1.6">
    Dany Game Collection · ${esc(entreprise.nom)}<br>${esc(entreprise.adresse)}${numeros.length ? `<br>Numéros de taxes : ${numeros.join(" · ")}` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  const texte = [c.prenom ? `Merci ${c.prenom}!` : "Merci!", "Votre commande est confirmée. Voici votre reçu.", ...(note ? [note] : []), "",
    `Commande ${c.numero} · ${jour(c.date)}`, "",
    ...(c.articles || []).map((a) => `${a.qte} × ${a.nom} — ${argent(a.total)}`), "",
    `Sous-total : ${argent(c.sous_total)}`, `Livraison : ${c.livraison ? argent(c.livraison) : "gratuite"}`,
    ...(c.taxes || []).map((x) => `${x.nom || "Taxes"} : ${argent(x.montant)}`), `Total payé : ${argent(c.total)}`, "",
    ...(c.adresse && c.adresse.length ? ["Livré à :", ...c.adresse, ""] : []),
    "Et maintenant?", ...etapesCmd.map((e, i) => `${i + 1}. ${e}`), ...(c.session ? [`Suivre ma commande : ${S}/suivi/?s=${encodeURIComponent(c.session)}`] : []), "",
    "Une question? Répondez simplement à ce courriel.", `Politique de retour : ${S}/politique-de-retour/`, "",
    `Dany Game Collection · ${entreprise.nom}`, entreprise.adresse, ...(numeros.length ? [`Numéros de taxes : ${numeros.join(" · ")}`] : [])].join("\n");
  return { sujet, html, texte };
}

module.exports = { construire, argent, estPeluche };
