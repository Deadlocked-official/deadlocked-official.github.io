(function () {
  "use strict";
  var D = window.DL, esc = D.esc, DB = (window.ITEMDB || {}).items || {}, G = (window.GUIDES || {}).heroes || {};
  var lvl = document.getElementById("c-lvl"), heroSel = document.getElementById("c-hero"), hp = document.getElementById("c-hp"), res = document.getElementById("c-res"), sres = document.getElementById("c-sres"), tgt = document.getElementById("c-target");
  var picks = document.getElementById("c-items"), out = document.getElementById("c-out"), abil = document.getElementById("c-abil");
  var chosen = [], ups = {};
  // Items that change gun or ability damage.
  var GUN = /^[+-][\d.]+% (Weapon Damage|Fire Rate|Max Ammo|enemy Bullet Resist)$/, SPI = /^[+-][\d.]+%? Spirit Power$|^-[\d.]+% enemy Spirit Resist$/;
  var useful = Object.keys(DB).filter(function (id) { return D.item(id) && (DB[id].stats || []).some(function (s) { return GUN.test(s) || SPI.test(s); }); }).map(Number)
    .sort(function (a, b) { var x = D.item(a), y = D.item(b); return x.tier - y.tier || x.name.localeCompare(y.name); });

  heroSel.innerHTML = D.heroOptions();
  tgt.innerHTML = '<option value="">Custom</option>' + D.snap.heroes.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (h) {
    return G[h.id] && G[h.id].stats ? '<option value="' + h.id + '">' + esc(h.name) + "</option>" : "";
  }).join("");

  function drawPicks() {
    picks.innerHTML = useful.map(function (id) {
      var i = D.item(id), s = (DB[id].stats || []).filter(function (x) { return GUN.test(x) || SPI.test(x); }), on = chosen.indexOf(id) >= 0;
      return '<label class="c-item' + (on ? " on" : "") + '"><input type="checkbox" value="' + id + '"' + (on ? " checked" : "") + ">" + D.itemImg(id) + '<span class="nm">' + esc(i.name) + "<small>" + esc(s.join(" · ")) + "</small></span></label>";
    }).join("");
  }

  function row(label, a, b, fmt, better) {
    var cls = Math.abs(b - a) < 1e-6 ? "" : (better === "low" ? b < a : b > a) ? "up" : "down";
    return "<tr><td>" + label + '</td><td class="num">' + fmt(a) + '</td><td class="num ' + cls + '">' + fmt(b) + "</td></tr>";
  }

  // Spirit power: level-ups, then flat item bonuses, then percent bonuses on the total.
  function spirit(h, ids, L) {
    var s = D.sumStats(ids);
    return { base: (h.stats.sp_lvl || 0) * L, sp: ((h.stats.sp_lvl || 0) * L + (s["Spirit Power"] || 0)) * (1 + (s["Spirit Power %"] || 0) / 100), shred: -(s["enemy Spirit Resist %"] || 0) };
  }
  function abilities(h, L) {
    var SR = +sres.value || 0, a = spirit(h, [], L), b = spirit(h, chosen, L), hidden = false;
    var ra = 1 - Math.max(-1, Math.min(0.9, SR / 100)), rb = 1 - Math.max(-1, Math.min(0.9, (SR - b.shred) / 100));
    var rows = "";
    (h.kit || []).forEach(function (k, n) {
      (k.dmg || []).forEach(function (d, j) {
        var t = ups[n] == null ? 3 : ups[n], base = d[1], sc = d[2], odd = false;
        d[3].forEach(function (u) { if (u[0] <= t) { if (u[3]) odd = true; base += u[1]; sc += u[2]; } });
        if (odd) hidden = true;
        if (!base && !sc) return;
        var va = (base + sc * a.sp) * ra, vb = (base + sc * b.sp) * rb;
        rows += "<tr><td>" + (j ? "" : esc(k.name)) + "</td><td>" + esc(d[0]) + (odd ? " *" : "") + '</td><td class="num">' + (+base.toFixed(1)) + (sc ? " + " + (+sc.toFixed(2)) + " × spirit" : "") + '</td><td class="num">' + va.toFixed(0) + '</td><td class="num ' + (vb > va + 0.5 ? "up" : vb < va - 0.5 ? "down" : "") + '">' + vb.toFixed(0) + "</td></tr>";
      });
    });
    var sel = (h.kit || []).map(function (k, n) {
      if (!(k.dmg || []).length) return "";
      var t = ups[n] == null ? 3 : ups[n];
      return "<label>" + esc(k.name) + ' <select data-up="' + n + '">' + [0, 1, 2, 3].map(function (v) { return '<option value="' + v + '"' + (v === t ? " selected" : "") + ">" + (v ? "Upgrade " + v : "No upgrades") + "</option>"; }).join("") + "</select></label>";
    }).join("");
    abil.innerHTML = rows ? '<p class="note">Spirit power: <b>' + b.sp.toFixed(0) + "</b> (" + a.base.toFixed(0) + " from level-ups)</p>" + '<div class="controls">' + sel + '</div><div class="table-scroll"><table class="ledger"><thead><tr><th>Ability</th><th>Damage</th><th class="num">Formula</th><th class="num">No items</th><th class="num">Your items</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<p class="fine">One hit, tick or second of each listed spirit damage. Damage based on the target\'s health, gun damage from abilities, and item procs aren\'t included.' + (hidden ? " * An upgrade that multiplies this damage isn't included." : "") + "</p>"
      : '<p class="note">No listed spirit damage for this hero.</p>';
  }

  function calc() {
    var h = G[heroSel.value], L = +lvl.value;
    if (!h || !h.weapon) { out.innerHTML = '<p class="note">No weapon data for this hero.</p>'; abil.innerHTML = ""; return; }
    var w = h.weapon, H = Math.max(1, +hp.value || 1), R = +res.value || 0;
    var a = D.gun(w, [], R, L), b = D.gun(w, chosen, R, L);
    var n0 = function (v) { return v.toFixed(0); }, n1 = function (v) { return v.toFixed(1); }, s2 = function (v) { return v.toFixed(2) + " s"; }, p = function (v) { return (100 * v).toFixed(0) + "%"; };
    out.innerHTML = '<div class="gstats">' +
      '<div class="gstat"><span>Gun DPS</span><b>' + n0(b.burst) + "<i>was " + n0(a.burst) + "</i></b><small>while shooting</small></div>" +
      '<div class="gstat"><span>With reloads</span><b>' + n0(b.sustained) + "<i>was " + n0(a.sustained) + "</i></b><small>over a long fight</small></div>" +
      '<div class="gstat"><span>Time to kill</span><b>' + b.ttk(H).toFixed(2) + "<i>s</i></b><small>" + H + " health, gun only</small></div>" +
      '<div class="gstat"><span>Magazines</span><b>' + Math.ceil(H / b.magDmg - 1e-9) + "</b><small>to kill, " + n0(b.magDmg) + " damage each</small></div></div>" +
      '<div class="table-scroll"><table class="ledger"><thead><tr><th>' + esc(w.name || "Weapon") + '</th><th class="num">No items</th><th class="num">Your items</th></tr></thead><tbody>' +
      row("Damage per shot", a.perShot, b.perShot, n1) + row("Shots per second", a.rate, b.rate, n1) + row("Magazine", a.clip, b.clip, n0) +
      row("Time to empty magazine", a.magTime, b.magTime, s2) + row("Target's bullet resist", a.resist, b.resist, p, "low") +
      row("Time to kill", a.ttk(H), b.ttk(H), s2, "low") + "</tbody></table></div>" +
      '<p class="fine">Base weapon: ' + n1(w.per_shot) + " damage a shot" + (w.pellets > 1 ? " (" + w.pellets + " pellets)" : "") + ", " + w.shots_per_s + " shots a second, " + w.clip + " bullets, " + w.reload + " s reload, +" + (w.dmg_lvl || 0) + " damage a shot per level. Body shots at close range, every shot hitting. A target hero's health includes its level-ups. Shred from items is counted as always on.</p>";
    abilities(h, L);
    history.replaceState(null, "", "#" + D.slug(D.byId[heroSel.value].name) + (chosen.length ? "/" + chosen.join(".") : ""));
  }

  picks.addEventListener("change", function (e) {
    var id = +e.target.value;
    if (e.target.checked) chosen.push(id); else chosen = chosen.filter(function (c) { return c !== id; });
    e.target.closest("label").classList.toggle("on", e.target.checked);
    calc();
  });
  abil.addEventListener("change", function (e) {
    var n = e.target.dataset.up; if (n == null) return;
    ups[n] = +e.target.value; calc();
    var again = abil.querySelector('[data-up="' + n + '"]'); if (again) again.focus();
  });
  function targetHp() { var g = G[tgt.value]; if (g) hp.value = Math.round(g.stats.health + (g.stats.hp_lvl || 0) * +lvl.value); }
  tgt.addEventListener("change", function () { targetHp(); calc(); });
  lvl.addEventListener("change", function () { targetHp(); calc(); });
  heroSel.addEventListener("change", function () { ups = {}; calc(); });
  hp.addEventListener("input", function () { tgt.value = ""; calc(); });
  [res, sres].forEach(function (el) { el.addEventListener("input", calc); });
  document.getElementById("c-clear").addEventListener("click", function () { chosen = []; drawPicks(); calc(); });

  var parts = location.hash.slice(1).split("/"), h = D.bySlug[parts[0]];
  if (h) heroSel.value = h.id;
  // A link from the build maker brings all its items; only the damage ones matter here.
  if (parts[1]) chosen = parts[1].split(".").map(Number).filter(function (id) { return useful.indexOf(id) >= 0; });
  drawPicks(); calc();
})();
