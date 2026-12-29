"""Contenu du site Dany Game Collection, repris TEL QUEL de danygamecollection.com (WordPress) le 04/12/2026.
Pour changer un texte : le modifier ici, puis relancer `python3 outils/construire.py`."""

SITE = "https://www.danygamecollection.com"

# Livraison (décisions de l'utilisateur, 04/12/2026) : PARTOUT AU CANADA, 5,99 $ par commande, gratuite à partir d'un seuil
# (sous-total avant taxes). 22/12 (l'utilisateur, QG 1806) : le seuil passe de 30 $ à 35 $ sur DANYGAME SEULEMENT (popndance
# reste à 30 $). Ce réglage est recopié dans api/_livraison.js et assets/catalogue.js ; les textes ci-dessous le lisent.
LIVRAISON = {"prix": 599, "gratuit_des": 3500}
SEUIL = f"{LIVRAISON['gratuit_des'] // 100} $"                      # « 35 $ »
TEXTE_LIVRAISON = f"Livraison partout au Canada · 5,99 $, gratuite dès {SEUIL} d’achat"
ANNONCE = f"🚚 Livraison gratuite à partir de {SEUIL}"                 # la barre d'annonce, en haut de toutes les pages

# 09/12 (l'utilisateur) : LA TOUCHE DE NOËL, sobre (site blanc, autocollant gardé, rien d'enfantin) — UN seul réglage.
#   NOEL = True : un fil d'or sous l'en-tête (ligne dorée et 3 étoiles, sans texte), ruban « Idée cadeau · dès N ans »
#   sur les cartes,
#   « Offrez un jeu d'ici » sur l'accueil (jeux rangés par âge). NOEL = False : le site normal.
#   Aperçu sans rien changer pour les visiteurs : ?noel=1 (ou ?noel=0) dans l'adresse ; le choix reste pour l'onglet.
#   Après les fêtes : NOEL = False, puis outils/construire.py.
NOEL = False   # MAQUETTE 28/12 (point 7) : fin des fêtes
# (10/12 : l'utilisateur a retiré l'idée du bandeau de livraison : aucune phrase ni date de commande pour Noël.)
COURRIEL = "danygamecollection@gmail.com"
SOCIAUX = [
    ("Facebook", "https://www.facebook.com/profile.php?id=61583766188746"),
    ("Instagram", "https://www.instagram.com/danygamecollection/"),
    ("TikTok", "https://www.tiktok.com/@danygamecollection4"),
]

