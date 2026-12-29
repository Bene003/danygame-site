"""Génère toutes les pages HTML du site (et api/_catalogue.js) à partir de outils/contenu.py.
Usage (depuis la racine du dépôt) : python3 outils/construire.py
Les fichiers générés sont commités : Vercel sert le site tel quel, sans étape de construction."""
import html
import re
import pathlib
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import contenu as C  # noqa: E402

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def _version():
    """L'empreinte des fichiers de assets/ (sauf catalogue.js, généré plus bas) : elle change dès qu'un CSS ou JS change,
    donc le navigateur recharge le nouveau fichier malgré le cache d'un an (vercel.json)."""
    import hashlib
    h = hashlib.sha256()
    for f in sorted((pathlib.Path(RACINE) / "assets").glob("*")):
        if f.name not in ("catalogue.js", "lots-jeux.js"):
            h.update(f.name.encode() + f.read_bytes())
    # 22/12 : assets/lots-jeux.js est la copie de api/_lots_jeux.js (écrite plus bas) : c'est la source qui compte
    h.update((pathlib.Path(RACINE) / "api" / "_lots_jeux.js").read_bytes())
    # 08/12 : catalogue.js vient de contenu.py (prix, stock, rupture) : un changement de stock doit aussi changer la
    # version, sinon les navigateurs gardent l'ancien catalogue un an.
    h.update((pathlib.Path(RACINE) / "outils" / "contenu.py").read_bytes())
    return h.hexdigest()[:10]


VERSION = _version()
# 22/12 : les prix des lots de jeux viennent du MÊME fichier que le serveur (api/_lots_jeux.js)
LOTS_PRIX = {int(k): int(v) for k, v in re.findall(r"(\d): (\d+)", re.search(r"var PRIX = \{([^}]*)\}", (pathlib.Path(RACINE) / "api" / "_lots_jeux.js").read_text(encoding="utf-8")).group(1))}
assert all(p["prix"] == LOTS_PRIX[1] for p in C.PRODUITS), "le prix d'un jeu (contenu.py) doit être celui de api/_lots_jeux.js"
E = html.escape
PAR_SLUG = {p["slug"]: p for p in C.PRODUITS}
MAIL = f'<a href="mailto:{C.COURRIEL}">{C.COURRIEL}</a>'


def argent(c):
    return f"{c // 100},{c % 100:02d} $"


def ecrire(chemin, texte):
    f = os.path.join(RACINE, chemin)
    os.makedirs(os.path.dirname(f) or ".", exist_ok=True)
    with open(f, "w", encoding="utf-8") as h:
        h.write(texte)


def dims(nom, w):
    """Largeur et hauteur d'un webp, lues dans son en-tête (sans Pillow : la génération doit donner le même résultat partout)."""
    with open(os.path.join(RACINE, "img", f"{nom}-{w}.webp"), "rb") as f:
        b = f.read(40)
    if b[12:16] == b"VP8X":
        return 1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little")
    if b[12:16] == b"VP8L":
        n = int.from_bytes(b[21:25], "little")
        return 1 + (n & 0x3FFF), 1 + ((n >> 14) & 0x3FFF)
    if b[12:16] == b"VP8 ":
        return int.from_bytes(b[26:28], "little") & 0x3FFF, int.from_bytes(b[28:30], "little") & 0x3FFF
    return None


def img(nom, alt="", tailles="(max-width: 700px) 92vw, 480px", cls="", charge="lazy"):
    """<img> webp avec srcset (480/960/1600 générés par outils/images.py, seulement ceux qui existent)."""
    ws = [w for w in (480, 960, 1600) if os.path.exists(os.path.join(RACINE, "img", f"{nom}-{w}.webp"))]
    if not ws:
        raise SystemExit(f"image manquante : img/{nom}-480.webp")
    src = ", ".join(f"/img/{nom}-{w}.webp {w}w" for w in ws)
    base = f"/img/{nom}-{ws[min(1, len(ws) - 1)]}.webp"
    d = dims(nom, ws[0])
    dim = f' width="{d[0]}" height="{d[1]}"' if d else ""
    c = f' class="{cls}"' if cls else ""
    prio = ' fetchpriority="high"' if charge == "eager" else ""
    return f'<img src="{base}" srcset="{src}" sizes="{tailles}" alt="{E(alt)}"{dim}{c} loading="{charge}" decoding="async"{prio}>'


MENU = [("/", "Accueil"), ("/shop/", "Boutique"), (None, "Comment jouer à"), ("/contact/", "Contact"), ("/ou-trouver-nos-jeux/", "Où trouver nos jeux")]
SOUS_MENU = [(f"/{k}/", v["jeu"]) for k, v in C.VIDEOS.items()]

SAC = ('<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
       'stroke-linejoin="round"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>')


def annonce():
    """22/12 (l'utilisateur, QG 1801 et 1806) : la barre d'annonce, tout en haut de chaque page, pages des pubs comprises."""
    return f'<p class="annonce">{E(C.ANNONCE)}</p>'


def entete(actif):
    liens = []
    for href, nom in MENU:
        if href is None:
            sous = "".join(f'<li><a href="{h}"{" aria-current=page" if h == actif else ""}>{E(n)}</a></li>' for h, n in SOUS_MENU)
            on = " on" if actif in [h for h, _ in SOUS_MENU] else ""
            liens.append(f'<li class="deroule{on}"><button type="button" aria-expanded="false">{E(nom)} <span aria-hidden="true">▾</span></button><ul>{sous}</ul></li>')
        else:
            cur = ' aria-current="page"' if href == actif else ""
            liens.append(f'<li><a href="{href}"{cur}>{E(nom)}</a></li>')
    return f"""<a class="saut" href="#contenu">Aller au contenu</a>
{annonce()}<header class="tete"><div class="w">
  <a class="logo" href="/" aria-label="Dany Game Collection, accueil"><img src="/img/logo-164.webp" alt="Dany Game Collection" width="164" height="163"></a>
  <nav class="menu" aria-label="Menu principal"><ul>{''.join(liens)}</ul></nav>
  <a class="sac" href="/panier/" aria-label="Panier">{SAC}<em data-panier-nb></em></a>
  <button class="burger" type="button" aria-label="Ouvrir le menu" aria-expanded="false"><span></span><span></span><span></span></button>
</div></header>
<div class="fil-or" data-noel aria-hidden="true"><span>✦</span><span>✦</span><span>✦</span></div>"""


# 22/12 (l'utilisateur, QG 1775) : éléments de confiance repris de popndance. Logos dessinés en CSS : seulement les moyens
# vraiment acceptés (Google Pay compris : activé dans Stripe, vérifié QG 1784). Une seule formule pour l'annulation.
PAIE = ('<p class="paie" aria-label="Moyens de paiement acceptés"><span class="ap">Apple Pay</span><span class="gp" title="Google Pay"><b>G</b> Pay</span><span class="visa">VISA</span>'
        '<span class="mc" title="Mastercard"><i></i><i></i></span><span class="amex">AMEX</span></p>')
