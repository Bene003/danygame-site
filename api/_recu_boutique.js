// Les adresses « boutique » et deux aides des tickets (21/12 : le reçu boutique est devenu le ticket, api/_ticket.js).

// 21/12 (décision de l'utilisateur) : TOUT ce qui part « à la boutique » (tickets, étiquettes, formulaire de contact,
// copies des reçus manuels) va à info@novabellax7.com SEULEMENT. La variable COURRIEL_BOUTIQUE n'est plus lue.
// BOUTIQUES() reste une liste pour les appelants (une seule adresse) ; BOUTIQUE() = cette adresse.
const { INTERNE } = require("./_ticket.js");
const BOUTIQUES = () => [INTERNE];
const BOUTIQUE = () => INTERNE;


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

module.exports = { BOUTIQUE, BOUTIQUES, quandTexte, aExpedier };
