// Le TICKET DE COMMANDE interne (21/12/2026, décision de l'utilisateur) : UN seul courriel par commande, au MÊME format
// pour les deux boutiques (popndance.com et danygamecollection.com, jeux et peluches), envoyé à info@novabellax7.com
// SEULEMENT (plus aucune autre boîte), même les jours de grosse vente.
// CE FICHIER EST LE MÊME DANS LES DEUX DÉPÔTS (novabella-site/api et danygame-site/api) : tests/test_ticket.py vérifie
// son empreinte dans chacun. Le changer ici = le recopier tel quel dans l'autre dépôt et mettre à jour les deux tests.
// Fonctions pures, sans require :
//   ticket({ boutique, commande, colis, telephone, langue, quand, etiquette, paiement, recuStripe, recu }) → { sujet, html, texte }
//   etiquettePrete({ boutique, commande, colis, etiquette }) → { sujet, html, texte }   (l'étiquette arrivée APRÈS le ticket)
//   aExpedier(colis) → « 2 jeux + 3 peluches »
// colis : [{ qte, nom, genre: "jeu" | "peluche" }] (ce qu'on met vraiment dans la boîte : les peluches d'un lot une par une).
// etiquette : { texte, pdf, lien, suivi } (texte = l'état Chit Chats en une phrase).
// Données personnelles (nom, adresse, téléphone, courriel du client) : seulement dans le CORPS de ce courriel interne,
// jamais dans le sujet (les sujets se lisent dans les journaux de Brevo), jamais dans les journaux.

const INTERNE = "info@novabellax7.com";
const NOMS = { popndance: "Pop’nDance", danygame: "Dany Game" };
const LANGUES = { fr: "français", en: "anglais", es: "espagnol" };

const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const dollars = (cents) => ((cents || 0) / 100).toFixed(2).replace(".", ",") + " $";
const pluriel = (n, un, plusieurs) => n + " " + (n > 1 ? plusieurs : un);

function quandTexte(secondes) {
  const d = new Date((secondes || 0) * 1000);
  try {
    return d.toLocaleString("fr-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit" }) + " (heure de Montréal)";
  } catch (e) {
    return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }
}

function aExpedier(colis) {
  let jeux = 0, peluches = 0;
  (colis || []).forEach((x) => { if (x.genre === "jeu") jeux += x.qte || 0; else peluches += x.qte || 0; });
  return [jeux && pluriel(jeux, "jeu", "jeux"), peluches && pluriel(peluches, "peluche", "peluches")].filter(Boolean).join(" + ") || "—";
}

function nomBoutique(b) { return NOMS[b] || NOMS.popndance; }

function liensDe(etiquette, paiement, recuStripe) {
  const e = etiquette || {};
  return [e.pdf && ["🖨️ Imprimer l'étiquette", e.pdf], e.lien && ["Ouvrir dans Chit Chats", e.lien], e.suivi && ["Suivi du colis", e.suivi],
    paiement && ["Voir le paiement dans Stripe", "https://dashboard.stripe.com/payments/" + encodeURIComponent(paiement)],
    recuStripe && ["Reçu Stripe", recuStripe]].filter(Boolean);
}

function bloc(titre, contenu) {
  return `<div style="margin:0 0 12px;padding:10px 12px;border:1px solid #d9def5;border-radius:8px">
<div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#5b6475;text-transform:uppercase">${esc(titre)}</div>
<div style="margin-top:4px;font-size:15px;line-height:1.5;color:#111">${contenu}</div></div>`;
}

