// 28/12 : les appels Brevo pour les CONTACTS et les LISTES (garder un panier, listes « prochains jeux », désabonnement).
// Les courriels, eux, partent toujours par W.brevo (api/stripe-webhook.js). Le « _ » : pas une adresse publique.
// Une erreur porte son statut (e.statut) ; son message ne contient jamais le courriel (seulement le statut).
const { fetchReessai } = require("./_reessai.js");

async function brevo(methode, chemin, corps) {
  const r = await fetchReessai("https://api.brevo.com/v3/" + chemin, {
    method: methode,
    headers: { "api-key": String(process.env.BREVO_API_KEY || "").trim(), "Content-Type": "application/json", Accept: "application/json" },
    body: corps ? JSON.stringify(corps) : undefined,
  }, { essais: 2, limite: 8000 });
  const texte = await r.text();
  if (!r.ok) {
    const err = new Error("Brevo " + r.status);
    err.statut = r.status;
    throw err;
  }
  return texte ? JSON.parse(texte) : {};
}

const net = (c) => String(c || "").trim().toLowerCase();
const courrielValide = (c) => /^[^\s@<>"|]{1,64}@[^\s@<>"|]{1,190}\.[a-z]{2,24}$/i.test(String(c || "").trim());

module.exports = { brevo, net, courrielValide };
