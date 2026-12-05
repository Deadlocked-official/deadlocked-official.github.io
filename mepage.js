// My dashboard: rank, recent games, coaching from the last 20 games, hero picks, and compare with a friend.
(function () {
  "use strict";
  var D = window.DL, esc = D.esc, P = D.API + "players/";
  var RANKS = ["Obscurus", "Initiate", "Seeker", "Alchemist", "Arcanist", "Ritualist", "Emissary", "Archon", "Oracle", "Phantom", "Ascendant", "Eternus"];
  var start = document.getElementById("d-start"), status = document.getElementById("d-status"), out = document.getElementById("d-out");
  var form = document.getElementById("d-form"), q = document.getElementById("d-q"), results = document.getElementById("d-results");
  var cur = null, token = 0, watcher = null;

  function rankName(b) { return b ? (RANKS[Math.floor(b / 10)] || "Rank") + " " + (b % 10) : "Unranked"; }
  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
  function pctS(n) { return n.toFixed(0) + "%"; }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function ago(t) {
    var s = Date.now() / 1000 - t;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    var d = Math.round(s / 86400); return d === 1 ? "yesterday" : d + " days ago";
  }
  function won(m) { return m.match_result === m.player_team; }
  function hname(id) { return (D.byId[id] || {}).name || "Hero"; }
  function since(days) { return Math.floor(Date.now() / 1000) - days * 86400; }
  // Where a value falls among other players, 0–100, from the API's percentile table.
  function pct(m, v) {
    var pts = [1, 5, 10, 25, 50, 75, 90, 95, 99].map(function (p) { return [p, m["percentile" + p]]; });
    if (v <= pts[0][1]) return 1;
    if (v >= pts[8][1]) return 99;
    for (var i = 1; i < pts.length; i++) if (v <= pts[i][1]) { var a = pts[i - 1], b = pts[i], span = b[1] - a[1]; return span > 0 ? a[0] + (b[0] - a[0]) * (v - a[1]) / span : b[0]; }
    return 50;
  }
  function games(list) {
    return (list || []).filter(function (m) { return m.game_mode === 1 && m.match_duration_s > 480 && D.byId[m.hero_id]; }).sort(function (a, b) { return b.start_time - a.start_time; });
  }
  function summary(gs) {
    var n = gs.length, min = gs.reduce(function (s, m) { return s + m.match_duration_s / 60; }, 0);
    var k = 0, d = 0, a = 0, nw = 0, lh = 0, w = 0;
    gs.forEach(function (m) { k += m.player_kills; d += m.player_deaths; a += m.player_assists; nw += m.net_worth; lh += m.last_hits; if (won(m)) w++; });
    return { n: n, wins: w, wr: n ? 100 * w / n : 0, kda: (k + a) / Math.max(1, d), k: k / (n || 1), d: d / (n || 1), a: a / (n || 1), spm: min ? nw / min : 0, lhm: min ? lh / min : 0 };
  }
  function badgeOf(gs) { for (var i = 0; i < gs.length; i++) if (gs[i].ranked_display_badge) return gs[i].ranked_display_badge; return 0; }

  // ---------- start ----------
  function showStart(msg) {
    cur = null; out.innerHTML = ""; start.hidden = false; status.textContent = msg || "";
  }
  document.getElementById("d-steam").addEventListener("click", function () { window.DeadlockedAccount && window.DeadlockedAccount.login(); });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var t = q.value.trim(), m = t.match(/\d{5,20}/);
    if (m && (/^\d+$/.test(t) || /profiles\//.test(t))) {
      var id = m[0].length >= 16 ? String(BigInt(m[0]) - BigInt("76561197960265728")) : m[0];
      location.hash = id; return;
    }
    results.innerHTML = ""; status.textContent = "Searching…";
    D.getJSON(P + "steam-search?limit=12&min_matches_played_last_30d=1&search_query=" + encodeURIComponent(t)).then(function (list) {
      status.textContent = list.length ? "Pick a player:" : "No active player found with that name.";
      results.innerHTML = list.map(function (p) { return '<li><a href="#' + p.account_id + '"><img src="' + esc(p.avatarmedium || p.avatar) + '" alt="" referrerpolicy="no-referrer"><span><b>' + esc(p.personaname) + "</b><small>" + (p.matches_played_last_30d || 0) + " games in 30 days</small></span></a></li>"; }).join("");
    }).catch(function () { status.textContent = "The player search couldn't be reached. Try again in a minute."; });
  });

  // ---------- load ----------
  function load(id) {
    var mine = ++token;
    if (watcher) { watcher.stop(); watcher = null; }
    start.hidden = true; results.innerHTML = ""; out.innerHTML = ""; status.textContent = "Loading your games…";
    Promise.all([
      D.history(id),
      D.getJSON(P + "steam?account_ids=" + id).catch(function () { return []; }),
      D.getJSON(P + id + "/rank").catch(function () { return null; })
    ]).then(function (r) {
      if (mine !== token) return;
      var gs = games(r[0]), steam = (r[1] || [])[0] || {};
      if (!gs.length) { showStart("No public matches found for " + (steam.personaname || "player " + id) + ". If that's you, check that your match history is public in Deadlock."); return; }
      cur = { id: id, steam: steam, name: steam.personaname || "Player " + id, games: gs, badge: (r[2] && r[2].badge) || badgeOf(gs), coach: null };
      status.textContent = "";
      document.title = cur.name + " · My dashboard · Deadlocked";
      render();
      coach(mine);
      friends(mine);
      watcher = D.watchGames(id, r[0], function () { return document.getElementById("d-fresh"); }, function (list) {
        if (mine !== token) return;
        var gs2 = games(list);
        if (!gs2.length) return;
        var added = gs2.filter(function (m) { return !cur.games.some(function (o) { return o.match_id === m.match_id; }); }).length;
        cur.games = gs2; cur.badge = badgeOf(gs2) || cur.badge; cur.coach = null;
        render(); coach(token); friends(token);
        watcher.redraw(added ? added + (added === 1 ? " new game found." : " new games found.") : "");
      });
    }).catch(function () { if (mine === token) showStart("Those matches couldn't be loaded. Check the ID, or try again in a minute."); });
  }

  function render() {
    var c = cur, last20 = c.games.slice(0, 20), s20 = summary(last20), streak = 0, first = won(c.games[0]);
    for (var i = 0; i < c.games.length && won(c.games[i]) === first; i++) streak++;
    var month = c.games.filter(function (m) { return m.start_time > since(30); }).length;
    var me = window.DeadlockedAccount && window.DeadlockedAccount.id();
    var html = '<div class="d-head">' + (c.steam.avatarfull ? '<img class="d-avatar" src="' + esc(c.steam.avatarfull) + '" alt="" referrerpolicy="no-referrer">' : "") +
      '<div class="d-who"><p class="kicker">' + (me === c.id ? "My dashboard" : "Dashboard") + "</p><h2>" + esc(c.name) + '</h2><p class="tags"><span class="tag-style">' + esc(rankName(c.badge)) + "</span><span>" + month + " games in the last 30 days</span><span>Last 20: " + s20.wins + "–" + (s20.n - s20.wins) + "</span><span>" + streak + (first ? " win" : " loss") + (streak === 1 ? "" : first ? "s" : "es") + ' in a row</span></p></div><div class="d-actions"><button type="button" class="btn" id="d-pic">Save picture</button><a class="btn ghost" href="player.html#' + c.id + '">Full profile</a><a class="btn ghost" href="progress.html#' + c.id + '">Progress charts</a>' + (me !== c.id ? '<button type="button" class="btn ghost" id="d-me">This is me</button>' : "") + "</div></div>";
    html += '<p class="note d-fresh" id="d-fresh" aria-live="polite"></p>';
    html += '<div class="gstats d-nums">' + [["Win rate", pctS(s20.wr)], ["KDA", s20.kda.toFixed(1)], ["Kills / deaths / assists", s20.k.toFixed(1) + " / " + s20.d.toFixed(1) + " / " + s20.a.toFixed(1)], ["Souls per minute", fmt(s20.spm)], ["Last hits per minute", s20.lhm.toFixed(1)]].map(function (x) { return '<div class="gstat"><span>' + x[0] + "</span><b>" + x[1] + '</b><small>last 20 games</small></div>'; }).join("") + "</div>";
    html += '<h3 class="sub-h">Last games</h3><ol class="d-recent">' + c.games.slice(0, 8).map(function (m) {
      return '<li class="' + (won(m) ? "w" : "l") + '"><a href="match.html#' + m.match_id + "/" + c.id + '">' + D.heroImg(m.hero_id) + "<span><b>" + (won(m) ? "Win" : "Loss") + "</b> " + esc(hname(m.hero_id)) + "<small>" + m.player_kills + " / " + m.player_deaths + " / " + m.player_assists + " · " + fmt(m.net_worth) + " souls · " + ago(m.start_time + m.match_duration_s) + '</small></span><i>Review</i></a></li>';
    }).join("") + "</ol>";
    html += '<section id="d-coach" class="m-sec"><h3 class="sub-h">Coaching from your last 20 games</h3><p class="note">Comparing your games with other players on the same heroes…</p></section>';
    html += picksHtml(c);
    html += heroesHtml(c);
    html += '<section id="d-friend" class="m-sec"><h3 class="sub-h">Compare with a friend</h3><form class="controls" id="d-fform" autocomplete="off"><label class="grow">Friend\'s Steam name or ID <input id="d-fq" type="search" required></label><button class="btn" type="submit">Compare</button></form><div id="d-fpick"></div><div id="d-fout"></div></section>';
    out.innerHTML = html;
    document.getElementById("d-pic").addEventListener("click", picture);
    var meBtn = document.getElementById("d-me");
    if (meBtn) meBtn.addEventListener("click", function () { window.DeadlockedAccount.set(c.id); render(); if (c.coach) drawCoach(); friends(token); });
    document.getElementById("d-fform").addEventListener("submit", function (e) { e.preventDefault(); findFriend(document.getElementById("d-fq").value.trim()); });
  }

  // ---------- coaching ----------
  var STATS = [
    ["net_worth_per_min", "Souls per minute", fmt, false, "Farm more. Keep shooting soul orbs, clear camps between waves, and walk less without a reason."],
    ["player_damage_per_min", "Hero damage per minute", fmt, false, "Deal more damage to heroes. Once your core items are done, join fights earlier and stay close enough to your team to shoot."],
    ["deaths", "Deaths", function (v) { return v.toFixed(1); }, true, "Die less. Check the minimap before you push past the middle of a lane, and back off when you're low instead of trying for one more kill."],
    ["kills_plus_assists", "Kills + assists", function (v) { return v.toFixed(1); }, false, "Be in more kills. When your team starts a fight nearby, go and help instead of farming on your own."],
    ["last_hits", "Last hits", fmt, false, "Get more last hits. Time your shots so you take the killing blow on troopers, and claim the orb they drop."],
    ["boss_damage_per_min", "Objective damage per minute", fmt, false, "Hit more objectives. After your team wins a fight, take a Guardian or Walker before going back to farm."],
    ["accuracy", "Gun accuracy", function (v) { return (100 * v).toFixed(0) + "%"; }, false, 'Hit more of your shots. Five minutes of <a href="./#drills">aim drills</a> before you play helps, and so does shooting from a little closer.'],
    ["crit_shot_rate", "Headshot rate", function (v) { return (100 * v).toFixed(0) + "%"; }, false, "Aim for heads. Keep your crosshair at head height while you move, so you don't have to flick up."],
    ["denies", "Denies", function (v) { return v.toFixed(1); }, false, "Deny more. Shoot the orbs from your own dying troopers so the enemy doesn't get them."]
  ];
  var metricsCache = {};
  function metrics(hero, badge) {
    var range = badge ? "&min_average_badge=" + Math.floor(badge / 10) * 10 + "&max_average_badge=" + (Math.floor(badge / 10) * 10 + 9) : "";
    var k = hero + range;
    if (!metricsCache[k]) metricsCache[k] = D.getJSON(D.API + "analytics/player-stats/metrics?hero_ids=" + hero + "&min_unix_timestamp=" + since(14) + range).catch(function () { delete metricsCache[k]; return null; });
    return metricsCache[k];
  }
  function coach(mine) {
    var c = cur, last = c.games.slice(0, 20), heroes = {};
    last.forEach(function (m) { heroes[m.hero_id] = 1; });
    var ids = Object.keys(heroes);
    Promise.all([
      D.getJSON(D.API + "matches/metadata?limit=20&only_filtered_players=true&include_info=true&include_player_info=true&include_player_final_stats=true&include_player_death_details=true&account_ids=" + c.id + "&match_ids=" + last.map(function (m) { return m.match_id; }).join(",")),
      Promise.all(ids.map(function (h) { return metrics(h, c.badge); }))
    ]).then(function (r) {
      if (mine !== token) return;
      var meta = {}, mt = {};
      (r[0] || []).forEach(function (m) { meta[m.match_id] = m; });
      ids.forEach(function (h, i) { mt[h] = r[1][i]; });
      var per = {}, raw = {}, avg = {}, overall = [], early = [], count = 0;
      STATS.forEach(function (s) { per[s[0]] = []; raw[s[0]] = []; avg[s[0]] = []; });
      last.forEach(function (g) {
        var m = meta[g.match_id], p = m && m.players && m.players[0], f = p && p.final_stats, t = mt[g.hero_id];
        if (!p || !f) return;
        count++;
        var min = (m.duration_s || g.match_duration_s) / 60, shots = (f.shots_hit || 0) + (f.shots_missed || 0);
        var v = { net_worth_per_min: p.net_worth / min, player_damage_per_min: (f.player_damage || 0) / min, deaths: p.deaths, kills_plus_assists: p.kills + p.assists, last_hits: p.last_hits,
          boss_damage_per_min: (f.boss_damage || 0) / min, accuracy: shots ? f.shots_hit / shots : null, crit_shot_rate: f.hero_bullets_hit ? (f.hero_bullets_hit_crit || 0) / f.hero_bullets_hit : null, denies: p.denies };
        early.push((p.death_details || []).filter(function (d) { return d.game_time_s < 600; }).length);
        var game = [];
        STATS.forEach(function (s) {
          var x = v[s[0]], b = t && t[s[0]];
          if (x == null) return;
          raw[s[0]].push(x);
          if (!b || b.percentile50 == null) return;
          var pc = pct(b, x); if (s[3]) pc = 100 - pc;
          per[s[0]].push(pc); avg[s[0]].push(b.avg); game.push(pc);
        });
        if (game.length >= 5) overall.push(mean(game));
      });
      c.coach = { count: count, per: per, raw: raw, avg: avg, overall: overall, early: mean(early) };
      drawCoach();
    }).catch(function () {
      if (mine !== token) return;
      var el = document.getElementById("d-coach");
      if (el) el.innerHTML = '<h3 class="sub-h">Coaching from your last 20 games</h3><p class="note">Your match details couldn\'t be loaded right now. Reload the page to try again.</p>';
    });
  }
  function drawCoach() {
    var el = document.getElementById("d-coach"), k = cur.coach;
    if (!el || !k) return;
    if (k.count < 3) { el.innerHTML = '<h3 class="sub-h">Coaching from your last 20 games</h3><p class="note">Not enough match details yet. Coaching needs at least 3 of your recent matches to have full data.</p>'; return; }
    var rows = STATS.map(function (s) { return { s: s, p: mean(k.per[s[0]]), v: mean(k.raw[s[0]]), a: mean(k.avg[s[0]]), n: k.per[s[0]].length }; }).filter(function (r) { return r.p != null && r.n >= 3; });
    var weak = rows.filter(function (r) { return r.p < 42; }).sort(function (a, b) { return a.p - b.p; });
    var strong = rows.filter(function (r) { return r.p >= 58; }).sort(function (a, b) { return b.p - a.p; });
    var tips = weak.map(function (r) { return { p: r.p, t: r.s[4] + ' <span class="fine">You: ' + r.s[2](r.v) + ", average " + r.s[2](r.a) + " (better than " + pctS(r.p) + ").</span>" }; });
    if (k.early >= 1.5) tips.push({ p: 30, t: "Fewer deaths before 10:00. You die " + k.early.toFixed(1) + " times a game in the lane phase, which hands the enemy souls and costs you waves. Play the first minutes safer." });
    tips.sort(function (a, b) { return a.p - b.p; });
    var ov = mean(k.overall), half = k.overall.length >= 10 ? [mean(k.overall.slice(0, Math.floor(k.overall.length / 2))), mean(k.overall.slice(Math.floor(k.overall.length / 2)))] : null;
    var group = cur.badge ? RANKS[Math.floor(cur.badge / 10)] + " players" : "players";
    var html = '<h3 class="sub-h">Coaching from your last ' + k.count + " games</h3>";
    html += '<div class="d-focus"><p class="kicker">One thing to work on</p>' + (tips.length ? "<p>" + tips[0].t + "</p>" : "<p>Nothing stands out as a weakness. Keep playing the way you are, and look at the stats below to pick something to push higher.</p>") + "</div>";
    html += '<div class="m-two"><section><h3 class="sub-h">Also work on</h3>' + (tips.length > 1 ? '<ol class="g-tips">' + tips.slice(1, 4).map(function (t) { return "<li>" + t.t + "</li>"; }).join("") + "</ol>" : '<p class="note">Nothing else stands out.</p>') + '</section><section><h3 class="sub-h">What you do well</h3>' +
      (strong.length ? '<ul class="pc pros">' + strong.slice(0, 4).map(function (r) { return "<li>" + r.s[1] + ": better than " + pctS(r.p) + "</li>"; }).join("") + "</ul>" : '<p class="note">No stat is clearly above average yet.</p>') +
      (ov != null ? '<p class="note">Overall you do better than <b>' + pctS(ov) + "</b> of " + esc(group) + " on the same heroes." + (half ? " Your last " + Math.floor(k.overall.length / 2) + " games: " + pctS(half[0]) + ", the ones before: " + pctS(half[1]) + "." : "") + "</p>" : "") + "</section></div>";
    html += '<div class="m-bench">' + rows.map(function (r) {
      return '<div class="m-stat"><span>' + r.s[1] + "</span><b>" + r.s[2](r.v) + "<i>avg " + r.s[2](r.a) + '</i></b><div class="m-meter"><i style="width:' + r.p.toFixed(0) + '%" class="' + (r.p >= 60 ? "g" : r.p >= 35 ? "m" : "b") + '"></i></div><small>Better than ' + pctS(r.p) + "</small></div>";
    }).join("") + '<div class="m-stat"><span>Deaths before 10:00</span><b>' + k.early.toFixed(1) + '<i>a game</i></b><small>' + (k.early >= 1.5 ? "Too many" : k.early >= 0.8 ? "OK" : "Good") + "</small></div></div>";
    html += '<p class="fine">Each game is compared with ' + esc(group) + " on the same hero over the last 14 days, then averaged. Deaths count the other way. Totals like last hits aren't adjusted for match length.</p>";
    el.innerHTML = html;
  }

  // ---------- hero picks ----------
  function metaWr(id) { var h = D.byId[id]; return h && h.matches ? 100 * h.wins / h.matches : 50; }
  function roleMap() {
    var m = {}; ((window.ROLES_DATA || {}).roles || []).forEach(function (r) { r[2].forEach(function (n) { n = n.replace("†", ""); (m[n] = m[n] || []).push(r[0]); }); });
    return m;
  }
  function tierOf(name) {
    var t = null; ((window.TIERS || {}).tiers || []).forEach(function (row) { row[2].forEach(function (h) { if (h[0] === name) t = row[1]; }); });
    return t;
  }
  function heroTable(gs) {
    var by = {};
    gs.forEach(function (m) { (by[m.hero_id] = by[m.hero_id] || []).push(m); });
    return Object.keys(by).map(function (id) { var s = summary(by[id]); s.id = +id; s.last = by[id][0].start_time; return s; });
  }
  function picksHtml(c) {
    var list = heroTable(c.games.slice(0, 100)), roles = roleMap(), played = {};
    list.forEach(function (h) { h.score = 100 * (h.wins + 6 * metaWr(h.id) / 100) / (h.n + 6); played[h.id] = h.n; });
    var best = list.filter(function (h) { return h.n >= 3; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
    var most = list.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 3), myRoles = {};
    most.forEach(function (h) { (roles[hname(h.id)] || []).forEach(function (r) { myRoles[r] = myRoles[r] || hname(h.id); }); });
    var tryNext = D.snap.heroes.filter(function (h) { return (played[h.id] || 0) < 3 && h.matches > 2000; }).map(function (h) {
      var r = (roles[h.name] || []).filter(function (x) { return myRoles[x]; })[0], t = tierOf(h.name);
      return { h: h, role: r, tier: t, s: metaWr(h.id) + (r ? 1.5 : 0) + (t === "Easy" || t === "Very easy" ? 0.5 : 0) };
    }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3);
    var avoid = list.filter(function (h) { return h.n >= 8 && h.score < 46; }).sort(function (a, b) { return a.score - b.score; }).slice(0, 2);
    function li(id, line) { return '<li><a href="guide.html#' + D.slug(hname(id)) + '">' + D.heroImg(id) + "<span><b>" + esc(hname(id)) + "</b><small>" + line + "</small></span></a></li>"; }
    var html = '<section class="m-sec"><h3 class="sub-h">Hero picks for you</h3><div class="duo-cols d-picks">';
    html += '<div class="d-block"><h3>Play more</h3>' + (best.length ? '<ol class="duo-list p-list">' + best.map(function (h) { return li(h.id, "You win " + pctS(h.wr) + " of " + h.n + " games. Everyone: " + metaWr(h.id).toFixed(1) + "%"); }).join("") + "</ol>" : '<p class="note">Play a hero at least 3 times to see it here.</p>') + "</div>";
    html += '<div class="d-block"><h3>Try next</h3><ol class="duo-list p-list">' + tryNext.map(function (x) { return li(x.h.id, "Wins " + metaWr(x.h.id).toFixed(1) + "% right now" + (x.role ? ". A " + esc(x.role.toLowerCase()) + " like " + esc(x.role && myRoles[x.role]) : "") + (x.tier ? ". " + esc(x.tier) + " to learn" : "")); }).join("") + "</ol></div>";
    if (avoid.length) html += '<div class="d-block"><h3>Take a break from</h3><ol class="duo-list p-list">' + avoid.map(function (h) { return li(h.id, "You win " + pctS(h.wr) + " of " + h.n + " games. Everyone: " + metaWr(h.id).toFixed(1) + "%"); }).join("") + "</ol></div>";
    return html + '</div><p class="fine">From your last 100 matches and every player\'s win rates over the last 14 days. A small number of games is pulled toward the hero\'s usual win rate, so one lucky game doesn\'t count for much.</p></section>';
  }
  function heroesHtml(c) {
    var list = heroTable(c.games.slice(0, 100)).sort(function (a, b) { return b.n - a.n; }).slice(0, 10);
    return '<section class="m-sec"><h3 class="sub-h">Your heroes (last 100 games)</h3><div class="table-scroll"><table class="ledger"><thead><tr><th>Hero</th><th>Games</th><th>Win rate</th><th>KDA</th><th>Souls / min</th><th>Last played</th></tr></thead><tbody>' +
      list.map(function (h) { return '<tr><td><a class="d-hero" href="builds.html#' + D.slug(hname(h.id)) + '">' + D.heroImg(h.id) + esc(hname(h.id)) + "</a></td><td>" + h.n + "</td><td>" + pctS(h.wr) + "</td><td>" + h.kda.toFixed(1) + "</td><td>" + fmt(h.spm) + "</td><td>" + ago(h.last) + "</td></tr>"; }).join("") + "</tbody></table></div></section>";
  }

  // ---------- compare with a friend ----------
  function friends(mine) {
    var c = cur, el = document.getElementById("d-fpick");
    if (!el) return;
    D.getJSON(P + c.id + "/mate-stats?min_matches_played=2").then(function (ms) {
      ms = (ms || []).sort(function (a, b) { return b.matches_played - a.matches_played; }).slice(0, 8);
      if (!ms.length || mine !== token) return;
      return D.getJSON(P + "steam?account_ids=" + ms.map(function (m) { return m.mate_id; }).join(",")).then(function (prof) {
        if (mine !== token) return;
        var by = {}; (prof || []).forEach(function (p) { by[p.account_id] = p; });
        el.innerHTML = '<p class="note">Or pick someone you play with:</p><div class="d-chips">' + ms.map(function (m) { var p = by[m.mate_id] || {}; return '<button type="button" class="d-chip" data-id="' + m.mate_id + '">' + (p.avatar ? '<img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer">' : "") + esc(p.personaname || "Player " + m.mate_id) + "<small>" + m.matches_played + " together</small></button>"; }).join("") + "</div>";
        el.addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) compareWith(b.getAttribute("data-id"), by[b.getAttribute("data-id")]); });
      });
    }).catch(function () { /* the search box still works */ });
  }
  function findFriend(t) {
    var fo = document.getElementById("d-fout"), m = t.match(/\d{5,20}/);
    if (m && (/^\d+$/.test(t) || /profiles\//.test(t))) { compareWith(m[0].length >= 16 ? String(BigInt(m[0]) - BigInt("76561197960265728")) : m[0]); return; }
    fo.innerHTML = '<p class="note">Searching…</p>';
    D.getJSON(P + "steam-search?limit=8&min_matches_played_last_30d=1&search_query=" + encodeURIComponent(t)).then(function (list) {
      if (!list.length) { fo.innerHTML = '<p class="note">No active player found with that name.</p>'; return; }
      fo.innerHTML = '<p class="note">Which one?</p><div class="d-chips">' + list.map(function (p) { return '<button type="button" class="d-chip" data-id="' + p.account_id + '"><img src="' + esc(p.avatar) + '" alt="" referrerpolicy="no-referrer">' + esc(p.personaname) + "<small>" + (p.matches_played_last_30d || 0) + " games in 30 days</small></button>"; }).join("") + "</div>";
      var by = {}; list.forEach(function (p) { by[p.account_id] = p; });
      fo.querySelector(".d-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) compareWith(b.getAttribute("data-id"), by[b.getAttribute("data-id")]); });
    }).catch(function () { fo.innerHTML = '<p class="note">The player search couldn\'t be reached. Try again in a minute.</p>'; });
  }
  function compareWith(fid, prof) {
    var fo = document.getElementById("d-fout"), c = cur, mine = token;
    if (String(fid) === String(c.id)) { fo.innerHTML = '<p class="note">That\'s this player. Pick someone else.</p>'; return; }
    fo.innerHTML = '<p class="note">Loading their games…</p>';
    Promise.all([D.getJSON(P + fid + "/match-history"), prof ? Promise.resolve([prof]) : D.getJSON(P + "steam?account_ids=" + fid).catch(function () { return []; }), D.getJSON(P + fid + "/rank").catch(function () { return null; })]).then(function (r) {
      if (mine !== token) return;
      var fg = games(r[0]), fp = (r[1] || [])[0] || {}, fname = fp.personaname || "Player " + fid;
      if (!fg.length) { fo.innerHTML = '<p class="note">' + esc(fname) + " has no public matches.</p>"; return; }
      var a = summary(c.games.slice(0, 50)), b = summary(fg.slice(0, 50)), mineBy = {};
      c.games.forEach(function (m) { mineBy[m.match_id] = m; });
      var tog = [], vs = [];
      fg.forEach(function (m) { var x = mineBy[m.match_id]; if (x) (x.player_team === m.player_team ? tog : vs).push(x); });
      function top(gs) { var t = heroTable(gs.slice(0, 50)).sort(function (x, y) { return y.n - x.n; })[0]; return t ? esc(hname(t.id)) + " (" + t.n + ")" : "–"; }
      var rows = [["Rank", rankName(c.badge), rankName((r[2] && r[2].badge) || badgeOf(fg)), 0], ["Win rate", pctS(a.wr), pctS(b.wr), a.wr - b.wr], ["KDA", a.kda.toFixed(1), b.kda.toFixed(1), a.kda - b.kda], ["Kills", a.k.toFixed(1), b.k.toFixed(1), a.k - b.k], ["Deaths", a.d.toFixed(1), b.d.toFixed(1), b.d - a.d], ["Assists", a.a.toFixed(1), b.a.toFixed(1), a.a - b.a], ["Souls per minute", fmt(a.spm), fmt(b.spm), a.spm - b.spm], ["Last hits per minute", a.lhm.toFixed(1), b.lhm.toFixed(1), a.lhm - b.lhm], ["Most played", top(c.games), top(fg), 0]];
      var tw = tog.filter(won).length, vw = vs.filter(won).length;
      fo.innerHTML = '<div class="table-scroll"><table class="ledger d-vs"><thead><tr><th>Last 50 games</th><th>' + esc(c.name) + "</th><th>" + esc(fname) + "</th></tr></thead><tbody>" + rows.map(function (x) { return "<tr><td>" + x[0] + '</td><td class="' + (x[3] > 0 ? "best" : "") + '">' + x[1] + '</td><td class="' + (x[3] < 0 ? "best" : "") + '">' + x[2] + "</td></tr>"; }).join("") + "</tbody></table></div>" +
        '<div class="gstats">' + '<div class="gstat"><span>Together</span><b>' + (tog.length ? tw + "–" + (tog.length - tw) : "No games") + "</b><small>" + (tog.length ? pctS(100 * tw / tog.length) + " won on the same team" : "on the same team") + '</small></div><div class="gstat"><span>Against each other</span><b>' + (vs.length ? vw + "–" + (vs.length - vw) : "No games") + "</b><small>" + (vs.length ? esc(c.name) + " won " + pctS(100 * vw / vs.length) : "on opposite teams") + '</small></div></div><p class="fine">Together and against count every public match you both played. <a href="me.html#' + fid + '">Open ' + esc(fname) + "'s dashboard</a>.</p>";
    }).catch(function () { if (mine === token) fo.innerHTML = '<p class="note">Their matches couldn\'t be loaded. Their match history may be private.</p>'; });
  }

  // ---------- picture ----------
  function picture() {
    var c = cur, s = summary(c.games.slice(0, 20)), top = heroTable(c.games.slice(0, 100)).sort(function (a, b) { return b.n - a.n; }).slice(0, 3), k = c.coach;
    var ov = k && mean(k.overall), stats = [["Last 20", s.wins + "–" + (s.n - s.wins)], ["Win rate", pctS(s.wr)], ["KDA", s.kda.toFixed(1)], ["Souls / min", fmt(s.spm)]];
    if (ov != null) stats.push(["vs " + (c.badge ? RANKS[Math.floor(c.badge / 10)] : "same rank"), "Top " + Math.max(1, Math.round(100 - ov)) + "%"]);
    window.ShareCard.save({
      kicker: "Deadlock dashboard", title: c.name, sub: rankName(c.badge) + " · " + c.games.filter(function (m) { return m.start_time > since(30); }).length + " games in 30 days", avatar: c.steam.avatarfull,
      heroes: top.map(function (h) { return { img: (D.byId[h.id] || {}).img, name: hname(h.id), line: pctS(h.wr) + " win · " + h.n + " games" }; }), stats: stats
    }, "deadlock-" + D.slug(c.name) + ".png", document.getElementById("d-pic"));
  }

  // ---------- routing ----------
  function fromHash() {
    var id = location.hash.slice(1);
    if (/^\d{5,12}$/.test(id)) { if (!cur || cur.id !== id) load(id); return; }
    var acct = window.DeadlockedAccount ? window.DeadlockedAccount.id() : (function () { try { return localStorage.getItem("deadlocked-account"); } catch (e) { return null; } })();
    if (acct && /^\d+$/.test(acct)) location.replace("#" + acct); else showStart("");
  }
  window.addEventListener("hashchange", fromHash);
  fromHash();
})();