function ticket({ boutique, commande: c, colis, telephone, langue, quand, etiquette, paiement, recuStripe, recu }) {
  const nom = nomBoutique(boutique);
  const boite = (colis && colis.length ? colis : (c.articles || []).map((a) => ({ qte: a.qte, nom: a.nom, genre: a.genre })));
  const quoi = aExpedier(boite);
  const taxes = (c.taxes || []).reduce((s, t) => s + (t.montant || 0), 0);
  const tel = telephone || c.telephone || "";
  const livrer = (c.adresse || []).concat(tel ? ["Tél. " + tel] : [], c.courriel ? [c.courriel] : []);
  const achete = (c.articles || []).map((a) => `${a.qte} × ${a.nom}`);
  const montants = [["Sous-total", dollars(c.sous_total)], ["Livraison", c.livraison ? dollars(c.livraison) : "gratuite"],
    ["Taxes", dollars(taxes)], ["Total payé", dollars(c.total)]];
  const e = etiquette || {};
  const etat = e.texte || "Chit Chats n'est pas branché : créer l'envoi à la main.";
  const liens = liensDe(e, paiement, recuStripe);
  const sujet = `🧾 ${c.numero} · ${nom} · ${quoi} · ${dollars(c.total)}`;
  const entete = `${c.numero} · ${nom} · ${quandTexte(quand || c.date)} · client en ${LANGUES[langue] || "français"}`;

  const texte = [`TICKET ${entete}`, "",
    "À METTRE DANS LE COLIS :", ...boite.map((x) => `  [ ] ${x.qte} × ${x.nom}${x.genre === "jeu" ? " (jeu)" : ""}`), "",
    "LIVRER À :", ...livrer.map((l) => "  " + l), "",
    "ÉTIQUETTE :", "  " + etat, "",
    "COMMANDE :", ...achete.map((l) => "  " + l), "  " + montants.map((m) => `${m[0]} ${m[1]}`).join(" · "), "",
    ...liens.map((l) => `${l[0]} : ${l[1]}`),
    ...(recu && recu.texte ? ["", "— Copie du reçu envoyé au client —", "", recu.texte] : [])].join("\n");

  const carte = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px;margin:16px auto;background:#fff;border:2px solid #0010FF;border-radius:10px;padding:14px 16px">
<h2 style="margin:0 0 4px;color:#0010FF;font-size:19px">🧾 ${esc(c.numero)} · ${esc(nom)} · ${esc(quoi)}</h2>
<p style="margin:0 0 12px;color:#5b6475;font-size:13px">${esc(quandTexte(quand || c.date))} · client en ${esc(LANGUES[langue] || "français")}</p>
${bloc("À mettre dans le colis", boite.map((x) => `☐ <b style="font-size:17px">${esc(x.qte)} ×</b> ${esc(x.nom)}${x.genre === "jeu" ? ' <span style="color:#5b6475;font-size:13px">(jeu)</span>' : ""}`).join("<br>"))}
${bloc("Livrer à", "<b>" + (livrer.map(esc).join("<br>") || "—") + "</b>")}
${bloc("Étiquette", esc(etat))}
${bloc("Commande", achete.map(esc).join("<br>") + `<br><span style="color:#5b6475">${montants.map((m) => `${esc(m[0])} ${esc(m[1])}`).join(" · ")}</span>`)}
${liens.length ? `<p style="margin:4px 0 0">${liens.map((l) => `<a href="${esc(l[1])}" style="color:#0010FF">${esc(l[0])}</a>`).join(" · ")}</p>` : ""}
${recu && recu.html ? '<p style="margin:12px 0 0;color:#5b6475;font-size:12px">Ci-dessous : la copie du reçu envoyé au client.</p>' : ""}</div>`;
  const recuHtml = (recu && recu.html) || "";
  const html = /<body[^>]*>/i.test(recuHtml) ? recuHtml.replace(/<body[^>]*>/i, (b) => b + carte)
    : `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>${carte}</body></html>`;
  return { sujet, html, texte };
}

function etiquettePrete({ boutique, commande: c, colis, etiquette }) {
  const boite = (colis && colis.length ? colis : (c.articles || []).map((a) => ({ qte: a.qte, nom: a.nom, genre: a.genre })));
  const e = etiquette || {};
  const liens = liensDe(e);
  const sujet = `🖨️ Étiquette prête · ${c.numero} · ${nomBoutique(boutique)}`;
  const texte = [sujet, "", "À METTRE DANS LE COLIS :", ...boite.map((x) => `  [ ] ${x.qte} × ${x.nom}`), "",
    "LIVRER À :", ...(c.adresse || []).map((l) => "  " + l), "", e.texte || "", ...liens.map((l) => `${l[0]} : ${l[1]}`)].join("\n");
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body><div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:600px;margin:16px auto;background:#fff;border:2px solid #0010FF;border-radius:10px;padding:14px 16px">
<h2 style="margin:0 0 12px;color:#0010FF;font-size:19px">${esc(sujet)}</h2>
${bloc("À mettre dans le colis", boite.map((x) => `☐ <b>${esc(x.qte)} ×</b> ${esc(x.nom)}`).join("<br>"))}
${bloc("Livrer à", "<b>" + ((c.adresse || []).map(esc).join("<br>") || "—") + "</b>")}
${e.texte ? `<p>${esc(e.texte)}</p>` : ""}${liens.length ? `<p>${liens.map((l) => `<a href="${esc(l[1])}" style="color:#0010FF">${esc(l[0])}</a>`).join(" · ")}</p>` : ""}</div></body></html>`;
  return { sujet, html, texte };
}

module.exports = { INTERNE, ticket, etiquettePrete, aExpedier, quandTexte };