CONF_LIGNE = '<p class="conf-l"><span>🔒 Paiement sécurisé</span> <span>Expédié du Québec</span> <span>3 à 7 jours ouvrables</span> <span>Annulation possible avant l’expédition</span></p>'


# 28/12 (l'utilisateur, par Sam) : la case « nouveaux jeux » (accord exprès, api/_listes.js). CACHÉE (hidden) dans la page :
# assets/courriels.js ne la montre que si NOUVEAUTES est allumé dans Vercel. Jamais cochée d'avance. Le même texte que
# assets/courriels.js (html) : le texte exact est la preuve de l'accord.
NJ_TEXTE = "Oui, prévenez-moi par courriel quand un nouveau jeu Dany Game sort."
NJ_SOUS = "Pas plus d'un courriel par mois. Dany Game Collection. Vous pouvez retirer votre accord à tout moment, en un clic."


def form_nj(lieu, titre=""):
    t = f"<h2>{E(titre)}</h2>" if titre else ""
    return (f'<form class="dg-nj" data-nj="{lieu}" hidden novalidate>{t}<label class="dg-nj-c"><span>Votre courriel</span>'
            '<input type="email" name="courriel" autocomplete="email" inputmode="email" maxlength="120" required></label>'
            '<input class="dg-piege" name="site_web" tabindex="-1" autocomplete="off" aria-hidden="true">'
            f'<label class="dg-case"><input type="checkbox" name="oui"><span>{NJ_TEXTE}</span></label>'
            f'<small>{NJ_SOUS} <a href="/politique-de-confidentialite/">Confidentialité</a></small>'
            '<button type="submit" class="btn">Me prévenir</button><p class="dg-nj-msg" role="status"></p></form>')


def pied():
    soc = "".join(f'<a href="{u}" rel="noopener" target="_blank">{n}</a>' for n, u in C.SOCIAUX)
    menu = "".join(f'<li><a href="{h}">{E(n)}</a></li>' for h, n in [("/", "Accueil"), ("/shop/", "Boutique"), ("/videohowtoplay1/", "Comment jouer"), ("/contact/", "Contact"), ("/ou-trouver-nos-jeux/", "Où trouver nos jeux")])
    pol = "".join(f'<li><a href="{h}">{E(n)}</a></li>' for h, n in [("/faq/", "FAQ"), ("/politique-de-retour/", "Politique de retour"), ("/condition-dutilisation/", "Condition d’utilisation"), ("/politique-de-confidentialite/", "Politique de confidentialité")])
    pol += '<li><a href="/politique-de-confidentialite/" data-temoins>Témoins</a></li>'   # 22/12 : changer son choix (assets/pixel.js)
    return f"""<footer class="pied">
  <div class="w quebec"><p class="rg">Ready Go! Game</p><p class="fier">Fièrement Québécois!</p></div>
  <div class="w pied-conf">{PAIE}<ul>
    <li>🔒 Paiement sécurisé par Stripe</li><li>⚜️ Expédié du Québec</li><li>🚚 Expédition par Postes Canada</li>
    <li><a href="/faq/#annuler">↩️ Annulation possible avant l’expédition</a></li></ul></div>
  <div class="w cols">
    <div><h2>Menu</h2><ul>{menu}</ul></div>
    <div><h2>Informations de contact</h2><p>{MAIL}</p><p class="soc">{soc}</p></div>
    <div><h2>Nos politiques</h2><ul>{pol}</ul></div>
  </div>
  <div class="w pied-nj">{form_nj("pied", "Nouveaux jeux")}</div>
  <p class="copy">© 2026 • Ready Go Game • Tous les droits réservés</p>
</footer>"""


def entete_court():
    """22/12 (pages des pubs) : le logo et le panier seulement, pas de menu qui fait sortir de la page."""
    return f"""<a class="saut" href="#contenu">Aller au contenu</a>
{annonce()}<header class="tete tete-courte"><div class="w">
  <a class="logo" href="/" aria-label="Dany Game Collection, accueil"><img src="/img/logo-164.webp" alt="Dany Game Collection" width="164" height="163"></a>
  <a class="sac" href="/panier/" aria-label="Panier">{SAC}<em data-panier-nb></em></a>
</div></header>"""


def pied_court():
    pol = " · ".join(f'<a href="{h}">{E(n)}</a>' for h, n in [("/politique-de-retour/", "Politique de retour"), ("/politique-de-confidentialite/", "Confidentialité"), ("/faq/", "FAQ"), ("/contact/", "Contact")])
    return f"""<footer class="pied pied-court"><div class="w"><p class="fier">Ready Go! Game · Fièrement Québécois!</p><p class="pol">{pol}</p>
  <div class="pied-nj">{form_nj("pied", "Nouveaux jeux")}</div>
  <p class="copy">© 2026 • Ready Go Game • Tous les droits réservés</p></div></footer>"""


def page(chemin, titre, desc, corps, actif=None, jsonld=None, extra_tete="", scripts=(), index=True, court=False):
    canon = C.SITE + chemin
    ld = f'<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False)}</script>' if jsonld else ""
    robots = "" if index else '<meta name="robots" content="noindex">'
    # 07/12 : le panneau panier (assets/panneau.js) sur TOUTES les pages, comme Pop’nDance
    js = "".join(f'<script src="/assets/{s}?v={VERSION}" defer></script>' for s in ("suivi.js", "site.js", "catalogue.js", "reco.js", "lots-jeux.js", "courriels.js", "panneau.js", "pixel.js") + tuple(scripts))
    t = titre + (" – Dany Game Collection" if titre != "Dany Game Collection" else "")
    return f"""<!doctype html>
<html lang="fr-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
{noel_tete()}
<title>{E(t)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{canon}">
{robots}<meta name="theme-color" content="#141312">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dany Game Collection">
<meta property="og:title" content="{E(titre)}"><meta property="og:description" content="{E(desc)}"><meta property="og:url" content="{canon}">
<meta property="og:image" content="{C.SITE}/img/logo-danygame-1-480.webp"><meta property="og:locale" content="fr_CA">
<link rel="icon" href="/favicon.png" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/sen-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css?v={VERSION}">
{extra_tete}{ld}
</head>
<body>
{entete_court() if court else entete(actif or chemin)}
<main id="contenu">
{corps}
</main>
{pied_court() if court else pied()}
{js}
</body>
</html>
"""


def teinte(p):
    c, t, a = p["couleur"]
    return f'style="--c:{c};--t:{t};--a:{a}"'


