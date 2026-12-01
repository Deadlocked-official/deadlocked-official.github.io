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

  // ---- Search ----
  var dlg = document.createElement("dialog");
  dlg.className = "search-dlg";
  dlg.setAttribute("aria-label", "Search the site");
  dlg.innerHTML = '<form autocomplete="off"><input type="search" aria-label="Search heroes, items, pages and players" placeholder="Hero, item, page or player"><button type="button" class="btn ghost small" data-close>Close</button></form><ul class="search-list"></ul>';
  document.body.appendChild(dlg);
  var input = dlg.querySelector("input"), list = dlg.querySelector("ul"), index = null, shown = [], active = 0;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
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
