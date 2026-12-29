// COPIE du reçu Pop’nDance (novabella-site/api/_recu.js, 05/12) pour les peluches achetées sur Dany Game Collection :
// l'utilisateur veut des reçus SÉPARÉS (un Dany Game pour les jeux, un Pop’nDance pour les peluches), même colis.
// Changements par rapport à l'original : ids « peluche-toby » → « toby » (images), lien « Suivre mon colis » donné par
// l'appelant (la commande vit chez Dany Game), note « même colis que la commande DG-… », et pas de promesse
// d'étiquette automatique (l'équipe fait les colis elle-même).
// Fonction pure : construire({ commande, lang, site, entreprise, lienSuivi, note }) → { sujet, html, texte }.
(function (racine) {
  const T = {
    fr: {
      sujet: (n) => `Ton reçu Pop’nDance · commande ${n}`,
      bonjour: (p) => (p ? `Merci ${p} !` : "Merci !"),
      intro: "Ton compagnon se prépare pour le voyage. Voici ton reçu.",
      commande: "Commande", date: "Date", paye: "Payé par carte",
      article: "Ton compagnon", qte: "Qté", sous: "Sous-total", livraison: "Livraison", gratuite: "Gratuite",
      promo: " (code promo)",                                   // 29/12 : livraison offerte par un code promo Dany Game
      taxes: "Taxes", total: "Total payé", adresse: "Livré à",
      suite: "Et maintenant ?",
      etapes: ["Livraison en 3 à 7 jours ouvrables.",
               "Si ton envoi a un numéro de suivi, on te l’envoie par courriel dès que ton colis est parti.",
               "À l'arrivée, scanne le code QR de l'étiquette : ton compagnon prend vie dans l'appli."],
      question: "Une question ? Réponds simplement à ce courriel.",
      garantie: "Garantie ou remboursé en cas de défaut de fabrication.",
      politique: "Livraison et retours", conditions: "Conditions de vente", numeros: "Numéros de taxes",
      peluche: "Peluche Pop’nDance",
      suivre: "Suivre mon colis", chemins: { suivi: "/suivi.html", politique: "/livraison-retours.html", conditions: "/conditions.html", accueil: "/" },
    },
    en: {
      sujet: (n) => `Your Pop’nDance receipt · order ${n}`,
      bonjour: (p) => (p ? `Thank you, ${p}!` : "Thank you!"),
      intro: "Your companion is getting ready for the trip. Here is your receipt.",
      commande: "Order", date: "Date", paye: "Paid by card",
      article: "Your companion", qte: "Qty", sous: "Subtotal", livraison: "Shipping", gratuite: "Free",
      taxes: "Taxes", total: "Total paid", adresse: "Shipping to",
      suite: "What happens next?",
      etapes: ["Delivery in 3 to 7 business days.",
               "You get your tracking number by email as soon as your label is ready.",
               "When it arrives, scan the QR code on the tag: your companion comes alive in the app."],
      question: "A question? Just reply to this email.",
      garantie: "Money-back guarantee for manufacturing defects.",
      politique: "Shipping & returns", conditions: "Terms of sale", numeros: "Tax numbers",
      peluche: "Pop’nDance plush",
      suivre: "Track my parcel", chemins: { suivi: "/en/tracking.html", politique: "/en/shipping-returns.html", conditions: "/en/terms.html", accueil: "/en/" },
    },
    es: {
      sujet: (n) => `Tu recibo Pop’nDance · pedido ${n}`,
      bonjour: (p) => (p ? `¡Gracias, ${p}!` : "¡Gracias!"),
      intro: "Tu compañero se está preparando para el viaje. Aquí tienes tu recibo.",
      commande: "Pedido", date: "Fecha", paye: "Pagado con tarjeta",
      article: "Tu compañero", qte: "Cant.", sous: "Subtotal", livraison: "Envío", gratuite: "Gratis",
      taxes: "Impuestos", total: "Total pagado", adresse: "Se envía a",
      suite: "¿Y ahora qué?",
      etapes: ["Entrega de 3 a 7 días hábiles.",
               "Recibes tu número de seguimiento por correo en cuanto tu etiqueta está lista.",
               "Al llegar, escanea el código QR de la etiqueta: tu compañero cobra vida en la app."],
      question: "¿Alguna pregunta? Responde a este correo.",
      garantie: "Garantía de reembolso por defecto de fabricación.",
      politique: "Envíos y devoluciones", conditions: "Condiciones de venta", numeros: "Números de impuestos",
      peluche: "Peluche Pop’nDance",
      suivre: "Seguir mi paquete", chemins: { suivi: "/es/seguimiento.html", politique: "/es/envios-devoluciones.html", conditions: "/es/condiciones.html", accueil: "/es/" },
    },
  };
  const FOND = "#D9DEFF";   // 14/12 : un seul fond derrière toutes les peluches (charte Pop’nDance)
  const MOIS = {
    fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  };

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function argent(cents, lang) {
    const v = (Math.round(cents) / 100).toFixed(2);
    return lang === "en" ? "$" + v : v.replace(".", ",") + " $";
  }
  function jour(ts, lang) {
    const d = new Date(ts * 1000);
    const j = d.getUTCDate(), m = MOIS[lang][d.getUTCMonth()], a = d.getUTCFullYear();
    return lang === "en" ? `${m} ${j}, ${a}` : lang === "es" ? `${j} de ${m} de ${a}` : `${j} ${m} ${a}`;
  }

  // commande : { numero, date (s), prenom, nom, courriel, articles: [{ id, nom, qte, total }], sous_total, livraison,
  //              taxes: [{ nom, montant }], total, adresse: [lignes] }
  function construire({ commande: c, lang, site, entreprise, lienSuivi, note }) {
    lang = T[lang] ? lang : "fr";
    const t = T[lang], S = site.replace(/\/$/, "");
    c = Object.assign({}, c, { articles: (c.articles || []).map((a) => Object.assign({}, a, { id: String(a.id || "").replace(/^peluche-/, "") })) });
    const suivi = lienSuivi || `${S}${t.chemins.suivi}${c.session ? "?s=" + encodeURIComponent(c.session) : "?commande=" + encodeURIComponent(c.numero)}`;
    const lignes = c.articles.map((a) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid #D9DEFF;width:72px;vertical-align:middle">
          ${a.id ? `<div style="width:64px;height:64px;border-radius:50%;overflow:hidden;background:${FOND}"><img src="${S}/ressources/courriel/peluche-${esc(a.id)}.png" width="64" height="64" alt="" style="display:block;border:0;width:64px;height:64px"></div>` : ""}
        </td>
        <td style="padding:12px 10px;border-bottom:1px solid #D9DEFF;vertical-align:middle">
          <div style="font-weight:700;font-size:16px;color:#0A0F3C">${esc(a.nom)}</div>
          <div style="font-size:13px;color:#4A5080">${esc(t.peluche)} · ${esc(t.qte)} ${a.qte}</div>
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #D9DEFF;text-align:right;vertical-align:middle;font-weight:700;color:#0A0F3C;white-space:nowrap">${argent(a.total, lang)}</td>
      </tr>`).join("");
    const ligneTotal = (lib, val, fort) => `
      <tr><td style="padding:5px 0;color:${fort ? "#0A0F3C" : "#4A5080"};font-size:${fort ? 18 : 15}px;font-weight:${fort ? 800 : 500}">${esc(lib)}</td>
      <td style="padding:5px 0;text-align:right;color:#0A0F3C;font-size:${fort ? 20 : 15}px;font-weight:${fort ? 800 : 600};white-space:nowrap">${val}</td></tr>`;
    const totaux = [ligneTotal(t.sous, argent(c.sous_total, lang)),
      ligneTotal(t.livraison, c.livraison ? argent(c.livraison, lang) : esc(t.gratuite + (c.code_promo ? t.promo || "" : "")))]
      .concat((c.taxes && c.taxes.length ? c.taxes : []).map((x) => ligneTotal(x.nom || t.taxes, argent(x.montant, lang))))
      .join("") + `<tr><td colspan="2" style="padding:6px 0"><div style="height:2px;background:#0010FF;border-radius:2px"></div></td></tr>` +
      ligneTotal(t.total, argent(c.total, lang), true);
    const etapes = t.etapes.map((e, i) => `
      <tr><td style="width:34px;vertical-align:top;padding:6px 0">
        <div style="width:26px;height:26px;border-radius:50%;background:#0010FF;color:#ffffff;font-weight:800;font-size:13px;line-height:26px;text-align:center">${i + 1}</div></td>
        <td style="padding:6px 0 6px 6px;color:#0A0F3C;font-size:15px;line-height:1.45">${esc(e)}</td></tr>`).join("");
    const numeros = [entreprise.tps && `TPS/GST ${esc(entreprise.tps)}`, entreprise.tvq && `TVQ/QST ${esc(entreprise.tvq)}`].filter(Boolean);

    const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(t.sujet(c.numero))}</title></head>
<body style="margin:0;padding:0;background:#EEF1FF;font-family:Poppins,'Segoe UI',Helvetica,Arial,sans-serif;color:#0A0F3C">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(t.intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1FF"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td align="center" style="background:#0010FF;border-radius:28px 28px 0 0;padding:22px 20px 18px">
    <a href="${S}${t.chemins.accueil}" style="color:#ffffff;font-size:24px;font-weight:900;text-decoration:none"><img src="${S}/ressources/courriel/logo-popndance.png" width="240" alt="Pop’nDance" style="display:block;border:0;width:240px;max-width:100%;height:auto;margin:0 auto"></a></td></tr>
  <tr><td style="background:#ffffff;border-radius:0 0 28px 28px;padding:30px 28px 26px">
    <div style="display:inline-block;background:#FFE800;color:#0A0F3C;font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;border-radius:999px;padding:6px 12px">${esc(t.commande)} ${esc(c.numero)}</div>
    <h1 style="margin:16px 0 6px;font-size:30px;line-height:1.15;color:#0A0F3C">${esc(t.bonjour(c.prenom))}</h1>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.5;color:#4A5080">${esc(t.intro)}</p>
    ${note ? `<p style="margin:-10px 0 20px;padding:10px 14px;background:#EEF1FF;border-radius:14px;font-size:14px;color:#4A5080">📦 ${esc(note)}</p>` : ""}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1FF;border-radius:18px"><tr>
      <td style="padding:14px 16px;font-size:13px;color:#4A5080">${esc(t.date)}<br><b style="color:#0A0F3C;font-size:15px">${esc(jour(c.date, lang))}</b></td>
      <td style="padding:14px 16px;font-size:13px;color:#4A5080;text-align:right">${esc(t.paye)}<br><b style="color:#0A0F3C;font-size:15px">${argent(c.total, lang)}</b></td>
    </tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px">${lignes}</table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px">${totaux}</table>
    ${c.adresse && c.adresse.length ? `<div style="margin-top:22px;padding:16px 18px;border:1px solid #D9DEFF;border-radius:18px">
      <div style="font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#0010FF">${esc(t.adresse)}</div>
      <div style="margin-top:6px;font-size:15px;line-height:1.5;color:#0A0F3C">${c.adresse.map(esc).join("<br>")}</div></div>` : ""}
  </td></tr>
  <tr><td style="height:14px"></td></tr>
  <tr><td style="background:#FFFFFF;border-radius:28px;padding:24px 28px">
    <div style="font-size:20px;font-weight:800;color:#0A0F3C;margin-bottom:8px">${esc(t.suite)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${etapes}</table>
    <div style="margin-top:14px"><a href="${suivi}" style="display:inline-block;background:#FFE800;color:#0A0F3C;font-weight:800;font-size:15px;text-decoration:none;border-radius:999px;padding:11px 22px">📦 ${esc(t.suivre)}</a></div>
  </td></tr>
  <tr><td style="padding:22px 10px 6px;text-align:center;font-size:14px;color:#4A5080;line-height:1.6">
    ${esc(t.question)}<br>🛡️ ${esc(t.garantie)}<br>
    <a href="${S}${t.chemins.politique}" style="color:#0010FF;font-weight:700">${esc(t.politique)}</a> ·
    <a href="${S}${t.chemins.conditions}" style="color:#0010FF;font-weight:700">${esc(t.conditions)}</a></td></tr>
  <tr><td style="padding:10px 10px 0;text-align:center;font-size:12px;color:#5B6190;line-height:1.6">
    ${esc(entreprise.nom)}<br>${esc(entreprise.adresse)}${numeros.length ? `<br>${esc(t.numeros)} : ${numeros.join(" · ")}` : ""}</td></tr>
</table></td></tr></table></body></html>`;

    const texte = [t.bonjour(c.prenom), t.intro, ...(note ? [note] : []), "",
      `${t.commande} ${c.numero} · ${jour(c.date, lang)}`, "",
      ...c.articles.map((a) => `${a.qte} × ${a.nom} — ${argent(a.total, lang)}`), "",
      `${t.sous} : ${argent(c.sous_total, lang)}`,
      `${t.livraison} : ${c.livraison ? argent(c.livraison, lang) : t.gratuite}${!c.livraison && c.code_promo ? t.promo || "" : ""}`,
      ...(c.taxes || []).map((x) => `${x.nom || t.taxes} : ${argent(x.montant, lang)}`),
      `${t.total} : ${argent(c.total, lang)}`, "",
      ...(c.adresse && c.adresse.length ? [t.adresse + " :", ...c.adresse, ""] : []),
      t.suite, ...t.etapes.map((e, i) => `${i + 1}. ${e}`), `${t.suivre} : ${suivi}`, "",
      t.question, t.garantie, `${t.politique} : ${S}${t.chemins.politique}`, "",
      entreprise.nom, entreprise.adresse, ...(numeros.length ? [`${t.numeros} : ${numeros.join(" · ")}`] : [])].join("\n");
    return { sujet: t.sujet(c.numero), html, texte };
  }

  const api = { construire, argent };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else racine.NovaRecu = api;
})(typeof window !== "undefined" ? window : globalThis);