# « poids_g » et « dimensions_cm » : Store API WooCommerce, champs weight (« .150 » kg) et dimensions (31 × 25 × 1.9 cm),
#   relevés le 04/12/2026 — les mêmes pour les 4 jeux. « stock » : Store API is_in_stock / stock_availability (aucune
#   quantité gérée dans WooCommerce : low_stock_remaining est vide) ; Poulet BBQ « En rupture de stock ».
# « age » : RUNNER 100 = « Âge: de 10 à 99 ans » dans sa short_description (l'ancien accueil disait 8, la fiche fait foi).
# « comment_jouer » : la vidéo YouTube « comment jouer » en français, anglais, espagnol, reprise des pages
#   /videohowtoplay1 à 4 du site d'origine (Miss Cucaracha : la Version 2.0, la plus récente). None = pas encore de vidéo.
# « intro » : la description courte (short_description de la Store API WooCommerce), reprise MOT POUR MOT, nom en gras.
# « video » : la vidéo de présentation de la fiche (fournie par l'utilisateur pour 2 jeux). None = rien n'est affiché.
#   {"fichier": "jeu-<slug>"}  → media/jeu-<slug>-720.mp4 (+ -1080.mp4) et -poster.webp, faits par outils/video_jeu.py
#   {"youtube": "<id de 11 caractères>"} → lecteur YouTube chargé seulement au clic
# Ordre d'affichage = celui de l'accueil actuel. prix en cents (24,95 $ CA depuis le 22/12, décision de l'utilisateur ; avant 18,95 $). stock : Store API du 04/12.
# 08/12 (l'utilisateur) : RUPTURE DE STOCK = « stock »: False (+ « retour » : quand il revient, ex. « en janvier »).
#   Badge « Rupture de stock — retour en janvier », bouton grisé, retiré des recommandations, refusé au paiement.
#   REMETTRE EN VENTE : « stock »: True (le champ « retour » est alors ignoré), puis outils/construire.py.
PRODUITS = [
    {
        "slug": "dragonsdeal", "joueurs": "De 2 à 6 joueurs", "duree": "20 min", "poids_g": 150, "dimensions_cm": (31, 25, 1.9), "comment_jouer": None, "video": None, "couleur": ("#e8521f", "#fde6d8", "#c2261b"), "nom": "Dragons Deal", "court": "DragonsDeal", "prix": 2495, "stock": True, "age": "10 à 99 ans",
        "img": "dragons-2026-logo-qc", "galerie": ["dragons-2026-logo-qc", "dragons-couche", "dragons-1"],
        "accroche": "Un jeu de conquête rapide et stratégique où vous devrez allier flair, audace et gestion des risques pour bâtir votre empire, voler vos adversaires et devenir, le premier, le Maître des Dragons du Deal.",
        "intro": "Devenez le plus riche magnat de <b>Dragons Deal</b>, un jeu de conquête où stratégie et chance dictent votre ascension. Entre prises de risques audacieuses pour enchaîner les acquisitions et défense acharnée de vos secteurs face aux rivaux, soyez le premier à amasser 2 000 000 $ pour dominer la table !",
        "logo_jeu": "dragons",
        "description": [
            ("p", "Dans Dragons Deal, entrez dans un univers de conquêtes audacieuses où stratégie, flair et décisions calculées désignent le plus redoutable dragon autour de la table."),
            ("p", "8 secteurs différents, activés par les dés de la demande, et saisissez les meilleures opportunités au bon moment."),
            ("img", "dragons-couche"),
            ("h4", "Modes :"),
            ("p", "Pour acquérir une entreprise, réussissez vos lancers de dés réguliers (chiffres pairs)… mais surtout, choisissez votre stratégie avec soin :"),
            ("ul", ["<b>Mode un coup</b> – Plus risqué, mais si vous réussissez, vous gardez la main et pouvez enchaîner d’autres acquisitions.",
                    "<b>Mode deux coups</b> – Plus sécuritaire, avec davantage de chances de succès… mais votre tour prend fin après votre acquisition."]),
            ("h4", "Attention :"),
            ("p", "Vos adversaires n’hésiteront pas à tenter de vous voler vos acquisitions !"),
            ("p", "Pour protéger votre empire, vous devrez relancer les dés et repousser les prises de contrôle."),
            ("p", "Le premier joueur à atteindre 2 000 000 $ devient le grand gagnant : le Maître des Dragons du Deal !"),
            ("p", "Un jeu rapide, stratégique et rempli de rebondissements où ambition, ruse et fous rires se rencontrent autour de la table."),
        ],
        "contenu_img": "dragon-1",
        "documents": [("Les règlements", "/fichiers/dragons-regles-v15-sept-final-v2.pdf")],
        "videos_page": "videohowtoplay3",
    },
    {
        "slug": "runner-100", "joueurs": "De 2 à 10 joueurs", "duree": "15 min", "poids_g": 150, "dimensions_cm": (31, 25, 1.9), "comment_jouer": {"fr": "8VsoA72GP84", "en": "Q8zzwBLMN3s", "es": "-OiFUVfvL_k"}, "video": None, "couleur": ("#2f6fd6", "#e1ebfb", "#d8312b"), "nom": "RUNNER 100", "court": "RUNNER 100", "prix": 2495, "stock": True, "age": "10 à 99 ans",
        "img": "runner-2026-logo-qc", "galerie": ["runner-2026-logo-qc", "runner-c", "runner-1"],
        "accroche": "Un duel mathématique intense où vous devrez maîtriser la tension des dés, braver les risques du hasard et pivoter stratégiquement grâce aux cartes Défi pour être le premier à atteindre les 100 points.",
        "intro": "Lancez-vous dans le duel mathématique de <b>Runner 100</b>, où dés bleus et rouges dictent votre progression vers la victoire. Entre bonus stratégiques, duels directs et retournements de situation grâce au dé vert, gérez chaque risque avec précision pour être le premier à atteindre 100 points dans ce jeu de course ultra-tendu !",
        "logo_jeu": "runner",
        "description": [
            ("p", "Dans Runner 100, les dés bleus et les dés rouges s’affrontent dans un duel mathématique intense."),
            ("p", "Les dés bleus vous propulsent vers l’avant."),
            ("p", "Les dés rouges vous freinent et vous font perdre des points."),
            ("img", "runner-c"),
            ("p", "Chaque lancer est un pari. Chaque décision est un risque."),
            ("p", "Mais a chaque lancer, tout peut basculer."),
            ("h4", "Activez le défi :"),
            ("p", "Le dé vert active les cartes Défi et gagnez des bonus stratégiques en mode solo"),
            ("p", "Où provoquez un adversaire en duel direct et renversez la dynamique de la partie."),
            ("h4", "Objectif :"),
            ("p", "Atteindre 100 points avant tous les autres."),
            ("p", "Rapide. Excitant. Calculé."),
            ("p", "Un jeu où la tension monte à chaque lancer et où seuls les plus stratégiques survivront."),
        ],
        "contenu_img": "runner-2",
        "documents": [("Feuilles de pointage", "/fichiers/runner100-feuilles-pointage.pdf"),
                      ("Feuilles des règlements", "/fichiers/runner-reglements.pdf")],
        "videos_page": "videohowtoplay2",
    },
    {
        "slug": "poulet-bbq", "joueurs": "De 2 à 5 joueurs", "duree": "20 min", "poids_g": 150, "dimensions_cm": (31, 25, 1.9), "comment_jouer": {"fr": "_yJz-YwgDBw", "en": "MWBM-1k95HE", "es": "jJqNKhuvfNA"}, "video": None, "couleur": ("#f08a1c", "#fdebd4", "#b8471a"), "nom": "Poulet BBQ", "court": "Poulet BBQ", "prix": 2495, "stock": False, "retour": "en janvier", "age": "7 à 99 ans",
        "img": "poulet-2026-logo-qc", "galerie": ["poulet-2026-logo-qc", "poulet-couche", "poulet-back"],
        "accroche": "Un jeu haletant où mémoire, timing et audace sont indispensables pour relever les défis, flipper le poulet au bon moment et accumuler cinq jetons pour devenir Maître du Grill.",
        "intro": "Dans <b>Poulet BBQ</b>, survivez à la chaleur du grill en répondant aux demandes de température avec mémoire et précision. Si vous ne pouvez plus suivre le rythme, flippez le poulet avec agilité pour rester en jeu ! Accumulez 3 jetons Super Chef pour devenir le Maître du Grill dans ce jeu familial rapide et plein de rebondissements.",
        "logo_jeu": "pbb-logo",
        "description": [
            ("p", "Dans Poulet BBQ, la tension monte à chaque tour !"),
            ("p", "À tour de rôle, les joueurs doivent répondre à la demande de température"),
            ("h4", "Attention :"),
            ("p", "Plus chaud… ou plus froid ?"),
            ("p", "Incapable de répondre à la demande précédente ? Vite ! Flippe le poulet pour sauver ta peau !"),
            ("img", "poulet-couche"),
            ("p", "Votre habilité à flipper le poulet déterminera si tu reste en jeu."),
            ("p", "Stratégie, mémoire, timing et un brin d’audace sont essentiels pour survivre autour du grill."),
            ("p", "Le premier joueur à accumuler 3 jetons Super Chef est déclaré Maître du Grill !"),
            ("p", "Un jeu familial rapide et amusant qui met le feu à la table."),
        ],
        "contenu_img": "poulet",
        "documents": [("Les règlements", "/fichiers/poulet-reglements.pdf")],
        "videos_page": "videohowtoplay4",
    },
    {
        "slug": "miss-cucaracha", "duree": "15 min", "poids_g": 150, "dimensions_cm": (31, 25, 1.9), "comment_jouer": {"fr": "Gx506L7XGHk", "en": "bdROQ_OJy4o", "es": "m1KRwC4Z9SE"}, "joueurs": "De 2 à 10 joueurs", "video": None, "couleur": ("#f2b705", "#fdf3cc", "#8a5a00"), "nom": "Miss Cucaracha", "court": "Miss Cucaracha", "prix": 2495, "stock": True, "age": "5 à 99 ans",
        "img": "cucaracha-2026-logo-qc", "galerie": ["cucaracha-2026-logo-qc", "cucaracha-couche", "cucaracha-back"],
        "accroche": "Un jeu familial dynamique et plein d’humour où vous devrez exploiter les pouvoirs uniques de neuf animaux, user de ruse et d’audace stratégique pour accumuler 1000 points et triompher.",
        "intro": "Plongez dans l’univers coloré de <b>Miss Cucaracha</b>, un jeu familial où neuf animaux aux pouvoirs uniques s’affrontent. Alliez ruse et audace pour activer leurs capacités spéciales, déjouer les retournements de situation et être le premier à atteindre 1000 points !",
        "logo_jeu": "miss-cucaracha",
        "description": [
            ("p", "Miss Cucaracha est un jeu de stratégie rapide et familial où 9 animaux aux pouvoirs uniques s’affrontent dans des défis spectaculaires."),
            ("p", "Chaque personnage possède une force spéciale et une valeur stratégique différente."),
            ("img", "cucaracha-couche"),
            ("p", "Entre décisions audacieuses, retournements surprenants et moments hilarants, une seule règle compte :"),
            ("p", "<b>Ruse, stratégie et audace : soyez le plus malin pour atteindre 1000 points et décrocher la victoire !</b>"),
            ("p", "Un univers coloré, dynamique et rempli d’action pour petits et grands."),
        ],
        "contenu_img": "miss-cartes",
        "documents": [("Feuilles de pointage", "/fichiers/coquerelle-feuilles-pointages.pdf"),
                      ("Les règlements", "/fichiers/cucaracha-reglements.pdf")],
        "videos_page": "videohowtoplay1",
    },
]

