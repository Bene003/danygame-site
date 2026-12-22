"""Outils communs des tests : pas de Node sur le Mac, le JavaScript des fonctions api/ tourne dans JavaScriptCore (jsc)
avec un petit `require` maison (modules relatifs de api/ + faux « crypto »), `process.env` et un faux `fetch` qui note
chaque appel."""
import json
import pathlib
import subprocess

RACINE = pathlib.Path(__file__).resolve().parent.parent
JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"


def lire(chemin):
    return (RACINE / chemin).read_text(encoding="utf-8")


PRELUDE = r"""
var __mods = %(mods)s, __cache = {}, APPELS = [];
var process = { env: %(env)s };
var console = { log: function(){}, error: function(){} };
function URLSearchParams(init) {           // jsc n'en a pas : le minimum (objet ou liste de paires → a=b&c=d)
  var paires = Array.isArray(init) ? init : Object.keys(init || {}).map(function (k) { return [k, init[k]]; });
  this.toString = function () { return paires.map(function (p) { return encodeURIComponent(p[0]) + "=" + encodeURIComponent(p[1]); }).join("&"); };
}
var fetch = function (url, o) { APPELS.push(String(url)); return Promise.resolve({ ok: true, status: 200,
  headers: { get: function () { return null; } }, json: function () { return Promise.resolve({}); }, text: function () { return Promise.resolve(""); } }); };
function require(n) {
  if (n === "crypto") return { randomUUID: function () { return "id"; },
    // 22/12 : un faux SHA-256 (empreinte courte, jamais le texte en clair), pour api/_pub.js
    createHash: function () { var s = ""; return { update: function (v) { s += v; return this; },
      digest: function () { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return "h" + h.toString(16); } }; } };
  var k = n.replace(/^\.\//, "");
  if (__cache[k]) return __cache[k].exports;
  if (!(k in __mods)) throw new Error("module inconnu " + n);
  var m = { exports: {} }; __cache[k] = m;
  (new Function("module", "exports", "require", "process", "console", "fetch", __mods[k]))(m, m.exports, require, process, console, fetch);
  return m.exports;
}
function attendre(p) { var r = { fait: false }; p.then(function (v) { r.fait = true; r.v = v; }, function (e) { r.fait = true; r.e = String(e); }); drainMicrotasks(); return r; }
function faux_res() { var r = { statut: 200, entetes: {}, corps: null };
  r.status = function (s) { r.statut = s; return r; }; r.setHeader = function (k, v) { r.entetes[k] = v; };
  r.json = function (c) { r.corps = c; return r; }; return r; }
"""


def js(code, env=None, remplacer=None, fetch=None):
    """Exécute `code` (qui finit par une expression à imprimer avec print(JSON.stringify(...))) et rend la sortie JSON.
    remplacer : {"_config.js": "<source>"} pour essayer une autre configuration ; fetch : un faux fetch (code JS)."""
    mods = {p.name: p.read_text(encoding="utf-8") for p in (RACINE / "api").glob("*.js")}
    mods.update(remplacer or {})
    src = PRELUDE % {"mods": json.dumps(mods), "env": json.dumps(env or {})} + (("fetch = " + fetch + ";\n") if fetch else "") + code
    r = subprocess.run([JSC, "-e", src], capture_output=True, text=True, timeout=60)
    if r.returncode != 0 or not r.stdout.strip():
        raise AssertionError(r.stdout + r.stderr)
    return json.loads(r.stdout.strip().splitlines()[-1])
