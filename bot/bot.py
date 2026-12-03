"""Deadlocked Discord bot: slash commands that answer from the Deadlocked website's data.

Commands: /build /counter /guide /tier /item /meta /patch /player /quiz
          /weekly-here (post "What changed" in this channel every Monday) and /weekly-stop
          /patch-alerts-here (post as soon as a new game patch is found) and /patch-alerts-stop
          /compare /trends /match, /link /me /unlink, and /quiz-here (post the daily quiz in this channel) and /quiz-stop

Setup: see README.md. The bot token goes in a file called .env next to this file:  DISCORD_TOKEN=...
"""
import asyncio, datetime, json, os, pathlib

import discord
from discord import app_commands
from discord.ext import tasks

import botdata

HERE = pathlib.Path(__file__).parent
STATE = HERE / "state.json"
BRASS = 0xC9A45C


def read_env():
    env = HERE / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


def load_state():
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except Exception:
        return {"channels": [], "last_week": None}


def state():
    s = load_state()
    s.setdefault("channels", [])
    s.setdefault("patch_channels", [])
    s.setdefault("quiz_channels", [])
    return s


def save_state(s):
    STATE.write_text(json.dumps(s), encoding="utf-8")


def embed(d):
    e = discord.Embed(title=d["title"][:256], url=d.get("url"), description=(d.get("description") or "")[:4000], color=BRASS)
    for name, value in d.get("fields", []):
        e.add_field(name=name[:256], value=(value or "–")[:1024], inline=False)
    if d.get("thumb"):
        e.set_thumbnail(url=d["thumb"])
    e.set_footer(text=d.get("footer") or "Deadlocked · deadlocked-official.github.io")
    return e


class Bot(discord.Client):
    def __init__(self):
        super().__init__(intents=discord.Intents.default())
        self.tree = app_commands.CommandTree(self)
        self.data = None

    async def setup_hook(self):
        self.data = await asyncio.to_thread(botdata.Data)
        await self.tree.sync()
        self.refresh.start()
        self.weekly.start()
        self.patch_watch.start()
        self.daily_quiz.start()

    @tasks.loop(hours=6)
    async def refresh(self):
        try:
            self.data = await asyncio.to_thread(botdata.Data)
        except Exception as e:
            print("data refresh failed:", e)

    @tasks.loop(minutes=30)
    async def weekly(self):
        now = datetime.datetime.now(datetime.timezone.utc)
        week = now.strftime("%G-W%V")
        st = state()
        # The website rebuilds daily around 05:30 UTC; post from 08:00 to give it time.
        if now.weekday() != 0 or now.hour < 8 or st.get("last_week") == week or not st["channels"]:
            return
        await asyncio.to_thread(self.data.load)
        d = self.data.weekly()
        if d:
            for cid in st["channels"]:
                ch = self.get_channel(cid)
                if ch:
                    try:
                        await ch.send(embed=embed(d))
                    except discord.HTTPException as e:
                        print("couldn't post to", cid, e)
        st["last_week"] = week
        save_state(st)

    @tasks.loop(minutes=20)
    async def patch_watch(self):
        # The website checks for a new game patch a few times a day; this picks it up and posts it.
        st = state()
        try:
            patches = await asyncio.to_thread(botdata.read_js, "patches.js")
        except Exception as e:
            print("patch check failed:", e)
            return
        # Newest version where a value really changed; "latest" also moves on builds that change nothing.
        found = (patches.get("PATCHES") or {}).get("patches") or []
        latest = found[0]["version"] if found else None
        if not latest:
            return
        if st.get("last_patch_change") is None:  # first run: remember the current patch, don't announce it
            st["last_patch_change"] = latest
            save_state(st)
            return
        if latest == st["last_patch_change"]:
            return
        await asyncio.to_thread(self.data.load)
        d = self.data.patch()
        d["title"] = "New Deadlock patch! " + d["title"].replace("Latest patch: ", "")
        for cid in st["patch_channels"]:
            ch = self.get_channel(cid)
            if ch:
                try:
                    await ch.send(embed=embed(d))
                except discord.HTTPException as e:
                    print("couldn't post to", cid, e)
        st["last_patch_change"] = latest
        save_state(st)

    @tasks.loop(minutes=10)
    async def daily_quiz(self):
        now, st = datetime.datetime.now(datetime.timezone.utc), state()
        today = now.strftime("%Y-%m-%d")
        if now.hour < 9 or st.get("last_quiz") == today or not st["quiz_channels"]:
            return
        st["last_quiz"] = today  # saved first, so a crash can't post twice
        save_state(st)
        for cid in st["quiz_channels"]:
            ch = self.get_channel(cid)
            if ch:
                try:
                    await ch.send(embed=embed(self.data.quiz()))
                except discord.HTTPException as e:
                    print("couldn't post to", cid, e)

    @daily_quiz.before_loop
    @patch_watch.before_loop
    @weekly.before_loop
    @refresh.before_loop
    async def ready_first(self):
        await self.wait_until_ready()


