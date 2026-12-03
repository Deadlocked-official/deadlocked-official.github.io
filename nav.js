// Site menu (dropdown groups, phone menu) and the search box. Loaded on every page.
(function () {
  "use strict";
  var nav = document.querySelector(".sitebar nav");
  if (!nav) return;
  var toggle = nav.querySelector(".nav-toggle"), groups = [].slice.call(nav.querySelectorAll(".nav-g"));

  function closeGroups(except) { groups.forEach(function (g) { if (g !== except) g.open = false; }); }
  function closeMenu() { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); closeGroups(); }
  groups.forEach(function (g) { g.addEventListener("toggle", function () { if (g.open) closeGroups(g); }); });
  toggle.addEventListener("click", function () {
    var open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) closeGroups();
  });
  document.addEventListener("click", function (e) { if (!nav.contains(e.target)) closeMenu(); else if (e.target.closest("a")) closeMenu(); });

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---- Steam sign-in ----
  // Steam sends the visitor back with their public Steam ID. There's no server here, so the ID is only remembered
  // in this browser to save typing it; it gives the site no password or private data.
  var ACCT = "deadlocked-account", ACCT_INFO = "deadlocked-account-info";
  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  (function steamReturn() {
    var q = new URLSearchParams(location.search);
    if (q.get("openid.mode") !== "id_res") return;
    var m = (q.get("openid.claimed_id") || "").match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
    history.replaceState(null, "", location.pathname);
    if (!m) return;
    var id = String(BigInt(m[1]) - BigInt("76561197960265728"));
    store(ACCT, id); store(ACCT_INFO, null);
    location.replace("me.html#" + id);
  })();
  function steamLogin() {
    var back = location.origin + location.pathname.replace(/[^/]*$/, "") + "me.html";
    var p = { "openid.ns": "http://specs.openid.net/auth/2.0", "openid.mode": "checkid_setup", "openid.return_to": back, "openid.realm": location.origin + "/",
      "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select", "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select" };
    location.href = "https://steamcommunity.com/openid/login?" + new URLSearchParams(p).toString();
  }
  window.DeadlockedAccount = { id: function () { var v = read(ACCT); return v && /^\d+$/.test(v) ? v : null; }, set: function (id) { store(ACCT, id); store(ACCT_INFO, null); drawAccount(); }, login: steamLogin,
    signOut: function () { store(ACCT, null); store(ACCT_INFO, null); drawAccount(); } };
  var items = nav.querySelector(".nav-items"), acctEl = document.createElement("div");
  acctEl.className = "nav-acct";
  items.insertBefore(acctEl, items.querySelector(".nav-discord"));
  function drawAccount() {
    var id = window.DeadlockedAccount.id();
    if (!id) { acctEl.innerHTML = '<button type="button" class="nav-steam">Sign in with Steam</button>'; acctEl.firstChild.addEventListener("click", steamLogin); return; }
    var info = null; try { info = JSON.parse(read(ACCT_INFO) || "null"); } catch (e) { info = null; }
    acctEl.innerHTML = '<details class="nav-g"><summary>' + (info && info.a ? '<img src="' + esc(info.a) + '" alt="" referrerpolicy="no-referrer">' : "") + esc(info && info.n ? info.n : "Me") + '</summary><div><a href="me.html#' + id + '">My dashboard</a><a href="player.html#' + id + '">My profile</a><a href="progress.html#' + id + '">My progress</a><a href="match.html">My matches</a><button type="button" class="nav-out">Sign out</button></div></details>';
    var d = acctEl.querySelector("details");
    groups.push(d);
    d.addEventListener("toggle", function () { if (d.open) closeGroups(d); });
    acctEl.querySelector(".nav-out").addEventListener("click", function () { window.DeadlockedAccount.signOut(); if (/player|progress|me\.html/.test(location.pathname)) location.href = location.pathname; });
    if (!info) fetch("https://api.deadlock-api.com/v1/players/steam?account_ids=" + id).then(function (r) { return r.json(); }).then(function (l) {
      if (l && l[0] && window.DeadlockedAccount.id() === id) { store(ACCT_INFO, JSON.stringify({ n: String(l[0].personaname).slice(0, 32), a: l[0].avatar })); drawAccount(); }
    }).catch(function () { /* name is optional */ });
  }
  drawAccount();

  // ---- Feedback link and offline/app support ----
  var foot = document.querySelector("footer.foot");
  if (foot) {
    var fb = document.createElement("p");
    fb.className = "foot-fb";
    fb.innerHTML = '<a href="https://github.com/Deadlocked-official/deadlocked-official.github.io/issues/new?template=feedback.yml&amp;labels=feedback">Send feedback or report a bug</a> · <a href="discord.html">Discord bot</a>';
    foot.appendChild(fb);
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* optional */ }); });

  // ---- Search ----
  var dlg = document.createElement("dialog");
  dlg.className = "search-dlg";
  dlg.setAttribute("aria-label", "Search the site");
  dlg.innerHTML = '<form autocomplete="off"><input type="search" aria-label="Search heroes, items, pages and players" placeholder="Hero, item, page or player"><button type="button" class="btn ghost small" data-close>Close</button></form><ul class="search-list"></ul>';
  document.body.appendChild(dlg);
  var input = dlg.querySelector("input"), list = dlg.querySelector("ul"), index = null, shown = [], active = 0;

  function slug(n) { return n.toLowerCase().replace(/&/g, "and").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function need(name, file) {
    return new Promise(function (res) {
      if (window[name]) return res();
      var s = document.createElement("script"); s.src = file; s.onload = s.onerror = function () { res(); }; document.head.appendChild(s);
    });
  }
  function build() {
    var out = [];
    ((window.SNAPSHOT || {}).heroes || []).forEach(function (h) {
      var s = slug(h.name);
      out.push({ n: h.name, k: "Hero guide", u: "guide.html#" + s, img: h.img });
      out.push({ n: h.name + " build", k: "Build", u: "builds.html#" + s, img: h.img });
      out.push({ n: h.name + " trends", k: "Trends", u: "trends.html#" + s, img: h.img });
    });
    Object.keys(window.ITEMS || {}).forEach(function (id) { var i = window.ITEMS[id]; out.push({ n: i[0], k: "Item", u: "items.html#" + slug(i[0]), img: i[4] }); });
    [].forEach.call(nav.querySelectorAll("a[href]"), function (a) { out.push({ n: a.textContent, k: "Page", u: a.getAttribute("href") }); });
    return out;
  }
  function draw() {
    var f = input.value.trim().toLowerCase();
    shown = [];
    if (f && index) {
      shown = index.map(function (x) {
        var n = x.n.toLowerCase(), i = n.indexOf(f);
        return { x: x, s: i < 0 ? -1 : (n === f ? 0 : i === 0 ? 1 : n.charAt(i - 1) === " " ? 2 : 3) + n.length / 100 };
      }).filter(function (r) { return r.s >= 0; }).sort(function (a, b) { return a.s - b.s; }).slice(0, 9).map(function (r) { return r.x; });
      shown.push({ n: "Find player “" + input.value.trim() + "”", k: "Player", u: "player.html#find=" + encodeURIComponent(input.value.trim()) });
    }
    active = 0;
    list.innerHTML = shown.map(function (x, i) {
      return '<li><a href="' + esc(x.u) + '"' + (i ? "" : ' class="on"') + ">" + (x.img ? '<img src="' + esc(x.img) + '" alt="" referrerpolicy="no-referrer">' : '<span class="ph"></span>') + "<b>" + esc(x.n) + "</b><span>" + esc(x.k) + "</span></a></li>";
    }).join("");
  }
  function go(u) { dlg.close(); var here = location.pathname.split("/").pop() || "./"; location.href = u; if (u.split("#")[0] === here && u.indexOf("#") > 0) window.dispatchEvent(new HashChangeEvent("hashchange")); }
  function open() {
    closeMenu();
    if (!dlg.open) dlg.showModal();
    input.value = ""; draw(); input.focus();
    if (!index) Promise.all([need("SNAPSHOT", "snapshot.js"), need("ITEMS", "items.js")]).then(function () { index = build(); draw(); });
  }
  nav.querySelector(".nav-search").addEventListener("click", open);
  input.addEventListener("input", draw);
  dlg.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); if (shown[active]) go(shown[active].u); });
  input.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    active = Math.max(0, Math.min(shown.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
    [].forEach.call(list.querySelectorAll("a"), function (a, i) { a.classList.toggle("on", i === active); });
  });
  list.addEventListener("click", function (e) { var a = e.target.closest("a"); if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(a.getAttribute("href")); } });
  dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeMenu();
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !dlg.open) { e.preventDefault(); open(); }
  });
})();