# Les peluches Pop’nDance : présentées dans la boutique (bouton vers leur fiche sur popndance.com) et, depuis le 05/12,
# proposées dans le panier Dany Game pour être achetées avec un jeu (même paiement, même colis).
# 19,99 $, un seul prix depuis le 14/12 (l'utilisateur), comme sur popndance.
# 22/12 (l'utilisateur, QG 1741) : les VRAIES photos (fond noir, Edith d03e44f) au lieu des rendus 3D ; Leon : sa vraie
# photo détourée de popndance (accueil/leon-vraie.webp) posée sur le même fond. Rangée des 5 : img/peluche-<id>-rond-216.webp
PELUCHES = [
    {"id": "toby", "nom": "Toby", "titre": "Peluche Pop’nDance", "img": "peluche-toby-vraie"},
    {"id": "bongo", "nom": "Bongo", "titre": "Peluche Pop’nDance", "img": "peluche-bongo-vraie"},
    {"id": "leon", "nom": "Leon", "titre": "Peluche Pop’nDance", "img": "peluche-leon-vraie"},
    {"id": "bamboo", "nom": "Bamboo", "titre": "Peluche Pop’nDance", "img": "peluche-bamboo-vraie"},
    {"id": "missbella", "nom": "Miss NovaBella", "titre": "Peluche Pop’nDance", "img": "peluche-missbella-vraie"},
]
PELUCHE_PRIX = 1999

# La banderole sous la vidéo d'accueil (04/12 soir : sobre et élégante, à la demande de l'utilisateur) :
# (icône fine dorée, texte). « Fièrement québécois » n'y est plus : l'autocollant est juste en dessous.
BANDEROLE = [
    ("camion", "Livraison partout au Canada"),
    ("cadeau", f"Gratuite dès {SEUIL} d’achat"),
    ("eclair", "Livraison rapide"),
    ("etoile", "Produits de qualité"),
    ("cadenas", "Paiements sécurisés"),
    ("de", "Jeux pour toute la famille"),
]

ACCUEIL = {
    "titre": "Bienvenue à Dany Game Collection!",
    "texte": "Nous sélectionnons le meilleur du jeu de société pour transformer vos soirées. Explorez nos coups de cœur et trouvez votre prochain défi.",
    "atouts": ["Livraison rapide", "Produits de qualité", "Paiements sécurisés"],
    "qui": [
        "Ready Go Game, fondé en 2018, notre compagnie est née d’une passion profonde pour les jeux de société et les moments authentiques partagés autour d’une table.",
        "Entreprise canadienne, nous avons une mission claire : ramener les familles à la table, pour vivre des instants de rires, de stratégie et de complicité. Nous croyons que le jeu n’est pas seulement un divertissement, il est un outil puissant pour créer des liens, développer le sens stratégique et transmettre des valeurs.",
        "Nous sommes fiers de vous présenter « Dany Game Collection », notre toute nouvelle création de quatre mini-jeux pensés pour rassembler les familles autour de moments intenses, rapides et amusants. Nos jeux sont pensés pour être faciles à apprendre, amusants à jouer, et suffisamment stratégiques pour donner envie de recommencer encore et encore.",
    ],
}

