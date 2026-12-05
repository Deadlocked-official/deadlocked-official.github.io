(function () {
  "use strict";
  var D = window.DL, esc = D.esc, B = (window.BUILDS || {}).builds || {}, TEAM = window.ML.TEAM, MAP = "https://assets-bucket.deadlock-api.com/assets-api-res/images/maps/minimap_midtown_mid.png";
  var RANKS = ["Obscurus", "Initiate", "Seeker", "Alchemist", "Arcanist", "Ritualist", "Emissary", "Archon", "Oracle", "Phantom", "Ascendant", "Eternus"];
  var form = document.getElementById("m-form"), q = document.getElementById("m-q"), status = document.getElementById("m-status");
  var board = document.getElementById("m-board"), over = document.getElementById("m-over"), review = document.getElementById("m-review"), recent = document.getElementById("m-recent");
  var M = null, cache = {}, group = "near", overlay = "", stopReplay = null, token = 0, shownSlot = null;

  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }
  function sgn(n) { return (n >= 0 ? "+" : "−") + fmt(Math.abs(n)); }
  function hname(p) { return (D.byId[p.hero_id] || {}).name || "Hero"; }
  function since(days) { return Math.floor(Date.now() / 1000) - days * 86400; }
  function avgBadge() { var m = M.raw, a = [m.average_badge_team0, m.average_badge_team1].filter(Boolean);
    if (!a.length) a = M.list.map(function (p) { return (p.player_rank_data || {}).initial_display_rank || 0; }).filter(function (b) { return b > 10; });
    return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  // Who to compare with: players around this match's rank, or Oracle and up.
  function badgeQuery() {
    if (group === "high" || !avgBadge()) return "&min_average_badge=81";
    var t = Math.floor(avgBadge() / 10) * 10;
    return "&min_average_badge=" + t + "&max_average_badge=" + (t + 9);
  }
  function groupName() { return group === "high" || !avgBadge() ? "Oracle and up" : (RANKS[Math.floor(avgBadge() / 10)] || "this rank"); }
  function api(path, hero) {
    var u = D.API + "analytics/" + path + (path.indexOf("?") < 0 ? "?" : "&") + "min_unix_timestamp=" + since(14) + "&hero_ids=" + hero + badgeQuery(), k = path + hero + badgeQuery();
    if (!cache[k]) cache[k] = D.getJSON(u).catch(function () { delete cache[k]; return null; });
    return cache[k];
  }
  // Where a value falls among those players, 0–100, from the percentile table the API gives.
  function pct(m, v) {
    var pts = [1, 5, 10, 25, 50, 75, 90, 95, 99].map(function (p) { return [p, m["percentile" + p]]; });
    if (v <= pts[0][1]) return 1;
    if (v >= pts[8][1]) return 99;
    for (var i = 1; i < pts.length; i++) if (v <= pts[i][1]) { var a = pts[i - 1], b = pts[i], span = b[1] - a[1]; return span > 0 ? a[0] + (b[0] - a[0]) * (v - a[1]) / span : b[0]; }
    return 50;
  }
  function parseId(text) { var m = String(text).match(/(\d{6,12})/); return m ? m[1] : null; }

  // ---------- loading ----------
  function load(id, account) {
    var mine = ++token;
    if (M && String(M.raw.match_id) === id) { showBoard(account); return; }
    clear();
    status.textContent = "Loading match " + id + "… (the first look at a match can take a few seconds)";
    D.getJSON(D.API + "matches/" + id + "/metadata").then(function (d) {
      if (mine !== token) return;
      var raw = d.match_info || d;
      if (!raw.players || !raw.players.length) throw new Error("empty");
      M = window.ML.prep(raw); status.textContent = ""; recent.innerHTML = ""; overlay = "";
      showOverview(); showBoard(account);
      document.title = "Match " + id + " · Deadlocked";
    }).catch(function (e) {
      if (mine !== token) return;
      M = null; clear();
      status.textContent = /404/.test(e.message) ? "No match found with ID " + id + ". Check the number, or pick a match from your Players page." : "That match couldn't be loaded right now. It may be too new or too old to have data. Try again in a minute.";
    });
  }
  function clear() { if (stopReplay) stopReplay(); board.innerHTML = over.innerHTML = review.innerHTML = ""; shownSlot = null; }

  // ---------- scoreboard ----------
  function showBoard(account) {
    var m = M.raw, min = M.dur / 60;
    var started = new Date(m.start_time * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
    var best = {};
    M.list.forEach(function (p) { var l = M.last(p); [["d", l.player_damage], ["o", l.boss_damage], ["h", l.player_healing], ["n", p.net_worth], ["l", p.last_hits]].forEach(function (x) { best[x[0]] = Math.max(best[x[0]] || 0, x[1] || 0); }); });
    function c(v, k) { return '<td class="num' + (v && v === best[k] ? " top" : "") + '">' + fmt(v || 0) + "</td>"; }
    var brawl = m.game_mode !== 1;
    var html = '<div class="block-head"><h2>Match ' + m.match_id + '</h2><p class="note">' + started + " · " + D.mins(M.dur) + (avgBadge() ? " · " + (RANKS[Math.floor(avgBadge() / 10)] || "") + " average" : "") + " · " + TEAM[m.winning_team] + " won</p></div>" + (brawl ? '<p class="note">This is a Street Brawl match. Builds, averages and lanes are for normal matches, so some parts are left out or won\'t fit well.</p>' : "");
    [0, 1].forEach(function (t) {
      var ps = M.list.filter(function (p) { return p.team === t; }).sort(function (a, b) { return b.net_worth - a.net_worth; });
      var kills = ps.reduce(function (s, p) { return s + p.kills; }, 0);
      html += '<h3 class="sub-h team' + t + '">' + TEAM[t] + (m.winning_team === t ? " · Won" : " · Lost") + " · " + kills + ' kills</h3><div class="table-scroll"><table class="ledger m-table"><thead><tr><th>Hero</th><th class="num">K / D / A</th><th class="num">Kill part</th><th class="num">Souls</th><th class="num">/ min</th><th class="num">Last hits</th><th class="num">Hero dmg</th><th class="num">Obj. dmg</th><th class="num">Healing</th><th class="num">Taken</th><th></th></tr></thead><tbody>' +
        ps.map(function (p) {
          var l = M.last(p), on = String(p.account_id) === String(account);
          return '<tr class="' + (on ? "on" : "") + '"><td><span class="who">' + D.heroImg(p.hero_id) + "<span>" + esc(hname(p)) + (p.mvp_rank ? ' <b class="mvp" title="Game\'s MVP rank">MVP ' + p.mvp_rank + "</b>" : "") + "<small>" + esc(M.lane(p)) + '</small></span></span></td><td class="num">' + p.kills + " / " + p.deaths + " / " + p.assists + '</td><td class="num">' + (kills ? Math.round(100 * (p.kills + p.assists) / kills) + "%" : "–") + "</td>" + c(p.net_worth, "n") + '<td class="num">' + fmt(p.net_worth / min) + "</td>" + c(p.last_hits, "l") + c(l.player_damage, "d") + c(l.boss_damage, "o") + c(l.player_healing, "h") + '<td class="num">' + fmt(l.player_damage_taken || 0) + '</td><td><a class="btn ghost small" href="#' + m.match_id + "/" + p.account_id + '"' + (on ? ' aria-current="true"' : "") + ">" + (on ? "Reviewing" : "Review") + "</a></td></tr>";
        }).join("") + "</tbody></table></div>";
    });
    board.innerHTML = html + '<p class="fine">Kill part is the share of the team\'s kills a player killed or assisted. Gold numbers are the best in the match.</p>';
    var me = M.list.filter(function (p) { return String(p.account_id) === String(account); })[0];
    if (me) showReview(me); else { review.innerHTML = '<p class="note m-pick">Press Review on a player above for their full breakdown.</p>'; shownSlot = null; }
  }

  // ---------- whole match ----------
  function svgFrame(W, H, body, label) { return '<div class="t-chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label) + '">' + body + "</svg></div>"; }
  function showOverview() {
    if (stopReplay) stopReplay();
    var W = 900, H = 260, L = 60, R = 16, T = 16, Bt = 30, dur = M.dur, pts = [], hi = 2000;
    for (var t = 0; t <= dur; t += 30) { var v = M.teamNet(0, t) - M.teamNet(1, t); pts.push([t, v]); hi = Math.max(hi, Math.abs(v)); }
    hi *= 1.1;
    function x(t) { return L + (W - L - R) * t / dur; }
    function y(v) { return T + (H - T - Bt) * (0.5 - v / (2 * hi)); }
    var line = pts.map(function (p, i) { return (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1); }).join(""), g = "";
    var st = hi > 30000 ? 20000 : hi > 12000 ? 10000 : hi > 5000 ? 4000 : 1000;
    for (var n = -Math.floor(hi / st) * st; n <= hi; n += st) g += '<line class="grid' + (n ? "" : " mid") + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(n) + '" y2="' + y(n) + '"/><text x="' + (L - 8) + '" y="' + (y(n) + 4) + '" text-anchor="end">' + Math.abs(n) / 1000 + "k</text>";
    for (t = 0; t <= dur; t += 300) g += '<text x="' + x(t) + '" y="' + (H - 8) + '" text-anchor="middle">' + t / 60 + "</text>";
    g += '<path class="line" stroke="#c9a45c" d="' + line + '"/><text x="' + (L + 6) + '" y="' + (T + 10) + '">' + TEAM[0] + ' ahead</text><text x="' + (L + 6) + '" y="' + (H - Bt - 6) + '">' + TEAM[1] + " ahead</text>";
    function leadAt(t) { return M.teamNet(0, t) - M.teamNet(1, t); }
    M.midboss.forEach(function (b) { g += '<circle cx="' + x(b.t) + '" cy="' + y(leadAt(b.t)) + '" r="6" class="mk-mid"><title>' + D.mins(b.t) + " Midboss killed by " + TEAM[b.killed] + "</title></circle>"; });
    M.objectives.forEach(function (o) { g += '<circle cx="' + x(o.t) + '" cy="' + y(leadAt(o.t)) + '" r="4" class="mk-t' + (1 - o.loser) + '"><title>' + D.mins(o.t) + " " + TEAM[1 - o.loser] + " destroyed " + esc(o.name) + "</title></circle>"; });

    // Biggest three-minute swing, and whether the lead ever changed hands.
    var swing = null;
    for (t = 0; t + 180 <= dur; t += 30) { var s = leadAt(t + 180) - leadAt(t); if (!swing || Math.abs(s) > Math.abs(swing.v)) swing = { t: t, v: s }; }
    var win = M.raw.winning_team, worst = 0, worstT = 0;
    pts.forEach(function (p) { var v = win === 0 ? p[1] : -p[1]; if (v < worst) { worst = v; worstT = p[0]; } });
    var facts = [];
    if (swing && Math.abs(swing.v) >= 1500) facts.push("Biggest swing: <b>" + TEAM[swing.v > 0 ? 0 : 1] + "</b> gained " + fmt(Math.abs(swing.v)) + " souls on the other team between " + D.mins(swing.t) + " and " + D.mins(swing.t + 180) + ".");
    if (worst <= -2000) facts.push("Comeback: " + TEAM[win] + " won after being " + fmt(-worst) + " souls behind at " + D.mins(worstT) + ".");
    var fb = M.kills[0]; if (fb && fb.killer) facts.push("First blood: " + esc(hname(fb.killer)) + " killed " + esc(hname(fb.victim)) + " at " + D.mins(fb.t) + ".");
    var w = [0, 0]; M.objectives.forEach(function (o) { if (o.id >= 5 && o.id <= 8) w[1 - o.loser]++; });
    if (M.raw.game_mode === 1) facts.push("Walkers destroyed: " + TEAM[0] + " " + w[0] + ", " + TEAM[1] + " " + w[1] + ". Midboss kills: " + [0, 1].map(function (t) { return TEAM[t] + " " + M.midboss.filter(function (b) { return b.killed === t; }).length; }).join(", ") + ".");
    M.midboss.forEach(function (b) { if (b.claimed !== b.killed && (b.claimed === 0 || b.claimed === 1)) facts.push(TEAM[b.claimed] + " stole the Rejuvenator from " + TEAM[b.killed] + " at " + D.mins(b.t) + "."); });

    var ev = M.objectives.map(function (o) { return { t: o.t, team: 1 - o.loser, h: "<b>" + TEAM[1 - o.loser] + "</b> destroyed " + (/Shrine/.test(o.name) ? "a Shrine" : /^Patron$/.test(o.name) ? "the Patron and won" : "the " + o.name) }; })
      .concat(M.midboss.map(function (b) { return { t: b.t, team: b.killed, h: "<b>" + TEAM[b.killed] + "</b> killed the Midboss" }; }))
      .concat(M.fights.map(function (f) { return { t: f.start, team: f.winner, h: f.winner == null ? "Even fight, " + f.lost[0] + " for " + f.lost[1] : "<b>" + TEAM[f.winner] + "</b> won a fight, " + f.lost[1 - f.winner] + " for " + f.lost[f.winner] }; }))
      .sort(function (a, b) { return a.t - b.t; });
    over.innerHTML = '<h3 class="sub-h">How the match went</h3>' + svgFrame(W, H, g, "Soul lead over time") + '<ul class="t-key"><li><i style="background:#c9a45c"></i>Soul lead</li><li><i class="dot t0"></i>Objective to ' + TEAM[0] + '</li><li><i class="dot t1"></i>Objective to ' + TEAM[1] + '</li><li><i class="dot mid"></i>Midboss</li></ul><p class="fine">Minutes along the bottom. The game saves souls every 3 to 5 minutes, so values in between are estimated.</p>' +
      '<ul class="pc m-facts">' + facts.map(function (f) { return "<li>" + f + "</li>"; }).join("") + "</ul>" +
      '<div class="m-two"><div><h3 class="sub-h">Replay</h3><div id="m-replay"></div></div><div><h3 class="sub-h">Timeline</h3><ol class="m-events">' + ev.map(function (e) { return '<li class="' + (e.team == null ? "" : "t" + e.team) + '"><button type="button" data-t="' + Math.max(0, e.t - 10) + '">' + D.mins(e.t) + "</button><span>" + e.h + "</span></li>"; }).join("") + '</ol><p class="fine">A fight is three or more deaths close together. Press a time to see it on the map.</p></div></div>';
    replay(document.getElementById("m-replay"));
  }

  function replay(el) {
    if (!M.hasPaths) { el.innerHTML = '<p class="note">This match has no position data.</p>'; return; }
    el.innerHTML = '<div class="m-map" style="background-image:url(' + MAP + ')">' + M.list.map(function (p) { return '<span class="m-dot t' + p.team + '" data-s="' + p.player_slot + '" title="' + esc(hname(p)) + '">' + D.heroImg(p.hero_id) + "</span>"; }).join("") + '</div><div class="m-play"><button type="button" class="btn small" data-a="play">Play</button><input type="range" min="0" max="' + M.dur + '" step="1" value="0" aria-label="Match time"><b>0:00</b><select aria-label="Speed"><option value="10">10×</option><option value="30" selected>30×</option><option value="60">60×</option></select></div><p class="m-feed note"></p>';
    var dots = {}, range = el.querySelector("input"), time = el.querySelector("b"), feed = el.querySelector(".m-feed"), btn = el.querySelector("[data-a]"), speed = el.querySelector("select"), t = 0, raf = 0, lastF = 0;
    [].forEach.call(el.querySelectorAll(".m-dot"), function (d) { dots[d.dataset.s] = d; });
    function show(nt) {
      t = Math.max(0, Math.min(M.dur, nt)); range.value = t; time.textContent = D.mins(Math.floor(t));
      M.list.forEach(function (p) {
        var a = M.pos(p.player_slot, Math.floor(t)), d = dots[p.player_slot]; if (!a || !d) return;
        var xy = M.proj(a);
        d.style.left = xy[0] + "%"; d.style.top = xy[1] + "%"; d.classList.toggle("dead", a.hp <= 0); d.classList.toggle("me", p.player_slot === shownSlot);
      });
      var k = M.kills.filter(function (k) { return k.t <= t && k.t > t - 15; }).slice(-3).reverse();
      feed.innerHTML = k.length ? k.map(function (k) { return D.mins(k.t) + " " + (k.killer ? esc(hname(k.killer)) + " killed " : "Died: ") + esc(hname(k.victim)); }).join(" · ") : "&nbsp;";
    }
    function stop() { cancelAnimationFrame(raf); raf = 0; btn.textContent = "Play"; }
    function tick(n) { show(t + Math.min(0.1, (n - lastF) / 1000) * +speed.value); lastF = n; if (t >= M.dur) stop(); else raf = requestAnimationFrame(tick); }
    btn.addEventListener("click", function () { if (raf) return stop(); if (t >= M.dur) t = 0; lastF = performance.now(); btn.textContent = "Pause"; raf = requestAnimationFrame(tick); });
    range.addEventListener("input", function () { stop(); show(+range.value); });
    stopReplay = stop; replay.show = function (nt) { stop(); show(nt); }; replay.redraw = function () { show(t); };
    show(0);
  }
  over.addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b && replay.show) { replay.show(+b.dataset.t); document.getElementById("m-replay").scrollIntoView({ behavior: "smooth", block: "nearest" }); } });

  // ---------- one player ----------
  function bars(rows, total) {
    var max = Math.max.apply(null, rows.map(function (r) { return Math.max(r[1], r[2] || 0); })) || 1;
    return '<ul class="m-bars">' + rows.map(function (r) {
      return "<li><span>" + r[0] + '</span><div class="bar2"><i style="width:' + (100 * r[1] / max).toFixed(1) + '%"></i>' + (r[2] != null ? '<em style="left:' + (100 * r[2] / max).toFixed(1) + '%"></em>' : "") + "</div><b>" + fmt(r[1]) + (total ? "<small>" + Math.round(100 * r[1] / total) + "%</small>" : "") + "</b></li>";
    }).join("") + "</ul>";
  }
  function mateAvg(p, f) { var o = M.list.filter(function (x) { return x.team === p.team && x !== p; }); return o.reduce(function (s, x) { return s + f(x); }, 0) / (o.length || 1); }

  function laneHtml(p, tips) {
    var opp = M.list.filter(function (o) { return o.team !== p.team && o.assigned_lane === p.assigned_lane; }), mate = M.list.filter(function (o) { return o.team === p.team && o !== p && o.assigned_lane === p.assigned_lane; });
    if (!opp.length || M.dur < 540 || M.raw.game_mode !== 1 || !M.lane(p)) return "";
    var T = Math.min(600, M.dur), all = [p].concat(mate, opp);
    function k(o, f) { return M.kills.filter(function (x) { return x.t <= T && (f === "k" ? x.killer === o : x.victim === o); }).length; }
    var rows = all.map(function (o) { return { p: o, n: M.at(o, "net_worth", T), lh: M.at(o, "creep_kills", T), dn: M.at(o, "denies", T), dm: M.at(o, "player_damage", T), k: k(o, "k"), d: k(o, "d") }; });
    function sum(list) { return rows.filter(function (r) { return list.indexOf(r.p) >= 0; }).reduce(function (s, r) { return s + r.n; }, 0) / list.length; }
    var diff = sum([p].concat(mate)) - sum(opp), mine = rows[0].n - sum(opp);
    if (mine <= -1500) tips.unshift([90, "You were <b>" + fmt(-mine) + " souls behind</b> your lane opponents at 10 minutes."]);
    if (mine >= 1500) tips.unshift([40, "You won your lane by <b>" + fmt(mine) + " souls</b> at 10 minutes. Good laning."]);
    return '<section class="m-sec"><h3 class="sub-h">Your lane: ' + esc(M.lane(p)) + '</h3><p class="note">At ' + D.mins(T) + ", your side averaged " + fmt(Math.abs(diff)) + " souls per player " + (diff >= 0 ? "more" : "less") + ' than theirs.</p><div class="table-scroll"><table class="ledger"><thead><tr><th>Hero</th><th class="num">Souls</th><th class="num">Last hits</th><th class="num">Denies</th><th class="num">Kills</th><th class="num">Deaths</th><th class="num">Hero damage</th></tr></thead><tbody>' + rows.map(function (r) {
      return '<tr class="' + (r.p === p ? "on" : "") + '"><td><span class="who">' + D.heroImg(r.p.hero_id) + "<span>" + esc(hname(r.p)) + "<small>" + (r.p === p ? "You" : r.p.team === p.team ? "Lane partner" : "Opponent") + '</small></span></span></td><td class="num">' + fmt(r.n) + '</td><td class="num">' + fmt(r.lh) + '</td><td class="num">' + fmt(r.dn) + '</td><td class="num">' + r.k + '</td><td class="num">' + r.d + '</td><td class="num">' + fmt(r.dm) + "</td></tr>";
    }).join("") + '</tbody></table></div><p class="fine">By the lane the game assigned at the start. Players can swap lanes. Values between the game\'s 3-minute samples are estimated.</p></section>';
  }

  function phaseHtml(p) {
    var ph = [["Lane", 0, 600], ["Mid game", 600, 1200], ["Late game", 1200, M.dur]].filter(function (x) { return M.dur > x[1] + 60; }).map(function (x) { return [x[0], x[1], Math.min(x[2], M.dur)]; });
    return '<section class="m-sec"><h3 class="sub-h">Phase by phase</h3><div class="table-scroll"><table class="ledger"><thead><tr><th>Phase</th><th class="num">Souls / min</th><th class="num">Team average</th><th class="num">Last hits</th><th class="num">Kills</th><th class="num">Deaths</th><th class="num">Damage / min</th><th class="num">Time dead</th></tr></thead><tbody>' + ph.map(function (x) {
      var mn = (x[2] - x[1]) / 60, g = function (o, k) { return M.at(o, k, x[2]) - M.at(o, k, x[1]); };
      var s = g(p, "net_worth") / mn, a = mateAvg(p, function (o) { return g(o, "net_worth") / mn; });
      var d = M.kills.filter(function (k) { return k.victim === p && k.t > x[1] && k.t <= x[2]; });
      return "<tr><td>" + x[0] + ' <small class="note">' + x[1] / 60 + "–" + Math.round(x[2] / 60) + ' min</small></td><td class="num ' + (s >= a ? "up" : "down") + '">' + fmt(s) + '</td><td class="num">' + fmt(a) + '</td><td class="num">' + fmt(g(p, "creep_kills") + g(p, "neutral_kills")) + '</td><td class="num">' + M.kills.filter(function (k) { return k.killer === p && k.t > x[1] && k.t <= x[2]; }).length + '</td><td class="num">' + d.length + '</td><td class="num">' + fmt(g(p, "player_damage") / mn) + '</td><td class="num">' + D.mins(d.reduce(function (n, k) { return n + k.dead; }, 0)) + "</td></tr>";
    }).join("") + "</tbody></table></div></section>";
  }

  // ---------- what wins games on this hero (from herokeys.js) ----------
  var KEYTIPS = {
    dmg: "Fight more once your first items are in, and keep shooting through the whole fight instead of only finishing kills.",
    dmg10: "Trade shots in lane: hit the enemy whenever they step up for a last hit.",
    jungle: "Clear the camps near your lane between waves, and the bigger camps once they appear at 8:00.",
    souls10: "Win the lane on souls: take last hits, shoot your orbs, and don't trade away health for nothing.",
    cs10: "Kill more troopers in the first 10 minutes. Push the wave, then shoot the orbs.",
    deaths10: "Play the first 10 minutes safer. Back off when you're low instead of going for one more shot.",
    acc: 'Hit more shots: fight from a range you can hit from, and warm up with the <a href="./#drills">aim drills</a>.',
    hs: "Keep your crosshair at head height while you move.",
    lh: "Take more last hits all game, not just in lane. Push side lanes between fights.",
    denies: "Shoot the orbs from your own dying troopers so the enemy doesn't get them.",
    support: "Stay close to your teammates in fights and use your heals and shields early, before they're nearly dead.",
    antiheal: "Use your healing reduction on the enemy who heals or gets healed most.",
    taken: "Stand in front: take space and soak damage so your carries can shoot.",
    mitig: "Build and use your defensive items and abilities so you block more damage.",
    kp: "Join more fights with your team.",
    deaths: "Die less over the whole game.",
    obj: "Hit Guardians and Walkers after a won fight."
  };
  function keyValue(k, p) {
    var l = M.last(p), min = M.dur / 60, s = p.stats || [];
    function at10(f) {
      var pt = 0, pv = 0;
      for (var i = 0; i < s.length; i++) { var t = s[i].time_stamp_s, v = s[i][f] || 0; if (t >= 600) return pv + (v - pv) * (600 - pt) / Math.max(1, t - pt); pt = t; pv = v; }
      return null;
    }
    var shots = (l.shots_hit || 0) + (l.shots_missed || 0);
    switch (k) {
      case "souls10": return at10("net_worth");
      case "dmg10": return at10("player_damage");
      case "cs10": return at10("creep_kills");
      case "deaths10": return at10("deaths");
      case "dmg": return (l.player_damage || 0) / min;
      case "obj": return (l.boss_damage || 0) / min;
      case "jungle": return (l.neutral_damage || 0) / min;
      case "lh": return p.last_hits / min;
      case "denies": return p.denies;
      case "acc": return shots > 50 ? l.shots_hit / shots : null;
      case "hs": return l.hero_bullets_hit > 30 ? (l.hero_bullets_hit_crit || 0) / l.hero_bullets_hit : null;
      case "support": return ((l.teammate_healing || 0) + (l.teammate_barriering || 0)) / min;
      case "taken": return (l.player_damage_taken || 0) / min;
      case "mitig": return (l.damage_mitigated || 0) / min;
      case "antiheal": return (l.heal_prevented || 0) / min;
      case "kp": return (p.kills + p.assists) / (min / 10);
      case "deaths": return p.deaths / (min / 10);
    }
    return null;
  }
  function keyFmt(k, v) {
    if (k === "acc" || k === "hs") return (100 * v).toFixed(0) + "%";
    if (k === "deaths10" || k === "kp" || k === "deaths" || k === "lh") return v.toFixed(1);
    return fmt(v);
  }
  // Gun, spirit or tank, from where the souls in the final items went (same rule as tools/make_herokeys.py).
  function buildType(p) {
    var spend = { weapon: 0, vitality: 0, spirit: 0 }, total = 0;
    (p.items || []).forEach(function (it) { var x = D.item(it.item_id); if (x && !it.sold_time_s && spend[x.slot] != null) { spend[x.slot] += x.cost; total += x.cost; } });
    if (total < 6000) return null;
    var w = spend.weapon / total, v = spend.vitality / total, sp = spend.spirit / total;
    return w >= 0.45 && w >= sp + 0.15 ? "gun" : sp >= 0.45 && sp >= w + 0.15 ? "spirit" : v >= 0.45 ? "tank" : "hybrid";
  }
  function buildPick(hero) { try { return localStorage.getItem("deadlocked-build:" + hero) || "auto"; } catch (e) { return "auto"; } }
  function heroKeysHtml(p, tips) {
    var HK = window.HEROKEYS, hero = HK && HK.heroes[p.hero_id];
    if (!hero) return "";
    var BN = HK.build_names || {}, found = buildType(p), pick = buildPick(p.hero_id), want = pick === "auto" ? found : pick;
    var h = want && want !== "all" && hero.builds && hero.builds[want] ? hero.builds[want] : hero, using = h === hero ? null : want;
    if (!h.keys || !h.keys.length) { h = hero; using = null; }
    if (!h.keys || !h.keys.length) return "";
    var name = esc(hname(p)), who = (using ? esc(BN[using]) + " " : "") + name, low = HK.lower_better || [], rows = "", misses = 0;
    var bl = Object.keys(hero.builds || {});
    var picker = '<div class="controls"><label>Your build <select id="hk-build"><option value="auto"' + (pick === "auto" ? " selected" : "") + ">Detect from this match" + (found ? " (" + esc(BN[found]) + ")" : "") + "</option>" +
      bl.map(function (b) { var x = hero.builds[b]; return '<option value="' + b + '"' + (pick === b ? " selected" : "") + ">" + esc(BN[b]) + " build: " + x.share.toFixed(0) + "% of " + name + " players, " + x.wr.toFixed(0) + "% win</option>"; }).join("") +
      '<option value="all"' + (pick === "all" ? " selected" : "") + ">All builds together</option></select></label></div>";
    var split = bl.length > 1 ? '<p class="note">' + bl.map(function (b) { return esc(BN[b]) + " " + name + " wins " + hero.builds[b].wr.toFixed(0) + "%"; }).join(" · ") + ".</p>" : "";
    var why = !using && want && want !== "all" ? '<p class="note">Not enough ' + esc(BN[want] || want) + " " + name + " games to split them out, so this uses every " + name + " game.</p>" : "";
    h.keys.forEach(function (k, i) {
      var v = keyValue(k, p), t = h.target[k], g = h.gap[k];
      if (v == null || !t || !g) return;
      var down = low.indexOf(k) >= 0, better = function (a, b) { return down ? a <= b : a >= b; };
      var verdict = better(v, t[0]) ? ["g", "Like a winner"] : better(v, t[1]) ? ["m", "Close: above most, below winners"] : ["b", "Below most players"];
      if (verdict[0] === "b" && ++misses <= 2) { tips.push([92 - 4 * i, "<b>" + esc(HK.labels[k]) + "</b> decides a lot of " + who + " games, and yours was " + keyFmt(k, v) + " against " + keyFmt(k, t[0]) + " for winning " + who + " players. " + (KEYTIPS[k] || "")]); }
      rows += '<li class="hk-' + verdict[0] + '"><div class="hk-top"><b>' + esc(HK.labels[k]) + '</b><span class="hk-v">' + keyFmt(k, v) + "<small>you</small></span><span class=\"hk-v\">" + keyFmt(k, t[0]) + "<small>winners</small></span><span class=\"hk-v\">" + keyFmt(k, t[1]) + '<small>everyone</small></span><em>' + verdict[1] + '</em></div><p>' + who + " players in the " + (down ? "lowest" : "highest") + " third for this win <b>" + g[0].toFixed(0) + "%</b> of games; the " + (down ? "highest" : "lowest") + " third win " + g[1].toFixed(0) + "%. " + (verdict[0] === "g" ? "" : KEYTIPS[k] || "") + "</p></li>";
    });
    if (!rows) return "";
    return '<section class="m-sec" id="hk-sec"><h3 class="sub-h">What wins games on ' + who + "</h3>" + picker + split + why + '<p class="note">' + (misses ? "You were below most players on " + misses + " of these." : "You were at least as good as most " + who + " players on all of these.") + '</p><ol class="hk-list">' + rows + '</ol><p class="fine">From ' + HK.matches.toLocaleString("en-US") + " normal matches over the last " + HK.days + " days, all ranks" + (using ? ", only " + h.n.toLocaleString("en-US") + " games where " + name + " had a " + esc(BN[using].toLowerCase()) + " build" : "") + ". A build counts as gun, spirit or tank when at least 45% of the souls in the final items went to that kind of item, and mixed otherwise. These are the stats where " + who + " games are won or lost more than on a typical hero. Winners do more of everything, so kills, deaths and objectives are left out here. Updated every day.</p></section>";
  }

  function soulsHtml(p, tips) {
    var s = M.souls(p), tot = Object.keys(s).reduce(function (n, k) { return n + s[k]; }, 0);
    var rows = Object.keys(s).sort(function (a, b) { return s[b] - s[a]; }).map(function (k) { return [k, s[k], mateAvg(p, function (o) { return M.souls(o)[k] || 0; })]; });
    var j = s["Jungle camps"] || 0, ja = mateAvg(p, function (o) { return M.souls(o)["Jungle camps"] || 0; });
    if (ja - j > 2000 && M.dur > 1200) tips.push([50, "You took <b>" + fmt(j) + " souls from jungle camps</b>. Your teammates averaged " + fmt(ja) + "."]);
    var l = M.last(p), poss = l.possible_creeps || 0, got = l.creep_kills || 0, bf = M.buffs(p), ba = mateAvg(p, M.buffs);
    return '<section class="m-sec"><h3 class="sub-h">Where your souls came from</h3>' + bars(rows, tot) + '<p class="fine">The mark on each bar is your teammates\' average.' + (poss ? " You last-hit " + got + " of the " + poss + " troopers the game says were available to you (" + Math.round(100 * got / poss) + "%)." : "") + " Permanent buffs picked up: " + bf + " (teammates averaged " + ba.toFixed(1) + ").</p></section>";
  }

  function damageHtml(p, tips) {
    var foes = M.list.filter(function (o) { return o.team !== p.team; });
    var dealt = foes.map(function (o) { return [D.heroImg(o.hero_id) + esc(hname(o)), M.damage(p, o)]; }).sort(function (a, b) { return b[1] - a[1]; }), taken = foes.map(function (o) { return [D.heroImg(o.hero_id) + esc(hname(o)), M.damage(o, p), o]; }).sort(function (a, b) { return b[1] - a[1]; });
    var td = dealt.reduce(function (n, r) { return n + r[1]; }, 0), tt = taken.reduce(function (n, r) { return n + r[1]; }, 0);
    if (!td && !tt) return "";
    var ty = M.damageTypes(p), tys = Object.keys(ty).sort(function (a, b) { return ty[b] - ty[a]; });
    var top = taken[0];
    if (tt && top[1] / tt > 0.35) {
      var st = (B[top[2].hero_id] || {}).style, tt2 = M.damageTypes(top[2]), gun = tt2.Gun || 0, abil = tt2["Abilities and items"] || 0;
      tips.push([60, "<b>" + esc(hname(top[2])) + "</b> did " + Math.round(100 * top[1] / tt) + "% of the damage you took" + (gun > 1.5 * abil ? ", mostly a gun hero this game, so bullet resist would have helped" : abil > 1.5 * gun ? ", mostly with abilities and items, so spirit resist would have helped" : st ? "" : "") + '. <a href="counter.html#' + D.slug(hname(p)) + "/" + top[2].hero_id + '">Counter items</a>']);
    }
    return '<section class="m-sec"><h3 class="sub-h">Damage</h3><div class="m-two"><div><h4>Dealt to (' + fmt(td) + ")</h4>" + bars(dealt, td) + "<h4>How</h4>" + bars(tys.map(function (k) { return [k, ty[k]]; }), td) + "</div><div><h4>Taken from (" + fmt(tt) + ")</h4>" + bars(taken.map(function (r) { return [r[0], r[1]]; }), tt) + '</div></div><p class="fine">Damage between heroes only.</p></section>';
  }

  function deathsHtml(p, tips) {
    var ds = M.kills.filter(function (k) { return k.victim === p; }), ks = M.kills.filter(function (k) { return k.killer === p; });
    if (!ds.length && !ks.length) return "";
    var dead = ds.reduce(function (n, k) { return n + k.dead; }, 0), out = ds.filter(function (k) { return k.allies != null && k.enemies > k.allies + 1; }), alone = ds.filter(function (k) { return k.allies === 0; });
    if (ds.length >= 4 && out.length / ds.length >= 0.5) tips.push([80, "<b>" + out.length + " of your " + ds.length + " deaths</b> came while outnumbered within 40 m. Check the minimap before you go in, and wait for your team."]);
    else if (ds.length >= 4 && alone.length / ds.length >= 0.5) tips.push([70, "<b>" + alone.length + " of your " + ds.length + " deaths</b> came with no teammate within 40 m."]);
    if (dead / M.dur > 0.12 && M.raw.game_mode === 1) tips.push([65, "You were dead for <b>" + D.mins(dead) + "</b>, " + Math.round(100 * dead / M.dur) + "% of the match."]);
    var by = {}; ds.forEach(function (k) { if (k.killer) by[k.killer.player_slot] = (by[k.killer.player_slot] || 0) + 1; });
    var top = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })[0];
    if (top && by[top] >= 4) tips.push([55, "<b>" + esc(hname(M.P[top])) + "</b> killed you " + by[top] + ' times. <a href="guide.html#' + D.slug(hname(M.P[top])) + '">See how they play</a>.']);
    function mk(k, c, label) { var xy = M.proj(k); return '<button type="button" class="m-mk ' + c + '" style="left:' + xy[0].toFixed(1) + "%;top:" + xy[1].toFixed(1) + '%" data-jump="' + Math.max(0, k.t - 12) + '" title="' + label + '" aria-label="' + label + '"></button>'; }
    return '<section class="m-sec"><h3 class="sub-h">Deaths and kills</h3><div class="m-two"><div><div class="m-map" style="background-image:url(' + MAP + ')">' + ds.map(function (k) { return mk(k, "d", "Died at " + D.mins(k.t) + (k.killer ? " to " + esc(hname(k.killer)) : "")); }).join("") + ks.map(function (k) { return mk(k, "k", "Killed " + esc(hname(k.victim)) + " at " + D.mins(k.t)); }).join("") + '</div><ul class="t-key"><li><i class="dot d"></i>Your deaths</li><li><i class="dot k"></i>Your kills</li></ul></div><div>' +
      (ds.length ? '<ol class="m-events">' + ds.map(function (k) { return '<li><button type="button" data-jump="' + Math.max(0, k.t - 12) + '">' + D.mins(k.t) + "</button><span>" + (k.killer ? "Killed by <b>" + esc(hname(k.killer)) + "</b>" : "Died") + "<small>" + (k.allies == null ? "" : k.allies + (k.allies === 1 ? " ally" : " allies") + " and " + k.enemies + (k.enemies === 1 ? " enemy" : " enemies") + " within 40 m · ") + "dead for " + k.dead + " s</small></span></li>"; }).join("") + "</ol>" : '<p class="note">No deaths. Very clean.</p>') +
      '</div></div><p class="fine">Press a marker or time to watch that moment in the replay. Total time dead: ' + D.mins(dead) + ". Distances are on the map and ignore height.</p></section>";
  }

  function fightsHtml(p, tips) {
    if (!M.fights.length) return "";
    var fs = M.fights.map(function (f) { return { f: f, here: f.in(p), won: f.winner === p.team, even: f.winner == null, k: f.ks.filter(function (k) { return k.killer === p; }).length, d: f.ks.some(function (k) { return k.victim === p; }) }; });
    var here = fs.filter(function (x) { return x.here; }), miss = fs.filter(function (x) { return !x.here && !x.won && !x.even; });
    function wl(a) { return a.filter(function (x) { return x.won; }).length + " won, " + a.filter(function (x) { return !x.won && !x.even; }).length + " lost"; }
    var first = here.filter(function (x) { return x.f.ks[0].victim === p; }).length;
    if (first >= 3 && first / here.length >= 0.4) tips.push([75, "You were the <b>first to die in " + first + " of " + here.length + " fights</b>. Let someone tankier go in first, or stand further back."]);
    if (fs.length >= 4 && miss.length >= 3) tips.push([58, "Your team lost <b>" + miss.length + " fights you weren't in</b>."]);
    return '<section class="m-sec"><h3 class="sub-h">Fights</h3><p class="note">You were in ' + here.length + " of " + fs.length + " fights (" + wl(here) + ")" + (fs.length > here.length ? ". Without you: " + wl(fs.filter(function (x) { return !x.here; })) : "") + '.</p><div class="table-scroll"><table class="ledger"><thead><tr><th>Time</th><th>Result</th><th class="num">Your team lost</th><th class="num">They lost</th><th style="padding-left:28px">You</th></tr></thead><tbody>' + fs.map(function (x) {
      return '<tr><td><button type="button" class="linkish" data-jump="' + Math.max(0, x.f.start - 12) + '">' + D.mins(x.f.start) + '</button></td><td class="' + (x.even ? "" : x.won ? "up" : "down") + '">' + (x.even ? "Even" : x.won ? "Won" : "Lost") + '</td><td class="num">' + x.f.lost[p.team] + '</td><td class="num">' + x.f.lost[1 - p.team] + "</td><td style=\"padding-left:28px\">" + (!x.here ? '<span class="note">Not there</span>' : [x.k ? x.k + (x.k > 1 ? " kills" : " kill") : "", x.d ? "died" : "survived"].filter(Boolean).join(", ")) + "</td></tr>";
    }).join("") + "</tbody></table></div></section>";
  }

  function skillHtml(p) {
    var sk = M.skills(p), b = B[p.hero_id]; if (!sk.length || !b) return "";
    var kit = {}; (b.kit || []).forEach(function (a) { kit[a.id] = a; });
    sk = sk.filter(function (s) { return kit[s[1]]; });
    var ref = (b.points || []).map(function (x) { return x[0] + ":" + x[1]; }), same = 0;
    var html = sk.map(function (s, i) { var ok = ref[i] === s[1] + ":" + s[2]; if (ok) same++; return '<li class="' + (ok ? "ok" : "") + '"><img src="' + esc(kit[s[1]].img) + '" alt="' + esc(kit[s[1]].name) + '" title="' + esc(kit[s[1]].name) + '" loading="lazy" referrerpolicy="no-referrer"><b>' + (s[2] ? "Upgrade " + s[2] : "Unlock") + "</b><small>" + D.mins(s[0]) + "</small></li>"; }).join("");
    return '<section class="m-sec"><h3 class="sub-h">Ability order</h3><ol class="m-skills">' + html + '</ol><p class="fine">' + same + " of " + sk.length + " steps match the most common Oracle+ order (outlined). A different order isn't wrong by itself. <a href=\"builds.html#" + D.slug(hname(p)) + '">See the usual order</a>.</p></section>';
  }

  function itemsHtml(p, tips) {
    var DB = (window.ITEMDB || {}).items || {}, b = B[p.hero_id], planned = {}, late = [];
    var bought = (p.items || []).filter(function (it) { return D.item(it.item_id) && it.game_time_s > 0; });
    if (M.raw.game_mode !== 1) b = null;
    if (b) b.phases.forEach(function (ph) { if (ph.name !== "Situational") ph.items.forEach(function (it) { planned[it[0]] = it[3]; }); });
    var html = '<section class="m-sec"><h3 class="sub-h">Your items</h3><ol class="m-items">' + bought.map(function (it) {
      var info = D.item(it.item_id), when = it.game_time_s / 60, note = "", pl = planned[it.item_id];
      if (pl != null) {
        var diff = when - pl;
        note = '<small class="' + (diff > 3 ? "down" : diff < -1 ? "up" : "") + '">' + (Math.abs(diff) < 1 ? "on time with top players" : Math.abs(diff).toFixed(0) + " min " + (diff > 0 ? "later" : "earlier") + " than top players") + "</small>";
        if (diff > 4 && info.tier >= 3) late.push(info.name);
      } else if (b) note = "<small>not in the site build</small>";
      // An item that left the inventory when one of its upgrades was bought was upgraded, not sold.
      var upg = it.sold_time_s ? bought.filter(function (x) { return ((DB[x.item_id] || {}).from || []).indexOf(it.item_id) >= 0 && Math.abs(x.game_time_s - it.sold_time_s) <= 3; })[0] : null;
      return '<li class="item' + (it.sold_time_s && !upg ? " sold" : "") + '">' + D.itemImg(it.item_id) + '<span class="nm"><a href="items.html#' + D.slug(info.name) + '">' + esc(info.name) + "</a>" + note + '</span><span class="val">' + D.mins(it.game_time_s) + (it.sold_time_s ? "<small>" + (upg ? "upgraded " : "sold ") + D.mins(it.sold_time_s) + "</small>" : "") + "</span></li>";
    }).join("") + "</ol>";
    if (b) {
      var missing = [];
      b.phases.forEach(function (ph) { if (ph.name === "Core" || ph.name === "Mid") ph.items.forEach(function (it) { if (it[3] < M.dur / 60 && !bought.some(function (x) { return x.item_id === it[0]; })) missing.push(it[0]); }); });
      if (late.length) tips.push([45, "Your " + esc(late.slice(0, 3).join(", ")) + " came more than 4 minutes later than top players usually get " + (late.length > 1 ? "them" : "it") + "."]);
      if (missing.length) html += '<p class="note">In the site build but not bought: ' + missing.slice(0, 6).map(function (id) { var i = D.item(id); return '<a href="items.html#' + D.slug(i.name) + '">' + esc(i.name) + "</a>"; }).join(", ") + '. <a href="builds.html#' + D.slug(hname(p)) + '">See the full build</a></p>';
    }
    // Shared items with the enemy's damage in mind: total resist bought.
    var kept = bought.filter(function (it) { return !it.sold_time_s; }).map(function (it) { return it.item_id; }), st = D.sumStats(kept);
    html += '<p class="fine">At the end: ' + kept.length + " items, +" + fmt(st["Bullet Resist %"] || 0) + "% bullet resist and +" + fmt(st["Spirit Resist %"] || 0) + "% spirit resist from listed item stats added up, +" + fmt(st["Bonus Health"] || 0) + " health.</p></section>";
    return html;
  }

  function soulChart(p, cv) {
    if (!p.stats || !p.stats.length) return "";
    var W = 900, H = 270, L = 56, R = 16, T = 14, Bt = 30, dur = M.dur, line = function (o) { var a = [[0, 0]].concat(o.stats.map(function (s) { return [s.time_stamp_s, s.net_worth]; })); if (a[a.length - 1][0] < dur) a.push([dur, o.net_worth]); return a; };
    var you = line(p), avg = cv && cv.length ? cv.map(function (c) { return [c.game_time / 100 * dur, c.net_worth_avg]; }) : [], oth = overlay && M.P[overlay] && M.P[overlay] !== p ? line(M.P[overlay]) : [];
    var hi = Math.max.apply(null, you.concat(avg, oth).map(function (a) { return a[1]; })) * 1.05;
    function x(t) { return L + (W - L - R) * t / dur; } function y(v) { return T + (H - T - Bt) * (1 - v / hi); }
    function path(a) { return a.map(function (q, i) { return (i ? "L" : "M") + x(q[0]).toFixed(1) + " " + y(q[1]).toFixed(1); }).join(""); }
    var g = "", st = hi > 40000 ? 10000 : 5000;
    for (var v = 0; v <= hi; v += st) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v / 1000 + "k</text>";
    for (var t = 0; t <= dur; t += 300) g += '<text x="' + x(t) + '" y="' + (H - 8) + '" text-anchor="middle">' + t / 60 + "</text>";
    M.kills.forEach(function (k) { if (k.victim === p) g += '<line class="death" x1="' + x(k.t) + '" x2="' + x(k.t) + '" y1="' + T + '" y2="' + (H - Bt) + '"><title>Died at ' + D.mins(k.t) + "</title></line>"; });
    if (avg.length) g += '<path class="line avg" d="' + path(avg) + '"/>';
    if (oth.length) g += '<path class="line" stroke="#6aa9e9" d="' + path(oth) + '"/>';
    g += '<path class="line" stroke="#c9a45c" d="' + path(you) + '"/>';
    return '<section class="m-sec"><h3 class="sub-h">Souls over the match</h3><div class="controls"><label>Compare with <select id="m-overlay"><option value="">Nobody else</option>' + M.list.filter(function (o) { return o !== p; }).map(function (o) { return '<option value="' + o.player_slot + '"' + (String(o.player_slot) === overlay ? " selected" : "") + ">" + esc(hname(o)) + (o.team === p.team ? " (ally)" : " (enemy)") + "</option>"; }).join("") + "</select></label></div>" + svgFrame(W, H, g, "Souls over time") + '<ul class="t-key"><li><i style="background:#c9a45c"></i>You</li>' + (oth.length ? '<li><i style="background:#6aa9e9"></i>' + esc(hname(M.P[overlay])) + "</li>" : "") + (avg.length ? '<li><i class="avg"></i>' + esc(groupName()) + " average on " + esc(hname(p)) + '</li>' : "") + '<li><i class="death"></i>Your deaths</li></ul>' + (avg.length ? '<p class="fine">The average line is by share of the match played, stretched to this match\'s length.</p>' : "") + "</section>";
  }

  function showReview(p) {
    var m = M.raw, min = M.dur / 60, won = p.team === m.winning_team, l = M.last(p), shots = (l.shots_hit || 0) + (l.shots_missed || 0), mine = ++token, fresh = shownSlot !== p.player_slot;
    shownSlot = p.player_slot; if (replay.redraw && stopReplay) replay.redraw();
    var val = { net_worth_per_min: p.net_worth / min, player_damage_per_min: (l.player_damage || 0) / min, last_hits: p.last_hits, kills_plus_assists: p.kills + p.assists, deaths: p.deaths, denies: p.denies, boss_damage_per_min: (l.boss_damage || 0) / min, neutral_damage_per_min: (l.neutral_damage || 0) / min, accuracy: shots ? l.shots_hit / shots : null, crit_shot_rate: l.hero_bullets_hit ? (l.hero_bullets_hit_crit || 0) / l.hero_bullets_hit : null, healing_per_min: (l.player_healing || 0) / min };
    review.innerHTML = '<div class="build-head">' + D.heroImg(p.hero_id, "build-pic") + '<div><p class="kicker">Player review</p><h2>' + esc(hname(p)) + '</h2><p class="tags"><span class="tag-style">' + (won ? "Win" : "Loss") + "</span><span>" + p.kills + " / " + p.deaths + " / " + p.assists + "</span><span>" + fmt(p.net_worth) + " souls</span><span>" + TEAM[p.team] + "</span><span>" + esc(M.lane(p)) + '</span><a href="player.html#' + p.account_id + '">Player profile</a><a href="progress.html#' + p.account_id + '">Progress</a><a href="builds.html#' + D.slug(hname(p)) + '">Build</a>' + (window.ShareCard ? '<button type="button" class="btn small" id="m-pic">Save picture</button>' : "") + '</p></div></div><div class="controls"><label>Compare with players at <select id="m-group"><option value="near"' + (group === "near" ? " selected" : "") + ">" + (avgBadge() ? "this match's rank (" + esc(RANKS[Math.floor(avgBadge() / 10)] || "") + ")" : "Oracle and up (match rank unknown)") + '</option><option value="high"' + (group === "high" ? " selected" : "") + '>Oracle and up</option></select></label></div><div id="m-body"><p class="note">Comparing with other ' + esc(hname(p)) + " players…</p></div>";
    document.getElementById("m-group").addEventListener("change", function () { group = this.value; showReview(p); });
    var picBtn = document.getElementById("m-pic"), overallNow = null;
    if (picBtn) picBtn.addEventListener("click", function () {
      var st = [["Result", won ? "Win" : "Loss"], ["K / D / A", p.kills + " / " + p.deaths + " / " + p.assists], ["Souls", fmt(p.net_worth)], ["Souls / min", fmt(p.net_worth / min)], ["Length", D.mins(M.dur)]];
      if (overallNow != null) st.push(["vs same hero", "Top " + Math.max(1, Math.round(100 - overallNow)) + "%"]);
      window.ShareCard.save({ kicker: "Match " + m.match_id + " · " + TEAM[p.team], title: hname(p), sub: M.lane(p) + " · " + fmt(l.player_damage || 0) + " hero damage · " + fmt(l.boss_damage || 0) + " objective damage",
        avatar: (D.byId[p.hero_id] || {}).img, heroes: [], stats: st }, "deadlock-match-" + m.match_id + ".png", picBtn);
    });
    if (fresh) review.scrollIntoView({ behavior: "smooth", block: "start" });
    var brawl = m.game_mode !== 1;
    Promise.all(brawl ? [null, null] : [api("player-stats/metrics", p.hero_id), api("player-performance-curve?resolution=5", p.hero_id)]).then(function (r) {
      if (mine !== token || shownSlot !== p.player_slot) return;
      var mt = r[0], cv = r[1], tips = [], sc = {}, n0 = function (v) { return fmt(v); }, pc = function (v) { return (100 * v).toFixed(0) + "%"; };
      var ROWS = [["net_worth_per_min", "Souls per minute", n0], ["player_damage_per_min", "Hero damage per min", n0], ["last_hits", "Last hits", n0], ["kills_plus_assists", "Kills + assists", n0], ["deaths", "Deaths", n0, true], ["boss_damage_per_min", "Objective damage per min", n0], ["neutral_damage_per_min", "Jungle damage per min", n0], ["denies", "Denies", n0], ["accuracy", "Gun accuracy", pc], ["crit_shot_rate", "Headshot rate", pc], ["healing_per_min", "Healing per min", n0]];
      var bench = "", used = [];
      if (mt) {
        ROWS.forEach(function (w) {
          var s = mt[w[0]], v = val[w[0]]; if (v == null || !s || s.percentile50 == null) return;
          var P = pct(s, v), good = w[3] ? 100 - P : P; sc[w[0]] = good; used.push(good);
          bench += '<div class="m-stat"><span>' + w[1] + "</span><b>" + w[2](v) + "<i>avg " + w[2](s.avg) + '</i></b><div class="m-meter"><i style="width:' + good.toFixed(0) + '%" class="' + (good >= 60 ? "g" : good >= 35 ? "m" : "b") + '"></i></div><small>Better than ' + good.toFixed(0) + "%</small></div>";
        });
      }
      var A = mt || {}, a = function (k) { return A[k] ? fmt(A[k].avg) : ""; };
      if (sc.net_worth_per_min < 35) tips.push([85, "Farm was behind: <b>" + fmt(val.net_worth_per_min) + " souls a minute</b> against an average of " + a("net_worth_per_min") + "."]);
      if (sc.deaths < 30) tips.push([72, "<b>" + p.deaths + " deaths</b> against an average of " + a("deaths") + "."]);
      if (sc.player_damage_per_min < 35 && sc.net_worth_per_min >= 50) tips.push([62, "You had the souls but not the damage. Join more fights once your core items are done."]);
      if (sc.accuracy < 25) tips.push([48, "Gun accuracy was " + pc(val.accuracy) + " against an average of " + pc(A.accuracy.avg) + '. The <a href="./#drills">aim drills</a> help with this.']);
      if (sc.boss_damage_per_min < 20) tips.push([42, "Little objective damage. After a won fight, hit a Walker or Guardian before going back to farm."]);
      var good = [["net_worth_per_min", "farming"], ["player_damage_per_min", "hero damage"], ["kills_plus_assists", "being in kills"], ["deaths", "staying alive"], ["boss_damage_per_min", "objective damage"], ["last_hits", "last hits"], ["accuracy", "aim"], ["denies", "denying"], ["healing_per_min", "healing"]].filter(function (g) { return sc[g[0]] >= 70; }).sort(function (x, y) { return sc[y[0]] - sc[x[0]]; }).slice(0, 4);
      var keysSec = brawl ? "" : heroKeysHtml(p, tips), parts = laneHtml(p, tips) + phaseHtml(p) + soulChart(p, cv) + soulsHtml(p, tips) + damageHtml(p, tips) + deathsHtml(p, tips) + fightsHtml(p, tips) + skillHtml(p) + itemsHtml(p, tips);
      tips.sort(function (x, y) { return y[0] - x[0]; });
      var overall = used.length >= 6 ? used.reduce(function (s, v) { return s + v; }, 0) / used.length : null;
      overallNow = overall;
      document.getElementById("m-body").innerHTML = '<div class="m-two"><section><h3 class="sub-h">What to work on</h3>' + (tips.length ? '<ol class="g-tips">' + tips.slice(0, 6).map(function (t) { return "<li>" + t[1] + "</li>"; }).join("") + "</ol>" : '<p class="note">Nothing stands out as a big problem.</p>') + '</section><section><h3 class="sub-h">What went well</h3>' + (good.length ? '<ul class="pc pros">' + good.map(function (g) { return "<li>" + g[1].charAt(0).toUpperCase() + g[1].slice(1) + ": better than " + sc[g[0]].toFixed(0) + "%</li>"; }).join("") + "</ul>" : '<p class="note">No single stat was in the top 30% this time.</p>') + (overall != null ? '<p class="note">Across ' + used.length + " stats, you did better than <b>" + overall.toFixed(0) + "%</b> on average.</p>" : "") + "</section></div>" + keysSec +
        (bench ? '<section class="m-sec"><h3 class="sub-h">Compared with ' + esc(hname(p)) + " players, " + esc(groupName()) + '</h3><div class="m-bench">' + bench + '</div><p class="fine">Matches from the last 14 days. Deaths count the other way. Totals like last hits and kills aren\'t adjusted for match length, so a short match looks lower.</p></section>' : brawl ? "" : '<p class="note">The comparison data couldn\'t be reached. The rest of the review still works.</p>') + parts;
      var hb = document.getElementById("hk-build");
      if (hb) hb.addEventListener("change", function () { try { localStorage.setItem("deadlocked-build:" + p.hero_id, hb.value); } catch (e) { /* storage blocked */ } var y = window.scrollY; showReview(p); setTimeout(function () { window.scrollTo(0, y); }, 50); });
      var ov = document.getElementById("m-overlay");
      if (ov) ov.addEventListener("change", function () { overlay = ov.value; var sec = ov.closest(".m-sec"), box = document.createElement("div"); box.innerHTML = soulChart(p, cv); sec.replaceWith(box.firstChild); bindOverlay(p, cv); });
    });
  }
  function bindOverlay(p, cv) { var ov = document.getElementById("m-overlay"); ov.focus(); ov.addEventListener("change", function () { overlay = ov.value; var box = document.createElement("div"); box.innerHTML = soulChart(p, cv); ov.closest(".m-sec").replaceWith(box.firstChild); bindOverlay(p, cv); }); }
  review.addEventListener("click", function (e) { var b = e.target.closest("[data-jump]"); if (b && replay.show && M.hasPaths) { replay.show(+b.dataset.jump); document.getElementById("m-replay").scrollIntoView({ behavior: "smooth", block: "center" }); } });

  // ---------- recent matches of the remembered player ----------
  function showRecent() {
    var id = null; try { id = localStorage.getItem("deadlocked-account"); } catch (e) { /* storage blocked */ }
    if (!id || !/^\d+$/.test(id)) return;
    D.history(id).then(function (list) {
      if (M || location.hash) return;
      var g = list.filter(function (m) { return m.game_mode === 1; }).sort(function (a, b) { return b.start_time - a.start_time; }).slice(0, 8);
      if (g.length) recent.innerHTML = '<h3 class="sub-h">Your recent matches</h3><ul class="p-matches">' + g.map(function (m) { var w = m.match_result === m.player_team; return '<li class="' + (w ? "w" : "l") + '">' + D.heroImg(m.hero_id) + '<span class="res">' + (w ? "Win" : "Loss") + '</span><span class="nm">' + esc((D.byId[m.hero_id] || {}).name || "Hero") + "<small>" + new Date(m.start_time * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " · " + Math.round(m.match_duration_s / 60) + ' min</small></span><span class="val">' + m.player_kills + " / " + m.player_deaths + " / " + m.player_assists + '</span><a class="m-link" href="#' + m.match_id + "/" + id + '">Review →</a></li>'; }).join("") + "</ul>";
    }).catch(function () { /* optional */ });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var id = parseId(q.value);
    if (!id) { status.textContent = "Enter a match ID: the number shown in the game's match history, or pick one on the Players page."; return; }
    location.hash = id;
  });
  function fromHash() { var a = location.hash.slice(1).split("/"); if (/^\d+$/.test(a[0])) { q.value = a[0]; load(a[0], a[1]); } }
  window.addEventListener("hashchange", fromHash);
  fromHash();
  if (!location.hash) showRecent();
})();
