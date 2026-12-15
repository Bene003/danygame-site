// COPIE EXACTE de novabella-site/api/_courriels.js (15/12), pour l'envoi unique des demandes d'avis (_envoi_avis.js). Ne pas modifier
// ici : changer l'original, puis recopier. Un test de novabella-site compare les deux fichiers.
// Courriels de suivi Pop’nDance (à l'image du reçu) : relance de panier (1 et 2) et demande d'avis après livraison.
// Fonctions pures : relance({ lang, prenom, articles, lien, n, site }) et avis({ lang, prenom, articles, site })
// → { sujet, html, texte }. Le « _ » : pas une adresse publique.
const FOND = "#D9DEFF";   // 14/12 : un seul fond derrière toutes les peluches (charte Pop’nDance)
const NOMS = { toby: "Toby", bamboo: "Bamboo", bongo: "Bongo", leon: "Leon", missbella: "Miss NovaBella" };
const PAGES = { fr: "/compagnon-{id}.html", en: "/en/compagnon-{id}.html", es: "/es/compagnon-{id}.html" };
// 15/12 : le nom et l'adresse de l'entreprise dans le pied de chaque courriel (la loi canadienne anti-pourriel le demande)
const ENTREPRISE = "Pop’nDance · Ready Go Game (10985139 Canada Inc.), 1008, rue des Fabricants, Terrebonne (Québec) J6Y 2A6";
const ACCUEIL = { fr: "/", en: "/en/", es: "/es/" };

const T = {
  fr: {
    relance1: { sujet: (n, pl) => `${n} ${pl ? "t'attendent" : "t'attend"} dans ton panier 🧸`, titre: (p) => (p ? `${p}, ton compagnon t'attend !` : "Ton compagnon t'attend !"),
      intro: "Tu as commencé à adopter un compagnon Pop’nDance sans terminer. Ton panier est gardé : il ne reste qu'un clic.",
      bouton: "Reprendre mon panier" },
    relance2: { sujet: (n, pl) => `Dernier petit rappel : ${n} ${pl ? "sont" : "est"} encore là`, titre: () => "Il te fait encore signe 👋",
      intro: "Ton compagnon est toujours dans ton panier. Chaque peluche Pop’nDance prend vie dans l'appli : des histoires, des jeux et de la musique, en petits moments tout doux.",
      bouton: "Terminer mon adoption" },
    livraison: "Livraison gratuite dès 30 $ d'achat.",
    avis: { sujet: (n) => `Ton avis sur ${n} ?`, titre: (p) => (p ? `Merci ${p} !` : "Merci !"),
      livre: (n) => `Ton colis est livré. Comment ça se passe avec ${n} ?`,
      attente: (n) => `Tu as commandé ${n} il y a quelques jours. Si ton colis est arrivé, dis-nous comment ça se passe. S'il n'est pas encore là, réponds à ce courriel et on regarde ça avec toi.`,
      tous: "On lit tous les avis, les bons comme les moins bons. Ils aident les autres parents à choisir.",
      choisir: "Touche une étoile pour donner ta note", sur: (k) => `${k} sur 5`, bouton: "Écrire mon avis" },
    suivi: { sujet: (n) => `Ton numéro de suivi est prêt · ${n} 📦`, titre: (p) => (p ? `${p}, ton colis est prêt !` : "Ton colis est prêt !"),
      intro: (n, pl) => `${n} ${pl ? "ont leur" : "a son"} étiquette. Livraison en 3 à 7 jours ouvrables. Le suivi s'active dès le premier scan du colis.`,
      bouton: "Suivre mon colis", numero: "Numéro de suivi", commande: "Commande" },
    question: "Une question ? Réponds simplement à ce courriel.",
    stop: "Tu ne veux plus recevoir ce genre de courriel ?", stopLien: "Écris-nous STOP",
  },
  en: {
    relance1: { sujet: (n, pl) => `${n} ${pl ? "are" : "is"} waiting in your cart 🧸`, titre: (p) => (p ? `${p}, your companion is waiting!` : "Your companion is waiting!"),
      intro: "You started adopting a Pop’nDance companion but didn't finish. Your cart is saved: one click to go.",
      bouton: "Back to my cart" },
    relance2: { sujet: (n, pl) => `One last reminder: ${n} ${pl ? "are" : "is"} still here`, titre: () => "Still waving at you 👋",
      intro: "Your companion is still in your cart. Every Pop’nDance plush comes alive in the app: stories, games and music, in short, gentle moments.",
      bouton: "Finish my adoption" },
    livraison: "Free shipping on orders over $30.",
    avis: { sujet: (n) => `Your review of ${n}?`, titre: (p) => (p ? `Thank you, ${p}!` : "Thank you!"),
      livre: (n) => `Your parcel has been delivered. How is it going with ${n}?`,
      attente: (n) => `You ordered ${n} a few days ago. If your parcel has arrived, tell us how it's going. If it isn't there yet, reply to this email and we'll look into it with you.`,
      tous: "We read every review, good or not so good. They help other parents choose.",
      choisir: "Tap a star to give your rating", sur: (k) => `${k} out of 5`, bouton: "Write my review" },
    suivi: { sujet: (n) => `Your tracking number is ready · ${n} 📦`, titre: (p) => (p ? `${p}, your parcel is ready!` : "Your parcel is ready!"),
      intro: (n, pl) => `${n} ${pl ? "have their" : "has its"} label. Delivery in 3 to 7 business days. Tracking starts as soon as the parcel is first scanned.`,
      bouton: "Track my parcel", numero: "Tracking number", commande: "Order" },
    question: "A question? Just reply to this email.",
    stop: "Don't want emails like this?", stopLien: "Reply STOP",
  },
  es: {
    relance1: { sujet: (n, pl) => `${n} ${pl ? "te esperan" : "te espera"} en tu carrito 🧸`, titre: (p) => (p ? `¡${p}, tu compañero te espera!` : "¡Tu compañero te espera!"),
      intro: "Empezaste a adoptar un compañero Pop’nDance sin terminar. Tu carrito está guardado: solo falta un clic.",
      bouton: "Volver a mi carrito" },
    relance2: { sujet: (n, pl) => `Último recordatorio: ${n} ${pl ? "siguen" : "sigue"} aquí`, titre: () => "Te sigue saludando 👋",
      intro: "Tu compañero sigue en tu carrito. Cada peluche Pop’nDance cobra vida en la app: cuentos, juegos y música, en momentos cortos y tiernos.",
      bouton: "Terminar mi adopción" },
    livraison: "Envío gratis a partir de 30 $.",
    avis: { sujet: (n) => `¿Tu opinión sobre ${n}?`, titre: (p) => (p ? `¡Gracias, ${p}!` : "¡Gracias!"),
      livre: (n) => `Tu paquete fue entregado. ¿Qué tal va todo con ${n}?`,
      attente: (n) => `Pediste a ${n} hace unos días. Si tu paquete ya llegó, cuéntanos qué tal va todo. Si todavía no llega, responde a este correo y lo revisamos contigo.`,
      tous: "Leemos todas las opiniones, las buenas y las menos buenas. Ayudan a otros padres a elegir.",
      choisir: "Toca una estrella para dar tu nota", sur: (k) => `${k} de 5`, bouton: "Escribir mi opinión" },
    suivi: { sujet: (n) => `Tu número de seguimiento está listo · ${n} 📦`, titre: (p) => (p ? `¡${p}, tu paquete está listo!` : "¡Tu paquete está listo!"),
      intro: (n, pl) => `${n} ${pl ? "tienen" : "tiene"} su etiqueta. Entrega de 3 a 7 días hábiles. El seguimiento se activa en cuanto se escanea el paquete.`,
      bouton: "Seguir mi paquete", numero: "Número de seguimiento", commande: "Pedido" },
    question: "¿Alguna pregunta? Responde a este correo.",
    stop: "¿No quieres recibir más correos como este?", stopLien: "Escríbenos STOP",
  },
};

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const langue = (l) => (T[l] ? l : "fr");
const nomsDe = (articles) => {
  const noms = articles.map((a) => NOMS[a.id] || a.nom).filter(Boolean);
  return noms.length > 1 ? noms.slice(0, -1).join(", ") + " & " + noms[noms.length - 1] : noms[0] || "Pop’nDance";
};