def rupture(p):
    """08/12 : le texte de la rupture de stock, avec la date de retour si on la connaît (contenu.py, « retour »)."""
    return "Rupture de stock — " + ("retour " + p["retour"] if p.get("retour") else "bientôt de retour")


def noel_tete():
    """09/12 : le réglage de Noël, décidé AVANT l'affichage (rien ne clignote) : NOEL de contenu.py, ou ?noel=1/0."""
    return ('<script>(function(){var n=%d;try{var q=/[?&]noel=([01])\\b/.exec(location.search);if(q)sessionStorage.setItem("noel",q[1]);'
            'var c=sessionStorage.getItem("noel");if(c==="0"||c==="1")n=+c}catch(e){}if(n)document.documentElement.classList.add("noel")})()</script>'
            % (1 if C.NOEL else 0))


def age_min(p):
    m = re.match(r"\s*(\d+)", p.get("age", ""))
    return int(m.group(1)) if m else 0


def carte(p, accroche=False):
    etat = "" if p["stock"] else f'<span class="rupture">{E(rupture(p))}</span>'
    # 09/12 (Noël) : le ruban doré « Idée cadeau · dès N ans », seulement sur un jeu en stock
    ruban = f'<span class="ruban" data-noel>Idée cadeau · dès {age_min(p)} ans</span>' if p["stock"] else ""
    acc = f'<p class="acc">{E(p["accroche"])}</p>' if accroche else ""
    return f"""<article class="carte" data-jeu="{p['slug']}" {teinte(p)[:-1]};--age:{age_min(p) if p["stock"] else 99}">
  <a href="/produit/{p['slug']}/" class="cim" tabindex="-1" aria-hidden="true">{img(p['img'], '', "(max-width: 700px) 46vw, 280px")}{etat}{ruban}</a>
  <h3><a href="/produit/{p['slug']}/">{E(p['nom'])}</a></h3>{acc}
  <p class="age">Âge : de {E(p['age'])}</p>
  <p class="px">{argent(p['prix'])}</p>{f'<p class="px-lot">ou 2 pour {argent(total_jeux(2))} · livraison gratuite</p>' if p["stock"] else ""}
</article>"""


def carte_peluche(x):
    lien = f"https://www.popndance.com/compagnon-{x['id']}.html"
    return f"""<article class="carte peluche">
  <a href="{lien}" class="cim" tabindex="-1" aria-hidden="true" rel="noopener">{img(x['img'], '', "(max-width: 700px) 46vw, 220px")}</a>
  <h3>{E(x['nom'])}</h3><p class="age">{E(x['titre'])}</p>
  <p class="px">{argent(C.PELUCHE_PRIX)}</p>
  <a class="btn pnd" href="{lien}" rel="noopener">Voir sur Pop’nDance <span aria-hidden="true">↗</span></a>
</article>"""


def section_peluches():
    return f"""<section class="peluches"><div class="w">
  {img('logo-popndance', 'Pop’nDance', "260px", "logo-pnd")}
  <h2>Les peluches Pop’nDance</h2>
  <p class="sous">Des compagnons qui dansent et chantent avec les enfants. Elles se commandent sur popndance.com.</p>
  <div class="grille cinq">{''.join(carte_peluche(x) for x in C.PELUCHES)}</div>
</div></section>"""


# Icônes fines (trait doré, 24 px), dessinées pour la banderole.
ICONES = {
    "camion": '<path d="M2 6h11v9H2zM13 9h4l3 3v3h-7z"/><circle cx="6" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    "eclair": '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    "etoile": '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    "cadenas": '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    "cadeau": '<rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M3 13h18M12 9v12M12 9c-1.5-3-6-3-6-.5S10 9 12 9c2 0 6 .5 6-1.5S13.5 6 12 9z"/>',
    "de": '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
}


def banderole():
    def item(i, t):
        svg = (f'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" '
               f'stroke-linecap="round" stroke-linejoin="round">{ICONES[i]}</svg>')
        return f"<li>{svg}{E(t)}</li>"
    items = "".join(item(i, t) for i, t in C.BANDEROLE)
    # la liste est doublée pour un défilement continu sans à-coup (lent, partout ; immobile si moins d'animations)
    return f'<div class="banderole" data-banderole><ul>{items}</ul><ul aria-hidden="true">{items}</ul></div>'


STICKER = '<img class="sticker" src="/img/sticker-fierement-quebecois.svg" alt="Fièrement québécois" width="260" height="100">'


def bloc(elements):
    out = []
    for t, v in elements:
        if t == "p":
            out.append(f"<p>{v}</p>")
        elif t == "h4":
            out.append(f"<h3>{E(v)}</h3>")
        elif t == "ul":
            out.append("<ul>" + "".join(f"<li>{x}</li>" for x in v) + "</ul>")
        elif t == "img":
            out.append(f'<figure>{img(v, "", "(max-width: 700px) 92vw, 560px")}</figure>')
    return "\n".join(out)


def yt(libelle, vid):
    return (f'<figure class="video"><button class="yt" type="button" data-yt="{E(vid)}" aria-label="Lire la vidéo : {E(libelle)}">'
            f'<img src="https://i.ytimg.com/vi/{E(vid)}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360"><span class="lire" aria-hidden="true"></span></button>'
            f'<figcaption>{E(libelle)}</figcaption></figure>')


