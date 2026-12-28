// 28/12 : les garde-fous des courriels automatiques de Dany Game (rappels de « Garder mon panier » pour l'instant).
// Repris de popndance (api/_envois.js là-bas). TOUT EST ÉTEINT par défaut. Chaque usage a SON interrupteur (Vercel) :
//   COURRIELS_PANIER : (vide ou autre chose) éteint · « essai » seulement vers COURRIELS_ESSAI, sujet « [ESSAI] » · « marche »
//   NOUVEAUTES       : la case « prévenez-moi quand un nouveau jeu sort » (éteint · essai · marche) ; n'envoie rien
//   LISTE_ACHETEURS  : « marche » = le webhook ajoute les acheteurs à la liste tacite ; n'envoie rien
// Il faut AUSSI COURRIELS_CLE (32 caractères au moins) : sans elle, pas de lien de désabonnement, donc rien ne se garde.
// L'un n'allume jamais l'autre. Les reçus et le numéro de suivi n'y passent pas.
const { brevo, net } = require("./_brevo_contacts.js");
const jeton = require("./_jeton.js");
const boutique = require("./_recu_boutique.js");

const SITE = "https://www.danygamecollection.com";
const PLAFOND = 20, MAX_ESSAI = 5, MAX_REFUS = 3;   // par jour (étiquette dg-suite) ; par passage en essai ; refus de suite
const ETIQUETTE = "dg-suite";                       // à part de popndance (« suite ») : chaque site a son plafond

function mode(nom) {
  const m = String(process.env[nom] || "").trim().toLowerCase();
  return ["essai", "marche"].includes(m) ? m : "arret";
}
const adresseEssai = () => net(process.env.COURRIELS_ESSAI);
// allumé = essai ou marche, la clé des liens prête, et en essai une adresse d'essai
const allume = (nom) => mode(nom) !== "arret" && jeton.pret() && (mode(nom) === "marche" || !!adresseEssai());

// Ni le 24, 25, 26 décembre, ni le 1er janvier (heure d'hiver de Montréal).
const jourSansEnvoi = (t) => ["12-24", "12-25", "12-26", "01-01"].includes(new Date((t - 5 * 3600) * 1000).toISOString().slice(5, 10));

// Combien de nos courriels automatiques sont partis aujourd'hui (journal de Brevo). Lecture incomplète : erreur, rien ne part.
async function envoyesAujourdhui(t) {
  const j = new Date(t * 1000).toISOString().slice(0, 10);
  const l = (await brevo("GET", `smtp/statistics/events?event=requests&limit=2500&tags=${ETIQUETTE}&startDate=${j}&endDate=${j}`)).events || [];
  if (l.length >= 2500) throw new Error("journal Brevo trop long");
  return l.length;
}

async function desabonne(courriel) {
  // 28/12 (l'utilisateur) : désabonné = STOP général de Brevo OU STOP Dany Game seulement (DG_STOP, api/_listes.js)
  try { const x = await brevo("GET", "contacts/" + encodeURIComponent(net(courriel))); return x.emailBlacklisted === true || !!(x.attributes || {}).DG_STOP; }
  catch (e) { if (e.statut === 404) return false; throw e; }
}

// Le désabonnement : la page (bouton « Confirmer », les antivirus ouvrent les liens) et l'adresse du bouton de Gmail/Apple Mail.
const jetonStop = (courriel) => jeton.creer("stop", net(courriel));
const lienStop = (j) => `${SITE}/desabonnement/?jeton=${j}`;
const lienStopApi = (j) => `${SITE}/api/contact?action=stop&jeton=${j}`;
// L'en-tête List-Unsubscribe (RFC 8058, désabonnement en un clic) pour TOUS les futurs courriels Dany Game.
const enteteDesabonnement = (j) => ({ "List-Unsubscribe": `<${lienStopApi(j)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });

// Un courriel déjà décidé, par W.brevo (api/stripe-webhook.js). `m` = { sujet, html, texte } ; `j` = le jeton de désabonnement.
function envoyer({ a, m, type, j, essai }) {
  const W = require("./stripe-webhook.js");          // ici seulement : le webhook utilise aussi les listes
  const exp = String(process.env.BREVO_EXPEDITEUR || "").trim();
  if (!exp) return Promise.reject(new Error("expéditeur manquant"));
  return W.brevo({ sender: { name: "Dany Game Collection", email: exp }, to: [{ email: a }],
    replyTo: { email: boutique.BOUTIQUE() || exp, name: "Dany Game Collection" },
    subject: (essai ? "[ESSAI] " : "") + m.sujet, htmlContent: m.html, textContent: m.texte,
    tags: essai ? ["dg-essai", ETIQUETTE] : [ETIQUETTE, "dg-" + type], headers: enteteDesabonnement(j) });
}
// W.brevo dit « Brevo 429 … » : le statut, pour savoir si Brevo a refusé (rien n'est parti)
const statutDe = (e) => (e && e.statut) || Number((/Brevo (\d{3})/.exec(String((e && e.message) || "")) || [])[1]) || 0;

module.exports = { SITE, PLAFOND, MAX_ESSAI, MAX_REFUS, ETIQUETTE, mode, allume, adresseEssai, pret: jeton.pret, jourSansEnvoi,
  envoyesAujourdhui, desabonne, jetonStop, lienStop, lienStopApi, enteteDesabonnement, envoyer, statutDe };
