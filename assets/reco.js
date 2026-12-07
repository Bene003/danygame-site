/* Les recommandations (rangée horizontale du panneau panier ET de la fiche d'un jeu) — 07/12, l'utilisateur :
   MÉLANGE ALTERNÉ peluche, jeu, peluche, jeu… en commençant par une peluche ; jamais deux du même type à la suite tant
   que les deux types existent ; ce qui reste d'un seul type va à la fin. On exclut les articles déjà dans le panier
   (et le jeu de la fiche). Ordre STABLE : celui du catalogue, jamais de hasard.
   Fonction pure, sans page : DGReco.ordre(catalogue, panier, sauf) → [ids]. */
(function (racine) {
  "use strict";
  function ordre(cat, art, sauf) {
    cat = cat || {}; art = art || {};
    var ok = function (k) { return cat[k] && cat[k].stock !== false && !(art[k] > 0) && k !== sauf; };
    var cles = Object.keys(cat).filter(ok);
    var pel = cles.filter(function (k) { return cat[k].type === "peluche"; });
    var jeux = cles.filter(function (k) { return cat[k].type !== "peluche"; });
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
  racine.DGReco = { ordre: ordre, carte: carte, lien: lien };
})(typeof window !== "undefined" ? window : this);