def accueil():
    a = C.ACCUEIL
    jeux = "".join(carte(p, True) for p in C.PRODUITS)
    qui = "".join(f"<p>{E(x)}</p>" for x in a["qui"])
    corps = f"""<section class="heros">
  <video class="heros-v" muted loop playsinline preload="none" poster="/media/hero-poster.webp" data-src720="/media/hero-720.mp4" data-src1280="/media/hero-1280.mp4" aria-hidden="true"></video>
  <div class="heros-t w"><h1>{E(a['titre'])}</h1><p>{E(a['texte'])}</p><a class="btn" href="#t-jeux">Voir les jeux</a></div>
</section>
<section class="clair jeux-fond"><div class="w jeux" aria-labelledby="t-jeux"><h2 id="t-jeux"><span class="nl-non">Nos jeux</span><span class="nl-oui">Offrez un jeu d’ici</span></h2>
  <div class="grille-sticker">{STICKER}<div class="grille">{jeux}</div></div></div></section>
<section class="lcn" aria-labelledby="t-lcn"><div class="w lcn-w">
  <div class="lcn-t"><p class="lcn-sur">Reportage télé</p><h2 id="t-lcn">Vu à LCN</h2>
    <p>« Le Québec en cadeau » : nos jeux, disponibles dans des commerces de proximité.</p></div>
  <figure class="lcn-v" data-lcn><video muted loop playsinline preload="none" poster="/media/lcn-poster.webp" data-src="/media/lcn-720.mp4"
    width="1280" height="720" aria-label="Extrait du reportage de LCN « Le Québec en cadeau »"></video>
    <button type="button" class="lcn-son" data-lcn-son aria-pressed="false"><span aria-hidden="true">🔇</span> Activer le son</button>
    <figcaption>Extrait · LCN</figcaption></figure>
</div></section>
{banderole()}
<section class="qui"><div class="w deux">
  <div><h2>Qui sommes-nous?</h2>{qui}</div>
  <div class="banniere">{img('banniere-jeux-logo-qc', 'Les quatre jeux de Dany Game Collection', "(max-width: 700px) 92vw, 520px")}</div>
</div></section>
<section class="achat-fond"><div class="w achat"><h2>Vous voulez acheter un jeu</h2><a class="btn sombre" href="/shop/">Boutique</a></div></section>
<section class="w aussi"><a href="https://www.popndance.com/" rel="noopener">
  {img('hero-mb4-poster-1', 'Les peluches Pop’nDance', "(max-width: 700px) 92vw, 420px")}
  <span><small>Découvre aussi</small><b>Pop’nDance</b>Des peluches qui dansent et chantent avec les enfants. →</span></a></section>"""
    ld = {"@context": "https://schema.org", "@type": "Organization", "name": "Dany Game Collection", "url": C.SITE,
          "logo": C.SITE + "/img/logo-240.png", "sameAs": [u for _, u in C.SOCIAUX],
          "parentOrganization": {"@type": "Organization", "name": "Ready Go Game"}}
    ecrire("index.html", page("/", "Dany Game Collection", a["texte"], corps, jsonld=ld,
                              extra_tete='<link rel="preload" as="image" href="/media/hero-poster.webp">\n'))


def boutique():
    jeux = "".join(carte(p) for p in C.PRODUITS)
    corps = f"""<section class="clair jeux-fond"><div class="w titre-page"><h1>Boutique</h1><p>Voici les meilleurs jeux de société pour la famille</p></div>
<div class="w"><div class="grille-sticker">{STICKER}<div class="grille">{jeux}</div></div></div></section>
{section_peluches()}"""
    ecrire("shop/index.html", page("/shop/", "Boutique", "Voici les meilleurs jeux de société pour la famille : Dragons Deal, RUNNER 100, Poulet BBQ et Miss Cucaracha.", corps))


LANGUES = (("fr", "FR", "Français"), ("en", "EN", "English"), ("es", "ES", "Español"))


def bloc_comment_jouer(p):
    """La vidéo « comment jouer » du jeu, avec un sélecteur FR | EN | ES (FR par défaut), chargée au clic. Rien si absente."""
    v = p.get("comment_jouer")
    if not v:
        return ""
    onglets = "".join(f'<button type="button" role="tab" data-lang="{k}" data-yt-id="{E(v[k])}" aria-selected="{"true" if k == "fr" else "false"}"'
                      f' title="{n}">{c}</button>' for k, c, n in LANGUES if v.get(k))
    titre = f"Comment jouer à {p['nom']}"
    return (f'<section class="video-jeu cj" data-cj><div class="cj-tete"><h2>{E(titre)}</h2>'
            f'<div class="cj-langues" role="tablist" aria-label="Langue de la vidéo">{onglets}</div></div>'
            f'{yt(titre + " (français)", v["fr"])}</section>')


def bloc_video(p):
    """L'emplacement vidéo de la fiche : rien si p["video"] est vide ; sinon lecture au clic, avec image d'aperçu."""
    v = p.get("video")
    if not v:
        return ""
    titre = f"Découvrez {p['nom']} en vidéo"
    if v.get("youtube"):
        return f'<section class="video-jeu"><h2>{E(titre)}</h2>{yt(titre, v["youtube"])}</section>'
    base = v["fichier"]
    sources = {q: f"/media/{base}-{q}.mp4" for q in ("720", "1080", "1280") if os.path.exists(os.path.join(RACINE, "media", f"{base}-{q}.mp4"))}
    poster = f"/media/{base}-poster.webp"
    if "720" not in sources or not os.path.exists(os.path.join(RACINE, poster.lstrip("/"))):
        raise SystemExit(f"vidéo incomplète pour {p['slug']} : il faut media/{base}-720.mp4 et media/{base}-poster.webp (outils/video_jeu.py)")
    grand = sources.get("1080") or sources.get("1280") or sources["720"]
    return (f'<section class="video-jeu"><h2>{E(titre)}</h2><figure class="vj-boite">'
            f'<button class="vj" type="button" data-v720="{sources["720"]}" data-vgrand="{grand}" aria-label="Lire la vidéo : {E(p["nom"])}">'
            f'<img src="{poster}" alt="" loading="lazy" width="1280" height="720"><span class="lire" aria-hidden="true"></span></button></figure></section>')


def pel5_fiche():
    """22/12 (l'utilisateur, QG 1710 ; style d'Edith 1711) : sous « Ajouter au panier », les 5 peluches BIEN VISIBLES (photo,
    nom, prix, « + » qui ajoute en un toucher), même HTML que la rangée du panier (assets/reco.js, DGReco.pel5). Rien
    d'ajouté d'avance ; assets/site.js met « ✓ » sur celles qui sont déjà au panier."""
    li = "".join(f'<li class="pel5-c"><span class="ph"><img src="/img/peluche-{x["id"]}-rond-216.webp" alt="" width="216" height="216" loading="lazy"></span><b>{E(x["nom"])}</b>'
                 f'<span class="px">{argent(C.PELUCHE_PRIX)}</span><button type="button" class="pel5-plus" data-reco-ajout="peluche-{x["id"]}" aria-label="Ajouter {E(x["nom"])}">+</button></li>'
                 for x in C.PELUCHES)
    return ('<section class="pel5" aria-label="Peluches Pop’nDance"><h2>Avec une peluche Pop’nDance ?</h2>'
            '<p class="pel5-s">Elle prend vie dans l’appli. Tout part dans le même colis.</p><ul class="pel5-l">' + li + "</ul></section>")


