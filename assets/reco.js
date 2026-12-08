/* Les recommandations (rangée horizontale du panneau panier ET de la fiche d'un jeu) — 07/12, l'utilisateur :
   MÉLANGE ALTERNÉ peluche, jeu, peluche, jeu… en commençant par une peluche ; jamais deux du même type à la suite tant
   que les deux types existent ; ce qui reste d'un seul type va à la fin. On exclut les articles déjà dans le panier
   (et le jeu de la fiche). Peluches : ordre du catalogue.
   08/12 (l'utilisateur) : les JEUX dans un ordre ALÉATOIRE à chaque affichage de la page. Le tirage est fait UNE fois
   par page : le panneau et la fiche montrent le même ordre, et la rangée ne se mélange pas à chaque « + » du panier.
   DGReco.ordre(catalogue, panier, sauf, hasard?) → [ids] ; hasard = fonction () → [0, 1[ (Math.random par défaut). */
(function (racine) {
  "use strict";
  var rang = {};                                   // le tirage de cette page : id du jeu → place
  function place(k, hasard) { if (!(k in rang)) rang[k] = (hasard || Math.random)(); return rang[k]; }
  function ordre(cat, art, sauf, hasard) {
    cat = cat || {}; art = art || {};
    var ok = function (k) { return cat[k] && cat[k].stock !== false && !(art[k] > 0) && k !== sauf; };
    var cles = Object.keys(cat).filter(ok);
    var pel = cles.filter(function (k) { return cat[k].type === "peluche"; });
    var jeux = cles.filter(function (k) { return cat[k].type !== "peluche"; })
      .sort(function (a, b) { return place(a, hasard) - place(b, hasard); });
    var sortie = [];
    for (var i = 0; i < Math.max(pel.length, jeux.length); i++) {
      if (i < pel.length) sortie.push(pel[i]);
      if (i < jeux.length) sortie.push(jeux[i]);
    }
    return sortie;
  }
  var esc = function (t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var argent = function (c) { return (c / 100).toFixed(2).replace(".", ",") + " $"; };
  // Une carte de la rangée. Peluche : photo 1 (seule) + photo 2 (avec un enfant) superposées ; la 2e apparaît en fondu
  // (alternance sur la fiche), tout de suite au survol de la souris ou au toucher. Jeu : sa boîte, sans changement.
  // pel = { prix, avant } donné par le serveur (null : prix pas encore connu, on n'en affiche pas).
  // 07/12 (l'utilisateur) : la photo et le nom mènent à la FICHE : un jeu → sa fiche Dany Game ; une peluche → sa page
  // sur popndance.com (nouvel onglet ; on ne vend pas de peluche hors du panier Dany Game). « Ajouter » reste à part.
  function lien(k, c) {
    return c.type === "peluche"
      ? { href: "https://www.popndance.com/compagnon-" + encodeURIComponent(k.replace(/^peluche-/, "")) + ".html", dehors: true }
      : { href: "/produit/" + encodeURIComponent(k) + "/", dehors: false };
  }
  function carte(k, cat, pel) {
    var c = cat[k], peluche = c.type === "peluche", l = lien(k, c);
    var px = peluche ? (pel && pel.prix ? (pel.avant ? "<s>" + argent(pel.avant) + "</s> " : "") + "<b>" + argent(pel.prix) + "</b>" : "")
      : "<b>" + argent(c.prix) + "</b>";
    var a = ' href="' + esc(l.href) + '"' + (l.dehors ? ' target="_blank" rel="noopener"' : "");
    var nom = esc(c.nom.replace(/^Peluche /, ""));
    return '<div class="fp-c' + (peluche ? " pel" : " jeu") + '" data-pel="' + esc(k) + '"><a class="fp-ph" data-fiche' + a + ' aria-label="Voir ' + esc(c.nom) + '">' +
      '<img class="a" src="' + esc(c.image) + '" alt="" width="480" height="480" loading="lazy" decoding="async">' +
      (peluche && c.photo ? '<img class="b" src="' + esc(c.photo) + '" alt="" width="480" height="480" loading="lazy" decoding="async">' : "") +
      '</a><a class="fp-nom" data-fiche' + a + "><b>" + nom + "</b></a><small>" + esc(peluche ? c.titre || "" : "Jeu de société") + "</small>" +
      '<a class="voir" data-fiche' + a + ">Voir" + (l.dehors ? " ↗" : "") + "</a>" +
      '<span class="px" data-px>' + px + "</span>" +
      '<button type="button" class="btn ' + (peluche ? "rose " : "") + 'petit" data-reco-ajout="' + esc(k) + '">Ajouter</button><span class="deja" role="status"></span></div>';
  }
  // 08/12 (l'utilisateur : la fiche PAREILLE au panier) : le changement d'image des peluches, le même partout (panneau
  // et fiche), même quand la rangée est redessinée. Une horloge pour toute la page : chaque carte change toutes les
  // ALTERNANCE_MS, décalée de DECALAGE_MS sur sa voisine ; pas pendant le survol de la souris, ni page cachée ; moins
  // d'animations : la photo avec l'enfant, fixe.
  var ALTERNANCE_MS = 3500, DECALAGE_MS = 700, horloge = null;
  function animer() {
    if (horloge || typeof document === "undefined") return;
    var calme = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches, tic = 0, pas = ALTERNANCE_MS / DECALAGE_MS;
    horloge = setInterval(function () {
      tic++;
      if (document.hidden) return;
      document.querySelectorAll(".rang-h").forEach(function (r) {
        [].slice.call(r.querySelectorAll(".fp-c.pel")).forEach(function (c, i) {
          if (calme) { c.classList.add("alt"); return; }
          if ((tic + pas - (i % pas)) % pas !== 0 || c.matches(":hover") || c.classList.contains("voir2")) return;
          c.classList.toggle("alt");
        });
      });
    }, DECALAGE_MS);
  }
  racine.DGReco = { ordre: ordre, carte: carte, lien: lien, animer: animer, ALTERNANCE_MS: ALTERNANCE_MS, DECALAGE_MS: DECALAGE_MS };
})(typeof window !== "undefined" ? window : this);
