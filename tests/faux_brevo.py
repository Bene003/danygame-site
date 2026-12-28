"""28/12 : un faux Brevo (API HTTP) pour les tests de « Garder mon panier » et des listes « prochains jeux ».
Aucun appel réseau : le faux `fetch` de tests/aide.py répond comme Brevo (contacts, listes, champs, journal, envoi).
Toutes les adresses sont fausses (@x.ca)."""
import json

from aide import js, lire

# Le faux _jeton.js : jsc n'a ni Buffer ni chiffrement ; le vrai est vérifié à part (test_nouveautes_dg.py).
JETON_FAUX = """
const pret = () => String(process.env.COURRIELS_CLE || "").trim().length >= 32;
let n = 0;
module.exports = { pret, creer: (type, v) => { if (!pret()) throw new Error("clé absente"); return "J" + type + "_" + encodeURIComponent(v).replace(/%/g, "_"); },
  lire: (type, j) => { const m = new RegExp("^J" + type + "_(.+)$").exec(String(j || "")); return m && pret() ? decodeURIComponent(m[1].replace(/_/g, "%")) : null; },
  hasard: () => "T" + (++n) };
"""
REESSAI = lire("api/_reessai.js").replace("const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));", "const attendre = () => Promise.resolve();")

FAUX = r"""function (url, o) {
  o = o || {}; url = String(url); var m = o.method || "GET", b = o.body ? JSON.parse(o.body) : null, d = {}, st = 200;
  var c = url.replace("https://api.brevo.com/v3/", "");
  APPELS.push(m + " " + c);
  function rep() { return Promise.resolve({ ok: st < 300, status: st, headers: { get: function () { return null; } },
    json: function () { return Promise.resolve(d); }, text: function () { return Promise.resolve(st === 204 ? "" : JSON.stringify(d)); } }); }
  if (OPT.panne && /api\.brevo/.test(url)) { st = 500; return rep(); }
  if (!/api\.brevo/.test(url)) { st = 404; return rep(); }
  if (m === "GET" && /^contacts\/lists\?/.test(c)) d = { lists: LISTES };
  else if (m === "GET" && /^contacts\/folders/.test(c)) d = { folders: [{ id: 1 }] };
  else if (m === "POST" && c === "contacts/lists") { var id = 7 + LISTES.length; LISTES.push({ id: id, name: b.name }); CREES.push("liste:" + b.name); d = { id: id }; st = 201; }
  else if (m === "GET" && c === "contacts/attributes") d = { attributes: ATTR.map(function (n) { return { name: n, category: "normal" }; }) };
  else if (m === "POST" && /^contacts\/attributes\/normal\//.test(c)) { ATTR.push(c.split("/").pop()); CREES.push(c.split("/").pop()); st = 201; }
  else if (m === "GET" && /^contacts\/lists\/\d+\/contacts/.test(c)) {
    var li = Number(/lists\/(\d+)/.exec(c)[1]), L = OPT.page || 500, off = Number((/offset=(\d+)/.exec(c) || [0, 0])[1]);
    d = { contacts: Object.keys(C).filter(function (e) { return (C[e].listIds || []).indexOf(li) >= 0; }).slice(off, off + L)
      .map(function (e) { return { email: e, attributes: C[e].attributes || {}, emailBlacklisted: !!C[e].emailBlacklisted }; }) };
  }
  else if (m === "POST" && c === "contacts") {
    var e = String(b.email).toLowerCase(), x = C[e] || (C[e] = { attributes: {}, listIds: [] });
    Object.assign(x.attributes, b.attributes || {});
    (b.listIds || []).forEach(function (i) { if (x.listIds.indexOf(i) < 0) x.listIds.push(i); });
    if (b.emailBlacklisted) x.emailBlacklisted = true; st = 201;
  }
  else if (m === "PUT" && /^contacts\//.test(c)) {
    var a = decodeURIComponent(c.slice(9)), y = C[a];
    if (!y) st = 404; else {
      Object.assign(y.attributes, b.attributes || {});
      (b.unlinkListIds || []).forEach(function (i) { y.listIds = y.listIds.filter(function (j) { return j !== i; }); });
      if (b.emailBlacklisted) y.emailBlacklisted = true;
      if (OPT.course && b.attributes && b.attributes.DG_PANIER_RAPPELS) y.attributes.DG_PANIER_RAPPELS = b.attributes.DG_PANIER_RAPPELS.replace(/\|T\d+\|/, "|AUTRE|");
      st = 204;
    }
  }
  else if (m === "GET" && /^contacts\//.test(c)) {
    var z = C[decodeURIComponent(c.slice(9))];
    if (z && OPT.bouge && !OPT.bouge_fait) { OPT.bouge_fait = 1; z.attributes.DG_PANIER_RAPPELS = OPT.bouge; }
    if (z) d = { email: c.slice(9), attributes: z.attributes, emailBlacklisted: !!z.emailBlacklisted, listIds: z.listIds }; else st = 404;
  }
  else if (m === "POST" && c === "smtp/email") { if (OPT.refus) st = OPT.refus; else { ENVOIS.push(b); d = { messageId: "m" }; st = 201; } }
  else if (m === "GET" && /^smtp\/statistics\/events/.test(c)) d = { events: (OPT.aujourdhui || []).map(function (x) { return { email: x }; }) };
  else st = 404;
  return rep();
}"""

PRELUDE = """var OPT = %(opt)s, C = OPT.contacts || {}, LISTES = OPT.listes || [], ATTR = OPT.attributs || [], ENVOIS = [], CREES = [];
var ACHATS = OPT.achats || {};
function achatDepuis(c, d) { if (OPT.stripe_panne) return Promise.reject(new Error("Stripe")); return Promise.resolve(!!ACHATS[c] && ACHATS[c] >= d); }
"""


def executer(code, env, opt, remplacer=None):
    """Exécute `code` avec le faux Brevo. Rend la sortie JSON (le code imprime lui-même)."""
    r = {"_jeton.js": JETON_FAUX, "_reessai.js": REESSAI}
    r.update(remplacer or {})
    return js(PRELUDE % {"opt": json.dumps(opt)} + code, env, remplacer=r, fetch=FAUX)
