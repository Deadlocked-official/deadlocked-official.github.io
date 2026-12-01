// Turns a match's raw metadata into the things the match review shows. Used by matchpage.js.
(function () {
  "use strict";
  var TEAM = ["Hidden King", "Archmother"], LANES = { 1: "York (yellow)", 4: "Broadway (blue)", 6: "Greenwich (green)" };
  var OBJ = { 0: "Patron", 1: "York Guardian", 3: "Broadway Guardian", 4: "Greenwich Guardian", 5: "York Walker", 7: "Broadway Walker", 8: "Greenwich Walker", 9: "Patron, first phase", 10: "Shrine", 11: "Shrine", 12: "York Base Guardians", 14: "Broadway Base Guardians", 15: "Greenwich Base Guardians" };
  var MAP_R = 10752, NEAR = 1575; // NEAR: 40 m in game units (39.37 to a metre)

  function prep(m) {
    var P = {}, paths = {}, M = { raw: m, TEAM: TEAM, LANES: LANES, P: P, dur: m.duration_s };
    m.players.forEach(function (p) { P[p.player_slot] = p; });
    M.list = m.players;
    ((m.match_paths || {}).paths || []).forEach(function (p) { paths[p.player_slot] = p; });
    var mp = m.match_paths || {}, step = mp.interval_s || 1;
    M.hasPaths = Object.keys(paths).length > 0;

    // Where a hero was at a time, and whether it was alive. Null when there's no path.
    M.pos = function (slot, t) {
      var p = paths[slot]; if (!p) return null;
      var i = Math.max(0, Math.min(p.x_pos.length - 1, Math.round(t / step)));
      return { x: p.x_min + p.x_pos[i] / mp.x_resolution * (p.x_max - p.x_min), y: p.y_min + p.y_pos[i] / mp.y_resolution * (p.y_max - p.y_min), hp: p.health ? p.health[i] : 100 };
    };
    M.proj = function (q) { return [100 * (q.x + MAP_R) / (2 * MAP_R), 100 * (MAP_R - q.y) / (2 * MAP_R)]; };

    // A cumulative stat at any time, interpolated between the samples the game saves every few minutes.
    M.at = function (p, key, t) {
      var s = p.stats || [], pt = 0, pv = 0;
      for (var i = 0; i < s.length; i++) {
        var v = s[i][key] || 0, ts = s[i].time_stamp_s;
        if (ts >= t) return pv + (v - pv) * (t - pt) / Math.max(1, ts - pt);
        pt = ts; pv = v;
      }
      return pv;
    };
    M.last = function (p) { return (p.stats || [])[(p.stats || []).length - 1] || {}; };
    M.lane = function (p) { return LANES[p.assigned_lane] || ""; };

    var kills = [];
    m.players.forEach(function (p) {
      (p.death_details || []).forEach(function (d) {
        var k = { t: d.game_time_s, victim: p, killer: P[d.killer_player_slot] || null, x: d.death_pos.x, y: d.death_pos.y, dead: d.death_duration_s || 0, allies: null, enemies: null };
        if (M.hasPaths) {
          k.allies = 0; k.enemies = 0;
          m.players.forEach(function (o) {
            if (o === p) return;
            var q = M.pos(o.player_slot, d.game_time_s - 1);
            if (!q || q.hp <= 0 || Math.hypot(q.x - k.x, q.y - k.y) > NEAR) return;
            if (o.team === p.team) k.allies++; else k.enemies++;
          });
        }
        kills.push(k);
      });
    });
    kills.sort(function (a, b) { return a.t - b.t; });
    M.kills = kills;

    // A fight: three or more deaths with no gap over 20 seconds, close enough together on the map.
    var fights = [], cur = null;
    kills.forEach(function (k) {
      if (cur && k.t - cur.end <= 20 && cur.ks.some(function (o) { return Math.hypot(o.x - k.x, o.y - k.y) < 4000; })) { cur.ks.push(k); cur.end = k.t; }
      else { cur = { start: k.t, end: k.t, ks: [k] }; fights.push(cur); }
    });
    M.fights = fights.filter(function (f) { return f.ks.length >= 3; }).map(function (f) {
      f.lost = [0, 0]; f.x = 0; f.y = 0;
      f.ks.forEach(function (k) { f.lost[k.victim.team]++; f.x += k.x / f.ks.length; f.y += k.y / f.ks.length; });
      f.winner = f.lost[0] === f.lost[1] ? null : f.lost[0] < f.lost[1] ? 0 : 1;
      f.in = function (p) {
        if (f.ks.some(function (k) { return k.victim === p || k.killer === p; })) return true;
        for (var t = f.start - 5; t <= f.end; t += 5) { var q = M.pos(p.player_slot, t); if (q && q.hp > 0 && Math.hypot(q.x - f.x, q.y - f.y) < NEAR * 1.5) return true; }
        return false;
      };
      return f;
    });

    // Objectives: "team" is the side that lost it. A time of 0 means it was never destroyed.
    M.objectives = (m.objectives || []).filter(function (o) { return o.destroyed_time_s > 0 && OBJ[o.team_objective_id]; }).map(function (o) { return { t: o.destroyed_time_s, loser: o.team, name: OBJ[o.team_objective_id], id: o.team_objective_id }; }).sort(function (a, b) { return a.t - b.t; });
    M.midboss = (m.mid_boss || []).map(function (b) { return { t: b.destroyed_time_s, killed: b.team_killed, claimed: b.team_claimed }; });

    M.teamNet = function (team, t) { var s = 0; m.players.forEach(function (p) { if (p.team === team) s += M.at(p, "net_worth", t); }); return s; };

    // Damage between players. The game lists every hit twice (by source and by type), so only the types are used.
    var TYPES = { Bullet: "Gun", Melee: "Melee", Ability: "Abilities and items", Misc: "Other" }, dm = m.damage_matrix || {}, sd = dm.source_details || { stat_type: [], source_name: [] };
    var pair = {}, types = {};
    (dm.damage_dealers || []).forEach(function (d) {
      (d.damage_sources || []).forEach(function (s) {
        var i = s.source_details_index, name = TYPES[sd.source_name[i]];
        if (sd.stat_type[i] !== 0 || !name) return;
        (s.damage_to_players || []).forEach(function (t) {
          var a = P[d.dealer_player_slot], b = P[t.target_player_slot], v = t.damage && t.damage.length ? t.damage[t.damage.length - 1] : 0;
          if (!a || !b || a.team === b.team) return;
          var k = a.player_slot + ">" + b.player_slot;
          pair[k] = (pair[k] || 0) + v;
          var ty = types[a.player_slot] || (types[a.player_slot] = {});
          ty[name] = (ty[name] || 0) + v;
        });
      });
    });
    M.damage = function (a, b) { return pair[a.player_slot + ">" + b.player_slot] || 0; };
    M.damageTypes = function (p) { return types[p.player_slot] || {}; };

    // Where souls came from.
    var SRC = { 1: "Hero kills", 6: "Assists", 2: "Troopers and orbs", 3: "Jungle camps", 4: "Objectives", 5: "Soul Urn", 7: "Denies", 8: "Team bonuses", 12: "Crates and breakables" };
    M.souls = function (p) {
      var out = {};
      (M.last(p).gold_sources || []).forEach(function (g) { var n = SRC[g.source] || "Other bonuses", v = (g.gold || 0) + (g.gold_orbs || 0); if (v) out[n] = (out[n] || 0) + v; });
      return out;
    };
    M.buffs = function (p) { return (p.power_up_buffs || []).reduce(function (s, b) { return s + (b.is_permanent ? (b.pickup_times_s || []).length : 0); }, 0); };

    // Ability unlocks and upgrades in order: [time, ability id, 0 for unlock or upgrade number].
    M.skills = function (p) {
      var n = {}, out = [];
      (p.items || []).filter(function (i) { return i.upgrade_id !== 1 && !(window.ITEMS || {})[i.item_id]; }).sort(function (a, b) { return a.game_time_s - b.game_time_s; }).forEach(function (i) {
        n[i.item_id] = n[i.item_id] == null ? 0 : n[i.item_id] + 1;
        if (n[i.item_id] <= 3) out.push([i.game_time_s, i.item_id, n[i.item_id]]);
      });
      return out;
    };
    return M;
  }
  window.ML = { prep: prep, TEAM: TEAM };
})();
