// Small helpers shared by the Trends, Match, Tools pages.
(function () {
  "use strict";
  var snap = window.SNAPSHOT || { heroes: [] };
  var byId = {}, byName = {};
  snap.heroes.forEach(function (h) { byId[h.id] = h; byName[h.name.toLowerCase()] = h; });
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function slug(name) { return String(name).toLowerCase().replace(/&/g, "and").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  var bySlug = {};
  snap.heroes.forEach(function (h) { bySlug[slug(h.name)] = h; });
  function getJSON(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function heroImg(id, cls) {
    var h = byId[id];
    return h ? '<img class="' + (cls || "") + '" src="' + esc(h.img) + '" alt="' + esc(h.name) + '" loading="lazy" referrerpolicy="no-referrer">' : '<span class="ph">?</span>';
  }
  function item(id) { var it = (window.ITEMS || {})[id]; return it ? { id: +id, name: it[0], slot: it[1], tier: it[2], cost: it[3], img: it[4] } : null; }
  function itemImg(id) {
    var it = item(id);
    return it ? '<img class="slot-' + it.slot + '" src="' + esc(it.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="ph">?</span>';
  }
  function heroOptions(sel) {
    return snap.heroes.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (h) {
      return '<option value="' + h.id + '"' + (h.id === sel ? " selected" : "") + ">" + esc(h.name) + "</option>";
    }).join("");
  }
  // Adds up item stats like "+8% Weapon Damage". Only signed lines count: unsigned ones are active or conditional effects.
  function sumStats(ids) {
    var db = (window.ITEMDB || {}).items || {}, out = {};
    ids.forEach(function (id) {
      ((db[id] || {}).stats || []).forEach(function (s) {
        var m = s.match(/^([+-]\d+(?:\.\d+)?)(%|m|s)?\s+(.+)$/);
        if (!m) return;
        // Some game strings repeat or space out the unit ("+2.5m m Move Speed", "+2.3 % Max Health Regen").
        var unit = m[2] || "", name = m[3], u;
        while ((u = name.match(/^(m|s|%)\s+/))) { unit = unit || u[1]; name = name.slice(u[0].length); }
        var key = name + (unit ? " " + unit : "");
        out[key] = (out[key] || 0) + parseFloat(m[1]);
      });
    });
    return out;
  }
  // Gun damage from a hero's weapon and a list of items. Body shots, close range. boons = level-ups so far.
  function gun(weapon, ids, targetResist, boons) {
    var s = sumStats(ids), wd = (s["Weapon Damage %"] || 0) / 100, fr = (s["Fire Rate %"] || 0) / 100, am = (s["Max Ammo %"] || 0) / 100;
    var shred = -(s["enemy Bullet Resist %"] || 0); // stored as negative numbers
    var resist = Math.max(-1, Math.min(0.9, (targetResist - shred) / 100));
    var perShot = (weapon.per_shot + (weapon.dmg_lvl || 0) * (boons || 0)) * (1 + wd) * (1 - resist);
    var rate = weapon.shots_per_s * (1 + fr), clip = Math.max(1, Math.round(weapon.clip * (1 + am)));
    var burst = perShot * rate, magTime = clip / rate, magDmg = perShot * clip;
    return { wd: wd, fr: fr, am: am, shred: shred, resist: resist, perShot: perShot, rate: rate, clip: clip, burst: burst,
      sustained: magDmg / (magTime + weapon.reload), magDmg: magDmg, magTime: magTime, reload: weapon.reload,
      ttk: function (hp) { var mags = Math.floor(hp / magDmg), rest = hp - mags * magDmg; if (rest <= 0.001) { mags--; rest = magDmg; } return mags * (magTime + weapon.reload) + rest / burst; } };
  }
  // ---- Fresh match history ----
  // The API keeps answers for 5 minutes; a new query string each half minute gets past that, and no-store skips the browser's copy.
  var API = "https://api.deadlock-api.com/v1/";
  function history(id) {
    return fetch(API + "players/" + id + "/match-history?t=" + Math.floor(Date.now() / 30000), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function agoText(t) {
    var s = Date.now() / 1000 - t;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    var d = Math.round(s / 86400); return d === 1 ? "yesterday" : d + " days ago";
  }
  // Checks for new games every 2 minutes while the page is open and in front, and when you come back to it.
  // getEl() returns the element for the "last checked" line (it may be redrawn). onNew(list) runs when a new match shows up.
  function watchGames(id, list, getEl, onNew) {
    var known = {}, newest = 0, checked = Date.now(), busy = false, timer = null, stopped = false;
    function learn(l) { (l || []).forEach(function (m) { known[m.match_id] = 1; newest = Math.max(newest, m.start_time + (m.match_duration_s || 0)); }); }
    function draw(msg) {
      var el = getEl(); if (!el) return;
      var t = new Date(checked), hm = (t.getHours() < 10 ? "0" : "") + t.getHours() + ":" + (t.getMinutes() < 10 ? "0" : "") + t.getMinutes();
      el.innerHTML = (msg ? "<b>" + esc(msg) + "</b> " : "") + "Newest game found: " + (newest ? "finished " + agoText(newest) : "none") + ". Checked at " + hm + ", and again every 2 minutes while this page is open. " +
        '<button type="button" class="linkish fg-now">' + (busy ? "Checking…" : "Check now") + "</button>" +
        (newest && Date.now() / 1000 - newest > 2700 ? '<br><small>Just finished a game and it isn&#39;t here? Matches only show up once they reach deadlock-api.com, where this data comes from, and that can take a few hours. Their free <a href="https://deadlock-api.com/ingest-cache">upload tool</a> sends your games within minutes of the match ending.</small>' : "");
      var b = el.querySelector(".fg-now"); if (b) b.addEventListener("click", check);
    }
    function check() {
      if (busy || stopped) return;
      busy = true; draw();
      history(id).then(function (l) {
        if (stopped) return;
        busy = false; checked = Date.now();
        var fresh = (l || []).some(function (m) { return !known[m.match_id]; });
        learn(l);
        if (fresh) onNew(l); else draw();
      }).catch(function () { busy = false; if (!stopped) draw("Couldn't check just now."); });
    }
    function tick() { if (document.visibilityState === "visible") check(); }
    function back() { if (document.visibilityState === "visible" && Date.now() - checked > 60000) check(); }
    learn(list); draw();
    timer = setInterval(tick, 120000);
    document.addEventListener("visibilitychange", back);
    return { stop: function () { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", back); }, redraw: function (msg) { draw(msg); } };
  }
  function mins(s) { var m = Math.floor(s / 60), r = Math.round(s % 60); return m + ":" + (r < 10 ? "0" : "") + r; }
  window.DL = { snap: snap, byId: byId, byName: byName, bySlug: bySlug, esc: esc, slug: slug, getJSON: getJSON, heroImg: heroImg,
    item: item, itemImg: itemImg, history: history, watchGames: watchGames, ago: agoText, heroOptions: heroOptions, mins: mins, sumStats: sumStats, gun: gun, API: "https://api.deadlock-api.com/v1/" };
})();
