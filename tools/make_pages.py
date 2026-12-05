"""One-off page generator for the newer pages (Trends, Match, Tools and its tools). Also rewrites every page's nav.

Usage: python tools/make_pages.py <site_dir>
"""
import os, re, sys

SITE = "https://deadlocked-official.github.io/"
NAV = [
    ("Heroes", [("guide.html", "Hero guides"), ("builds.html", "Builds"), ("stats.html", "Stats and roles"), ("compare.html", "Hero compare"), ("draft.html", "Draft helper")]),
    ("Meta", [("trends.html", "Trends"), ("changes.html", "What changed"), ("patches.html", "Patches"), ("tiermaker.html", "Tier list maker")]),
    ("Items", [("items.html", "Item tier list"), ("counter.html", "Counter items"), ("buildmaker.html", "Build maker"), ("calc.html", "Damage calculator")]),
    ("Players", [("me.html", "My dashboard"), ("player.html", "Player lookup"), ("progress.html", "My progress"), ("match.html", "Match review")]),
    ("Practice", [("learn.html", "Beginner guide"), ("./#drills", "Aim drills"), ("quiz.html", "Daily hero quiz")]),
]


def nav(page):
    out = []
    for group, links in NAV:
        inner = "".join('<a href="%s"%s>%s</a>' % (h, ' aria-current="page"' if h == page else "", t) for h, t in links)
        cur = ' class="nav-g cur"' if any(h == page for h, _ in links) else ' class="nav-g"'
        out.append(f"<details{cur}><summary>{group}</summary><div>{inner}</div></details>")
    here = ' aria-current="page"' if page == "discord.html" else ""
    return ('<nav aria-label="Site"><button type="button" class="nav-search" aria-label="Search">Search</button>'
            '<button type="button" class="nav-toggle" aria-expanded="false">Menu</button><div class="nav-items">'
            + "".join(out) + f'<a href="discord.html" class="nav-discord"{here}>Discord bot</a></div></nav>')


HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{og}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{site}og.png">
<link rel="canonical" href="{url}">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0e1513">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700;900&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="style.css">
</head>
<body>
<div class="sitebar"><div class="wrap">
  <a class="brand" href="./">Deadlocked</a>
  {nav}
</div></div>
<header class="masthead compact">
  <div class="wrap">
    <p class="kicker">{kicker}</p>
    <h1>{h1}</h1>
    <p class="lede">{lede}</p>
  </div>
</header>
"""
FOOT = """
<footer class="wrap foot">
  <p>Deadlock and all hero and item art are © Valve Corporation. Data from <a href="https://deadlock-api.com">deadlock-api.com</a>.</p>
</footer>
{scripts}
</body>
</html>
"""

PAGES = {
    "me.html": dict(
        title="My Deadlock Dashboard: rank, coaching and hero picks", og="My Deadlock Dashboard",
        desc="Your Deadlock rank and recent games, coaching from your last 20 matches, hero picks that suit you, and a side-by-side with a friend.",
        kicker="Players", h1="My dashboard", lede="Your rank and last games, what to work on from your last 20 matches, heroes to play, and how you compare with a friend.",
        scripts=["snapshot.js", "tiers.js", "roles.js", "common.js", "sharecard.js", "mepage.js"],
        body="""<main class="wrap block">
  <section id="d-start" hidden>
    <div class="d-signin"><button type="button" class="btn" id="d-steam">Sign in with Steam</button><p class="note">Steam only tells this site your public Steam ID. It's remembered in this browser, so next time the dashboard opens straight away. No password or private data.</p></div>
    <form class="controls" id="d-form" role="search" autocomplete="off">
      <label class="grow">Or type a Steam name, profile link or account ID <input id="d-q" type="search" required></label>
      <button class="btn ghost" type="submit">Open</button>
    </form>
    <ul class="p-results" id="d-results"></ul>
  </section>
  <p class="note" id="d-status" aria-live="polite"></p>
  <div id="d-out"></div>
