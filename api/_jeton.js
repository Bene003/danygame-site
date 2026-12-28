// 28/12 : les liens personnels des courriels Dany Game (désabonnement en un clic). Repris de popndance (17/12).
// Le contenu est CHIFFRÉ et signé (AES-256-GCM) : le courriel ne se lit pas dans l'adresse, et un lien inventé ou abîmé
// ne marche pas. La clé est COURRIELS_CLE (Vercel, 32 caractères au moins), à part de CRON_SECRET.
// AUCUNE date d'expiration : un lien de désabonnement marche toujours (Lucas, 28/12 : au moins 60 jours).
// NE JAMAIS CHANGER LA CLÉ : cela casserait les liens de désabonnement déjà envoyés.
const crypto = require("crypto");

const secret = () => String(process.env.COURRIELS_CLE || "").trim();
const pret = () => secret().length >= 32;
// une clé à part de celle de popndance, même si la variable avait la même valeur : un lien d'un site ne sert pas à l'autre
const cle = () => crypto.createHash("sha256").update("courriels-danygame:" + secret(), "utf8").digest();
const hasard = () => crypto.randomBytes(8).toString("hex");

function creer(type, valeur) {
  if (!pret()) throw new Error("clé absente");
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", cle(), iv);
  c.setAAD(Buffer.from(type, "utf8"));
  const corps = Buffer.concat([c.update(String(valeur), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corps]).toString("base64url");
}

// Rend la valeur, ou null (lien abîmé, inventé, ou fait pour autre chose).
function lire(type, jeton) {
  try {
    if (!pret() || typeof jeton !== "string" || !/^[\w-]{40,600}$/.test(jeton)) return null;
    const b = Buffer.from(jeton, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", cle(), b.subarray(0, 12), { authTagLength: 16 });
    d.setAAD(Buffer.from(type, "utf8"));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch (e) { return null; }
}

module.exports = { pret, creer, lire, hasard };
