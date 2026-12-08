// ajouterAuRegistre(commande) : à appeler par le webhook Stripe payé (danygame ET popndance), CÔTÉ SERVEUR seulement.
// Sara, 08/12/2026. Le MÊME fichier dans les 2 dépôts (danygame-site/api et novabella-site/api).
//
// Envoie SEULEMENT { action: "ajouter", session_id } à /api/registre de danygame, avec REGISTRE_CLE : la route relit tout
// chez Stripe, elle ne fait jamais confiance à ce qu'on lui envoie. NE LÈVE JAMAIS d'erreur et ne bloque JAMAIS une vente :
// au plus 3 s, puis on abandonne. Renvoie { ok: true, numero, action } ou { ok: false, raison } (sans donnée personnelle).
// Un échec est rattrapé par le cron quotidien du registre (les 3 derniers jours sont resynchronisés, sans doublon).
//
// Variables Vercel : REGISTRE_CLE (la même dans les 2 projets) ; REGISTRE_URL facultative
// (par défaut https://www.danygamecollection.com/api/registre).
const URL_DEFAUT = "https://www.danygamecollection.com/api/registre";
const DELAI_MS = 3000;

async function ajouterAuRegistre(commande) {
  try {
    const session = String((commande && (commande.session_id || commande.session || commande.id)) || "");
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(session)) return { ok: false, raison: "session_id manquant" };
    const cle = String(process.env.REGISTRE_CLE || "").trim();
    if (!cle) return { ok: false, raison: "REGISTRE_CLE absente" };
    const url = String(process.env.REGISTRE_URL || URL_DEFAUT).trim();
    const arret = typeof AbortController === "function" ? new AbortController() : null;
    const minuterie = arret ? setTimeout(() => arret.abort(), DELAI_MS) : null;
    try {
      const r = await fetch(url, { method: "POST", signal: arret ? arret.signal : undefined,
        headers: { Authorization: "Bearer " + cle, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ajouter", session_id: session }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false, raison: "registre " + r.status };
      if (d.ignore) return { ok: false, raison: String(d.ignore).slice(0, 80) };
      return { ok: true, numero: d.numero || "", action: d.action || "" };
    } finally {
      if (minuterie) clearTimeout(minuterie);
    }
  } catch (e) {
    return { ok: false, raison: (e && e.name === "AbortError") ? "délai dépassé" : "registre injoignable" };
  }
}

module.exports = { ajouterAuRegistre, URL_DEFAUT, DELAI_MS };
