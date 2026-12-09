/* 09/12 : un faux navigateur minimal (avant panier-commun.js) pour rejouer, dans jsc ou node, la COURSE qui a coûté
   une peluche à une cliente : la réponse d'un envoi lent ne doit jamais effacer un ajout fait pendant l'envoi. */
var G = typeof globalThis !== "undefined" ? globalThis : this;
var ESSAI = { maintenant: 0, minuteries: [], envois: [], stock: {} };
G.setTimeout = function (f, ms) { ESSAI.minuteries.push({ f: f, t: ESSAI.maintenant + (ms || 0) }); return ESSAI.minuteries.length; };
G.clearTimeout = function (id) { if (id && ESSAI.minuteries[id - 1]) ESSAI.minuteries[id - 1].f = null; };
ESSAI.avancer = function (ms) {
  ESSAI.maintenant += ms;
  for (var i = 0; i < ESSAI.minuteries.length; i++) {
    var m = ESSAI.minuteries[i];
    if (m.f && m.t <= ESSAI.maintenant) { var f = m.f; m.f = null; f(); }
  }
};
var memoire = {};
G.localStorage = { getItem: function (k) { return k in memoire ? memoire[k] : null; },
                   setItem: function (k, v) { memoire[k] = String(v); }, clear: function () { memoire = {}; } };
G.location = { href: "https://www.popndance.com/compagnon-toby.html", hostname: "www.popndance.com" };
G.history = { state: null, replaceState: function () {} };
G.addEventListener = function () {};
G.document = { head: { appendChild: function () {} }, createElement: function () { return {}; }, addEventListener: function () {} };
G.crypto = { getRandomValues: function (b) { for (var i = 0; i < b.length; i++) b[i] = (i * 37 + 11) % 256; return b; } };
G.btoa = function () { return "AbCdEfGhIjKlMnOpQrStUv12"; };
G.URL = function (href) {
  var m = /^(\w+:)\/\/([^\/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/.exec(href);
  var u = this, params = {};
  u.host = u.hostname = m[2]; u.pathname = m[3] || "/"; u.hash = m[5] || "";
  (m[4] || "").replace(/^\?/, "").split("&").forEach(function (x) { if (x) { var p = x.split("="); params[p[0]] = p[1] || ""; } });
  u.searchParams = { get: function (k) { return k in params ? params[k] : null; }, delete: function (k) { delete params[k]; } };
  Object.defineProperty(u, "search", { get: function () { var k = Object.keys(params); return k.length ? "?" + k.map(function (x) { return x + "=" + params[x]; }).join("&") : ""; } });
  Object.defineProperty(u, "href", { get: function () { return m[1] + "//" + u.host + u.pathname + u.search + u.hash; } });
};
// le faux serveur : les MÊMES règles que panier_ecrire (la plus récente gagne), mais il répond quand le test le décide
G.fetch = function (url, opts) {
  var corps = JSON.parse(opts.body), envoi = { corps: corps };
  ESSAI.envois.push(envoi);
  return new Promise(function (ok) {
    envoi.repondre = function () {
      Object.keys(corps.articles).forEach(function (k) {
        var v = corps.articles[k], s = ESSAI.stock[k];
        if (!s || v.t >= s.t) ESSAI.stock[k] = { n: Math.min(10, v.n), t: v.t };
      });
      var copie = JSON.parse(JSON.stringify(ESSAI.stock));
      ok({ ok: true, json: function () { return Promise.resolve({ articles: copie }); } });
    };
  });
};
localStorage.setItem("ppd_jeton_panier", "AbCdEfGhIjKlMnOpQrStUv12");
