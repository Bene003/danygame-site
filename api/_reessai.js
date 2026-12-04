// Appels aux services (Stripe, Brevo, Chit Chats) qui tiennent les pics de commandes : si le service répond
// « trop de demandes » (429), « occupé » (409 lock_timeout chez Stripe) ou a une panne passagère (5xx, réseau),
// on attend un peu (de plus en plus, avec un hasard pour ne pas repartir tous en même temps) et on réessaie.
// Le délai « Retry-After » du service est respecté. On n'attend jamais au-delà de `limite` (ms depuis maintenant).
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

function passager(statut) {
  return statut === 429 || statut === 409 || statut >= 500;
}

async function fetchReessai(url, options, { essais = 5, base = 400, max = 8000, limite = 20000, reessayer = passager } = {}) {
  const fin = Date.now() + limite;
  for (let i = 0; ; i++) {
    let r = null, erreur = null;
    try { r = await fetch(url, options); } catch (e) { erreur = e; }
    if (r && !reessayer(r.status)) return r;
    if (!r && reessayer === seul429) throw erreur;   // réponse inconnue : on ne renvoie pas (pas de doublon)
    let pause = Math.min(max, base * 2 ** i) * (0.5 + Math.random());
    const ra = r && Number(r.headers.get("retry-after"));
    if (ra > 0) pause = Math.max(pause, ra * 1000);
    if (i + 1 >= essais || Date.now() + pause > fin) {
      if (r) return r;                    // le dernier statut est remonté à l'appelant, qui décide
      throw erreur;
    }
    await attendre(pause);
  }
}

// Pour une création (POST) qui ne doit jamais être faite deux fois : on ne réessaie que si le service a refusé
// la demande (429), donc qu'il n'a rien créé.
const seul429 = (statut) => statut === 429;

module.exports = { fetchReessai, passager, seul429, attendre };
