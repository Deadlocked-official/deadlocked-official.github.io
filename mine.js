// "My heroes" on the home page: win rate, build and patch changes for the heroes you pick. Saved in this browser only.
(function () {
  "use strict";
  var el = document.getElementById("mine"); if (!el) return;
  var snap = window.SNAPSHOT || { heroes: [] }, H = (window.HISTORY || {}).weeks || [], C = window.CHANGES || {}, P = ((window.PATCHES || {}).patches || [])[0], ITEMS = window.ITEMS || {}, T = (window.TIERS || {}).tiers || [];
  var KEY = "deadlocked-mine", byId = {}, mine = [], editing = false;
  snap.heroes.forEach(function (h) { byId[h.id] = h; });
  try { mine = (JSON.parse(localStorage.getItem(KEY) || "[]") || []).filter(function (id) { return byId[id]; }); } catch (e) { mine = []; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function slug(n) { return n.toLowerCase().replace(/&/g, "and").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function img(h) { return '<img src="' + esc(h.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'; }
  function names(ids) { return ids.map(function (i) { return ITEMS[i] ? esc(ITEMS[i][0]) : null; }).filter(Boolean).slice(0, 3).join(", ") + (ids.length > 3 ? " and " + (ids.length - 3) + " more" : ""); }

  function card(id) {
    var h = byId[id], s = slug(h.name), lines = [], wr = h.matches ? 100 * h.wins / h.matches : null;
    var a = H[H.length - 1], b = H[H.length - 2], d = a && b && a.all[id] && b.all[id] ? a.all[id][0] - b.all[id][0] : null, tier = "";
    T.forEach(function (t) { t[2].forEach(function (x) { if (x[0] === h.name) tier = t[0]; }); });
    lines.push('<li><b>' + (wr == null ? "–" : wr.toFixed(1) + "% win") + "</b>" + (d != null ? ' <span class="' + (d >= 0 ? "up" : "down") + '">' + (d >= 0 ? "+" : "") + d.toFixed(1) + " last week</span>" : "") + (tier ? " · skill tier " + tier : "") + "</li>");
    var tm = (C.tiers || []).filter(function (x) { return x[0] === h.name; })[0];
    if (tm) lines.push("<li>Skill tier moved " + tm[1] + " → " + tm[2] + "</li>");
    var bc = (C.builds || []).filter(function (x) { return x[0] === id; })[0];
    if (bc && bc[1].length) lines.push("<li>Build added: " + names(bc[1]) + "</li>");
    if (bc && bc[2].length) lines.push("<li>Build dropped: " + names(bc[2]) + "</li>");
    var pc = P && P.heroes[h.name];
    if (pc) {
      var n = (pc.stats || []).length, f = (pc.stats || [])[0];
      Object.keys(pc.abilities || {}).forEach(function (k) { n += pc.abilities[k].length; if (!f) f = [k + " " + pc.abilities[k][0][0], pc.abilities[k][0][1], pc.abilities[k][0][2]]; });
      if (f) lines.push("<li>Latest patch: " + esc(f[0]) + " " + esc(f[1]) + " → " + esc(f[2]) + (n > 1 ? ' <a href="patches.html">+' + (n - 1) + " more</a>" : "") + "</li>");
    }
    return '<article class="mine-card"><a href="guide.html#' + s + '">' + img(h) + '</a><div><h3>' + esc(h.name) + '</h3><ul>' + lines.join("") + '</ul><p><a href="guide.html#' + s + '">Guide</a> · <a href="builds.html#' + s + '">Build</a> · <a href="trends.html#' + s + '">Trend</a> · <a href="counter.html#' + s + '">Counter items</a></p></div></article>';
  }
  function draw() {
    var html = '<div class="block-head"><h2>My heroes</h2><button type="button" class="btn ghost small" id="mine-edit">' + (editing ? "Done" : mine.length ? "Change" : "Pick heroes") + "</button></div>";
    if (editing) html += '<p class="note">Pick up to 6. Saved in this browser only.</p><div class="picker">' + snap.heroes.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (h) { var on = mine.indexOf(h.id) >= 0; return '<button type="button" class="pick' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-mine="' + h.id + '">' + img(h) + "<span>" + esc(h.name) + "</span></button>"; }).join("") + "</div>";
    else html += mine.length ? '<div class="mine-grid">' + mine.map(card).join("") + "</div>" : '<p class="note">Pick the heroes you play to see their win rate, build changes and patch changes here.</p>';
    el.innerHTML = html;
  }
  el.addEventListener("click", function (e) {
    var b = e.target.closest("[data-mine]");
    if (e.target.id === "mine-edit") { editing = !editing; draw(); document.getElementById("mine-edit").focus(); return; }
    if (!b) return;
    var id = +b.dataset.mine, i = mine.indexOf(id);
    if (i >= 0) mine.splice(i, 1); else if (mine.length < 6) mine.push(id); else return;
    try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch (x) { /* storage blocked */ }
    draw();
    var again = el.querySelector('[data-mine="' + id + '"]'); if (again) again.focus();
  });
  draw();
})();
