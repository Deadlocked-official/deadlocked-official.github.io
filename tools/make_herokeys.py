"""What wins games on each hero: herokeys.js for the match review.

For every hero, recent normal matches are split by each stat into thirds. A stat "matters" for a hero when
the top third of players wins much more often than the bottom third, more so than on most heroes.
Also saves what winning players on that hero usually reach (the median of winners), as a target.

Usage: python tools/make_herokeys.py <site_dir> [matches]
"""
import json, os, sys, time, urllib.request
from statistics import median

API = "https://api.deadlock-api.com/v1/"
UA = {"User-Agent": "deadlocked-site-builder/1.0"}
COLS = ("hero_id,team,kills,deaths,assists,net_worth,last_hits,denies,stats.time_stamp_s,stats.net_worth,stats.player_damage,"
        "stats.boss_damage,stats.neutral_damage,stats.shots_hit,stats.shots_missed,stats.hero_bullets_hit,stats.hero_bullets_hit_crit,"
        "stats.teammate_healing,stats.teammate_barriering,stats.player_damage_taken,stats.damage_mitigated,stats.heal_prevented,stats.deaths,stats.creep_kills")

# key: (label, higher is better)
FEATS = {
    "souls10": ("Souls at 10:00", True),
    "dmg10": ("Hero damage by 10:00", True),
    "cs10": ("Troopers killed by 10:00", True),
    "dmg": ("Hero damage per minute", True),
    "obj": ("Objective damage per minute", True),
    "jungle": ("Jungle damage per minute", True),
    "lh": ("Last hits per minute", True),
    "denies": ("Denies", True),
    "acc": ("Gun accuracy", True),
    "hs": ("Headshot rate", True),
    "support": ("Healing and shields for teammates per minute", True),
    "taken": ("Damage taken per minute", True),
    "mitig": ("Damage blocked per minute", True),
    "antiheal": ("Healing stopped per minute", True),
    "kp": ("Kills + assists per 10 minutes", True),
    "deaths10": ("Deaths before 10:00", False),
    "deaths": ("Deaths per 10 minutes", False),
}


GENERIC = ("obj", "kp", "deaths")


