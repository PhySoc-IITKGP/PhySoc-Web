/*
 * PhySoc winter theme (with css/winter.css).
 *
 * Snow falls over the page and slowly piles up on top of things: the banner
 * photo on every page, photos, the calendar, the Ansatz previews, the map,
 * logos (following the shape of the letters, as on the Jane Street logo) and
 * the footer cat (following its outline). Moving the mouse pushes falling
 * flakes aside and brushes the snow off whatever it passes over; on a phone a
 * finger does the same.
 *
 * - Turns itself on from 1 December to the end of February, so nobody has to
 *   remember to remove it. Add ?winter=on or ?winter=off to a page address to
 *   preview, or ?winter=fast to watch the snow pile up quickly.
 * - Light: about 80 flakes on a laptop, 40 on a phone, paused when the tab is hidden.
 * - Off for anyone whose device asks for reduced motion, and a button in the
 *   corner lets anyone switch the snow off (remembered in this browser).
 * - A few larger flakes are drawn with six-fold symmetry, like real ice crystals.
 *
 * To make anything else catch snow, give it the attribute data-snow.
 * To stop something catching snow, give it data-no-snow.
 */
(function () {
  var q = new URLSearchParams(location.search).get("winter");
  var month = new Date().getMonth(); // 0 = January
  var season = month === 11 || month <= 1;
  if (q === "off" || (!season && q !== "on" && q !== "fast")) return;

  document.documentElement.classList.add("winter");

  var COL = 4;                                // width of one column of a pile, px
  var MAX_PILE = 20;                          // deepest a pile gets, px
  var PER_FLAKE = q === "fast" ? 12 : 4.5;    // snow one small flake brings, px: a first layer in seconds, full in a few minutes
  var PUSH_R = 90;                            // cursor's reach on falling flakes, px
  var SWEEP_R = 46;                           // cursor's reach on piles, px
  var SPREAD = [0.06, 0.2, 0.48, 0.2, 0.06];  // a flake settles over 5 columns

  // Whole blocks that catch snow on their top edge.
  var BLOCKS = [
    "[data-snow]",
    ".hero-slider-container",
    '[class*="banner-container"]',
    ".calendar-dynamic-box",
    ".a4-card-wrapper",
    'main .responsive-child > div[style*="border"]',
    '.header .container > div[style*="height: 1.5px"]', // the line under the menu
  ].join(",");

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    var stored = null;
    try { stored = localStorage.getItem("physoc-snow"); } catch (e) {}
    var on = stored !== "off";

    // The on/off switch.
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "winter-toggle";
    btn.setAttribute("aria-label", "Falling snow");
    btn.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 4l3 2 3-2M9 20l3-2 3 2"/></svg>';
    document.body.appendChild(btn);

    var canvas = document.createElement("canvas");
    canvas.className = "winter-snow";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    var ctx = canvas.getContext("2d");

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, flakes = [], raf = 0, last = 0;
    var mouse = { x: -9999, y: -9999, t: 0 };

    /* ─────────────── Surfaces that catch snow ───────────────
     * Each pile keeps, per column of its element's width:
     *   h:    the depth of snow
     *   base: how far below the element's top edge the surface is (px), from
     *         rounded corners or, for logos and the cat, the picture's own
     *         outline; null where there is nothing to land on
     * clip:  for the sliding photos, the window they are seen through
     */
    var piles = [];
    var known = typeof WeakMap === "function" ? new WeakMap() : null;

    function isKnown(el) { return known ? known.has(el) : el.__snow; }
    function remember(el, p) { if (known) known.set(el, p); else el.__snow = p; }

    function addPile(el, opts) {
      if (isKnown(el)) return null;
      var p = { el: el, h: [], base: [], w: 0, clip: null, outline: null, img: null };
      for (var k in opts) p[k] = opts[k];
      remember(el, p);
      piles.push(p);
      return p;
    }

    function insideAny(el, list) {
      for (var i = 0; i < list.length; i++) if (list[i] !== el && list[i].contains(el)) return true;
      return false;
    }

    function collect() {
      var blocks = Array.prototype.slice.call(document.querySelectorAll(BLOCKS));
      blocks.forEach(function (el) {
        if (el.closest("[data-no-snow]") || insideAny(el, blocks)) return;
        addPile(el, { block: true });
      });

      // Sliding photos: the carousel shows copies of its cards to loop smoothly,
      // so a card and its copy share one pile and the snow never jumps.
      var cards = document.querySelectorAll(".clicks-card");
      if (cards.length) {
        var view = document.querySelector(".clicks-viewport");
        var half = cards.length % 2 === 0 ? cards.length / 2 : cards.length;
        var shared = [];
        cards.forEach(function (el, i) {
          var p = isKnown(el) ? null : addPile(el, { clip: view });
          var k = i % half;
          if (!p) return;
          if (shared[k]) p.h = shared[k];
          else shared[k] = p.h;
        });
      }

      // Photos, logos and the cat: every sizeable picture not already inside
      // a block or a card. Pictures with transparency get their own outline.
      document.querySelectorAll("main img, footer img, [data-snow-img]").forEach(function (img) {
        if (isKnown(img) || img.closest("[data-no-snow], nav, .clicks-card") || insideAny(img, blocks)) return;
        addPile(img, { img: img });
      });
      document.querySelectorAll("main iframe").forEach(function (fr) {
        if (isKnown(fr) || fr.closest("[data-no-snow], .clicks-card") || insideAny(fr, blocks)) return;
        addPile(fr);
      });
    }

    function radiusBase(p, w) {
      // Rounded top corners: the surface dips at the ends.
      var cs = getComputedStyle(p.el);
      var rl = parseFloat(cs.borderTopLeftRadius) || 0, rr = parseFloat(cs.borderTopRightRadius) || 0;
      var cols = Math.max(1, Math.ceil(w / COL)), base = [];
      for (var c = 0; c < cols; c++) {
        var x = c * COL + COL / 2, b = 0;
        if (rl && x < rl) b = rl - Math.sqrt(Math.max(0, rl * rl - (rl - x) * (rl - x)));
        if (rr && x > w - rr) { var d = x - (w - rr); b = rr - Math.sqrt(Math.max(0, rr * rr - d * d)); }
        base.push(b);
      }
      return base;
    }

    function pictureOutline(img, w, h) {
      // Where the visible part of a picture starts, column by column (null = clear).
      // Only for formats that can be transparent; photos are taken as solid.
      var src = (img.currentSrc || img.src || "").toLowerCase();
      if (!/\.(png|svg|webp|gif)(\?|#|$)/.test(src) || !img.naturalWidth) return null;
      var cw = Math.max(1, Math.round(w)), ch = Math.max(1, Math.round(h));
      if (cw > 1600 || ch > 1600) return null;
      try {
        var oc = document.createElement("canvas");
        oc.width = cw; oc.height = ch;
        var o = oc.getContext("2d");
        // Draw it the way the page does (object-fit contain / cover / fill).
        var fit = getComputedStyle(img).objectFit, nw = img.naturalWidth, nh = img.naturalHeight;
        var dw = cw, dh = ch;
        if (fit === "contain" || fit === "scale-down") { var s1 = Math.min(cw / nw, ch / nh); dw = nw * s1; dh = nh * s1; }
        else if (fit === "cover") { var s2 = Math.max(cw / nw, ch / nh); dw = nw * s2; dh = nh * s2; }
        o.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        var data = o.getImageData(0, 0, cw, ch).data;
        var cols = Math.ceil(cw / COL), out = [], solid = true;
        for (var c = 0; c < cols; c++) {
          var x0 = c * COL, x1 = Math.min(cw, x0 + COL), top = null;
          for (var y = 0; y < ch && top === null; y++) {
            for (var x = x0; x < x1; x++) {
              if (data[(y * cw + x) * 4 + 3] > 90) { top = y; break; }
            }
          }
          out.push(top);
          if (top !== 0) solid = false;
        }
        return solid ? null : out;
      } catch (e) {
        return null; // a picture from another site can't be read: treat it as solid
      }
    }

    function measure(p) {
      // (Re)build a pile's columns when its element changes size.
      var r = p.el.getBoundingClientRect();
      var w = Math.round(r.width);
      if (w < 24 || (!p.block && r.height < 16)) { p.w = 0; return; } // blocks may be thin lines
      if (w === p.w && !p.dirty) return;
      p.w = w;
      p.dirty = false;
      var base = radiusBase(p, w);
      if (p.img) {
        var outl = pictureOutline(p.img, r.width, r.height);
        if (outl) for (var c = 0; c < base.length; c++) base[c] = outl[c] === null ? null : Math.max(base[c], outl[c]);
      }
      p.base = base;
      var hh = p.h;
      while (hh.length < base.length) hh.push(0);
      hh.length = base.length;
      for (var i = 0; i < hh.length; i++) if (base[i] === null) hh[i] = 0;
    }

    function refresh() {
      collect();
      piles.forEach(function (p) {
        if (p.img && !p.watched) {
          p.watched = true;
          p.img.addEventListener("load", function () { p.dirty = true; measure(p); });
        }
        measure(p);
      });
    }

    /* ─────────────── Flakes ─────────────── */
    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = W < 700 ? 40 : 80;
      while (flakes.length < n) flakes.push(make(true));
      flakes.length = n;
      piles.forEach(measure);
    }

    function make(anywhere) {
      var big = Math.random() < 0.12;
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : -10,
        r: big ? 6 + Math.random() * 4 : 1.4 + Math.random() * 2.4,
        big: big,
        vy: big ? 18 + Math.random() * 14 : 22 + Math.random() * 30, // px per second
        vx: 0,
        sway: 10 + Math.random() * 20,
        phase: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.6,
        a: big ? 0.85 : 0.55 + Math.random() * 0.4,
      };
    }

    function crystal(f) {
      // A small six-armed crystal (D6 symmetry).
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.phase * f.spin);
      ctx.strokeStyle = "rgba(255,255,255," + f.a + ")";
      ctx.lineWidth = 1.2;
      ctx.lineCap = "round";
      for (var i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -f.r);
        ctx.moveTo(0, -f.r * 0.55);
        ctx.lineTo(f.r * 0.3, -f.r * 0.8);
        ctx.moveTo(0, -f.r * 0.55);
        ctx.lineTo(-f.r * 0.3, -f.r * 0.8);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ─────────────── Piles ─────────────── */
    function addSnow(p, c, amount) {
      // Lay snow in column c; where it is already deep it slides to the lower side.
      var h = p.h, b = p.base;
      for (var k = 0; k < 6 && amount > 0.001; k++) {
        if (c < 0 || c >= h.length || b[c] === null) return;
        var put = Math.min(MAX_PILE - h[c], amount);
        h[c] += put;
        amount -= put;
        var l = c > 0 && b[c - 1] !== null ? h[c - 1] : Infinity;
        var r = c < h.length - 1 && b[c + 1] !== null ? h[c + 1] : Infinity;
        if (l === Infinity && r === Infinity) return;
        c = l < r ? c - 1 : c + 1;
      }
    }

    function settle(p) {
      // Steep steps slump, so piles look soft; at an open edge snow can't pile up
      // much before it slides off.
      var h = p.h, b = p.base;
      for (var i = 0; i < h.length - 1; i++) {
        if (b[i] === null || b[i + 1] === null) continue;
        var d = (h[i] - b[i]) - (h[i + 1] - b[i + 1]);
        // Where the surface itself steps down sharply (the side of a letter or of the
        // cat's back), snow stays put until it is deeper than the step.
        var step = Math.abs(b[i] - b[i + 1]);
        if (step >= 3 && Math.max(h[i], h[i + 1]) < step) continue;
        if (d > 1.2 || d < -1.2) {
          var m = d * 0.3;
          if (m > 0) m = Math.min(m, h[i]); else m = Math.max(m, -h[i + 1]);
          h[i] -= m; h[i + 1] += m;
        }
      }
      for (var j = 0; j < h.length; j++) {
        if (b[j] === null) continue;
        var edgeL = j === 0 || b[j - 1] === null, edgeR = j === h.length - 1 || b[j + 1] === null;
        if ((edgeL || edgeR) && h[j] > 6) h[j] -= (h[j] - 6) * 0.1;
      }
    }

    function sweep(p, rect, dt) {
      // The cursor brushes snow off a pile, pushing some to either side.
      if (Date.now() - mouse.t > 400) return;
      if (mouse.y < rect.top - SWEEP_R - MAX_PILE || mouse.y > rect.bottom + SWEEP_R) return;
      if (mouse.x < rect.left - SWEEP_R || mouse.x > rect.right + SWEEP_R) return;
      var h = p.h, b = p.base;
      for (var c = 0; c < h.length; c++) {
        if (h[c] <= 0 || b[c] === null) continue;
        var x = rect.left + c * COL + COL / 2;
        var dx = x - mouse.x, dy = (rect.top + b[c] - h[c] / 2) - mouse.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < SWEEP_R) {
          var take = Math.min(h[c], 70 * dt * (1 - d / SWEEP_R));
          h[c] -= take;
          addSnow(p, c + (dx < 0 ? -1 : 1) * Math.ceil((SWEEP_R - d) / COL + 2), take * 0.6); // the rest falls away
        }
      }
    }

    function drawPile(p, rect) {
      var h = p.h, b = p.base, n = h.length, any = false;
      for (var i = 0; i < n; i++) if (h[i] > 0.3) { any = true; break; }
      if (!any) return;
      var top = rect.top, left = rect.left;
      ctx.save();
      if (p.clip) {
        var cr = p.clip.getBoundingClientRect();
        ctx.beginPath();
        ctx.rect(cr.left, cr.top - MAX_PILE - 6, cr.width, cr.height + MAX_PILE + 6);
        ctx.clip();
      }
      ctx.beginPath();
      // Each run of columns with something under it: the snow's top on the way
      // out, smoothed, then back along the surface (flat, rounded or an outline).
      var c = 0;
      while (c < n) {
        while (c < n && (b[c] === null || h[c] <= 0.05)) c++;
        if (c >= n) break;
        var s0 = c;
        while (c < n && b[c] !== null && h[c] > 0.05) c++;
        var s1 = c - 1;
        ctx.moveTo(left + s0 * COL, top + b[s0]);
        var px0 = left + s0 * COL + COL / 2, py0 = top + b[s0] - h[s0];
        ctx.lineTo(px0, py0);
        for (var k = s0 + 1; k <= s1; k++) {
          var px = left + k * COL + COL / 2, py = top + b[k] - h[k];
          ctx.quadraticCurveTo(px0, py0, (px0 + px) / 2, (py0 + py) / 2);
          px0 = px; py0 = py;
        }
        ctx.lineTo(px0, py0);
        ctx.lineTo(left + (s1 + 1) * COL, top + b[s1]);
        for (var k2 = s1; k2 >= s0; k2--) ctx.lineTo(left + k2 * COL + COL / 2, top + b[k2]);
        ctx.closePath();
      }
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(62,123,157,0.55)";
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 1;
      ctx.fill();
      // A thin cool edge, so the snow still reads on the page's white areas.
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = "rgba(120,160,190,0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    /* ─────────────── Each frame ─────────────── */
    function frame(t) {
      var dt = last ? Math.min((t - last) / 1000, 0.05) : 0.016;
      last = t;
      ctx.clearRect(0, 0, W, H);

      // Where each surface is on screen right now (they scroll and slide).
      var rects = new Array(piles.length), clipCache = null;
      for (var s = 0; s < piles.length; s++) {
        var p0 = piles[s];
        rects[s] = p0.w ? p0.el.getBoundingClientRect() : null;
        if (rects[s] && p0.clip) {
          var cr = clipCache || (clipCache = p0.clip.getBoundingClientRect());
          if (rects[s].right <= cr.left || rects[s].left >= cr.right) rects[s] = null;
        }
        if (rects[s] && (rects[s].bottom < -MAX_PILE || rects[s].top > H + MAX_PILE)) rects[s] = null;
      }

      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        var oy = f.y;
        f.phase += dt;

        // Drift away from the cursor.
        var mx = f.x - mouse.x, my = f.y - mouse.y, md = mx * mx + my * my;
        if (md < PUSH_R * PUSH_R) {
          var dist = Math.sqrt(md) || 1, force = (1 - dist / PUSH_R) * 900 * dt;
          f.vx += (mx / dist) * force;
          f.y += (my / dist) * force * 0.15;
        }
        f.vx *= 0.92;
        f.x += (Math.sin(f.phase) * f.sway + f.vx) * dt;
        f.y += f.vy * dt;

        // Landing on something?
        var landed = false;
        for (var j = 0; j < piles.length && !landed; j++) {
          var r = rects[j];
          if (!r || f.x < r.left || f.x >= r.right) continue;
          var p = piles[j];
          if (p.clip && clipCache && (f.x < clipCache.left || f.x >= clipCache.right)) continue;
          var c = Math.min(p.h.length - 1, Math.max(0, Math.floor((f.x - r.left) / COL)));
          if (p.base[c] === null || p.base[c] === undefined) continue;
          var surf = r.top + p.base[c] - p.h[c];
          if (oy < surf && f.y >= surf) {
            var amt = f.big ? PER_FLAKE * 2.2 : PER_FLAKE;
            for (var o = -2; o <= 2; o++) addSnow(p, c + o, amt * SPREAD[o + 2]);
            landed = true;
          }
        }
        if (landed || f.y > H + 10 || f.x < -30 || f.x > W + 30) flakes[i] = f = make(false);

        if (f.big) crystal(f);
        else {
          // Soft round flakes, with a faint blue edge so they show on white too.
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255," + f.a + ")";
          ctx.shadowColor = "rgba(62,123,157,0.8)";
          ctx.shadowBlur = 4;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      for (var k = 0; k < piles.length; k++) {
        if (!rects[k]) continue;
        sweep(piles[k], rects[k], dt);
        settle(piles[k]);
        drawPile(piles[k], rects[k]);
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (raf || !on || reduce.matches || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, W, H);
    }
    function sync() {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.title = on ? "Turn snow off" : "Turn snow on";
      if (on && !reduce.matches && !document.hidden) start();
      else stop();
    }

    function point(e) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = Date.now(); }
    window.addEventListener("pointermove", point, { passive: true });
    window.addEventListener("pointerdown", point, { passive: true });
    document.addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; });

    btn.addEventListener("click", function () {
      on = !on;
      try { localStorage.setItem("physoc-snow", on ? "on" : "off"); } catch (e) {}
      sync();
    });
    document.addEventListener("visibilitychange", sync);
    if (reduce.addEventListener) reduce.addEventListener("change", sync);
    window.addEventListener("resize", resize);
    window.addEventListener("load", refresh);
    setInterval(function () { if (raf) refresh(); }, 2000); // pictures load, layouts shift

    refresh();
    resize();
    sync();
  });
})();