</main>"""),
    "trends.html": dict(
        title="Deadlock Hero Trends: win rate and pick rate by week", og="Deadlock Hero Trends",
        desc="How every Deadlock hero's win rate and pick rate changed week by week, with patches marked and the biggest risers and fallers.",
        kicker="Trends", h1="Hero trends", lede="Win rate and pick rate for every hero, week by week. Pick up to five heroes to compare. New game patches show as dashed lines.",
        scripts=["snapshot.js", "history.js", "patches.js", "common.js", "trendspage.js"],
        body="""<main class="wrap block">
  <div class="controls">
    <label>Show
      <select id="t-metric"><option value="wr">Win rate</option><option value="pick">Pick rate</option></select>
    </label>
    <label>Ranks
      <select id="t-rank"><option value="all">All ranks</option><option value="high">Oracle and up</option></select>
    </label>
  </div>
  <p class="note" id="t-range"></p>
  <div class="t-chart" id="t-chart"></div>
  <ul class="t-legend" id="t-legend"></ul>
  <div class="duo-cols t-movers" id="t-movers"></div>
  <h3 class="sub-h">Pick heroes</h3>
  <div class="picker" id="t-picker"></div>
  <p class="fine">A new week is added after it ends, from api.deadlock-api.com. Weeks with fewer than 50 games on a hero are left out.</p>
</main>"""),
    "match.html": dict(
        title="Deadlocked Match Review: see what went right and wrong", og="Deadlocked Match Review",
        desc="Review any Deadlock match: map replay, soul lead, fights, lane comparison, damage, death map, ability order and item timings.",
        kicker="Match review", h1="Review a match", lede="Paste a match ID for a map replay, the turning points, and a full breakdown of any player: lane, souls, damage, deaths, fights, abilities and items.",
        scripts=["snapshot.js", "items.js", "itemdb.js", "builds.js", "herokeys.js", "common.js", "matchlib.js", "sharecard.js", "matchpage.js"],
        body="""<main class="wrap block">
  <form class="controls" id="m-form" autocomplete="off">
    <label class="grow">Match ID
      <input id="m-q" type="search" inputmode="numeric" placeholder="For example 142461300" required>
    </label>
    <button class="btn" type="submit">Review</button>
  </form>
  <p class="note" id="m-status">The match ID is in the game under Match history, or open <a href="player.html">your player page</a> and press Review on any recent match.</p>
  <section id="m-recent"></section>
  <section id="m-board"></section>
  <section id="m-over"></section>
  <section id="m-review" class="m-review"></section>
</main>"""),
    "tools.html": dict(
        title="Deadlocked Tools: build maker, damage calculator, hero compare, tier list maker", og="Deadlocked Tools",
        desc="Free Deadlock tools: make and share a build, calculate gun damage and time to kill, compare two heroes, draft helper and a tier list maker.",
        kicker="Tools", h1="Tools", lede="Plan builds, check the numbers, and argue about tier lists.",
        scripts=[],
        body="""<main class="wrap block">
  <div class="feature-grid">
    <a class="feature" href="buildmaker.html"><b>Build maker</b><span>Make your own 12-slot build, see its total cost and stats, and share it with a link.</span></a>
    <a class="feature" href="calc.html"><b>Damage calculator</b><span>Gun DPS and time to kill for any hero and items, against any health and bullet resist.</span></a>
    <a class="feature" href="compare.html"><b>Hero compare</b><span>Two heroes side by side: stats, guns, abilities, win rates and how they do against each other.</span></a>
    <a class="feature" href="tiermaker.html"><b>Tier list maker</b><span>Drag heroes into S to F, then share the link or save it as a picture.</span></a>
    <a class="feature" href="draft.html"><b>Draft helper</b><span>Pick both teams. Get the best pick, lane partner and what to buy.</span></a>
    <a class="feature" href="match.html"><b>Match review</b><span>See how a match went against high-rank players on the same hero.</span></a>
    <a class="feature" href="./#drills"><b>Aim drills</b><span>Twelve drills, a daily challenge and a sensitivity converter.</span></a>
  </div>