def get(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:
            print("retry", attempt, e)
            time.sleep(10 * (attempt + 1))
    raise RuntimeError("API unreachable: " + url)


def at(ts, vals, t):
    """Value of a running total at time t, read off the 3-minute samples."""
    if not ts or not vals:
        return None
    prev_t, prev_v = 0, 0
    for a, b in zip(ts, vals):
        if a >= t:
            return prev_v + (b - prev_v) * (t - prev_t) / max(1, a - prev_t)
        prev_t, prev_v = a, b
    return None  # match ended before t


def features(p, dur):
    last = lambda k: (p.get("stats_" + k) or [0])[-1]
    m = dur / 60
    shots = last("shots_hit") + last("shots_missed")
    ts = p.get("stats_time_stamp_s") or []
    return {
        "souls10": at(ts, p.get("stats_net_worth"), 600),
        "dmg10": at(ts, p.get("stats_player_damage"), 600),
        "cs10": at(ts, p.get("stats_creep_kills"), 600),
        "dmg": last("player_damage") / m,
        "obj": last("boss_damage") / m,
        "jungle": last("neutral_damage") / m,
        "lh": p["last_hits"] / m,
        "denies": p["denies"],
        "acc": last("shots_hit") / shots if shots > 50 else None,
        "hs": last("hero_bullets_hit_crit") / last("hero_bullets_hit") if last("hero_bullets_hit") > 30 else None,
        "support": (last("teammate_healing") + last("teammate_barriering")) / m,
        "taken": last("player_damage_taken") / m,
        "mitig": last("damage_mitigated") / m,
        "antiheal": last("heal_prevented") / m,
        "kp": (p["kills"] + p["assists"]) / (m / 10),
        "deaths10": at(ts, p.get("stats_deaths"), 600),
        "deaths": p["deaths"] / (m / 10),
    }


def main():
    site = sys.argv[1]
    want = int(sys.argv[2]) if len(sys.argv) > 2 else 6000
    since = int(time.time()) - 10 * 86400
    rows, max_id = {}, None
    got = 0
    while got < want:
        url = (f"{API}matches/metadata?game_mode=normal&min_unix_timestamp={since}&min_duration_s=900&include_info=true"
               f"&extra_player_columns={COLS}&limit=1000&order_by=match_id&order_direction=desc" + (f"&max_match_id={max_id - 1}" if max_id else ""))
        page = get(url)
        if not page:
            break
        for mt in page:
            win = mt.get("winning_team")
            dur = mt.get("duration_s") or 0
            if dur < 900 or win not in ("Team0", "Team1"):
                continue
            for p in mt.get("players", []):
                f = features(p, dur)
                f["win"] = p.get("team") == win
                rows.setdefault(p["hero_id"], []).append(f)
        got += len(page)
        max_id = min(m["match_id"] for m in page)
        print(got, "matches")

    # Win rate gap between the top and bottom third of each stat, per hero.
    gaps, out = {}, {}
    for hid, rs in rows.items():
        if len(rs) < 250:
            continue
        g, tg = {}, {}
        for k, (label, up) in FEATS.items():
            vals = sorted(((r[k], r["win"]) for r in rs if r.get(k) is not None), key=lambda x: x[0])  # ties keep match order
            if len(vals) < 200 or vals[0][0] == vals[-1][0] and vals[0][0] == 0:
                continue
            n = len(vals) // 3
            lo, hi = vals[:n], vals[-n:]
            wlo, whi = sum(w for _, w in lo) / n, sum(w for _, w in hi) / n
            if not up:
                wlo, whi = whi, wlo
            nz = sum(1 for v, _ in vals if v > 0) / len(vals)
            if nz < 0.4:  # most players never do this on this hero (e.g. healing on a carry)
                continue
            winners = [v for v, w in vals if w]
            g[k] = (round(100 * whi, 1), round(100 * wlo, 1))
            tg[k] = [round(median(winners), 4 if k in ("acc", "hs") else 1), round(median(v for v, _ in vals), 4 if k in ("acc", "hs") else 1)]
        gaps[hid] = g
        out[hid] = {"n": len(rs), "gap": g, "target": tg}

    # How much a stat usually matters, across heroes, so each hero's list shows what's special about it.
    typical = {k: median([gaps[h][k][0] - gaps[h][k][1] for h in gaps if k in gaps[h]]) for k in FEATS if any(k in gaps[h] for h in gaps)}
    # Kills, objectives and deaths go up for whoever is winning on every hero, so they don't say much about a hero.
    # The list is the stats with a real gap on this hero that matter more here than on a typical hero.
    for hid, o in out.items():
        scored = []
        for k, (hi, lo) in o["gap"].items():
            if k in GENERIC:
                continue
            gap = hi - lo
            if gap >= 8:
                scored.append((gap + 1.5 * (gap - typical[k]), k))
        scored.sort(reverse=True)
        o["keys"] = [k for _, k in scored[:4]]

    data = {"taken": time.strftime("%Y-%m-%d", time.gmtime()), "days": 10, "matches": got,
            "labels": {k: v[0] for k, v in FEATS.items()}, "lower_better": [k for k, v in FEATS.items() if not v[1]], "heroes": out}
    with open(os.path.join(site, "herokeys.js"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write("// What wins games on each hero, made by tools/make_herokeys.py. gap = win % of the best third and the worst third of players on that stat;\n")
        fh.write("// target = [median of winners, median of everyone]. keys = the stats that decide games most on this hero.\n")
        fh.write("window.HEROKEYS = " + json.dumps(data, separators=(",", ":")) + ";\n")
    print("herokeys.js written:", len(out), "heroes from", got, "matches")


if __name__ == "__main__":
    main()