const pluriel = (articles) => articles.filter((a) => NOMS[a.id]).length > 1;   // plusieurs NOMS (Toby & Bongo)

function gabarit({ lang, site, titre, intro, articles, bouton, lien, apres, sujet, commande, milieu, milieuTexte }) {
  const t = T[lang], S = site.replace(/\/$/, "");
  const ronds = articles.filter((a) => NOMS[a.id]).map((a) => `
    <td align="center" style="padding:0 6px"><div style="width:84px;height:84px;border-radius:50%;overflow:hidden;background:${FOND}">
      <img src="${S}/ressources/courriel/peluche-${esc(a.id)}.png" width="84" height="84" alt="${esc(NOMS[a.id])}" style="display:block;border:0;width:84px;height:84px"></div>
      <div style="margin-top:6px;font-size:13px;font-weight:700;color:#0A0F3C">${esc(NOMS[a.id])}${a.qte > 1 ? " × " + a.qte : ""}</div></td>`).join("");
  const stop = `mailto:info@novabellax7.com?subject=STOP`;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(sujet)}</title></head>
<body style="margin:0;padding:0;background:#EEF1FF;font-family:Poppins,'Segoe UI',Helvetica,Arial,sans-serif;color:#0A0F3C">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1FF"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td align="center" style="background:#0010FF;border-radius:28px 28px 0 0;padding:22px 20px 18px">
    <a href="${S}${ACCUEIL[lang]}" style="color:#ffffff;font-size:24px;font-weight:900;text-decoration:none"><img src="${S}/ressources/courriel/logo-popndance.png" width="240" alt="Pop’nDance" style="display:block;border:0;width:240px;max-width:100%;height:auto;margin:0 auto"></a></td></tr>
  <tr><td style="background:#ffffff;border-radius:0 0 28px 28px;padding:30px 28px 30px;text-align:center">
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 18px"><tr>${ronds}</tr></table>
    <h1 style="margin:0 0 10px;font-size:28px;line-height:1.2;color:#0A0F3C">${esc(titre)}</h1>
    <p style="margin:0 0 24px;font-size:16px;line-height:1.55;color:#4A5080">${esc(intro)}</p>${milieu || ""}
    <a href="${esc(lien)}" style="display:inline-block;background:#FFE800;color:#0A0F3C;font-weight:800;font-size:17px;text-decoration:none;border-radius:999px;padding:15px 30px">${esc(bouton)}</a>
    ${apres ? `<p style="margin:18px 0 0;font-size:14px;color:#4A5080">${esc(apres)}</p>` : ""}
  </td></tr>
  <tr><td style="padding:22px 10px 6px;text-align:center;font-size:13px;color:#5B6190;line-height:1.6">
    ${esc(t.question)}${commande ? "" : `<br>${esc(t.stop)} <a href="${stop}" style="color:#5B6190">${esc(t.stopLien)}</a>`}<br>${esc(ENTREPRISE)}</td></tr>