</main>"""),
    "buildmaker.html": dict(
        title="Deadlock Build Maker: make and share your own build", og="Deadlock Build Maker",
        desc="Make your own Deadlock build: pick up to 12 items, see the total soul cost, stats and gun DPS, and share it with a link.",
        kicker='<a href="tools.html">Tools</a> · Build maker', h1="Build maker", lede="Pick a hero and up to 12 items (you start with 9 slots; each enemy Walker your team destroys unlocks one more). Upgrades replace the item they're built from, like in the game. The link updates as you go, so you can share it.",
        scripts=["snapshot.js", "items.js", "itemdb.js", "guides.js", "builds.js", "common.js", "buildmakerpage.js"],
        body="""<main class="wrap block">
  <div class="controls">
    <label>Hero <select id="bm-hero"></select></label>
    <button type="button" class="btn ghost" id="bm-site">Start from the site build</button>
    <button type="button" class="btn ghost" id="bm-clear">Clear</button>
  </div>
  <p class="note" id="bm-msg" aria-live="polite"></p>
  <div class="bm-grid">
    <section>
      <h3>Your build</h3>
      <ol class="bm-list" id="bm-list"></ol>
      <div class="bm-share"><input id="bm-link" readonly aria-label="Link to this build"><button type="button" class="btn" id="bm-copy">Copy link</button></div>
      <p><a id="bm-calc" href="calc.html">Check its damage in the calculator →</a></p>
      <div id="bm-sum"></div>
    </section>
    <section>
      <h3>Shop</h3>
      <div class="controls">
        <div class="q-modes" id="bm-tabs"><button type="button" class="side on" data-slot="weapon">Weapon</button><button type="button" class="side" data-slot="vitality">Vitality</button><button type="button" class="side" data-slot="spirit">Spirit</button></div>
        <label class="grow">Search <input id="bm-find" type="search" placeholder="Item name"></label>
      </div>
      <div class="bm-cat" id="bm-cat"></div>
      <p class="fine">Letters are the grades from the <a href="items.html">item tier list</a>.</p>
    </section>
  </div>
</main>"""),
    "calc.html": dict(
        title="Deadlock Damage Calculator: guns, abilities and time to kill", og="Deadlock Damage Calculator",
        desc="Work out a Deadlock hero's gun DPS, ability damage and time to kill with any items, against any health, bullet resist and spirit resist.",
        kicker='<a href="tools.html">Tools</a> · Damage calculator', h1="Damage calculator", lede="Gun and ability damage for any hero. Tick the items you have, set the target, and see the difference.",
        scripts=["snapshot.js", "items.js", "itemdb.js", "guides.js", "common.js", "calcpage.js"],
        body="""<main class="wrap block">
  <div class="controls">
    <label>Your hero <select id="c-hero"></select></label>
    <label>Both heroes at
      <select id="c-lvl"><option value="0">Level 1</option><option value="9">Level 10</option><option value="19" selected>Level 20</option><option value="29">Level 30</option><option value="35">Level 36 (max)</option></select>
    </label>
    <label>Target <select id="c-target"></select></label>
    <label>Target health <input id="c-hp" type="number" min="1" step="50" value="1500"></label>
    <label>Target bullet resist % <input id="c-res" type="number" min="-50" max="90" step="1" value="0"></label>
    <label>Target spirit resist % <input id="c-sres" type="number" min="-50" max="90" step="1" value="0"></label>
  </div>
  <h3 class="sub-h">Gun</h3>
  <div id="c-out"></div>
  <h3 class="sub-h">Abilities</h3>
  <div id="c-abil"></div>
  <div class="block-head c-head"><h3>Damage items</h3><button type="button" class="btn ghost" id="c-clear">Clear items</button></div>
  <div class="c-items" id="c-items"></div>
</main>"""),
    "counter.html": dict(
        title="Deadlock Counter Items: what to buy against any team", og="Deadlock Counter Items",
        desc="Pick your Deadlock hero and up to six enemies to see which items win more than usual against them, from real matches.",
        kicker="Items", h1="Counter items", lede="Pick your hero and the enemy team. See which items do better than usual against them, and which do worse.",
        scripts=["snapshot.js", "items.js", "itemdb.js", "builds.js", "common.js", "counterpage.js"],
        body="""<main class="wrap block">
  <div class="controls">
    <label>Your hero <select id="k-hero"></select></label>
    <button type="button" class="btn ghost" id="k-clear">Clear enemies</button>
  </div>
  <p class="note" id="k-team" aria-live="polite"></p>
  <div id="k-out"></div>
  <h3 class="sub-h">Enemies</h3>
  <div class="picker" id="k-picker"></div>
