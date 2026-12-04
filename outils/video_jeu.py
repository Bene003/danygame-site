"""Prépare la vidéo de présentation d'un jeu pour sa fiche (fournie par l'utilisateur, en mp4 ou mov).
Usage : python3 outils/video_jeu.py <fichier_source> <slug>      ex. : outils/video_jeu.py ~/Downloads/dragons.mp4 dragonsdeal
Produit dans media/ :
  jeu-<slug>-720.mp4   H.264 + AAC, 720 p, environ 5 à 10 Mo par minute selon le mouvement (téléphones)
  jeu-<slug>-1080.mp4  H.264 + AAC, 1080 p, environ 10 à 18 Mo par minute (seulement si la source fait au moins 1080 p)
  jeu-<slug>-poster.webp  image d'aperçu prise à 1 s
Puis mettre "video": {"fichier": "jeu-<slug>"} dans outils/contenu.py et relancer outils/construire.py.
Chaque fichier doit rester sous 20 Mo (au-delà, le CDN de Vercel ne le garde pas en cache)."""
import json, os, shutil, subprocess, sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_OCTETS = 20 * 1024 * 1024


def ffmpeg():
    for c in (shutil.which("ffmpeg"),
              os.path.expanduser("~/Documents/Pipeline_video/.venv/lib/python3.9/site-packages/imageio_ffmpeg/binaries/ffmpeg-macos-x86_64-v7.1")):
        if c and os.path.exists(c):
            return c
    raise SystemExit("ffmpeg introuvable")


def hauteur(ff, src):
    r = subprocess.run([ff, "-hide_banner", "-i", src], capture_output=True, text=True)
    import re
    m = re.search(r"Video:.*?(\d{3,5})x(\d{3,5})", r.stderr)
    if not m:
        raise SystemExit("pas de piste vidéo lisible dans " + src)
    return int(m.group(2)), "Audio:" in r.stderr


def main(src, slug):
    ff = ffmpeg()
    h, son = hauteur(ff, src)
    base = os.path.join(RACINE, "media", f"jeu-{slug}")
    sorties = [(720, 28)] + ([(1080, 27)] if h >= 1080 else [])
    for q, crf in sorties:
        audio = ["-c:a", "aac", "-b:a", "128k"] if son else ["-an"]
        subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vf", f"scale=-2:{q}",
                        "-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-profile:v", "high", "-pix_fmt", "yuv420p",
                        *audio, "-movflags", "+faststart", f"{base}-{q}.mp4"], check=True)
        taille = os.path.getsize(f"{base}-{q}.mp4")
        print(f"{q}p : {taille / 1e6:.1f} Mo" + ("  ⚠️ plus de 20 Mo : raccourcir la vidéo ou monter le crf" if taille > MAX_OCTETS else ""))
    subprocess.run([ff, "-hide_banner", "-loglevel", "error", "-y", "-ss", "1", "-i", src, "-frames:v", "1",
                    "-vf", "scale=1280:-2", "-c:v", "libwebp", "-quality", "80", f"{base}-poster.webp"], check=True)
    print("poster :", os.path.basename(base) + "-poster.webp")
    print(json.dumps({"video": {"fichier": f"jeu-{slug}"}}, ensure_ascii=False), "← à mettre dans outils/contenu.py")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(os.path.expanduser(sys.argv[1]), sys.argv[2])