def peluches_fiche():
    """06/12 puis 07/12 (l'utilisateur) : sous « Ajouter au panier », après l'ajout du jeu, une rangée qui MÉLANGE peluches
    Pop’nDance et autres jeux (peluche, jeu, peluche…), sans ce qui est déjà dans le panier. Elle est construite dans le
    navigateur (assets/reco.js + assets/site.js), parce qu'elle dépend du panier. Sur les peluches, la photo 1 (seule) et
    la photo 2 (avec un enfant) alternent ; au survol ou au toucher, la photo 2 tout de suite. Prix des peluches donné
    par le serveur (promo réelle)."""
    # caché tant que le jeu n'est pas ajouté au panier ; il apparaît alors en fondu (assets/site.js)
    return """<section class="fp" hidden aria-label="Complétez votre commande"><div class="rang-tete"><h2>Complétez votre commande</h2>
  <span class="rang-nav"><button type="button" data-rang="-1" aria-label="Précédents">‹</button><button type="button" data-rang="1" aria-label="Suivants">›</button></span></div>
  <p class="sous">Une peluche Pop’nDance, qui prend vie dans l’appli, ou un autre jeu : tout part dans le même colis.</p>
  <div class="fp-g rang-h"></div></section>"""


def total_jeux(n):
    """Le prix de n jeux, en cents : le même calcul que DGLotsJeux.total (des lots de 4, puis un lot de 2, le reste à l'unité)."""
    t = 0
    while n >= 4:
        t += LOTS_PRIX[4]; n -= 4
    if n >= 2:
        t += LOTS_PRIX[2]; n -= 2
    return t + n * LOTS_PRIX[1]


LOT_DEPART = 2     # 22/12 (l'utilisateur, QG 1779) : « Lot de 2 » choisi d'avance ; GARDÉ le 29/12 (décision de l'utilisateur, QG 2112) ; rien n'est ajouté sans un toucher


def lots_fiche(p):
    """22/12 (l'utilisateur, QG 1692 ; HTML d'Edith, QG 1693) : « 1 jeu / Lot de 2 / Lot de 4 » à la place de la quantité,
    puis, pour un lot, le choix des autres jeux (vignettes carrées). Sans choix, le jeu de la fiche remplit le lot.
    22/12 (l'utilisateur, QG 1779 et 1793) : 1 jeu · Lot de 2 · Lot de 4 (pas de Lot de 3), le Lot de 2 choisi d'avance, et
    sous chaque lot le PRIX PAR JEU (arrondi au cent, demi vers le haut) au lieu de « au lieu de ». Aucun prix changé."""
    def bouton(n, nom):
        prix = total_jeux(n)
        par = f"{argent((2 * prix + n) // (2 * n))} / jeu" if n > 1 else ""
        lv = '<i class="lot-lv">Livraison gratuite</i>' if n > 1 and prix >= C.LIVRAISON["gratuit_des"] else ""
        return (f'<button type="button" data-lot="{n}" aria-pressed="{"true" if n == LOT_DEPART else "false"}">{lv}<b>{nom}</b>'
                f'<span class="px">{argent(prix)}</span><small>{par}</small></button>')
    # 22/12 (Superviseur 1704) : un jeu en rupture n'est JAMAIS proposé dans un lot ; rien n'est coché d'avance
    autres = "".join(f'<label><input type="checkbox" value="{x["slug"]}"><i><img src="/img/{x["img"]}-480.webp" alt="" loading="lazy"></i>{E(x["nom"])}</label>'
                     for x in C.PRODUITS if x["slug"] != p["slug"] and x["stock"])
    return (f'<div class="lots" role="group" aria-label="Combien de jeux ?">{bouton(1, "1 jeu")}{bouton(2, "Lot de 2")}{bouton(4, "Lot de 4")}</div>\n'
            f'  <fieldset class="choix3"{" hidden" if LOT_DEPART == 1 else ""}><legend>Mélangez les jeux du lot : cochez les autres (sinon, {E(p["nom"])} en plusieurs exemplaires)</legend>{autres}</fieldset>\n'
            f'  <p class="lots-resume" role="status" hidden></p>')


def produit(p):
    gal = "".join(f'<button type="button" class="vig{" on" if i == 0 else ""}" data-i="{i}" aria-label="Image {i + 1}">{img(n, "", "80px")}</button>' for i, n in enumerate(p["galerie"]))
    grandes = "".join(f'<div class="g{" on" if i == 0 else ""}">{img(n, p["nom"] + ("" if i == 0 else f" – image {i + 1}"), "(max-width: 900px) 92vw, 540px", charge="eager" if i == 0 else "lazy")}</div>' for i, n in enumerate(p["galerie"]))
    if p["stock"]:
        achat = f"""<form class="achat-f" id="lp-achat" data-produit="{p['slug']}">
  {lots_fiche(p)}
  <button class="btn" type="submit">Ajouter au panier</button>
  <button class="btn sombre acheter-vite" type="button" data-acheter>Acheter maintenant</button>
</form><p class="ajoute" role="status" hidden>Ajouté au panier · <button type="button" class="lien" data-ouvrir-panier>Voir le panier et payer →</button></p>{PAIE}{CONF_LIGNE}"""   # 22/12 (l'utilisateur, QG 1772) : les peluches seulement DANS LE PANIER
    else:
        achat = f"""<p class="rupture-f" role="status"><b>{E(rupture(p))}</b></p>
<div class="achat-f grise"><button class="btn" type="button" disabled aria-disabled="true">Ajouter au panier</button></div>"""
    docs = "".join(f'<a class="doc" href="{u}" target="_blank" rel="noopener">{E(n)} (PDF)</a>' for n, u in p["documents"])
    autres = "".join(carte(x) for x in C.PRODUITS if x["slug"] != p["slug"])
    intro = f'<hr class="filet"><p class="intro">{p["intro"]}</p>' if p["intro"] else ""     # texte du site (gras gardé)
    joueurs = f'<p class="age">{E(p["joueurs"])}</p>' if p.get("joueurs") else ""
    if p.get("duree"):                                     # 22/12 : la durée d'une partie (boîte imprimée)
        joueurs += f'<p class="age">Durée d’une partie : {E(p["duree"])}</p>'
    v = C.VIDEOS[p["videos_page"]]
    videos = f'<p><a class="btn ghost" href="/{p["videos_page"]}/">▶ Comment jouer à {E(v["jeu"])}</a></p>' if v["sections"] else ""
    corps = f"""<div class="blanc fiche-page" {teinte(p)}><div class="fiche-fond"><div class="w fiche">
  <div class="galerie" data-galerie>{grandes}<div class="vigs">{gal}</div></div>
  <div class="infos">
    <h1>{E(p['nom'])}</h1>{intro}
    <p class="livr"><img src="/img/camion-480.webp" alt="" width="152" height="63"> {E(C.TEXTE_LIVRAISON)}</p>
    <p class="px grand" data-px-grand>{argent(total_jeux(LOT_DEPART) if p["stock"] else p['prix'])}</p>
    <p class="age">Âge : de {E(p['age'])}</p>{joueurs}
    {achat}
  </div>
</div></div>
<section class="w desc">
  <div class="logo-jeu">{img(p['logo_jeu'], '', "(max-width: 700px) 60vw, 320px")}</div>
  {bloc(p['description'])}
  {bloc_comment_jouer(p)}
  {bloc_video(p)}
  <h2>Contenu de jeu</h2><figure>{img(p['contenu_img'], 'Contenu de la boîte de ' + p['nom'], "(max-width: 900px) 92vw, 860px")}</figure>
  <h2>{'Table de pointage et Règlements' if len(p['documents']) > 1 else 'Règlements'}</h2><p class="docs">{docs}</p>
  {videos}
</section></div>
<section class="clair jeux-fond"><div class="w jeux"><h2>D’autres jeux</h2><div class="grille trois">{autres}</div></div></section>"""
    if p["stock"]:   # MAQUETTE 28/12 (point 4) : la barre d'achat de /jouer/, visible tant que le bouton du haut n'est pas à l'écran
        corps += f"""<div class="lp-bas" hidden><div class="w"><span><b>{E(p['nom'])}</b><span class="px" data-px-bas>{argent(total_jeux(LOT_DEPART))}</span></span>
  <button class="btn" type="submit" form="lp-achat">Ajouter au panier</button></div></div>"""
    ld = {"@context": "https://schema.org", "@type": "Product", "name": p["nom"], "description": p["accroche"],
          "image": [f"{C.SITE}/img/{n}-960.webp" for n in p["galerie"]], "brand": {"@type": "Brand", "name": "Dany Game Collection"},
          "offers": {"@type": "Offer", "price": f"{p['prix'] / 100:.2f}", "priceCurrency": "CAD", "url": f"{C.SITE}/produit/{p['slug']}/",
                     "availability": "https://schema.org/" + ("InStock" if p["stock"] else "OutOfStock")}}
    ecrire(f"produit/{p['slug']}/index.html", page(f"/produit/{p['slug']}/", p["nom"], p["accroche"], corps, actif="/shop/", jsonld=ld, scripts=("jouer.js",) if p["stock"] else ()))


