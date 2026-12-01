(function () {
  "use strict";
  var D = window.DL, esc = D.esc, DB = (window.ITEMDB || {}).items || {}, B = (window.BUILDS || {}).builds || {};
  var heroSel = document.getElementById("k-hero"), picker = document.getElementById("k-picker"), out = document.getElementById("k-out"), teamEl = document.getElementById("k-team");
  var enemies = [], cache = {}, run = 0, DAYS = 21;
  heroSel.innerHTML = D.heroOptions();

  function get(hero, enemy) {
    var since = Math.floor(Date.now() / 1000) - DAYS * 86400, key = hero + ":" + (enemy || "");
    if (!cache[key]) {
      cache[key] = D.getJSON(D.API + "analytics/item-stats?hero_id=" + hero + (enemy ? "&enemy_hero_ids=" + enemy : "") + "&min_matches=50&min_unix_timestamp=" + since);
      cache[key].catch(function () { delete cache[key]; });
    }
    return cache[key];
  }
  function styleOf(id) { return (B[id] || {}).style; }

  // Why an item fits, from its listed stats and flags. Only says things the data shows.
  function reason(id, team) {
    var st = (DB[id] || {}).stats || [], txt = st.join(" | "), eff = (DB[id] || {}).effect || "", r = [];
    var gun = team.filter(function (e) { return styleOf(e) === "Gun"; }).length, spirit = team.filter(function (e) { return styleOf(e) === "Spirit"; }).length;
    if (/^\+?[\d.]+% (Max )?Bullet Resist/.test(txt) || /\| \+?[\d.]+% (Max )?Bullet Resist/.test(txt)) r.push("bullet resist" + (gun ? " (" + gun + " gun " + (gun > 1 ? "builds" : "build") + " on their team)" : ""));
    if (/(^|\| )\+?[\d.]+% (Max )?Spirit Resist/.test(txt)) r.push("spirit resist" + (spirit ? " (" + spirit + " spirit " + (spirit > 1 ? "builds" : "build") + " on their team)" : ""));
    if (/enemy Bullet Resist/.test(txt)) r.push("lowers their bullet resist");
    if (/enemy Spirit Resist/.test(txt)) r.push("lowers their spirit resist");
    if (/heal/i.test(txt) && /-\d+%[^|]*heal/i.test(txt)) r.push("reduces their healing");
    if (/Debuff Resist|Unstoppable/.test(txt) || /unstoppable|purge|dispel/i.test(eff)) r.push("helps against stuns, slows and debuffs");
    return r.slice(0, 2).join("; ");
  }

  function drawPicker() {
    var me = +heroSel.value;
    picker.innerHTML = D.snap.heroes.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (h) {
      var on = enemies.indexOf(h.id) >= 0;
      return '<button type="button" class="pick' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-id="' + h.id + '"' + (h.id === me ? " disabled" : "") + ">" + D.heroImg(h.id) + "<span>" + esc(h.name) + "</span></button>";
    }).join("");
    teamEl.textContent = enemies.length ? "Enemies (" + enemies.length + " of 6): " + enemies.map(function (e) { return D.byId[e].name; }).join(", ") : "Pick up to six enemies below.";
  }

  function update() {
    var me = +heroSel.value, team = enemies.slice(), mine = ++run;
    history.replaceState(null, "", "#" + D.slug(D.byId[me].name) + (team.length ? "/" + team.join(".") : ""));
    drawPicker();
    if (!team.length) { out.innerHTML = ""; return; }
    out.innerHTML = '<p class="note">Checking ' + esc(D.byId[me].name) + " matches against these heroes…</p>";
    Promise.all([get(me)].concat(team.map(function (e) { return get(me, e); }))).then(function (r) {
      if (mine !== run) return;
      var base = {}, score = {};
      r[0].forEach(function (s) { base[s.item_id] = s; });
      function avg(rows) { // win rate over all purchases, so each list is judged against its own normal
        var w = 0, m = 0; rows.forEach(function (s) { if (D.item(s.item_id)) { w += s.wins; m += s.matches; } }); return m ? w / m : 0.5;
      }
      var b0 = avg(r[0]), most = 0;
      r[0].forEach(function (s) { if (D.item(s.item_id)) most = Math.max(most, s.matches); });
      r.slice(1).forEach(function (rows, i) {
        var be = avg(rows);
        rows.forEach(function (s) {
          var g = base[s.item_id], it = D.item(s.item_id);
          if (!g || !it || it.tier < 2 || g.matches < 0.04 * most) return; // skip items this hero hardly ever buys
          // How much better the item does against this enemy than it normally does, beyond the matchup itself.
          var lift = 100 * ((s.wins / s.matches - be) - (g.wins / g.matches - b0));
          var x = score[s.item_id] || (score[s.item_id] = { id: s.item_id, v: 0, by: [], varc: 0 });
          x.v += lift; x.varc += 2500 / s.matches; // chance variation of a win rate, in points squared
          x.by.push([team[i], lift]);
        });
      });
      var rows = Object.keys(score).map(function (k) { return score[k]; });
      rows.forEach(function (x) { var k = x.by.length; x.v /= k; x.se = Math.sqrt(x.varc) / k; x.why = reason(x.id, team); });
      rows.sort(function (a, b) { return b.v - a.v; });
      var good = rows.filter(function (x) { return x.v >= 0.3 && x.v >= 2 * x.se; }).slice(0, 12), bad = rows.filter(function (x) { return x.v <= -0.3 && x.v <= -2 * x.se; }).slice(-5).reverse();
      function li(x) {
        var it = D.item(x.id), best = x.by.slice().sort(function (a, b) { return (b[1] - a[1]) * (x.v >= 0 ? 1 : -1); })[0];
        return '<li><img class="slot-' + it.slot + '" src="' + esc(it.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="nm"><a href="items.html#' + D.slug(it.name) + '">' + esc(it.name) + '</a><small class="why">' +
          (x.why ? esc(x.why.charAt(0).toUpperCase() + x.why.slice(1)) + ". " : "") + (team.length > 1 && Math.abs(best[1]) >= 0.3 ? (x.v >= 0 ? "Best into " : "Worst into ") + esc(D.byId[best[0]].name) + ". " : "") + it.cost.toLocaleString("en-US") + ' souls</small></span><span class="val ' + (x.v >= 0 ? "up" : "down") + '">' + (x.v >= 0 ? "+" : "") + x.v.toFixed(1) + "%</span></li>";
      }
      out.innerHTML = '<div class="duo-cols"><div class="d-block"><h3>Better than usual</h3>' + (good.length ? '<ol class="duo-list">' + good.map(li).join("") + "</ol>" : '<p class="note">No item clearly does better. Stick with the <a href="builds.html#' + D.slug(D.byId[me].name) + '">normal build</a>.</p>') + '</div><div class="d-block"><h3>Worse than usual</h3>' + (bad.length ? '<ol class="duo-list">' + bad.map(li).join("") + "</ol>" : '<p class="note">Nothing clearly does worse here.</p>') + "</div></div>" +
        '<p class="fine">How much more ' + esc(D.byId[me].name) + " wins with the item against these heroes than with the same item in all games, after removing how hard the matchups are. Averaged over the enemies you picked, all ranks, last " + DAYS + " days. Only items the hero really buys, and only differences clearly bigger than chance, are shown. These are small nudges: build your core first.</p>";
    }).catch(function () { if (mine === run) out.innerHTML = '<p class="note">Live item data couldn\'t be reached. Try again in a minute.</p>'; });
  }

  picker.addEventListener("click", function (e) {
    var b = e.target.closest("[data-id]"); if (!b) return;
    var id = +b.dataset.id, i = enemies.indexOf(id);
    if (i >= 0) enemies.splice(i, 1); else if (enemies.length < 6) enemies.push(id);
    update();
  });
  heroSel.addEventListener("change", function () { enemies = enemies.filter(function (e) { return e !== +heroSel.value; }); update(); });
  document.getElementById("k-clear").addEventListener("click", function () { enemies = []; update(); });
  var parts = location.hash.slice(1).split("/"), h = D.bySlug[parts[0]];
  if (h) heroSel.value = h.id;
  if (parts[1]) enemies = parts[1].split(".").map(Number).filter(function (id) { return D.byId[id] && id !== +heroSel.value; }).slice(0, 6);
  update();
})();
