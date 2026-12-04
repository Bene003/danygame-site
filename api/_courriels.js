// Courriels de suivi Dany Game Collection (à l'image du reçu). PRÊTS MAIS INACTIFS : rien ne les envoie tant que
// CHITCHATS_ACTIF=false (api/_config.js). Le jour où Chit Chats est confirmé, le webhook appelle envoyerSuivi()
// une seule fois par commande (marque metadata.suivi_envoye sur le paiement).
// Fonction pure : suivi({ prenom, commande, numero, lien, site }) → { sujet, html, texte }.
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function suivi({ prenom, commande, numero, lien, site }) {
  const S = String(site || "").replace(/\/$/, "");
  const sujet = `Votre jeu est en route · ${commande} 📦`;
  const titre = prenom ? `${prenom}, votre colis est prêt!` : "Votre colis est prêt!";
  const intro = "Votre colis a son étiquette de Postes Canada. Il part dans les 24 à 48 heures ouvrables ; le suivi s'active dès que Postes Canada le scanne.";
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
    <a href="${esc(lien)}" style="display:inline-block;background:#eea81f;color:#1a1408;font-weight:800;font-size:16px;text-decoration:none;border-radius:999px;padding:12px 24px">📦 Suivre ma commande</a>
  </td></tr>
  <tr><td style="padding:20px 10px 0;text-align:center;font-size:14px;color:#b9b0a0">Une question? Répondez simplement à ce courriel.</td></tr>
</table></td></tr></table></body></html>`;
  const texte = [titre, intro, "", `Commande ${commande}`, numero ? `Numéro de suivi : ${numero}` : "", `Suivre ma commande : ${lien}`, "",
    "Une question? Répondez simplement à ce courriel."].filter((x) => x !== "").join("\n");
  return { sujet, html, texte };
}

module.exports = { suivi };
