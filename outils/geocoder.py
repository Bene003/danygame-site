"""Géocodage de secours des points de vente (Google Sheet) SANS latitude/longitude. À lancer à la main, hors ligne :
    python3 outils/geocoder.py
- Ne géocode que les NOUVELLES lignes sans coordonnées (le cache api/_geocodage.json garde les autres).
- Respecte la politique de Nominatim (OpenStreetMap) : 1 requête par seconde au plus, User-Agent générique, aucun envoi
  en masse. Le 04/12/2026, les 104 lignes ont déjà leurs coordonnées : rien à faire.
api/magasins.js lit ce cache quand une ligne de la feuille n'a pas de coordonnées."""
import csv, io, json, os, time, urllib.parse, urllib.request

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(RACINE, "api", "_geocodage.json")
CSV = ("https://docs.google.com/spreadsheets/d/e/2PACX-1vROVyW6BWWGu2fRJ2kusIPqhVI_FFWJZ3x0PJkAMSkyJVwz1o5UZyBjUsFuVlLN5YZMaM9idi4y5WHN"
       "/pub?output=csv")
AGENT = "danygame-site-geocodeur/1.0"


def cle(adresse, ville):
    """La clé du cache : adresse + ville, sans majuscules ni espaces en trop (même règle que api/magasins.js)."""
    return " ".join(f"{adresse}, {ville}".lower().split())


def manquantes(lignes, cache):
    out = []
    for r in lignes:
        a, v = (r.get("Adresse") or "").strip(), (r.get("Ville") or "").strip()
        lat, lng = (r.get("Latitude") or "").strip(), (r.get("Longitude") or "").strip()
        if (lat and lng) or not a or cle(a, v) in cache:
            continue
        out.append((a, v))
    return out


def main():
    cache = json.load(open(CACHE, encoding="utf-8"))
    texte = urllib.request.urlopen(urllib.request.Request(CSV, headers={"User-Agent": AGENT}), timeout=30).read().decode("utf-8-sig")
    a_faire = manquantes(list(csv.DictReader(io.StringIO(texte))), cache)
    print(len(a_faire), "adresse(s) à géocoder")
    for a, v in a_faire:
        q = urllib.parse.urlencode({"q": f"{a}, {v}, Québec, Canada", "format": "json", "limit": 1, "countrycodes": "ca"})
        req = urllib.request.Request("https://nominatim.openstreetmap.org/search?" + q, headers={"User-Agent": AGENT})
        try:
            d = json.loads(urllib.request.urlopen(req, timeout=20).read())
            if d:
                cache[cle(a, v)] = [round(float(d[0]["lat"]), 6), round(float(d[0]["lon"]), 6)]
                print("ok", a, v)
            else:
                print("introuvable", a, v)
        except Exception as e:
            print("erreur", a, v, type(e).__name__)
        time.sleep(1.1)                       # 1 requête par seconde au plus (politique Nominatim)
    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, indent=1, sort_keys=True)


if __name__ == "__main__":
    main()