bot = Bot()


async def hero_names(_: discord.Interaction, current: str):
    names = bot.data.hero_names() if bot.data else []
    cur = current.lower()
    return [app_commands.Choice(name=n, value=n) for n in names if cur in n.lower()][:25]


async def item_names(_: discord.Interaction, current: str):
    names = sorted(v[0] for v in bot.data.items.values()) if bot.data else []
    cur = current.lower()
    return [app_commands.Choice(name=n, value=n) for n in names if cur in n.lower()][:25]


async def hero_answer(inter, name, fn):
    h = bot.data.find_hero(name)
    if not h:
        await inter.response.send_message(f"I don't know a hero called **{name}**. Start typing and pick from the list.", ephemeral=True)
        return
    d = fn(h)
    if not d:
        await inter.response.send_message(f"No data for {h['name']} yet.", ephemeral=True)
        return
    await inter.response.send_message(embed=embed(d))


@bot.tree.command(name="build", description="The data-made build for a hero, with skill order and what to sell")
@app_commands.autocomplete(hero=hero_names)
async def build_cmd(inter: discord.Interaction, hero: str):
    await hero_answer(inter, hero, bot.data.build)


@bot.tree.command(name="counter", description="A hero's hardest and easiest matchups, plus counter items")
@app_commands.autocomplete(hero=hero_names)
async def counter_cmd(inter: discord.Interaction, hero: str):
    await hero_answer(inter, hero, bot.data.counters_for)


@bot.tree.command(name="guide", description="How to play a hero: role, playstyle and abilities")
@app_commands.autocomplete(hero=hero_names)
async def guide_cmd(inter: discord.Interaction, hero: str):
    await hero_answer(inter, hero, bot.data.guide)


@bot.tree.command(name="tier", description="How much practice a hero takes (leave empty for the full list)")
@app_commands.autocomplete(hero=hero_names)
async def tier_cmd(inter: discord.Interaction, hero: str = None):
    if hero:
        await hero_answer(inter, hero, bot.data.tier)
    else:
        await inter.response.send_message(embed=embed(bot.data.tier()))


@bot.tree.command(name="item", description="An item's grade, stats and who buys it")
@app_commands.autocomplete(name=item_names)
async def item_cmd(inter: discord.Interaction, name: str):
    iid = bot.data.find_item(name)
    if not iid:
        await inter.response.send_message(f"I don't know an item called **{name}**.", ephemeral=True)
        return
    await inter.response.send_message(embed=embed(bot.data.item(iid)))


@bot.tree.command(name="meta", description="The heroes winning most right now")
async def meta_cmd(inter: discord.Interaction):
    await inter.response.defer()
    try:
        await inter.followup.send(embed=embed(await asyncio.to_thread(bot.data.meta)))
    except Exception:
        await inter.followup.send("The live stats couldn't be reached. Try again in a minute.")


@bot.tree.command(name="patch", description="What changed in the latest game patch")
async def patch_cmd(inter: discord.Interaction):
    await inter.response.send_message(embed=embed(bot.data.patch()))


@bot.tree.command(name="player", description="Look up a player by Steam name")
async def player_cmd(inter: discord.Interaction, steam_name: str):
    await inter.response.defer()
    try:
        d = await asyncio.to_thread(bot.data.player, steam_name)
    except Exception:
        d = None
    if d:
        await inter.followup.send(embed=embed(d))
    else:
        await inter.followup.send(f"No player found for **{steam_name}**, or their match history is private.")


@bot.tree.command(name="link", description="Link your Discord to your Deadlock account, so /me shows your stats")
async def link_cmd(inter: discord.Interaction, steam_name_or_id: str):
    await inter.response.defer(ephemeral=True)
    try:
        found = await asyncio.to_thread(bot.data.resolve_player, steam_name_or_id)
    except Exception:
        found = None
    if not found:
        await inter.followup.send("No active player found. Try your Steam profile link or account ID (it's in the address of your dashboard on the site).", ephemeral=True)
        return
    pid, name = found
    s = state()
    s.setdefault("links", {})[str(inter.user.id)] = pid
    save_state(s)
    await inter.followup.send(f"Linked to **{name}** (ID {pid}). Use **/me** to see your stats. Wrong player? Run /link again with your account ID.", ephemeral=True)


@bot.tree.command(name="unlink", description="Forget the Deadlock account linked to your Discord")
async def unlink_cmd(inter: discord.Interaction):
    s = state()
    gone = s.get("links", {}).pop(str(inter.user.id), None)
    save_state(s)
    await inter.response.send_message("Unlinked." if gone else "You didn't have a linked account.", ephemeral=True)


