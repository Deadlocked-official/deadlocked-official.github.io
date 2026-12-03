// Lets the site be installed as an app and keeps working on a bad connection.
// Site files: always try the network first (so the daily data is fresh), fall back to the saved copy.
// Fonts: saved once, then served from the device.
var SITE = "deadlocked-site-v1", FONTS = "deadlocked-fonts-v1";

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(SITE).then(function (c) { return c.addAll(["./", "style.css", "common.js", "nav.js", "snapshot.js", "favicon.svg"]); }).catch(function () {}));
  self.skipWaiting();
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== SITE && k !== FONTS; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function fromNetwork(req) {
  return new Promise(function (resolve, reject) {
    var done = false, t = setTimeout(function () { if (!done) reject(new Error("slow")); }, 4000);
    fetch(req).then(function (res) {
      done = true; clearTimeout(t);
      if (res.ok) { var copy = res.clone(); caches.open(SITE).then(function (c) { c.put(req, copy); }); }
      resolve(res);
    }, function (err) { done = true; clearTimeout(t); reject(err); });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.origin === self.location.origin) {
    e.respondWith(fromNetwork(req).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req); });
    }));
    return;
  }
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(function (c) {
      return c.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { if (res.ok) c.put(req, res.clone()); return res; });
      });
    }));
  }
});
