"""Convertit les images d'origine du WordPress (dossier passé en argument) en webp aux bonnes tailles dans img/.
Usage : venv/bin/python -I outils/images.py <dossier_origines>"""
import os, re, sys
from PIL import Image

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LARGEURS = (480, 960, 1600)

def nom(f):
    b = os.path.splitext(f)[0].lower()
    b = re.sub(r"-scaled$", "", b)
    return re.sub(r"[^a-z0-9]+", "-", b).strip("-")

def main(src):
    out = os.path.join(RACINE, "img")
    for f in sorted(os.listdir(src)):
        if not re.search(r"\.(png|jpe?g|webp)$", f, re.I):
            continue
        im = Image.open(os.path.join(src, f))
        im = im.convert("RGBA") if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")
        n = nom(f)
        for w in LARGEURS:
            if w > im.width and w != LARGEURS[0]:
                continue
            ww = min(w, im.width)
            r = im.resize((ww, round(im.height * ww / im.width)), Image.LANCZOS) if ww != im.width else im
            r.save(os.path.join(out, f"{n}-{w}.webp"), "WEBP", quality=82, method=6)
        print(n, im.size)
    # logo : PNG 512 pour le favicon et les courriels, et 180 pour l'icône Apple
    logo = Image.open(os.path.join(src, "Logo-DanyGame-1.png")).convert("RGBA")
    logo.resize((240, round(logo.height * 240 / logo.width)), Image.LANCZOS).save(os.path.join(out, "logo-240.png"), optimize=True)
    # en-tête du site (07/12, vitesse) : WebP 164 px (82 px affichés × 2), 10 fois plus léger que le PNG 240
    logo.resize((164, round(logo.height * 164 / logo.width)), Image.LANCZOS).save(os.path.join(out, "logo-164.webp"), "WEBP", quality=85, method=6)
    carre = Image.open(os.path.join(src, "cropped-Logo-DanyGame-1.png")).convert("RGBA")
    carre.resize((180, 180), Image.LANCZOS).save(os.path.join(RACINE, "apple-touch-icon.png"), optimize=True)
    carre.resize((48, 48), Image.LANCZOS).save(os.path.join(RACINE, "favicon.png"), optimize=True)

if __name__ == "__main__":
    main(sys.argv[1])
