// Draws a 1200×630 picture for sharing (Discord, socials) and downloads it. Used by the dashboard and match review.
(function () {
  "use strict";
  var W = 1200, H = 630, INK = "#0e1513", PANEL = "#151e1b", RULE = "#2b3934", BRASS = "#c9a45c", TEXT = "#e8e3d3", MUTED = "#95a39b";
  var DISP = '"Big Shoulders Display", Impact, sans-serif', BODY = '"IBM Plex Sans", "Segoe UI", sans-serif', MONO = '"IBM Plex Mono", Consolas, monospace';

  function img(src) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var im = new Image(); im.crossOrigin = "anonymous"; im.referrerPolicy = "no-referrer";
      im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = src;
    });
  }
  function fit(ctx, text, max) { var t = String(text); while (t.length > 1 && ctx.measureText(t).width > max) t = t.slice(0, -2) + "…"; return t; }

  function draw(d, pics) {
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var x = cv.getContext("2d");
    x.fillStyle = INK; x.fillRect(0, 0, W, H);
    x.fillStyle = BRASS; x.fillRect(0, 0, W, 8);
    x.textBaseline = "alphabetic";
    var left = 64, right = W - 64, textMax = right - left - (pics.avatar ? 170 : 0);
    x.fillStyle = BRASS; x.font = "500 22px " + MONO; x.fillText(fit(x, (d.kicker || "").toUpperCase(), textMax), left, 80);
    x.fillStyle = TEXT; x.font = "900 92px " + DISP; x.fillText(fit(x, String(d.title).toUpperCase(), textMax), left, 172);
    x.fillStyle = MUTED; x.font = "500 28px " + BODY; x.fillText(fit(x, d.sub || "", textMax), left, 220);
    if (pics.avatar) { x.save(); x.strokeStyle = BRASS; x.lineWidth = 4; var av = pics.avatar, as = Math.min(av.width, av.height); x.drawImage(av, (av.width - as) / 2, 0, as, as, right - 140, 56, 140, 140); x.strokeRect(right - 140, 56, 140, 140); x.restore(); }
    // Heroes
    var hs = d.heroes || [], y0 = 262, bw = hs.length ? (right - left - 24 * (hs.length - 1)) / hs.length : 0;
    hs.forEach(function (h, i) {
      var bx = left + i * (bw + 24);
      x.fillStyle = PANEL; x.fillRect(bx, y0, bw, 132); x.strokeStyle = RULE; x.lineWidth = 2; x.strokeRect(bx, y0, bw, 132);
      var im = pics.heroes[i];
      if (im) { var s = Math.min(im.width, im.height * 0.8); x.drawImage(im, (im.width - s) / 2, 0, s, s, bx + 14, y0 + 14, 104, 104); }
      x.fillStyle = TEXT; x.font = "900 38px " + DISP; x.fillText(fit(x, String(h.name).toUpperCase(), bw - 150), bx + 134, y0 + 62);
      x.fillStyle = MUTED; x.font = "500 19px " + BODY; x.fillText(fit(x, h.line || "", bw - 146), bx + 134, y0 + 98);
    });
    // Stats
    // One row under the hero boxes; without heroes there's room for rows of three with bigger numbers.
    var st = d.stats || [], cols = hs.length ? st.length : Math.min(3, st.length), sy = hs.length ? 446 : 270, sw = cols ? (right - left) / cols : 0, big = hs.length ? 50 : 64;
    x.fillStyle = RULE; x.fillRect(left, sy - 8, right - left, 2);
    st.forEach(function (s, i) {
      var sx = left + (i % cols) * sw, ry = sy + Math.floor(i / cols) * 130;
      x.fillStyle = MUTED; x.font = "500 18px " + MONO; x.fillText(fit(x, String(s[0]).toUpperCase(), sw - 20), sx, ry + 30);
      var size = big; x.font = "900 " + size + "px " + DISP;
      while (size > 28 && x.measureText(String(s[1])).width > sw - 20) { size -= 4; x.font = "900 " + size + "px " + DISP; }
      x.fillStyle = TEXT; x.fillText(fit(x, s[1], sw - 20), sx, ry + 30 + size + 8);
    });
    x.fillStyle = MUTED; x.font = "500 20px " + MONO; x.fillText("DEADLOCKED-OFFICIAL.GITHUB.IO", left, H - 36);
    return cv;
  }

  function save(d, filename, btn) {
    var label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Making picture…"; }
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    Promise.all([fonts, img(d.avatar), Promise.all((d.heroes || []).map(function (h) { return img(h.img); }))]).then(function (r) {
      var cv = draw(d, { avatar: r[1], heroes: r[2] });
      return new Promise(function (res, rej) {
        try { cv.toBlob(function (b) { b ? res(b) : rej(new Error("no image")); }, "image/png"); } catch (e) {
          // A picture from a server without CORS taints the canvas; draw again without pictures.
          draw(d, { avatar: null, heroes: [] }).toBlob(function (b) { b ? res(b) : rej(e); }, "image/png");
        }
      });
    }).then(function (blob) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      if (btn) { btn.textContent = "Saved"; setTimeout(function () { btn.textContent = label; btn.disabled = false; }, 1800); }
    }).catch(function () { if (btn) { btn.textContent = "Couldn't make the picture"; setTimeout(function () { btn.textContent = label; btn.disabled = false; }, 2500); } });
  }
  window.ShareCard = { save: save, draw: draw };
})();
