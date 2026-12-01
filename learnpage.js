// Easiest heroes that are winning, for the beginner guide.
(function () {
  "use strict";
  var el = document.getElementById("learn-heroes"), D = window.DL, easy = {};
  ((window.TIERS || {}).tiers || []).forEach(function (t) { if (t[0] === "F" || t[0] === "D") t[2].forEach(function (h) { easy[h[0]] = t[0]; }); });
  function wr(h) { return 100 * h.wins / h.matches; }
  el.innerHTML = D.snap.heroes.filter(function (h) { return easy[h.name] && h.matches; }).sort(function (a, b) { return (easy[a.name] === "F" ? 0 : 1) - (easy[b.name] === "F" ? 0 : 1) || wr(b) - wr(a); }).slice(0, 5).map(function (h, i) {
    return '<li><a href="guide.html#' + D.slug(h.name) + '"><span class="n">' + (i + 1) + "</span>" + D.heroImg(h.id) + '<span class="who"><b>' + D.esc(h.name) + "</b><span>tier " + easy[h.name] + " · " + wr(h).toFixed(1) + "% win</span></span></a></li>";
  }).join("");
})();