# Pages « Comment jouer » : (titre de section, [(libellé, id YouTube)]).
VIDEOS = {
    "videohowtoplay1": {
        "jeu": "Miss Cucaracha", "produit": "miss-cucaracha",
        "titre": "Apprendre à jouer à Miss Cucaracha",
        "texte": [
            "Découvrez les règles de Miss Cucaracha à travers cette série de vidéos. Apprenez à maîtriser les pouvoirs uniques des animaux, affinez votre stratégie et découvrez comment atteindre les 1000 points pour devenir le plus malin de la table!",
            "Miss Cucaracha vous propose maintenant deux versions officielles du jeu. Découvrez la Version 1.0, le classique qui a conquis les joueurs, ainsi que la Version 2.0, qui ajoute de nouvelles possibilités stratégiques et une expérience de jeu renouvelée. Choisissez votre version préférée ou essayez-les toutes les deux !",
        ],
        "sections": [
            ("Version 1.0", [("En français", "Cs56E26Aig8"), ("En anglais", "pIMgpggw3r8"), ("En espagnol", "9gVtR58QJDI")]),
            ("Version 2.0", [("En français", "Gx506L7XGHk"), ("En anglais", "bdROQ_OJy4o"), ("En espagnol", "m1KRwC4Z9SE")]),
            ("Dance Miss Cucaracha", [("Découvrez l’univers déjanté de Miss Cucaracha en mouvement. Parce qu’entre deux stratégies de génie, il faut bien fêter sa future victoire ! Prêts à entrer dans la danse ?", "l7__CNqMfXA")]),
        ],
    },
    "videohowtoplay2": {
        "jeu": "Runner 100", "produit": "runner-100",
        "titre": "Apprendre à jouer à Runner 100",
        "texte": ["Plongez dans l’intensité de Runner 100 avec nos vidéos explicatives. Apprenez à jongler entre les dés bleus pour avancer et les dés rouges pour freiner vos adversaires. Découvrez comment utiliser le dé vert pour renverser la partie et être le premier à atteindre 100 points !"],
        "sections": [("", [("Français", "8VsoA72GP84"), ("Anglais", "Q8zzwBLMN3s"), ("Espagnol", "-OiFUVfvL_k")])],
    },
    "videohowtoplay3": {
        "jeu": "Dragons Deal", "produit": "dragonsdeal",
        "titre": "Apprendre à jouer à Dragons deal",
        "texte": ["Bientôt disponible"],
        "sections": [],
    },
    "videohowtoplay4": {
        "jeu": "Poulet BBQ", "produit": "poulet-bbq",
        "titre": "Apprendre à jouer à Poulet BBQ",
        "texte": ["Apprenez à maîtriser la température à travers nos vidéos tutoriels. Découvrez quand répondre à la demande et quand flipper le poulet pour sauver votre peau ! Un guide rapide pour accumuler vos 3 jetons Super Chef et enflammer vos soirées:"],
        "sections": [("", [("Français", "_yJz-YwgDBw"), ("Anglais", "MWBM-1k95HE"), ("Espagnol", "jJqNKhuvfNA")])],
    },
}

FAQ = [
    ("Est-il possible de récupérer ma commande en personne à terrebonne ?",
     ["Pour le moment, nous fonctionnons exclusivement par expédition postale afin de garantir un service rapide et uniforme à tous nos clients. Aucun point de ramassage physique n’est disponible. Toutes les commandes sont expédiées en toute sécurité directement à votre porte via Postes Canada."]),
    ("Dans quelles langues les jeux sont-ils disponibles ?",
     ["La majorité de nos titres, incluant Dragons Deal et Miss Cucaracha, sont conçus pour être accessibles à tous. Les composants et les règles sont présentés en français et en anglais. C’est l’option idéale pour les groupes de joueurs bilingues ou pour pratiquer une langue tout en s’amusant !"]),
    ("Quel est le délai de livraison et quand ma commande sera-t-elle expédiée ?",
     ["Nous traitons et expédions les colis du lundi au vendredi. Une fois votre commande confirmée, elle est remise à Postes Canada dans un délai de 24 à 48 heures ouvrables.",
      "<b>Délai de livraison :</b> Comptez 3 à 7 jours ouvrables au total, selon les standards de Postes Canada. Nous ne pouvons pas promettre une date.",
      "<b>Suivi :</b> Si votre envoi a un numéro de suivi, nous vous l’envoyons par courriel dès que votre colis est parti."]),
    ("Où livrez-vous ?",
     ["Nous livrons partout au Canada, avec Postes Canada."] +
     [f"<b>Frais de livraison :</b> 5,99 $ par commande, et la livraison est <b>gratuite dès {SEUIL} d’achat</b> (avant taxes). "
      "Les taxes de votre province sont ajoutées lors de la validation finale de votre panier."]),
    ("Puis-je annuler ma commande une fois qu’elle a été passée ?",
     ["Vous pouvez demander l’annulation de votre commande tant que celle-ci n’a pas encore été remise au transporteur (statut « En cours de traitement »). Une fois le colis expédié, l’annulation n’est plus possible et vous devrez suivre notre procédure de retour.",
      "<b>Remboursement :</b> En cas d’annulation approuvée, le remboursement sera automatiquement effectué sur la méthode de paiement originale utilisée lors de l’achat.",
      "<b>Délais bancaires :</b> Veuillez noter que nous ne sommes pas responsables des délais de traitement de votre institution financière ou de votre fournisseur de carte de crédit. Selon votre banque, il peut s’écouler de 5 à 10 jours ouvrables avant que le remboursement n’apparaisse sur votre relevé."]),
]

