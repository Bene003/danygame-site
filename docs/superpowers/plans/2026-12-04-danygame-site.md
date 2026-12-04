# Dany Game Collection en code — plan de réalisation

> **Pour les agents :** sous-méthode requise : superpowers:executing-plans (Sam réalise tout dans sa session). Les étapes se cochent (`- [ ]`).

**But :** transposer danygamecollection.com (WordPress/WooCommerce) en site statique + fonctions Vercel, avec les mêmes adresses, la même identité et un paiement en deux étapes Stripe Checkout (`boutique=danygame`).

**Architecture :** des pages HTML statiques (une par adresse WordPress, en `dossier/index.html`), un CSS et un JS communs sans framework. Les fonctions `api/` sont copiées de novabella-site puis adaptées (pas partagées) : catalogue, paiement, webhook, reçus, courriels. Les réglages pas encore décidés (livraison, poids, stock, adresses) sont dans `api/_config.js`, marqués `À CONFIRMER`. Le paiement reste coupé (`VENTE_OUVERTE = false`) tant que l'utilisateur n'a pas répondu.

**Pile :** HTML/CSS/JS, fonctions Node de Vercel, Stripe Checkout (API REST via fetch), Brevo, Chit Chats. Tests en Python unittest + JavaScriptCore (jsc), comme novabella-site. Images avec Pillow (webp), vidéo avec ffmpeg (imageio_ffmpeg du venv Pipeline_video).

**Conception :** `~/Pipeline_video/danygame/2026-12-04-danygame-en-code-design.md`

## Contraintes globales
- Les adresses restent identiques : `/`, `/shop/`, `/produit/{dragonsdeal,miss-cucaracha,poulet-bbq,runner-100}/`, `/videohowtoplay1/` à `/videohowtoplay4/`, `/faq/`, `/contact/`, `/ou-trouver-nos-jeux/`, `/condition-dutilisation/`, `/politique-de-confidentialite/`, `/politique-de-retour/`. `/cart/` mène au panier par une redirection 301.
- Prix : 18,95 $ CA par jeu. Aucun changement de prix. Poulet BBQ affiché « bientôt de retour », sans bouton d'achat.
- Toute session Stripe porte `metadata.boutique = "danygame"`. Le webhook ignore toute session qui n'a pas ce marqueur.
- Le reçu boutique et les alertes partent à `danygamecollection@gmail.com`. Les courriels clients sont au nom de « Dany Game Collection », avec le lion doré, sans Pop’nDance.
- Site en français seulement. Fond sombre, lion doré. Bandeau des témoins petit, en bas, sans rien cacher.
- Aucun secret dans le code. Clés lues dans `process.env` (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, BREVO_API_KEY, CHITCHATS_*).
- Commits signés Bene003 <189376662+Bene003@users.noreply.github.com>. Pas de push sans le go du superviseur. Tests `^OK$` stricts. Jamais sur le domaine : aperçu Vercel seulement.
- Ne rien modifier dans WordPress : on ne fait que des lectures GET publiques.

## Points de vigilance
1. Une session Pop’nDance (sans `boutique`) qui arrive sur le webhook Dany Game doit être ignorée avec un 200, sans reçu ni ticket. → test dans la tâche 5.
2. `VENTE_OUVERTE = false` : `/api/paiement` répond 503 « bientôt » et le bouton du panier affiche « Paiement bientôt disponible ». Aucune session Stripe n'est créée. → tâche 4.
3. Panier trafiqué dans le navigateur (prix modifié, produit en rupture, quantité 0 ou 99) : le serveur recalcule tout depuis le catalogue, refuse un produit en rupture et borne la quantité de 1 à 10. → tâche 4.
4. Une adresse WordPress ancienne (`/shop`, sans barre finale, `/product/...`, `/feed/`, `/author/...`, `/?p=…`) ne doit jamais tomber sur une 404 brute : 301 vers la page utile. → tâche 6.
5. Téléphone en 375 px : pas de défilement horizontal, bandeau des témoins de 80 px au plus. → captures de la tâche 7.

---

### Tâche 1 : Récupérer le contenu (lecture seule)
**Fichiers :** créer `outils/recuperer.py` (hors du site publié) et `contenu/*.json` ; produire `img/` (webp en 480/960/1600 et le logo) ; `media/hero-{720,1280,1920}.mp4` et `hero-poster.webp`.
- [ ] Télécharger chaque page de la liste, en extraire le contenu principal (titre, textes, images, iframes YouTube) et l'écrire dans `contenu/<slug>.json`, en gardant le texte tel quel.
- [ ] Récupérer la Store API : nom, slug, prix, stock, description, 3 images par produit → `contenu/produits.json`.
- [ ] Convertir les images en webp (Pillow) aux 3 largeurs, et le logo lion en PNG transparent + favicon.
- [ ] Encoder la vidéo héros : H.264, `-movflags +faststart`, sans son, 3 hauteurs, poster pris à 1 s. Vérification : chaque fichier fait moins de 4 Mo.
- [ ] Commit.

