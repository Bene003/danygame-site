// Le « reçu boutique » de Dany Game Collection : à CHAQUE paiement, une copie du reçu part à la boîte de la boutique
// (variable Vercel COURRIEL_BOUTIQUE), avec les infos utiles pour expédier. Repris de Pop’nDance.
// Fonction pure : recuBoutique({ commande, recu, paiement, recuStripe, quand }) → { sujet, html, texte }.
// Données personnelles (nom, adresse, courriel du client) : seulement dans ce courriel interne, jamais dans les journaux.

const BOUTIQUE = () => String(process.env.COURRIEL_BOUTIQUE || "").trim();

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

function recuBoutique({ commande: c, recu, paiement, recuStripe, quand }) {
  const taxes = (c.taxes || []).reduce((s, t) => s + (t.montant || 0), 0);
  const lienStripe = paiement ? "https://dashboard.stripe.com/payments/" + encodeURIComponent(paiement) : "";
  const lignes = [
    ["Date", quandTexte(quand || c.date)],
    ["Commande", c.numero],
    ["Articles", (c.articles || []).map((a) => `${a.qte} × ${a.nom}`).join(", ")],
    ["À expédier", aExpedier(c.articles)],
    ["Sous-total", dollars(c.sous_total)],
    ["Livraison", c.livraison ? dollars(c.livraison) : "gratuite"],
    ["Taxes", dollars(taxes)],
    ["Total payé", dollars(c.total)],
    ["Client", [c.nom, c.courriel].filter(Boolean).join(" · ")],
    ["Livrer à", (c.adresse || []).join(", ")],
  ];
  const liens = [lienStripe && ["Voir le paiement dans Stripe", lienStripe], recuStripe && ["Reçu Stripe", recuStripe]].filter(Boolean);
  const texte = [`Reçu boutique · commande ${c.numero}`, "", ...lignes.map((l) => `${l[0]} : ${l[1]}`), "",
    ...liens.map((l) => `${l[0]} : ${l[1]}`), "", "— Copie du reçu envoyé au client —", "", (recu && recu.texte) || ""].join("\n");
  const entete = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px;margin:16px auto;background:#fff;border:2px solid #eea81f;border-radius:10px;padding:14px 16px">
<h2 style="margin:0 0 10px;color:#eea81f;font-size:18px">🧾 Reçu boutique · commande ${esc(c.numero)}</h2>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.5">${lignes.map((l) =>
    `<tr><td style="padding:2px 12px 2px 0;color:#777;vertical-align:top;white-space:nowrap">${esc(l[0])}</td><td style="padding:2px 0"><b>${esc(l[1])}</b></td></tr>`).join("")}</table>
${liens.length ? `<p style="margin:10px 0 0">${liens.map((l) => `<a href="${esc(l[1])}" style="color:#7b3fe4">${esc(l[0])}</a>`).join(" · ")}</p>` : ""}
<p style="margin:10px 0 0;color:#777;font-size:12px">Ci-dessous : la copie du reçu envoyé au client.</p></div>`;
  const recuHtml = (recu && recu.html) || "";
  const html = /<body[^>]*>/i.test(recuHtml) ? recuHtml.replace(/<body[^>]*>/i, (b) => b + entete)
    : `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>${entete}${recuHtml}</body></html>`;
  return { sujet: `🧾 Reçu boutique · commande ${c.numero} · ${dollars(c.total)}`, html, texte };
}

module.exports = { BOUTIQUE, recuBoutique, quandTexte, aExpedier };