CONTACT = {
    "titre": "On fait connaissance ?",
    "texte": "Derrière les dés et les cartes, il y a une équipe de passionnés ! Que tu veuilles saluer ou en savoir plus sur l’univers de notre compagnie, voici comment nous joindre.",
    "adresse": ["Ready Go Game", "10985139 Canada Inc", "Concepteur et manufacturier de jeux de sociétés", "1008 Des Fabricants", "Terrebonne, Qc", "J6Y 2A6"],
    "aide_titre": "Besoin d’un coup de main ?",
    "aide": "Une question sur une règle de jeu, une suggestion ou juste envie de nous dire à quel point ta dernière partie était épique ? Remplis le petit formulaire juste ici !",
}

MAGASINS = {
    "titre": "Où trouver nos Jeux",
    "texte": "Découvrez les dépanneurs où vous allez trouver nos jeux préférés. Cherchez par ville ou filtrez par un point de vente près chez vous.",
    # Même source qu'aujourd'hui : la Google Sheet publiée en CSV que l'utilisateur tient à jour.
    "csv": "https://docs.google.com/spreadsheets/d/e/2PACX-1vROVyW6BWWGu2fRJ2kusIPqhVI_FFWJZ3x0PJkAMSkyJVwz1o5UZyBjUsFuVlLN5YZMaM9idi4y5WHN/pub?output=csv",
}

