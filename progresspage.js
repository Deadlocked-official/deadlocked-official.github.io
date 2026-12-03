(function () {
  "use strict";
  var D = window.DL, esc = D.esc, KEY = "deadlocked-account";
  var RANKS = ["Obscurus", "Initiate", "Seeker", "Alchemist", "Arcanist", "Ritualist", "Emissary", "Archon", "Oracle", "Phantom", "Ascendant", "Eternus"];
  var form = document.getElementById("g-form"), q = document.getElementById("g-q"), status = document.getElementById("g-status"), out = document.getElementById("g-out");
  var games = [], who = "", acct = "", heroF = "";

  function parseId(t) {
    var m = String(t).match(/\d{5,20}/);
    if (!m) return null;
    if (m[0].length >= 16) { try { return String(BigInt(m[0]) - BigInt("76561197960265728")); } catch (e) { return null; } }
    return m[0];
  }
  function rankName(b) { return (RANKS[Math.floor(b / 10)] || "Rank") + " " + (b % 10); }
  function mean(a) { return a.reduce(function (x, y) { return x + y; }, 0) / (a.length || 1); }

  function load(id) {
    acct = id; heroF = ""; out.innerHTML = ""; status.textContent = "Loading matches…";
    Promise.all([
      D.getJSON(D.API + "players/" + id + "/match-history"),
      D.getJSON(D.API + "players/steam?account_ids=" + id).catch(function () { return []; })
    ]).then(function (r) {
      if (acct !== id) return;
      games = (r[0] || []).filter(function (m) { return m.game_mode === 1 && m.match_duration_s > 600 && D.byId[m.hero_id]; }).sort(function (a, b) { return a.start_time - b.start_time; });
      who = ((r[1] || [])[0] || {}).personaname || "Player " + id;
      if (games.length < 5) { status.textContent = "Not enough public matches for " + who + " yet. At least 5 are needed."; return; }
      try { localStorage.setItem(KEY, id); } catch (e) { /* storage blocked */ }
      status.textContent = "";
      render();
    }).catch(function () { if (acct === id) status.textContent = "That player's matches couldn't be loaded. Check the ID, or try again in a minute."; });
  }

  function chart(title, vals, fmt, opts) {
    var W = 900, H = 220, L = 112, R = 14, T = 12, B = 14, v = vals.filter(function (x) { return x != null; });
    if (v.length < 2) return "";
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), pad = (hi - lo) * 0.12 || 1;
    lo = Math.max(opts && opts.min != null ? opts.min : 0, lo - pad); hi += pad;
    function x(i) { return L + (W - L - R) * i / (vals.length - 1); }
    function y(n) { return T + (H - T - B) * (1 - (n - lo) / (hi - lo)); }
    var g = "", d = "", prev = null;
    for (var k = 0; k <= 3; k++) { var n = lo + (hi - lo) * k / 3; g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(n) + '" y2="' + y(n) + '"/><text x="' + (L - 8) + '" y="' + (y(n) + 4) + '" text-anchor="end">' + fmt(n) + "</text>"; }
    vals.forEach(function (n, i) { if (n != null) { d += (prev == null ? "M" : "L") + x(i).toFixed(1) + " " + y(n).toFixed(1); } prev = n; });
    return '<h3 class="sub-h">' + title + '</h3><div class="t-chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(title) + '">' + g + '<path class="line" stroke="#c9a45c" d="' + d + '"/></svg></div>';
  }
  function rolling(gs, f, n) { return gs.map(function (_, i) { return i < n - 1 ? null : mean(gs.slice(i - n + 1, i + 1).map(f)); }).slice(n - 1); }

  function render() {
    var gs = games.filter(function (m) { return !heroF || m.hero_id === +heroF; }).slice(-100);
    var spm = function (m) { return m.net_worth / (m.match_duration_s / 60); }, win = function (m) { return m.match_result === m.player_team ? 100 : 0; };
    var dth = function (m) { return m.player_deaths; }, lhm = function (m) { return m.last_hits / (m.match_duration_s / 60); }, ka = function (m) { return m.player_kills + m.player_assists; };
    var n = Math.min(20, Math.floor(gs.length / 2)), now = gs.slice(-n), before = gs.slice(-2 * n, -n);
    var count = {}; games.forEach(function (m) { count[m.hero_id] = (count[m.hero_id] || 0) + 1; });
    var opts = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).map(function (id) { return '<option value="' + id + '"' + (String(id) === heroF ? " selected" : "") + ">" + esc(D.byId[id].name) + " (" + count[id] + ")</option>"; }).join("");
    var html = '<div class="block-head"><h2>' + esc(who) + '</h2><p class="note">' + (gs.length < 100 ? gs.length : "Last 100") + ' matches · <a href="player.html#' + acct + '">Player profile</a></p></div><div class="controls"><label>Hero <select id="g-hero"><option value="">All heroes</option>' + opts + "</select></label></div>";
    if (n >= 5) {
      var rows = [["Win rate", win, function (v) { return v.toFixed(0) + "%"; }, 1], ["Souls per minute", spm, function (v) { return Math.round(v); }, 1], ["Last hits per minute", lhm, function (v) { return v.toFixed(1); }, 1], ["Kills + assists", ka, function (v) { return v.toFixed(1); }, 1], ["Deaths", dth, function (v) { return v.toFixed(1); }, -1]];
      html += '<h3 class="sub-h">Last ' + n + " games against the " + n + ' before</h3><div class="gstats">' + rows.map(function (r) {
        var a = mean(now.map(r[1])), b = mean(before.map(r[1])), same = r[2](a) === r[2](b);
        return '<div class="gstat"><span>' + r[0] + "</span><b>" + r[2](a) + "<i>was " + r[2](b) + '</i></b><small class="' + (same ? "" : (a - b) * r[3] > 0 ? "up" : "down") + '">' + (same ? "No change" : (a - b) * r[3] > 0 ? "Better" : "Worse") + "</small></div>";
      }).join("") + '</div><p class="fine">' + n + " games is a small sample: a few wins or losses in a row move the win rate a lot. Souls and deaths settle faster.</p>";
    }
    var w = Math.min(10, Math.max(3, Math.floor(gs.length / 4)));
    if (gs.length >= 5) {
      var sub = " (average of " + w + " games, oldest to newest)";
      html += chart("Souls per minute" + sub, rolling(gs, spm, w), function (v) { return Math.round(v); });
      html += chart("Win rate" + sub, rolling(gs, win, w), function (v) { return Math.round(v) + "%"; });
      html += chart("Deaths" + sub, rolling(gs, dth, w), function (v) { return v.toFixed(1); });
    } else html += '<p class="note">Not enough games on this hero for charts.</p>';
    var rk = gs.filter(function (m) { return m.ranked_display_badge; });
    if (!heroF && rk.length > 1) {
      // Badge 51 = tier 5, step 1. Six steps per tier, so count steps to get an even scale.
      var steps = rk.map(function (m) { return Math.floor(m.ranked_display_badge / 10) * 6 + (m.ranked_display_badge % 10) - 1; });
      html += chart("Rank (" + rankName(rk[0].ranked_display_badge) + " to " + rankName(rk[rk.length - 1].ranked_display_badge) + ")", steps, function (v) { var s = Math.max(0, Math.round(v)); return (RANKS[Math.floor(s / 6)] || "") + " " + (s % 6 + 1); });
    }
    out.innerHTML = html;
    document.getElementById("g-hero").addEventListener("change", function () { heroF = this.value; render(); });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var t = q.value.trim(), id = /^\d+$/.test(t) || /profiles\//.test(t) ? parseId(t) : null;
    if (id) { location.hash = id; return; }
    out.innerHTML = ""; status.textContent = "Searching…";
    D.getJSON(D.API + "players/steam-search?limit=8&search_query=" + encodeURIComponent(t)).then(function (list) {
      if (!list.length) { status.textContent = "No player found with that name."; return; }
      status.textContent = "Pick a player:";
      out.innerHTML = '<ul class="p-results">' + list.map(function (p) { return '<li><a href="#' + p.account_id + '"><img src="' + esc(p.avatarmedium || p.avatar) + '" alt="" referrerpolicy="no-referrer"><span><b>' + esc(p.personaname) + "</b><small>ID " + p.account_id + "</small></span></a></li>"; }).join("") + "</ul>";
    }).catch(function () { status.textContent = "The player search couldn't be reached. Try again in a minute."; });
  });
  document.getElementById("g-forget").addEventListener("click", function () { try { localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } acct = ""; history.replaceState(null, "", location.pathname); out.innerHTML = ""; q.value = ""; status.textContent = "Forgotten on this browser."; });
  function fromHash() { var id = location.hash.slice(1); if (/^\d{5,12}$/.test(id)) load(id); }
  window.addEventListener("hashchange", fromHash);
  var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  if (!location.hash && saved && /^\d+$/.test(saved)) location.replace("#" + saved); else fromHash();
})();