def jouer(p):
    """22/12 (l'utilisateur, QG 1725 ; propositions d'Edith 1726, feu vert 1729) : la PAGE D'ARRIVÉE DES PUBS d'un jeu,
    /jouer/<slug>/, au format téléphone. Tout l'achat dans le 1er écran (boîte, prix, lots, âge, bouton), une barre
    d'achat collée en bas quand le bouton sort de l'écran (assets/jouer.js), comment on joue en 3 images, la vidéo,
    la boîte, la livraison. noindex, hors du menu et du plan du site, en-tête sans menu. Aucun avis, compteur ni rareté."""
    x = C.PUBS[p["slug"]]
    joueurs = x["joueurs"] if "joueurs" in x else p.get("joueurs")   # 22/12 : ceux de la fiche (boîtes imprimées, QG 1759)
    pastilles = [f"De {p['age']}"] + ([joueurs] if joueurs else []) + ([x.get("duree") or p["duree"]] if (x.get("duree") or p.get("duree")) else [])
    pas = "".join(f"<li>{E(t)}</li>" for t in pastilles)
    etapes = "".join(f'<li><span class="lp-im">{img(n, "", "(max-width: 700px) 30vw, 220px")}</span><b><i>{i + 1}</i>{E(t)}</b><p>{E(d)}</p></li>'
                     for i, (n, t, d) in enumerate(x["etapes"]))
    boite = "".join(f"<li>{E(t)}</li>" for t in x["boite"])
    gratuit = argent(C.LIVRAISON["gratuit_des"]).replace(",00", "")
    corps = f"""<div class="lp" {teinte(p)}>
<section class="lp-heros"><div class="w">
  <div class="lp-boite">{img(p['img'], p['nom'], "(max-width: 700px) 46vw, 360px", charge="eager")}</div>
  <div class="lp-tete">
    <h1>{E(p['nom'])}</h1>
    <p class="lp-accroche">{E(x['accroche'])}</p>
    <ul class="lp-pastilles">{pas}</ul>
    <p class="px grand" data-px-grand>{argent(total_jeux(LOT_DEPART) if p["stock"] else p['prix'])}</p>
  </div>
  <div class="lp-achat">
    <form class="achat-f" id="lp-achat" data-produit="{p['slug']}">
  {lots_fiche(p)}
  <button class="btn" type="submit">Ajouter au panier</button>
  <button class="btn sombre acheter-vite" type="button" data-acheter>Acheter maintenant</button>
</form><p class="ajoute" role="status" hidden>Ajouté au panier · <button type="button" class="lien" data-ouvrir-panier>Voir le panier et payer →</button></p>
    <p class="lp-livr">🚚 Lot de 2 = livraison gratuite (dès {gratuit} d’achat) · Expédié du Québec</p>
    {PAIE}{CONF_LIGNE}
  </div>
</div></section>
<section class="lp-jeu"><div class="w">
  <h2>Comment on joue</h2>
  <ol class="lp-etapes">{etapes}</ol>
  {bloc_comment_jouer(p)}
</div></section>
<section class="lp-dedans"><div class="w">
  <h2>Dans la boîte</h2>
  <div class="lp-dedans-g"><figure>{img(p['contenu_img'], 'Contenu de la boîte de ' + p['nom'], "(max-width: 700px) 92vw, 480px")}</figure><ul>{boite}</ul></div>
</div></section>
<section class="lp-confiance"><div class="w"><ul>
  <li><b>Livraison partout au Canada</b>{E(argent(C.LIVRAISON['prix']))}, gratuite dès {gratuit} d’achat</li>
  <li><b>Expédié du Québec</b>Un jeu de Ready Go! Game, conçu au Québec</li>
  <li><b>Annulation possible avant l’expédition</b>Écris-nous par la <a href="/contact/">page Contact</a></li>
  <li><b>Paiement par Stripe</b>Apple Pay, Visa, Mastercard, American Express</li>
</ul></div></section>
</div>
<div class="lp-bas" hidden><div class="w"><span><b>{E(p['nom'])}</b><span class="px" data-px-bas>{argent(total_jeux(LOT_DEPART) if p["stock"] else p['prix'])}</span></span>
  <button class="btn" type="submit" form="lp-achat">Ajouter au panier</button></div></div>"""
    ecrire(f"jouer/{p['slug']}/index.html", page(f"/jouer/{p['slug']}/", p["nom"], p["accroche"], corps, index=False, court=True, scripts=("jouer.js",)))