# Pages légales : (type, texte). Repris mot pour mot.
LEGAL = {
    "condition-dutilisation": ("Condition d’utilisation", [
        ("p", "Ce site est exploité par Ready Go Game. Tout au long du site, les termes « nous », « notre » et « nos » font référence à Ready Go Game. Nous offrons ce site Web, y compris toutes les informations, outils et services disponibles pour vous, l’utilisateur, sous réserve de votre acceptation de tous les termes, conditions, politiques et avis énoncés ici."),
        ("p", "En visitant notre site et/ou en achetant un produit chez nous, vous acceptez d’être lié par les conditions suivantes (« Conditions d’utilisation », « Conditions »), y compris les politiques supplémentaires référencées ici (telles que notre Politique de Retour et notre FAQ)."),
        ("h4", "SECTION 1 – TERMES DE LA BOUTIQUE EN LIGNE"),
        ("p", "En acceptant ces Conditions, vous déclarez avoir l’âge de la majorité dans votre province de résidence (18 ans au Québec). Vous ne pouvez pas utiliser nos jeux à des fins illégales ou non autorisées. Toute violation des termes entraînera la résiliation immédiate de vos services."),
        ("h4", "SECTION 2 – CONDITIONS GÉNÉRALES"),
        ("p", "Nous nous réservons le droit de refuser le service à quiconque pour toute raison et à tout moment. Vous comprenez que votre contenu (à l’exclusion des informations de carte de crédit) peut être transféré sans chiffrement sur divers réseaux. Les informations de carte de crédit sont toujours cryptées lors du transfert."),
        ("h4", "SECTION 3 – MODIFICATIONS DU SERVICE ET DES PRIX"),
        ("p", "Les prix de nos jeux sont sujets à changement sans préavis. Nous nous réservons le droit de modifier ou d’interrompre le Service sans préavis."),
        ("h4", "SECTION 4 – PRODUITS OU SERVICES"),
        ("p", "Certains jeux peuvent être disponibles exclusivement en ligne. Ces produits peuvent avoir des quantités limitées et sont sujets à retour uniquement selon notre Politique de Retour."),
        ("p", "Nous avons fait de notre mieux pour afficher les couleurs et images de nos produits (boîtes de jeux, cartes, plateaux) le plus fidèlement possible, mais nous ne pouvons garantir la précision de l’affichage sur votre écran."),
        ("h4", "SECTION 5 – EXACTITUDE DE LA FACTURATION"),
        ("p", "Nous nous réservons le droit de refuser toute commande. Nous pouvons limiter ou annuler les quantités achetées par personne ou par foyer. En cas de modification ou d’annulation, nous tenterons de vous avertir via le courriel fourni lors de la commande."),
        ("h4", "SECTION 6 – LIENS DE TIERS ET OUTILS"),
        ("p", "Notre boutique utilise des outils tiers (comme Stripe pour le paiement). Nous ne sommes pas responsables de l’examen du contenu ou de l’exactitude des sites tiers vers lesquels nous pourrions diriger nos utilisateurs."),
        ("h4", "SECTION 7 – INFORMATIONS PERSONNELLES"),
        ("p", "Votre soumission d’informations personnelles sur la boutique est régie par notre Politique de Confidentialité."),
        ("h4", "SECTION 8 – ERREURS ET OMISSIONS"),
        ("p", "Il peut arriver que des informations sur notre site contiennent des erreurs typographiques ou des inexactitudes concernant les descriptions de produits, les prix, les promotions ou la disponibilité. Nous nous réservons le droit de corriger toute erreur et d’annuler des commandes si une information est inexacte, même après que vous ayez passé commande."),
        ("h4", "SECTION 9 – UTILISATIONS INTERDITES"),
        ("p", "Il vous est interdit d’utiliser le site pour : (a) des fins illégales ; (b) enfreindre les lois provinciales ou fédérales ; (c) violer nos droits de propriété intellectuelle (copie ou reproduction de nos jeux sans autorisation) ; (d) transmettre des virus ou codes malveillants."),
        ("h4", "SECTION 10 – EXCLUSION DE GARANTIES ET LIMITATION DE RESPONSABILITÉ"),
        ("p", "Nous ne garantissons pas que votre utilisation de notre service sera ininterrompue ou sans erreur. En aucun cas Ready Go Game, nos administrateurs ou employés ne peuvent être tenus responsables de toute perte, réclamation, ou dommage indirect résultant de votre utilisation du service ou de l’achat de nos produits."),
        ("h4", "SECTION 12 – LOI APPLICABLE"),
        ("p", "Les présentes conditions d’utilisation et tous les accords par lesquels nous vous fournissons des services sont régis et interprétés conformément aux lois en vigueur au Québec, Canada."),
        ("h4", "SECTION 13 – INFORMATIONS DE CONTACT"),
        ("p", "Toute question concernant les Conditions d’utilisation doit nous être envoyée à l’adresse suivante : <a href=\"mailto:danygamecollection@gmail.com\">danygamecollection@gmail.com</a>"),
    ]),
    # Mise à jour du 04/12/2026 (site en code) : Stripe au lieu de WooCommerce/PayPal, plus de Google Analytics, aucun témoin.
    "politique-de-confidentialite": ("Politique De Confidentialité", [
        ("p", "Cette politique de confidentialité décrit la manière dont vos informations personnelles sont collectées, utilisées et partagées lorsque vous visitez ou effectuez un achat sur danygamecollection.com (le « Site »)."),
        ("p", "<b>Dernière mise à jour :</b> 29 décembre 2026."),
        ("h4", "1. Informations personnelles que nous recueillons"),
        # 22/12 : le pixel de Meta (« Dany Game »), seulement avec l'accord du bandeau « Témoins » (assets/pixel.js, api/_pub.js)
        ("p", "<b>Témoins publicitaires de Meta (Facebook, Instagram) : seulement avec votre accord.</b> Si vous cliquez « Accepter » dans le bandeau « Témoins », le pixel de Meta se charge pour mesurer nos publicités : jeux regardés, ajouts au panier, début du paiement et achat (montant et produits achetés). Si vous avez accepté et que vous achetez, nous transmettons aussi cet achat à Meta depuis notre serveur, avec votre nom, votre courriel, votre téléphone et votre adresse sous forme hachée (illisible), pour relier l’achat à la publicité ; ces données sont traitées par Meta, hors Québec. Si vous refusez, ou tant que vous n’avez rien choisi, rien n’est chargé ni transmis à Meta. Vous pouvez changer d’avis en tout temps avec le lien « Témoins » en bas de page."),
        # 29/12 (Sam) : TikTok, seulement si le bandeau le nomme et que la personne accepte (assets/pixel.js, api/_pub.js)
        ("p", "<b>Témoins publicitaires de TikTok : seulement avec votre accord.</b> Lorsque le bandeau « Témoins » nomme TikTok et que vous cliquez « Accepter », le pixel de TikTok se charge aussi, pour les mêmes mesures que Meta : jeux regardés, ajouts au panier, début du paiement et achat (montant et produits achetés). Si vous avez accepté et que vous achetez, nous transmettons aussi cet achat à TikTok depuis notre serveur, avec votre courriel et votre téléphone sous forme hachée (illisible), votre adresse IP et votre navigateur, pour relier l’achat à la publicité ; ces données sont traitées par TikTok, hors Québec. Un accord donné avant que TikTok soit nommé dans le bandeau ne vaut pas pour TikTok : le bandeau vous est présenté de nouveau. Si vous refusez, ou tant que vous n’avez rien choisi, rien n’est chargé ni transmis à TikTok. Aucun autre outil de mesure d’un tiers (comme Google Analytics) n’est utilisé."),
        ("p", "Pour savoir quelles pages sont utiles, nous comptons les visites de façon anonyme avec notre propre outil : un numéro tiré au hasard est gardé dans votre navigateur (stockage local, pas un témoin), et nous recevons seulement la page vue, le type d’appareil (téléphone, tablette ou ordinateur), le site d’où vous venez, et les étapes du panier (ajout, paiement, achat). Nous ne recevons ni votre nom, ni votre courriel, ni votre adresse IP. Vous pouvez effacer ce numéro à tout moment en vidant les données du site dans votre navigateur."),
        ("p", "Lorsque vous visitez le Site, notre hébergeur enregistre des fichiers journaux techniques (adresse IP, type de navigateur, page demandée, horodatage) pour assurer la sécurité et le bon fonctionnement du Site. Ces journaux sont conservés pour une courte durée et ne servent pas à vous profiler."),
        ("p", "Votre panier est gardé uniquement dans votre navigateur (stockage local de votre appareil) : il ne nous est transmis qu’au paiement, ou si vous nous demandez de le garder par courriel (voir plus bas)."),
        ("p", "Lorsque vous effectuez un achat, nous recueillons votre nom, votre adresse de livraison, votre courriel et votre numéro de téléphone. Vos informations de paiement sont saisies directement chez Stripe : nous n’y avons jamais accès. (Ces données sont appelées « Informations de commande »)."),
        ("p", "Lorsque vous nous écrivez avec le formulaire de contact, nous recevons votre nom, votre courriel et votre message, uniquement pour vous répondre."),
        # 28/12 : « Garder mon panier » et les listes « nouveaux jeux » (api/_garde.js, api/_listes.js)
        ("p", "<b>Garder mon panier :</b> si vous cochez la case « Oui, rappelez-moi mon panier par courriel », nous gardons chez Brevo votre courriel, le contenu de votre panier et la preuve de votre accord (le texte de la case, la date, l’heure et la page), pour vous envoyer 2 rappels au plus. Seulement pour ce rappel, jamais pour des pubs. Tout est effacé après le dernier rappel, ou après 30 jours au plus."),
        ("p", "<b>Nouveaux jeux :</b> si vous cochez la case « Oui, prévenez-moi par courriel quand un nouveau jeu Dany Game sort », nous gardons chez Brevo votre courriel et la preuve de votre accord (le texte de la case, la date, l’heure et la page), pour vous écrire au plus une fois par mois quand un nouveau jeu sort. Quand vous achetez chez nous, votre courriel et la date de votre dernier achat sont aussi gardés chez Brevo : la loi canadienne anti-pourriel nous permet alors de vous écrire au sujet de nos jeux pendant 2 ans après cet achat. Chaque courriel a un lien pour vous désabonner en un clic ; vous pouvez aussi nous écrire STOP."),
        ("p", "Le bouton « Les plus proches de moi » de la page « Où trouver nos jeux » demande votre position à votre appareil, seulement si vous l’acceptez. Le calcul des distances se fait dans votre navigateur : votre position ne nous est jamais envoyée."),
        ("h4", "2. Comment utilisons-nous vos informations personnelles ?"),
        ("p", "Nous utilisons les Informations de commande pour :"),
        ("ul", ["Traiter vos paiements et organiser l’expédition via Postes Canada.", "Vous envoyer vos factures et confirmations de commande.", "Communiquer avec vous et détecter les risques de fraude."]),
        ("p", "<b>Marketing et communications :</b> Nous ne vous envoyons des promotions ou des nouvelles sur nos jeux qu’avec votre consentement : celui que vous donnez en cochant une case, ou, pendant 2 ans après un achat, celui que la loi canadienne anti-pourriel reconnaît aux clients. Vous pouvez retirer ce consentement à tout moment en cliquant sur le lien ‘Se désabonner’ présent en bas de chacun de nos envois, ou en nous contactant directement."),
        ("h4", "3. Partage de vos informations personnelles"),
        ("p", "Nous partageons vos informations seulement avec les fournisseurs qui nous aident à faire fonctionner la boutique, et seulement ce qui leur est nécessaire :"),
        ("ul", ["<b>Stripe :</b> pour traiter vos paiements de manière sécurisée (carte, Apple Pay, Google Pay et les autres moyens offerts par Stripe) et calculer les taxes.",
                "<b>Brevo :</b> pour vous envoyer vos reçus et nos réponses par courriel, et garder les listes décrites à la section 1 (paniers gardés, nouveaux jeux, acheteurs).",
                # 22/12 (Lucas, QG 1750) : la liste des destinataires complète (Loi 25)
                "<b>Google (Google Sheets) :</b> notre registre des commandes, pour préparer et suivre les envois (numéro de commande, produits, montants, nom, adresse, courriel, téléphone).",
                "<b>Meta (Facebook, Instagram) :</b> seulement si vous avez accepté les témoins publicitaires : les étapes d’achat et, pour un achat, vos coordonnées sous forme hachée (voir la section 1).",
                "<b>TikTok :</b> seulement si vous avez accepté les témoins publicitaires dans un bandeau qui nomme TikTok : les étapes d’achat et, pour un achat, votre courriel et votre téléphone sous forme hachée (voir la section 1).",
                "<b>Postes Canada et notre service d’expédition :</b> pour livrer votre colis (nom, adresse, téléphone).",
                "<b>Vercel :</b> l’hébergement du Site.",
                "<b>YouTube :</b> les vidéos « Comment jouer » ne se chargent que lorsque vous cliquez dessus ; YouTube applique alors sa propre politique de confidentialité.",
                "<b>Autorités légales :</b> Uniquement si la loi nous y oblige pour protéger nos droits."]),
        ("p", "Certains de ces fournisseurs peuvent conserver des données à l’extérieur du Québec. Nous ne vendons jamais vos informations personnelles."),
        ("h4", "4. Vos droits"),
        ("p", "En tant que résident du Québec, vous disposez de droits spécifiques concernant vos informations personnelles :"),
        ("ul", ["<b>Droit d’accès et de rectification :</b> Vous pouvez demander l’accès aux informations que nous détenons sur vous et demander leur correction.", "<b>Droit à l’effacement :</b> Vous pouvez demander la suppression de vos données personnelles (sous réserve de nos obligations légales de conservation pour les taxes).", "<b>Droit de retrait du consentement :</b> Vous pouvez retirer votre consentement à la collecte de données à tout moment."]),
        ("h4", "5. Conservation des données"),
        ("p", "Lorsque vous passez une commande sur le Site, nous conservons vos Informations de commande dans nos dossiers à des fins administratives et fiscales, à moins que vous ne nous demandiez de les supprimer."),
        ("h4", "6. Sécurité (SSL)"),
        ("p", "Toutes les transactions sont sécurisées par un certificat SSL (HTTPS). Vos informations de paiement ne sont jamais stockées sur nos serveurs ; elles sont gérées par Stripe, un processeur de paiement certifié."),
        ("h4", "7. Responsable de la protection des données"),
        ("p", "Conformément à la Loi 25, le responsable de la protection des renseignements personnels chez Ready Go Game est le propriétaire de l’entreprise."),
        ("h4", "8. Contactez-nous"),
        ("p", "Pour plus d’informations ou pour exercer vos droits, contactez-nous par courriel à : <a href=\"mailto:danygamecollection@gmail.com\">danygamecollection@gmail.com</a>"),
    ]),
    "politique-de-retour": ("Politique de retour et de remboursement", [
        ("p", "Chez Ready Go Game , nous voulons que vous soyez entièrement satisfait de vos nouveaux jeux de société. Si vous changez d’idée, voici notre procédure de retour simple et transparente."),
        ("h4", "Délai de retour"),
        ("p", "Vous disposez d’un délai de 21 jours suivant la date d’expédition de votre commande pour initier une demande de retour. Passé ce délai, nous ne pourrons malheureusement plus accepter le retour ou procéder à un remboursement."),
        ("h4", "État du produit (État original)"),
        ("p", "Pour être admissible à un remboursement, le produit doit être retourné dans son état original :"),
        ("ul", ["Le jeu doit être neuf et scellé (sous le film plastique original).", "La boîte ne doit présenter aucune bosse, déchirure ou marque d’usure.", "Tout produit retourné ouvert, utilisé ou endommagé ne pourra pas être remboursé intégralement, car il ne peut plus être revendu comme neuf."]),
        ("h4", "Frais d’expédition de retour"),
        ("p", "Les frais d’expédition pour le retour sont à la charge exclusive du client. Nous vous recommandons d’utiliser un service d’expédition avec numéro de suivi (comme Postes Canada), car nous ne pouvons pas garantir la réception de votre colis de retour."),
        ("h4", "Processus d’inspection et de remboursement"),
        ("p", "Une fois votre colis reçu à notre entrepôt de Terrebonne:"),
        ("ul", ["<b>Inspection :</b> Notre équipe effectuera une inspection du produit pour valider son état.", "<b>Validation :</b> Le remboursement sera traité en fonction de l’état du produit constaté lors de l’inspection.", "<b>Émission :</b> Si le retour est approuvé, le remboursement sera effectué sur la méthode de paiement originale."]),
        ("h4", "Délais bancaires"),
        ("p", "Veuillez noter que le délai de traitement de votre remboursement dépend de votre institution financière. Une fois que nous avons émis le remboursement de notre côté, il peut s’écouler entre 5 et 10 jours ouvrables avant que les fonds n’apparaissent sur votre compte de carte de crédit."),
        ("h4", "Comment effectuer un retour ?"),
        ("p", "Pour débuter une procédure de retour, veuillez nous contacter par courriel à <a href=\"mailto:danygamecollection@gmail.com\">danygamecollection@gmail.com</a> avec votre numéro de commande. Nous vous transmettrons alors l’adresse postale pour l’expédition."),
    ]),
}


