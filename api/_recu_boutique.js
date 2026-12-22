// Le « reçu boutique » de Dany Game Collection : à CHAQUE paiement, une copie du reçu part à la boîte de la boutique
// (variable Vercel COURRIEL_BOUTIQUE). 05/12 : c'est AUSSI le bon d'expédition (pas d'étiquette automatique, l'équipe
// fait les colis elle-même) : en tête, l'adresse complète, le téléphone et la liste « quantité × article » à mettre
// dans le colis.
// Fonction pure : recuBoutique({ commande, recu, paiement, recuStripe, quand }) → { sujet, html, texte }.
// Données personnelles (nom, adresse, courriel du client) : seulement dans ce courriel interne, jamais dans les journaux.

// 07/12 : COURRIEL_BOUTIQUE peut contenir PLUSIEURS adresses séparées par des virgules (ou des points-virgules) :
// chaque reçu boutique part à toutes. BOUTIQUE() = la première (adresse de réponse des reçus clients).
const BOUTIQUES = () => String(process.env.COURRIEL_BOUTIQUE || "").split(/[,;]/).map((x) => x.trim())
  .filter((x) => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(x)).filter((x, i, l) => l.indexOf(x) === i).slice(0, 5);
const BOUTIQUE = () => BOUTIQUES()[0] || "";

const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const dollars = (cents) => ((cents || 0) / 100).toFixed(2).replace(".", ",") + " $";

function quandTexte(secondes) {
  const d = new Date((secondes || 0) * 1000);
  try {
    return d.toLocaleString("fr-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit" }) + " (heure de Montréal)";
  } catch (e) {
    return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }
}

// « 2 jeux + 1 peluche » : ce que le colis doit contenir (05/12 : les peluches Pop’nDance partent avec les jeux).
function aExpedier(articles) {
  let jeux = 0, peluches = 0;
  (articles || []).forEach((a) => { if (/^peluche-/.test(String(a.id || ""))) peluches += a.qte || 0; else jeux += a.qte || 0; });
  return [jeux && `${jeux} jeu${jeux > 1 ? "x" : ""}`, peluches && `${peluches} peluche${peluches > 1 ? "s" : ""} Pop’nDance`]
    .filter(Boolean).join(" + ") || "—";
}

function recuBoutique({ commande: c, recu, paiement, recuStripe, quand, memeColis, colisComplet, etiquette }) {
  const taxes = (c.taxes || []).reduce((s, t) => s + (t.montant || 0), 0);
  const lienStripe = paiement ? "https://dashboard.stripe.com/payments/" + encodeURIComponent(paiement) : "";
  const colis = (c.articles || []).map((a) => [a.qte, a.nom, /^peluche-/.test(String(a.id || "")) ? "peluche Pop’nDance" : "jeu"]);
  const adresse = (c.adresse || []).concat(c.telephone ? [`Tél. ${c.telephone}`] : []);
  const lignes = [
    ["Date", quandTexte(quand || c.date)],
    ["Commande", c.numero],
    ["À expédier", aExpedier(c.articles)],
    ...(memeColis ? [["Même colis que", `la commande ${memeColis}` + (colisComplet ? ` (colis complet : ${colisComplet})` : "")]] : []),
    ["Sous-total", dollars(c.sous_total)],
    ["Livraison", c.livraison ? dollars(c.livraison) : "gratuite"],
    ["Taxes", dollars(taxes)],
    ["Total payé", dollars(c.total)],
    ["Client", [c.nom, c.courriel].filter(Boolean).join(" · ")],
    ...(etiquette && etiquette.texte ? [["Étiquette", etiquette.texte]] : []),
  ];
  const liens = [etiquette && etiquette.pdf && ["🖨️ Imprimer l'étiquette", etiquette.pdf], etiquette && etiquette.lien && ["Ouvrir dans Chit Chats", etiquette.lien],
    lienStripe && ["Voir le paiement dans Stripe", lienStripe], recuStripe && ["Reçu Stripe", recuStripe]].filter(Boolean);
  const texte = [`Bon d'expédition · commande ${c.numero}`, ...(memeColis ? [`⚠️ MÊME COLIS QUE LA COMMANDE ${memeColis}` + (colisComplet ? ` (colis complet : ${colisComplet})` : "")] : []), "", "LIVRER À :", ...adresse.map((l) => "  " + l), "",
    "DANS LE COLIS :", ...colis.map((x) => `  [ ] ${x[0]} × ${x[1]} (${x[2]})`), "",
    ...lignes.map((l) => `${l[0]} : ${l[1]}`), "",
    ...liens.map((l) => `${l[0]} : ${l[1]}`), "", "— Copie du reçu envoyé au client —", "", (recu && recu.texte) || ""].join("\n");
  const entete = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px;margin:16px auto;background:#fff;border:2px solid #eea81f;border-radius:10px;padding:14px 16px">
<h2 style="margin:0 0 10px;color:#eea81f;font-size:18px">📦 Bon d'expédition · commande ${esc(c.numero)}</h2>
${memeColis ? `<p style="margin:0 0 10px;padding:8px 12px;background:#fff4d6;border-radius:8px;font-size:15px"><b>⚠️ Même colis que la commande ${esc(memeColis)}</b>${colisComplet ? ` · colis complet : ${esc(colisComplet)}` : ""}</p>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr>
<td style="vertical-align:top;padding:10px 12px;border:1px solid #e6e0d4;border-radius:8px;width:50%">
<div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#777;text-transform:uppercase">Livrer à</div>
<div style="margin-top:4px;font-size:16px;line-height:1.45;color:#111"><b>${adresse.map(esc).join("<br>") || "—"}</b></div></td>
<td style="width:10px"></td>
<td style="vertical-align:top;padding:10px 12px;border:1px solid #e6e0d4;border-radius:8px">
<div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#777;text-transform:uppercase">Dans le colis</div>
${colis.map((x) => `<div style="margin-top:4px;font-size:16px;color:#111">☐ <b style="font-size:18px">${esc(x[0])} ×</b> ${esc(x[1])} <span style="color:#777;font-size:13px">(${esc(x[2])})</span></div>`).join("")}</td>
</tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.5">${lignes.map((l) =>
    `<tr><td style="padding:2px 12px 2px 0;color:#777;vertical-align:top;white-space:nowrap">${esc(l[0])}</td><td style="padding:2px 0"><b>${esc(l[1])}</b></td></tr>`).join("")}</table>
${liens.length ? `<p style="margin:10px 0 0">${liens.map((l) => `<a href="${esc(l[1])}" style="color:#7b3fe4">${esc(l[0])}</a>`).join(" · ")}</p>` : ""}
<p style="margin:10px 0 0;color:#777;font-size:12px">Ci-dessous : la copie du reçu envoyé au client.</p></div>`;
  const recuHtml = (recu && recu.html) || "";
  const html = /<body[^>]*>/i.test(recuHtml) ? recuHtml.replace(/<body[^>]*>/i, (b) => b + entete)
    : `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>${entete}${recuHtml}</body></html>`;
  return { sujet: `📦 À expédier · commande ${c.numero} · ${aExpedier(c.articles)}` + (memeColis ? ` · même colis que ${memeColis}` : ""), html, texte };
}

module.exports = { BOUTIQUE, BOUTIQUES, recuBoutique, quandTexte, aExpedier };