</main>"""),
    "progress.html": dict(
        title="Deadlock Progress: are you getting better?", og="Deadlock Progress Charts",
        desc="Charts of your Deadlock souls per minute, win rate, deaths and rank over your last 100 matches.",
        kicker="Players", h1="My progress", lede="Souls per minute, win rate, deaths and rank over your last 100 matches, so you can see if you're improving.",
        scripts=["snapshot.js", "common.js", "progresspage.js"],
        body="""<main class="wrap block">
  <form class="controls" id="g-form" autocomplete="off">
    <label class="grow">Steam name, profile link or ID <input id="g-q" type="search" required></label>
    <button class="btn" type="submit">Show</button>
    <button class="btn ghost" type="button" id="g-forget">Forget me</button>
  </form>
  <p class="note" id="g-status" aria-live="polite">Your last player is remembered in this browser only.</p>
  <div id="g-out"></div>
</main>"""),
    "learn.html": dict(
        title="Deadlock Beginner Guide: lanes, souls, objectives and items", og="Deadlock Beginner Guide",
        desc="How Deadlock works for new players: the goal, souls, lanes, objectives and timers, items, movement and which hero to start with.",
        kicker="Practice", h1="Beginner guide", lede="What to do at each stage of a match, without the jargon.",
        scripts=["snapshot.js", "tiers.js", "common.js", "learnpage.js"],
        body="""<main class="wrap block learn">
  <nav class="learn-toc" aria-label="On this page"><a href="#goal">The goal</a><a href="#souls">Souls</a><a href="#first">First 10 minutes</a><a href="#mid">10 to 20 minutes</a><a href="#late">Late game</a><a href="#items">Items</a><a href="#move">Moving and melee</a><a href="#hero">First hero</a><a href="#habits">Good habits</a></nav>

  <section id="goal"><h2>The goal</h2>
    <p>Two teams of six, the Hidden King and the Archmother. You win by killing the enemy <b>Patron</b> at the back of their base. There are three lanes: York (yellow), Broadway (blue, the middle) and Greenwich (green). To reach the Patron you go through these in order:</p>
    <ol class="learn-path"><li><b>Guardian</b><span>First defence in each lane. Can't be hurt unless a trooper or hero is within 24 m of it.</span></li><li><b>Walker</b><span>Second defence. Each one your team kills unlocks an extra item slot for all of you.</span></li><li><b>Base Guardians</b><span>A pair at each base entrance. Killing one pair makes the Shrines vulnerable.</span></li><li><b>Shrines</b><span>Two of them. Both must fall before the Patron can be hurt.</span></li><li><b>Patron</b><span>Two phases. In the second it drops into its pit, and you have to fight it from inside.</span></li></ol>
  </section>

  <section id="souls"><h2>Souls</h2>
    <p>Souls are your money and your level at once. They buy items, and the total you've collected gives you <b>boons</b> (levels, up to 35), which raise your health, gun and melee damage and spirit power and unlock ability points. You start with 600. Your ultimate unlocks at 3,800.</p>
    <ul class="pc"><li><b>Troopers.</b> Half of the bounty is paid when one dies. The other half floats up as an orb: shoot it to claim it. Shoot the orbs from your own troopers too, so the enemy doesn't get them (a deny).</li><li><b>Haunts</b> (neutral camps). Small camps appear at 2:00, medium at 5:00, large at 8:00.</li><li><b>Crates and Sinner's Sacrifice machines.</b> Machines appear at 8:00. Melee them, and finish with a heavy melee while all the bulbs are lit for the biggest jackpot.</li><li><b>Haunted souls.</b> Some souls are dropped if you die before they become secure, so don't roam the enemy side with a lot of them.</li></ul>
    <p>Each ability has three upgrades that cost 1, 2 and 5 points. The <a href="builds.html">builds page</a> shows the order for every hero.</p>
  </section>

  <section id="first"><h2>First 10 minutes: your lane</h2>
    <ul class="pc"><li>Get last hits, shoot your orbs, deny theirs. This decides your lane more than kills do.</li><li>Stay behind your troopers. A Guardian shoots whoever is near it, so let troopers arrive first.</li><li>Lane Guardians and Walkers get weaker with time: a Guardian takes 50% less damage at the start and 50% more from 12 minutes.</li><li>Low on health? Back off. Dying gives souls away and costs you the next waves.</li><li>Clear small camps near your lane between waves, after pushing your troopers forward.</li></ul>
  </section>

  <section id="mid"><h2>10 to 20 minutes: objectives</h2>
    <div class="table-scroll"><table class="ledger"><thead><tr><th>Objective</th><th>When</th><th>What you get</th></tr></thead><tbody>
      <tr><td>Soul Urn</td><td>10:00, then every 5 min</td><td>Carry it to the far side of the map for souls and permanent buffs. Any enemy melee or stun makes you drop it.</td></tr>
      <tr><td>Unstable Rift</td><td>About 10 to 12 min, then every 7 min</td><td>Hold the bridge for 12 seconds. Souls for the whole team, plus strong troopers in that lane.</td></tr>
      <tr><td>Walkers</td><td>After their Guardian falls</td><td>One extra item slot for your whole team each.</td></tr>
      <tr><td>Midboss</td><td>From the start, under Broadway</td><td>Permanent buffs and three Rejuvenator crystals. Claim each with a heavy melee: your team can revive on the spot. The enemy can steal them.</td></tr>
    </tbody></table></div>
    <p>Win a fight, then take something with it: a Walker, the urn, a rift or their camps. Kills alone don't win.</p>
  </section>

  <section id="late"><h2>Late game: ending it</h2>
    <ul class="pc"><li>Deaths hurt most now, because respawns are long. Don't wander alone.</li><li>Push a side lane first so troopers are walking in, then group.</li><li>Midboss and its Rejuvenator crystals are the usual way to break a base. The revive lasts 3 minutes, so use it straight away.</li><li>Behind? You earn extra for killing enemies who are far ahead. Defend, catch one out, and trade for an objective.</li></ul>
  </section>

  <section id="items"><h2>Items</h2>
    <ul class="pc"><li>You start with <b>9 slots</b>. Three more unlock as your team destroys enemy Walkers, so 12 at most.</li><li>Four price tiers: 800, 1,600, 3,200 and 6,400 souls.</li><li>Some items build into others. The old one is used up and its price comes off the new one.</li><li>Selling gives back half. Before you leave the shop area, you get the full price back.</li><li>Don't know what to buy? Follow your hero's <a href="builds.html">build</a>, then use <a href="counter.html">counter items</a> for the enemy team.</li></ul>
  </section>

  <section id="move"><h2>Moving and melee</h2>
    <p>Default keys; check yours in the settings.</p>
    <ul class="pc"><li><b>Dash and air jump</b> each use stamina. Jump off a wall and the first one is free.</li><li><b>Dash jump:</b> press jump during a dash, when the stamina bars under your crosshair turn blue. Costs 2 stamina in total.</li><li><b>Slide:</b> crouch (Ctrl) with enough speed.</li><li><b>Ziplines</b> run above each lane, as far as your troopers have pushed. Fastest way back.</li><li><b>Melee:</b> tap Q for light, hold it for heavy. <b>Parry</b> blocks melee for 0.75 seconds, so parry when you see a heavy wind-up.</li></ul>
  </section>

  <section id="hero"><h2>Your first hero</h2>
    <p>These take the least practice and are winning right now. Tiers come from the site's <a href="stats.html#skill">skill tier list</a>.</p>
    <div class="now"><ol class="now-list" id="learn-heroes"></ol></div>
  </section>

  <section id="habits"><h2>Good habits</h2>
    <ol class="g-tips"><li>Play two or three heroes, not ten.</li><li>Spend your souls. Unspent souls don't help you in a fight.</li><li>Look at the minimap often. If you can't see enemies on it, assume they're coming for you.</li><li>After a loss, put the match in <a href="match.html">match review</a> and fix one thing.</li><li>Warm up with five minutes of <a href="./#drills">aim drills</a>.</li></ol>
    <p class="fine">Game facts checked against <a href="https://deadlock.wiki">deadlock.wiki</a> on 1 December 2026. Valve changes numbers often, so a timer or price here can be out of date after a patch. Good habits are this site's own advice.</p>
  </section>