### Tâche 2 : Gabarit commun et pages
**Fichiers :** `outils/construire.py` (génère les HTML depuis `contenu/`), `assets/site.css`, `assets/site.js`, les pages en `<slug>/index.html`, `index.html`, `404.html`, `sitemap.xml`, `robots.txt`.
- [ ] Test `tests/test_pages.py` : chaque adresse de la liste a son `index.html` ; chacun a un `<title>`, une meta description, une `link rel=canonical` vers `https://danygamecollection.com/<adresse>`, le logo, la navigation et le pied de page ; aucun lien vers `wp-content` ; aucune iframe YouTube chargée d'avance (façade avec `data-yt`).
- [ ] Construire le gabarit : en-tête (lion + menu Boutique, Comment jouer, FAQ, Où nous trouver, Contact, panier avec compteur), pied de page (pages légales). Accueil : vidéo héros, 3 jeux + Poulet BBQ « bientôt de retour », encart « Découvre aussi Pop’nDance » (lien vers popndance.com).
- [ ] Fiche produit : galerie, prix 18,95 $, quantité, « Ajouter au panier » ; JSON-LD Product (`price` 18.95, `CAD`, InStock ou OutOfStock).
- [ ] Vérifier `python3 -m unittest discover -s tests` → `OK`. Commit.

### Tâche 3 : Catalogue et configuration à confirmer
**Fichiers :** `api/_catalogue.js`, `api/_config.js`.
**Produit :** `CATALOGUE` = `{ dragonsdeal, miss-cucaracha, runner-100, poulet-bbq }` → `{ nom, prix: 1895, stock: bool, image }` ; `_config.js` exporte `VENTE_OUVERTE=false`, `LIVRAISON` (`À CONFIRMER`), `POIDS_G` par jeu (`À CONFIRMER`), `PAYS` (`À CONFIRMER`), `COURRIEL_BOUTIQUE="danygamecollection@gmail.com"`, `BOUTIQUE="danygame"`.
- [ ] Test : prix 1895 partout ; poulet-bbq avec `stock:false` ; `_config.js` contient « À CONFIRMER » sur chaque valeur non décidée ; `VENTE_OUVERTE === false`.
- [ ] Écrire les deux modules. Tests → `OK`. Commit.

### Tâche 4 : Panier et paiement (étapes 1 et 2)
**Fichiers :** `panier/index.html`, `assets/panier.js`, `api/paiement.js` (adapté de novabella-site).
**Interfaces :** `POST /api/paiement {articles:[{id,qte}]}` → `{url}` | 503 `{erreur:"bientot"}` | 400.
- [ ] Tests : avec `VENTE_OUVERTE=false` → 503, aucun appel Stripe ; avec vente ouverte (Stripe simulé) → la session contient `metadata[boutique]=danygame`, `metadata[panier]`, des prix venant du catalogue (le prix envoyé par le client est ignoré), automatic_tax activé ; produit en rupture → 400 ; quantité bornée de 1 à 10.
- [ ] Panier côté navigateur (localStorage, clé `dg_panier`) : liste, quantités, sous-total, bouton « Payer en toute sécurité ».
- [ ] Tests → `OK`. Commit.

### Tâche 5 : Webhook, reçus et courriels
**Fichiers :** `api/stripe-webhook.js`, `api/_recu.js`, `api/_recu_boutique.js`, `api/_courriels.js`, `api/_chitchats.js`, `api/suivi.js` + `suivi/index.html` (suivi du colis, n° DG-XXXXXXXX), `merci/index.html` (tous adaptés de novabella-site, au nom de Dany Game).
- [ ] Tests : session sans `boutique=danygame` → 200 `ignore`, avant toute lecture chez Stripe ; signature invalide → 400 ; le reçu client porte « Dany Game Collection » et pas « Pop’n » ; le reçu boutique part à `danygamecollection@gmail.com` ; le marqueur `recu_boutique` empêche un deuxième envoi ; Chit Chats est désactivé tant que POIDS_G est `À CONFIRMER`.
- [ ] Tests → `OK`. Commit.

### Tâche 6 : vercel.json, redirections, cache, témoins
**Fichiers :** `vercel.json`, `assets/temoins.js`.
- [ ] Tests : `/cart/` → `/panier/` (301) ; `/shop` → `/shop/` ; `/product/:slug/` → `/produit/:slug/` ; `/feed/`, `/author/:x*`, `/category/:x*` → `/` ; en-têtes de cache longue durée sur `/img/*`, `/media/*` et `/assets/*` ; `cleanUrls` et `trailingSlash: true`.
- [ ] Bandeau des témoins : en bas, une ligne et deux boutons (refuser / accepter) ; refusé par défaut, pas de traceur avant l'accord.
- [ ] Tests → `OK`. Commit.

### Tâche 7 : Aperçu et captures
- [ ] Aperçu local (launch.json `danygame-apercu`, port 8797) : captures téléphone 375 px (navigateur intégré) et ordinateur 1440×900, pour l'accueil, la boutique, une fiche, le panier, la FAQ et une vidéo.
- [ ] Mise en ligne sur un aperçu Vercel : il faut un dépôt GitHub `danygame-site` et un projet Vercel relié. **C'est à l'utilisateur de les créer** : Sam n'a ni le CLI Vercel ni gh connecté, et ne demande pas de clé. Ensuite : push après le go, puis captures sur l'adresse `*.vercel.app`.
- [ ] Envoyer les captures et l'adresse au superviseur.