def videos(cle, v):
    secs = []
    for titre, liste in v["sections"]:
        h = f"<h2>{E(titre)}</h2>" if titre else ""
        secs.append(f'<section class="vsec">{h}<div class="vgrille">{"".join(yt(l, i) for l, i in liste)}</div></section>')
    texte = "".join(f"<p>{E(t)}</p>" for t in v["texte"])
    p = PAR_SLUG[v["produit"]]
    corps = f"""<section class="w titre-page"><h1>{E(v['titre'])}</h1>{texte}</section>
<div class="w">{''.join(secs)}</div>
<section class="w achat"><h2>{E(p['nom'])}</h2><a class="btn" href="/produit/{p['slug']}/">Voir le jeu</a></section>"""
    desc = v["texte"][0] if len(v["texte"][0]) > 40 else f"Apprendre à jouer à {v['jeu']} : les vidéos explicatives arrivent bientôt."
    ecrire(f"{cle}/index.html", page(f"/{cle}/", v["jeu"], desc[:300], corps))


def faq():
    ident = lambda t: ' id="annuler"' if t.startswith("Puis-je annuler") else ""      # 22/12 : lien « Annulation » du pied de page
    q = "".join(f'<details{ident(t)}><summary>{E(t)}</summary>{"".join(f"<p>{x}</p>" for x in r)}</details>' for t, r in C.FAQ)
    ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": t, "acceptedAnswer": {"@type": "Answer", "text": " ".join(r)}} for t, r in C.FAQ]}
    corps = f'<section class="w etroit titre-page"><h1>FAQ</h1></section><section class="w etroit faq">{q}</section>'
    ecrire("faq/index.html", page("/faq/", "FAQ", C.FAQ[0][0] + " " + C.FAQ[0][1][0][:200], corps, jsonld=ld))


def contact():
    c = C.CONTACT
    adr = "<br>".join(E(x) for x in c["adresse"])
    corps = f"""<section class="w etroit titre-page"><h1>{E(c['titre'])}</h1><p>{E(c['texte'])}</p></section>
<section class="w etroit deux contact">
  <div><p class="adr">{adr}</p><p>Courriel : {MAIL}</p></div>
  <div><h2>{E(c['aide_titre'])}</h2><p>{E(c['aide'])}</p>
  <form class="form" data-contact>
    <label>Nom<input name="nom" autocomplete="name" required maxlength="100"></label>
    <label>Courriel<input name="courriel" type="email" autocomplete="email" required maxlength="200"></label>
    <label>Message<textarea name="message" rows="5" required maxlength="3000"></textarea></label>
    <label class="pot" aria-hidden="true">Ne pas remplir<input name="site" tabindex="-1" autocomplete="off"></label>
    <button class="btn" type="submit">Envoyer</button>
    <p class="etat" role="status"></p>
  </form></div>
</section>"""
    ecrire("contact/index.html", page("/contact/", "Contact", c["texte"], corps, scripts=("contact.js",)))


def magasins():
    m = C.MAGASINS
    corps = f"""<div class="blanc"><section class="w titre-page"><h1>{E(m['titre'])}</h1><p>{E(m['texte'])}</p></section>
<section class="w magasins" data-magasins>
  <div class="outils"><input type="search" placeholder="Rechercher une ville, un magasin, un jeu…" aria-label="Rechercher un point de vente">
  <button class="btn ghost" type="button" data-proches>📍 Les plus proches de moi</button></div>
  <p class="etat" role="status">Chargement des points de vente…</p>
  <div class="carte-mag">
    <div class="carte-boite" data-carte aria-label="Carte des points de vente"><p>La carte se charge…</p></div>
    <ol class="liste"></ol>
  </div>
</section></div>"""
    ecrire("ou-trouver-nos-jeux/index.html", page("/ou-trouver-nos-jeux/", "Où trouver nos jeux", m["texte"], corps, scripts=("magasins.js",)))


def legal():
    for slug, (titre, el) in C.LEGAL.items():
        corps = f'<section class="w etroit titre-page"><h1>{E(titre)}</h1></section><section class="w etroit texte">{bloc(el)}</section>'
        desc = next(v for t, v in el if t == "p")[:250]
        ecrire(f"{slug}/index.html", page(f"/{slug}/", titre, desc, corps))


def panier_et_merci():
    # 07/12 : le panier est un PANNEAU (assets/panneau.js) ; /panier/ reste une adresse de secours qui l'ouvre.
    corps = """<section class="w etroit titre-page"><h1>Votre panier</h1>
<p>Votre panier s’ouvre par-dessus la page. <button class="btn" type="button" data-ouvrir-panier>Ouvrir le panier</button></p>
<noscript><p>Le panier a besoin de JavaScript. Activez-le, ou écrivez-nous depuis la page Contact.</p></noscript>
<p><a href="/shop/">← Retour à la boutique</a></p></section>"""
    ecrire("panier/index.html", page("/panier/", "Panier", "Votre panier Dany Game Collection.", corps, index=False))
    corps = f"""<section class="w etroit titre-page merci"><h1>Merci pour votre commande!</h1>
<p data-merci>Votre paiement est confirmé. Vous recevrez votre reçu par courriel dans quelques minutes.</p>
<p class="merci-conf">Votre colis part du Québec avec Postes Canada : comptez 3 à 7 jours ouvrables. Vous pouvez annuler avant l’expédition.</p>
<p>Une question? Écrivez-nous à {MAIL}.</p>
{form_nj("merci")}
<p><a class="btn" href="/shop/">Retour à la boutique</a></p></section>"""
    ecrire("merci/index.html", page("/merci/", "Merci", "Merci pour votre commande.", corps, index=False, scripts=("merci.js",)))


def desabonnement():
    """28/12 : la page du lien « Me désabonner » des courriels (jeton signé, api/_jeton.js). Le bouton confirme (POST) : les
    antivirus ouvrent les liens, une simple visite ne désabonne personne. Gmail et Apple Mail, eux, appellent l'API directement."""
    corps = """<section class="w etroit titre-page"><h1>Me désabonner</h1>
<p data-stop>Vous ne recevrez plus nos courriels automatiques (rappels de panier, nouveaux jeux). Vos reçus et votre numéro de suivi continuent d’arriver.</p>
<p><button class="btn" type="button" data-stop-ok>Confirmer mon désabonnement</button></p>
<p class="etat" role="status" data-stop-etat></p></section>"""
    ecrire("desabonnement/index.html", page("/desabonnement/", "Me désabonner", "Se désabonner des courriels de Dany Game Collection.", corps, index=False, scripts=("desabonnement.js",)))


def suivi_commande():
    corps = """<section class="w etroit titre-page"><h1>Suivre ma commande</h1>
<p>Entrez votre numéro de commande (dans votre reçu, il commence par DG-) et le courriel utilisé pour l’achat.</p></section>
<section class="w etroit suivi" data-suivi>
  <form class="form" data-suivi-form>
    <label>Numéro de commande<input name="commande" placeholder="DG-1A2B3C4D" autocomplete="off" required maxlength="20"></label>
    <label>Courriel<input name="courriel" type="email" autocomplete="email" required maxlength="200"></label>
    <button class="btn" type="submit">Voir ma commande</button>
  </form>
  <p class="etat" role="status"></p>
  <div class="s-res" hidden></div>
</section>"""
    ecrire("suivi/index.html", page("/suivi/", "Suivre ma commande", "Suivez votre commande Dany Game Collection.", corps, index=False, scripts=("commande.js",)))