# 22/12 (l'utilisateur, QG 1725 et 1729) : pages d'arrivée des PUBS, une par jeu, à /jouer/<slug>/ (noindex, hors menu).
# Tout est VRAI et sourcé (Lucas, QG 1728) : contenu de la boîte mot pour mot du règlement. « joueurs » et « duree » :
# ceux de la fiche du jeu (PRODUITS), lus sur les boîtes imprimées et confirmés par l'utilisateur le 22/12 (QG 1759).
# « etapes » : comment on joue en 3 images, phrases tirées de la description du jeu ci-dessus.
PUBS = {
    "runner-100": {
        "accroche": "Le duel de dés où chaque lancer compte : le premier à 100 points gagne.",
        "etapes": [
            ("jouer-runner-des", "Lance les dés", "Les dés bleus te propulsent vers l’avant. Les dés rouges te freinent."),
            ("jouer-runner-defi", "Le dé vert, c’est le défi", "Il active les cartes Défi : bonus en solo ou duel direct contre un adversaire."),
            ("jouer-runner-100", "Premier à 100 points", "Note tes points sur la feuille de pointage. Le premier à 100 gagne\u00a0!"),
        ],
        "boite": ["3 dés bleus", "3 dés rouges", "1 dé vert", "10 cartes Défi", "Fiches de pointage", "1 feuillet de règlement"],
    },
    "dragonsdeal": {
        "accroche": "Bâtis ton empire, vole tes adversaires : le premier à 2\u00a0000\u00a0000\u00a0$ devient le Maître des Dragons du Deal.",
        "etapes": [
            ("jouer-dragons-demande", "Les dés de la demande", "Ils activent un des 8 secteurs : saisis la meilleure occasion au bon moment."),
            ("jouer-dragons-acheter", "Achète des entreprises", "Réussis tes lancers de dés réguliers (chiffres pairs). Mode un coup ou deux coups : à toi de choisir."),
            ("jouer-dragons-strategie", "Protège ton empire", "Tes adversaires tenteront de te voler. Le premier à 2\u00a0000\u00a0000\u00a0$ gagne\u00a0!"),
        ],
        "boite": ["3 dés de la demande", "2 dés réguliers", "1 jeton Stratégie", "1 mini planchette", "30 cartes Entreprise (8 catégories)", "1 feuillet de règlement"],
    },
    "miss-cucaracha": {
        "accroche": "Le jeu d’ambiance plein d’humour : 9 animaux aux pouvoirs uniques, le plus malin atteint 1\u00a0000 points.",
        "etapes": [
            ("jouer-miss-animaux", "9 animaux, 9 pouvoirs", "Chaque personnage a une force spéciale et une valeur stratégique différente."),
            ("jouer-miss-pouvoir", "Ruse et audace", "Décisions audacieuses et retournements surprenants, pour petits et grands."),
            ("jouer-miss-1000", "Premier à 1\u00a0000 points", "Note tes points sur la feuille de pointage. Le plus malin gagne\u00a0!"),
        ],
        "boite": ["25 cartes animales", "Feuilles de pointage", "1 feuillet de règlement"],
    },
}