@bot.tree.command(name="me", description="Your rank, last 20 games and most played heroes (link first with /link)")
async def me_cmd(inter: discord.Interaction):
    pid = state().get("links", {}).get(str(inter.user.id))
    if not pid:
        await inter.response.send_message("Link your account first: **/link** with your Steam name or account ID.", ephemeral=True)
        return
    await inter.response.defer()
    try:
        d = await asyncio.to_thread(bot.data.me, pid)
    except Exception:
        d = None
    if d:
        await inter.followup.send(embed=embed(d))
    else:
        await inter.followup.send("Your matches couldn't be loaded. Your match history may be private, or the stats site is busy. Try again in a minute.")


@bot.tree.command(name="quiz", description="Today's hero quiz and aim challenge")
async def quiz_cmd(inter: discord.Interaction):
    await inter.response.send_message(embed=embed(bot.data.quiz()))


@bot.tree.command(name="compare", description="Two heroes side by side, with their head-to-head")
@app_commands.autocomplete(hero=hero_names, against=hero_names)
async def compare_cmd(inter: discord.Interaction, hero: str, against: str):
    a, b = bot.data.find_hero(hero), bot.data.find_hero(against)
    if not a or not b or a["id"] == b["id"]:
        await inter.response.send_message("Pick two different heroes from the list.", ephemeral=True)
        return
    await inter.response.send_message(embed=embed(bot.data.compare(a, b)))


@bot.tree.command(name="trends", description="A hero's win rate and pick rate over the last 8 weeks")
@app_commands.autocomplete(hero=hero_names)
async def trends_cmd(inter: discord.Interaction, hero: str):
    await hero_answer(inter, hero, bot.data.trends)


@bot.tree.command(name="match", description="Scoreboard for a match ID, with a link to review it")
async def match_cmd(inter: discord.Interaction, match_id: str):
    mid = match_id.strip()
    if not (mid.isascii() and mid.isdigit() and 6 <= len(mid) <= 12):
        await inter.response.send_message("That isn't a match ID. It's the number in the game's match history.", ephemeral=True)
        return
    await inter.response.defer()
    try:
        await inter.followup.send(embed=embed(await asyncio.to_thread(bot.data.match, mid)))
    except Exception:
        await inter.followup.send("That match couldn't be loaded. It may be too new or too old to have data.")


@bot.tree.command(name="quiz-here", description="Post the daily hero quiz in this channel")
@app_commands.default_permissions(manage_guild=True)
async def quiz_here(inter: discord.Interaction):
    s = state()
    if inter.channel_id not in s["quiz_channels"]:
        s["quiz_channels"].append(inter.channel_id)
        save_state(s)
    await inter.response.send_message("Done. I'll post the hero quiz here every day after 09:00 UTC, when I'm online.", ephemeral=True)


@bot.tree.command(name="quiz-stop", description="Stop the daily quiz posts in this channel")
@app_commands.default_permissions(manage_guild=True)
async def quiz_stop(inter: discord.Interaction):
    s = state()
    s["quiz_channels"] = [c for c in s["quiz_channels"] if c != inter.channel_id]
    save_state(s)
    await inter.response.send_message("Stopped the daily quiz here.", ephemeral=True)


@bot.tree.command(name="patch-alerts-here", description="Post here when a new game patch comes out")
@app_commands.default_permissions(manage_guild=True)
async def patch_alerts_here(inter: discord.Interaction):
    s = state()
    if inter.channel_id not in s["patch_channels"]:
        s["patch_channels"].append(inter.channel_id)
        save_state(s)
    await inter.response.send_message("Done. When Valve releases a new patch, I'll post what changed here (checked a few times a day).", ephemeral=True)


@bot.tree.command(name="patch-alerts-stop", description="Stop the new patch posts in this channel")
@app_commands.default_permissions(manage_guild=True)
async def patch_alerts_stop(inter: discord.Interaction):
    s = state()
    s["patch_channels"] = [c for c in s["patch_channels"] if c != inter.channel_id]
    save_state(s)
    await inter.response.send_message("Stopped the patch posts here.", ephemeral=True)


@bot.tree.command(name="weekly-here", description="Post 'What changed this week' in this channel every Monday")
@app_commands.default_permissions(manage_guild=True)
async def weekly_here(inter: discord.Interaction):
    s = state()
    if inter.channel_id not in s["channels"]:
        s["channels"].append(inter.channel_id)
        save_state(s)
    await inter.response.send_message("Done. Every Monday I'll post what changed this week in this channel.", ephemeral=True)


@bot.tree.command(name="weekly-stop", description="Stop the Monday posts in this channel")
@app_commands.default_permissions(manage_guild=True)
async def weekly_stop(inter: discord.Interaction):
    s = state()
    s["channels"] = [c for c in s["channels"] if c != inter.channel_id]
    save_state(s)
    await inter.response.send_message("Stopped the Monday posts here.", ephemeral=True)


if __name__ == "__main__":
    read_env()
    token = os.environ.get("DISCORD_TOKEN")
    if not token:
        raise SystemExit("No DISCORD_TOKEN found. Put it in a file called .env next to bot.py (see README.md).")
    bot.run(token)