</table></td></tr></table></body></html>`;
  const texte = [titre, "", intro, "", ...(milieuTexte ? [milieuTexte, ""] : []), `${bouton} : ${lien}`, apres ? "\n" + apres : "", "", t.question,
    commande ? "" : `${t.stop} ${t.stopLien} : info@novabellax7.com`, ENTREPRISE].join("\n");
  return { sujet, html, texte };
}

// Le lien de reprise : la page d'accueil avec le panier rempli et ouvert (panier/panier.js lit ?panier=toby-2.bongo-1).
function lienPanier(site, lang, articles) {
  const p = articles.filter((a) => NOMS[a.id]).map((a) => `${a.id}-${a.qte || 1}`).join(".");
  return `${site.replace(/\/$/, "")}${ACCUEIL[langue(lang)]}?panier=${encodeURIComponent(p)}&utm_source=courriel&utm_campaign=relance#panier`;
}

function relance({ lang, prenom, articles, site, n }) {
  lang = langue(lang);
  const t = T[lang], r = n === 2 ? t.relance2 : t.relance1, noms = nomsDe(articles), pl = pluriel(articles);
  return gabarit({ lang, site, articles, sujet: r.sujet(noms, pl), titre: r.titre(prenom), intro: r.intro, bouton: r.bouton,
    lien: lienPanier(site, lang, articles), apres: t.livraison });
}

// 15/12 : 5 étoiles à toucher, chacune ouvre le formulaire avec sa note (?note=1 à 5, lu par avis/avis.js). La même
// demande pour tout le monde, quelle que soit la note. `livre` : vrai seulement si le transporteur dit « livré ».
// null si la commande n'a aucune peluche (les jeux n'ont pas de page d'avis ici).
function avis({ lang, prenom, articles, site, livre }) {
  lang = langue(lang);
  const peluches = articles.filter((a) => NOMS[a.id]);
  if (!peluches.length) return null;
  const t = T[lang].avis, noms = nomsDe(peluches);
  const page = site.replace(/\/$/, "") + PAGES[lang].replace("{id}", peluches[0].id) + "?utm_source=courriel&utm_campaign=avis";
  const lienNote = (k) => `${page}&note=${k}#avis`;
  const milieu = `
    <p style="margin:0 0 8px;font-size:15px;font-weight:700;color:#0A0F3C">${esc(t.choisir)}</p>
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 20px"><tr>${[1, 2, 3, 4, 5].map((k) => `
      <td align="center" style="padding:0 1px"><a href="${esc(lienNote(k))}" title="${esc(t.sur(k))}" aria-label="${esc(t.sur(k))}" style="display:block;padding:4px 7px;text-decoration:none;color:#0010FF;font-size:38px;line-height:1">★<span style="display:block;margin-top:4px;font-size:14px;font-weight:700;color:#4A5080">${k}</span></a></td>`).join("")}</tr></table>`;
  return gabarit({ lang, site, articles: peluches, sujet: t.sujet(noms), titre: t.titre(prenom), intro: livre ? t.livre(noms) : t.attente(noms),
    bouton: t.bouton, lien: `${page}#avis`, apres: t.tous, milieu,
    milieuTexte: [t.choisir + " :", ...[5, 4, 3, 2, 1].map((k) => `${"★".repeat(k)} ${t.sur(k)} : ${lienNote(k)}`)].join("\n") });
}

// « Ton numéro de suivi est prêt » : envoyé une fois, dès que l'étiquette Chit Chats est achetée.
function suivi({ lang, prenom, articles, site, numero, lien, commande }) {
  lang = langue(lang);
  const t = T[lang].suivi, noms = nomsDe(articles), pl = pluriel(articles);
  return gabarit({ lang, site, articles, sujet: t.sujet(commande), titre: t.titre(prenom), intro: t.intro(noms, pl), bouton: t.bouton,
    lien, apres: `${t.numero} : ${numero || "—"} · ${t.commande} ${commande}`, commande: true });
}

module.exports = { relance, avis, suivi, lienPanier, nomsDe };