</main>"""),
    "compare.html": dict(
        title="Deadlock Hero Compare: two heroes side by side", og="Deadlock Hero Compare",
        desc="Compare two Deadlock heroes: health, speed, gun, abilities, win rate, skill tier and how they do against each other.",
        kicker='<a href="tools.html">Tools</a> · Hero compare', h1="Hero compare", lede="Two heroes side by side, with the head-to-head from real matches.",
        scripts=["snapshot.js", "guides.js", "tiers.js", "roles.js", "history.js", "common.js", "comparepage.js"],
        body="""<main class="wrap block">
  <div class="controls">
    <label>Hero <select id="c-a"></select></label>
    <button type="button" class="btn ghost swap" id="c-swap" aria-label="Swap heroes">⇄</button>
    <label>Against <select id="c-b"></select></label>
  </div>
  <div id="c-out"></div>
</main>"""),
    "tiermaker.html": dict(
        title="Deadlock Tier List Maker: rank the heroes yourself", og="Deadlock Tier List Maker",
        desc="Make your own Deadlock hero tier list from S to F. Drag heroes into rows, then share the link or save it as a picture.",
        kicker='<a href="tools.html">Tools</a> · Tier list maker', h1="Tier list maker", lede="Drag heroes into the rows (on a phone, tap a hero, then tap a row). It saves in this browser, and the link always shows your current list.",
        scripts=["snapshot.js", "common.js", "tiermakerpage.js"],
        body="""<main class="wrap block">
  <div class="controls">
    <label class="grow">Title <input id="tm-title" type="search" maxlength="60" placeholder="My Deadlock tier list"></label>
    <button type="button" class="btn" id="tm-png">Save picture</button>
    <button type="button" class="btn ghost" id="tm-copy">Copy link</button>
    <button type="button" class="btn ghost" id="tm-site">Fill by win rate</button>
    <button type="button" class="btn ghost" id="tm-reset">Start over</button>
  </div>
  <p class="note" id="tm-msg" aria-live="polite"></p>
  <div class="tm-board" id="tm-board"></div>
  <h3 class="sub-h">Heroes not placed yet</h3>
  <div class="tm-pool tm-drop" id="tm-pool"></div>
