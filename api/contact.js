// POST /api/contact { nom, courriel, message, site } → envoie le message à la boutique par Brevo, avec « répondre à » =
// la personne. 14/12 : à TOUTES les adresses de COURRIEL_BOUTIQUE, une par une (BOUTIQUES()) : depuis le 07/12 il y en a
// deux, et « a@x.ca, b@y.ca » envoyé comme une seule adresse était refusé, donc aucun message n'arrivait.
// « site » est un piège à robots : rempli → on fait semblant d'accepter.
// Rien n'est gardé ni écrit dans les journaux (ni nom, ni courriel, ni message).
const { fetchReessai } = require("./_reessai.js");
const { BOUTIQUES } = require("./_recu_boutique.js");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function valider(d) {
  const nom = String((d && d.nom) || "").trim().slice(0, 100);
  const courriel = String((d && d.courriel) || "").trim().slice(0, 200);
  const message = String((d && d.message) || "").trim().slice(0, 3000);
  if (!nom || !message || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(courriel)) return null;
  return { nom: nom.replace(/[\r\n]+/g, " "), courriel, message };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erreur: "méthode" });
  let d = req.body || {};
  if (typeof d === "string") { try { d = JSON.parse(d || "{}"); } catch (e) { d = {}; } }
  if (d.site) return res.json({ ok: true });
  const v = valider(d);
  if (!v) return res.status(400).json({ erreur: "format" });
  const dests = BOUTIQUES(), exp = String(process.env.BREVO_EXPEDITEUR || "").trim();
  if (!dests.length || !exp || !process.env.BREVO_API_KEY) return res.status(503).json({ erreur: "inactif" });
  try {
    const r = await fetchReessai("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": String(process.env.BREVO_API_KEY).trim(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "Dany Game Collection · site", email: exp }, to: dests.map((email) => ({ email })),
        replyTo: { email: v.courriel, name: v.nom },
        subject: `✉️ Message du site · ${v.nom}`,
        htmlContent: `<p><b>${esc(v.nom)}</b> (${esc(v.courriel)}) a écrit depuis le formulaire de contact :</p><p style="white-space:pre-wrap">${esc(v.message)}</p>`,
        textContent: `${v.nom} (${v.courriel}) a écrit depuis le formulaire de contact :\n\n${v.message}`,
        tags: ["dg-contact"],
      }),
    }, { essais: 3, limite: 6000 });
    if (!r.ok) throw new Error("Brevo " + r.status);
    return res.json({ ok: true });
  } catch (e) {
    console.error("contact:", e.message);
    return res.status(502).json({ erreur: "envoi" });
  }
};
module.exports.valider = valider;