def avis():
    """15/12 (l'utilisateur) : « Votre avis », la page du courriel de demande d'avis (?jeu=dragonsdeal&note=4). L'avis attend
    l'approbation de l'équipe dans Magivie, comme ceux de Pop’nDance (/api/avis, voir vercel.json)."""
    choix = "".join(f'<option value="{p["slug"]}">{E(p["nom"])}</option>' for p in C.PRODUITS)
    etoiles = "".join(f'<button type="button" data-note="{k}" aria-pressed="false" aria-label="{k} sur 5">★</button>' for k in range(1, 6))
    corps = f"""<section class="w etroit titre-page"><h1>Votre avis</h1><p>Dites-nous ce que vous pensez de votre jeu, en bien ou en moins bien.</p></section>
<section class="w etroit">
  <form class="form" data-avis>
    <label>Votre jeu<select name="jeu">{choix}</select></label>
    <fieldset class="etoiles"><legend>Votre note</legend>{etoiles}</fieldset>
    <label>Votre avis<textarea name="texte" rows="5" required minlength="4" maxlength="600"></textarea></label>
    <label>Votre prénom (facultatif)<input name="prenom" autocomplete="given-name" maxlength="40"></label>
    <label class="pot" aria-hidden="true">Ne pas remplir<input name="site" tabindex="-1" autocomplete="off"></label>
    <p>Notre équipe lit chaque avis avant de le publier.</p>
    <button class="btn" type="submit">Envoyer mon avis</button>
    <p class="etat" role="status"></p>
  </form>
</section>"""
    ecrire("avis/index.html", page("/avis/", "Votre avis", "Donnez votre avis sur votre jeu Dany Game Collection.", corps, index=False, scripts=("avis.js",)))


def erreur404():
    corps = """<section class="w etroit titre-page"><h1>Oups, cette page n’existe pas</h1>
<p>Elle a peut-être changé d’adresse. Nos jeux sont toujours là :</p><p><a class="btn" href="/shop/">Voir la boutique</a></p></section>"""
    ecrire("404.html", page("/404", "Page introuvable", "Page introuvable.", corps, index=False))


def catalogue_js():
    """Le catalogue côté serveur (prix et stock qui font foi pour le paiement), généré depuis contenu.py."""
    cat = {p["slug"]: {"nom": p["nom"], "prix": p["prix"], "stock": p["stock"], "image": f"/img/{p['img']}-480.webp",
                       **({} if p["stock"] else {"rupture": rupture(p)})} for p in C.PRODUITS}
    # 05/12 : les peluches Pop’nDance se vendent aussi ici, avec les jeux, à un seul prix (19,99 $ ; 14/12 : plus de prix
    # habituel barré). Un champ « promo » (prix réduit) reste possible : api/_peluches.js l'appliquerait.
    for x in C.PELUCHES:
        cat["peluche-" + x["id"]] = {"nom": f"Peluche {x['nom']}", "titre": x["titre"], "type": "peluche", "prix": C.PELUCHE_PRIX,
                                     "stock": True, "image": f"/img/{x['img']}-600.webp",
                                     # 22/12 : le rond de la rangée des 5 (peluche entière et centrée, Edith)
                                     "rond": f"/img/peluche-{x['id']}-rond-216.webp",
                                     # 06/12 (l'utilisateur) : dans le bloc du panier, la 2e photo de sa fiche Pop’nDance
                                     # (avec un enfant), recadrée en carré : img/peluche-<id>-enfant-480.webp
                                     "photo": f"/img/peluche-{x['id']}-enfant-480.webp"}
    ecrire("api/_catalogue.js", "// GÉNÉRÉ par outils/construire.py depuis outils/contenu.py — ne pas modifier à la main.\n"
           "// Prix en cents (CAD). stock=false : affiché « bientôt de retour », refusé au paiement.\n"
           f"const CATALOGUE = {json.dumps(cat, ensure_ascii=False, indent=2)};\nmodule.exports = {{ CATALOGUE }};\n")
    ecrire("assets/lots-jeux.js", "/* COPIE de api/_lots_jeux.js, faite par outils/construire.py : ne pas modifier ici. */\n"
           + (pathlib.Path(RACINE) / "api" / "_lots_jeux.js").read_text(encoding="utf-8"))
    ecrire("assets/catalogue.js", "/* GÉNÉRÉ par outils/construire.py — affichage seulement : les prix réels sont fixés par le serveur. */\n"
           f"window.DG_CATALOGUE = {json.dumps(cat, ensure_ascii=False)};\n"
           f"window.DG_LIVRAISON = {json.dumps(C.LIVRAISON)};\n")
    ecrire("api/_livraison.js", "// GÉNÉRÉ par outils/construire.py depuis outils/contenu.py (LIVRAISON) — ne pas modifier à la main.\n"
           "// prix et gratuit_des en cents (sous-total avant taxes). Livraison partout au Canada.\n"
           f"const LIVRAISON = {json.dumps(C.LIVRAISON)};\n"
           "// Les frais pour un sous-total donné (cents) : gratuits dès le seuil, sinon le prix.\n"
           "const frais = (sousTotal) => (sousTotal >= LIVRAISON.gratuit_des ? 0 : LIVRAISON.prix);\n"
           "module.exports = { LIVRAISON, frais };\n")


def plan_du_site():
    urls = ["/", "/shop/"] + [f"/produit/{p['slug']}/" for p in C.PRODUITS] + [f"/{k}/" for k in C.VIDEOS] + \
           ["/faq/", "/contact/", "/ou-trouver-nos-jeux/"] + [f"/{k}/" for k in C.LEGAL]
    ecrire("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
           "".join(f"  <url><loc>{C.SITE}{u}</loc></url>\n" for u in urls) + "</urlset>\n")
    ecrire("robots.txt", f"User-agent: *\nDisallow: /panier/\nDisallow: /merci/\nDisallow: /api/\n\nSitemap: {C.SITE}/sitemap.xml\n")


if __name__ == "__main__":
    accueil(); boutique(); [produit(p) for p in C.PRODUITS]; [jouer(p) for p in C.PRODUITS if p['slug'] in C.PUBS and p['stock']]; [videos(k, v) for k, v in C.VIDEOS.items()]
    faq(); contact(); magasins(); legal(); panier_et_merci(); desabonnement(); suivi_commande(); avis(); erreur404(); catalogue_js(); plan_du_site()
    print("ok")