</main>"""),
}


def main():
    site = sys.argv[1]
    for name, p in PAGES.items():
        html = HEAD.format(site=SITE, url=SITE + name, nav=nav(name), **{k: p[k] for k in ("title", "desc", "og", "kicker", "h1", "lede")})
        html += "\n" + p["body"] + "\n" + FOOT.format(scripts="\n".join(f'<script src="{s}"></script>' for s in p["scripts"]))
        open(os.path.join(site, name), "w", encoding="utf-8", newline="\n").write(html)
    # New nav on every page.
    for f in os.listdir(site):
        if f.endswith(".html") and f not in ("404.html", "aim.html"):
            path = os.path.join(site, f)
            s = open(path, encoding="utf-8").read()
            s2 = re.sub(r'<nav aria-label="Site">.*?</nav>', nav(f), s, count=1, flags=re.S)
            if 'rel="manifest"' not in s2:
                s2 = s2.replace("</head>", '<link rel="manifest" href="manifest.webmanifest">\n</head>', 1)
            if 'src="nav.js"' not in s2:
                s2 = s2.replace("</body>", '<script src="nav.js"></script>\n</body>')
            if s2 != s:
                open(path, "w", encoding="utf-8", newline="\n").write(s2)
    print("pages written")


if __name__ == "__main__":
    main()
