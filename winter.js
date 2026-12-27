/*
 * PhySoc winter theme (with css/winter.css).
 *
 * Snow falls over the page and slowly piles up on top of things: the banner
 * photo on every page, photos, the calendar, the Ansatz previews, the map,
 * logos (following the shape of the letters, as on the Jane Street logo) and
 * the footer cat (following its outline). Moving the mouse pushes falling
 * flakes aside and brushes the snow off whatever it passes over; on a phone a
 * finger does the same. Sweep the mouse sideways along a pile and the snow
 * rolls up into a snowball that grows as you push it. Grab a snowball and
 * throw it, click it to pop it, or push it off an edge: it bursts into a puff.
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
  var PER_FLAKE = q === "fast" ? 14 : 9;      // snow one small flake brings: a clear layer in about a minute, full in about 4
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
    var mouse = { x: -9999, y: -9999, t: 0, vx: 0, vy: 0 };
    var balls = [];          // snowballs: resting/pushed on a pile, held, or flying
    var bits = [];           // the puff of snow when a ball bursts
    var held = null, press = null, eatClick = false, cursorSet = false;
    var MAX_BALL = 26, MAX_BALLS = 12, GRAVITY = 900;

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

    function cornerRadii(el, w, h) {
      // Rounded top corners, in px. "50%" means half the width (a circle on a
      // square photo). A picture can also take its shape from a rounded frame
      // around it that hides its corners, as the team photos do, so look up a
      // couple of levels for one the same size.
      function px(v, size) {
        if (!v) return 0;
        var n = parseFloat(v);
        if (isNaN(n)) return 0;
        return /%$/.test(v.trim().split(" ")[0]) ? (n / 100) * size : n;
      }
      var node = el;
      for (var up = 0; up < 3 && node && node.nodeType === 1; up++) {
        var cs = getComputedStyle(node);
        var rl = Math.min(px(cs.borderTopLeftRadius, w), w / 2), rr = Math.min(px(cs.borderTopRightRadius, w), w / 2);
        if (rl || rr) {
          if (node === el) return [rl, rr];
          var r = node.getBoundingClientRect();
          var clips = cs.overflow !== "visible" || cs.overflowX !== "visible";
          if (clips && Math.abs(r.width - w) < 6 && Math.abs(r.height - h) < 6) return [rl, rr];
        }
        node = node.parentElement;
      }
      return [0, 0];
    }

    function radiusBase(p, w, h) {
      // Rounded top corners: the surface dips at the ends (a whole arc for a circle).
      var rad = cornerRadii(p.el, w, h);
      var rl = rad[0], rr = rad[1];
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
      if (w < 24 || (!p.block && r.height < 16)) { // blocks may be thin lines
        p.w = 0;
        if (p.cv) p.cv.style.display = "none";
        return;
      }
      if (w === p.w && !p.dirty) return;
      p.w = w;
      p.dirty = false;
      p.pinned = isPinned(p.el);
      var base = radiusBase(p, w, r.height);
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
        sq: 0.7 + Math.random() * 0.3,           // flakes are never quite round
        tilt: Math.random() * Math.PI,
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

    var REPOSE = 0.75;              // tan of snow's angle of repose (about 37°)
    var STEP = COL * REPOSE;        // the most the snow's top may rise from one column to the next

    function settle(p, rect) {
      // Snow behaves like a granular pile. Where its top would be steeper than the
      // angle of repose it slides downhill, so on a curved surface (a round photo,
      // the cat's back, the top of a letter) it gathers as a cap on the flatter top
      // and runs off the steep sides. At an open edge it builds a rounded shoulder
      // and anything beyond that tips over the edge and falls as little flakes.
      var h = p.h, b = p.base, n = h.length;
      for (var pass = 0; pass < 2; pass++) {
        var fwd = pass === 0;
        for (var k = 0; k < n - 1; k++) {
          var i = fwd ? k : n - 2 - k, j = i + 1;
          if (b[i] === null || b[j] === null) continue;
          var d = (h[i] - b[i]) - (h[j] - b[j]); // how much higher the top is at i than at j
          if (d > STEP && h[i] > 0) {
            var m = Math.min(h[i], (d - STEP) * 0.5);
            h[i] -= m; h[j] += m;
          } else if (d < -STEP && h[j] > 0) {
            var m2 = Math.min(h[j], (-d - STEP) * 0.5);
            h[j] -= m2; h[i] += m2;
          } else if (h[i] > 0 && h[j] > 0) {
            // Below the angle of repose fresh snow still settles a little, which
            // rounds off the peaks where flakes landed.
            var m3 = d * 0.06;
            if (m3 > 0) m3 = Math.min(m3, h[i]); else m3 = Math.max(m3, -h[j]);
            h[i] -= m3; h[j] += m3;
          }
        }
      }
      for (var c = 0; c < n; c++) {
        if (b[c] === null || h[c] <= STEP) continue;
        var openL = c === 0 || b[c - 1] === null, openR = c === n - 1 || b[c + 1] === null;
        if (!openL && !openR) continue;
        var off = (h[c] - STEP) * 0.35;
        h[c] -= off;
        p.spill = (p.spill || 0) + off;
        if (p.spill > 1.6 && rect && bits.length < 300) {
          // A little clump tips over the edge and drops.
          p.spill -= 1.6;
          var side = openL && (!openR || Math.random() < 0.5) ? -1 : 1;
          bits.push({ x: rect.left + c * COL + COL / 2 + side * 2, y: rect.top + b[c] - 1,
            vx: side * (8 + Math.random() * 16), vy: 10 + Math.random() * 20,
            s: 1 + Math.random() * 1.2, life: 1.1 + Math.random() * 0.6, t: 0 });
        }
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

    /* Each pile is drawn on its own small canvas placed in the page, right over
     * its surface, so the browser scrolls it together with the photo with no
     * delay. Parts of the page that stay put while scrolling (a fixed or sticky
     * header) are drawn on the window-wide canvas instead. */
    var ABOVE = MAX_PILE + MAX_BALL * 2 + 10, PADX = MAX_BALL + 6;

    function isPinned(el) {
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var pos = getComputedStyle(n).position;
        if (pos === "fixed" || pos === "sticky") return true;
      }
      return false;
    }

    function layerZ(el) {
      // Sit just above the surface's own layer: above the photo, but under a
      // sticky header that the photo scrolls beneath.
      var z = 0;
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var cs = getComputedStyle(n), v = parseInt(cs.zIndex, 10);
        if (!isNaN(v) && cs.position !== "static" && v > z) z = v;
      }
      return z + 1;
    }

    function layerFor(p, rect) {
      // Size and place the pile's canvas in page coordinates (kept inside the
      // page's width so it never adds a sideways scrollbar).
      var docW = document.documentElement.clientWidth;
      var pageL = rect.left + window.scrollX, pageT = rect.top + window.scrollY;
      var maxB = 0;
      for (var i = 0; i < p.base.length; i++) if (p.base[i] !== null && p.base[i] > maxB) maxB = p.base[i];
      var L = Math.max(0, Math.floor(pageL - PADX)), R = Math.min(docW + window.scrollX, Math.ceil(pageL + rect.width + PADX));
      var T = Math.floor(pageT - ABOVE), Hh = Math.ceil(ABOVE + maxB + 8), Ww = Math.max(1, R - L);
      if (!p.cv) {
        p.cv = document.createElement("canvas");
        p.cv.className = "winter-pile";
        p.cv.setAttribute("aria-hidden", "true");
        p.cv.style.cssText = "position:absolute;pointer-events:none;left:0;top:0;z-index:" + layerZ(p.el);
        document.body.appendChild(p.cv);
        p.cvx = p.cv.getContext("2d");
      }
      if (p.cvW !== Ww || p.cvH !== Hh) {
        p.cvW = Ww; p.cvH = Hh;
        p.cv.width = Ww * dpr; p.cv.height = Hh * dpr;
        p.cv.style.width = Ww + "px"; p.cv.style.height = Hh + "px";
        p.cvx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (p.cvL !== L || p.cvT !== T) {
        p.cvL = L; p.cvT = T;
        p.cv.style.transform = "translate(" + L + "px," + T + "px)";
      }
      p.cv.style.display = "";
      return { g: p.cvx, left: pageL - L, top: ABOVE, dx: pageL - L - rect.left, dy: ABOVE - rect.top };
    }

    function drawPile(p, rect, clipRect) {
      var h = p.h, b = p.base, n = h.length, any = false;
      for (var i = 0; i < n; i++) if (h[i] > 0.3) { any = true; break; }
      var hasBall = false;
      for (var bi = 0; bi < balls.length; bi++) if (balls[bi].pile === p && (balls[bi].state === "rest" || balls[bi].state === "pushed")) { hasBall = true; break; }

      var g, left, top, dx = 0, dy = 0;
      if (p.pinned) {
        if (!any && !hasBall) return;
        g = ctx; left = rect.left; top = rect.top;
      } else {
        if (!any && !hasBall && !p.drawn) return;
        var lay = layerFor(p, rect);
        g = lay.g; left = lay.left; top = lay.top; dx = lay.dx; dy = lay.dy;
        g.clearRect(0, 0, p.cvW, p.cvH);
        p.drawn = any || hasBall;
        if (!p.drawn) return;
      }
      g.save();
      if (p.clip && clipRect) {
        g.beginPath();
        g.rect(clipRect.left + dx, clipRect.top + dy - MAX_PILE - 6, clipRect.width, clipRect.height + MAX_PILE + 6);
        g.clip();
      }
      if (!p.rough || p.rough.length !== n) {
        p.rough = new Array(n);
        for (var ri = 0; ri < n; ri++) p.rough[ri] = (Math.random() - 0.5) * 1.6;
      }
      var rough = p.rough;
      if (any) {
        g.beginPath();
        // Each run of columns with something under it: the snow's top on the way
        // out, smoothed, then back along the surface (flat, rounded or an outline).
        var c = 0;
        while (c < n) {
          while (c < n && (b[c] === null || h[c] <= 0.05)) c++;
          if (c >= n) break;
          var s0 = c;
          while (c < n && b[c] !== null && h[c] > 0.05) c++;
          var s1 = c - 1;
          g.moveTo(left + s0 * COL, top + b[s0]);
          var px0 = left + s0 * COL + COL / 2, py0 = top + b[s0] - h[s0] - rough[s0] * Math.min(1, h[s0] / 4);
          g.lineTo(px0, py0);
          for (var k = s0 + 1; k <= s1; k++) {
            var px = left + k * COL + COL / 2, py = top + b[k] - h[k] - rough[k] * Math.min(1, h[k] / 4);
            g.quadraticCurveTo(px0, py0, (px0 + px) / 2, (py0 + py) / 2);
            px0 = px; py0 = py;
          }
          g.lineTo(px0, py0);
          g.lineTo(left + (s1 + 1) * COL, top + b[s1]);
          for (var k2 = s1; k2 >= s0; k2--) g.lineTo(left + k2 * COL + COL / 2, top + b[k2]);
          g.closePath();
        }
        g.fillStyle = "#ffffff";
        g.shadowColor = "rgba(62,123,157,0.55)";
        g.shadowBlur = 5;
        g.shadowOffsetY = 1;
        g.fill();
        // A thin cool edge, so the snow still reads on the page's white areas.
        g.shadowBlur = 0;
        g.shadowOffsetY = 0;
        g.strokeStyle = "rgba(120,160,190,0.55)";
        g.lineWidth = 1;
        g.stroke();
      }
      // Snowballs resting on this pile ride along with it.
      for (var j = 0; j < balls.length; j++) {
        var bl = balls[j];
        if (bl.pile !== p || (bl.state !== "rest" && bl.state !== "pushed")) continue;
        var cc = colAt(p, bl.x);
        if (cc < 0) continue;
        drawBall(g, left + bl.x, top + b[cc] - h[cc] - bl.r + 1, bl.r, bl);
      }
      g.restore();
    }

    /* ─────────────── Snowballs ─────────────── */
    function colAt(p, xRel) {
      var c = Math.floor(xRel / COL);
      return c >= 0 && c < p.h.length && p.base[c] !== null && p.base[c] !== undefined ? c : -1;
    }

    function gather(p, x0, x1, ball) {
      // A rolling ball picks up most of the snow it passes over.
      var from = Math.max(0, Math.floor((Math.min(x0, x1) - ball.r * 0.7) / COL));
      var to = Math.min(p.h.length - 1, Math.floor((Math.max(x0, x1) + ball.r * 0.7) / COL));
      for (var c = from; c <= to; c++) {
        if (p.base[c] === null) continue;
        var take = p.h[c] * 0.65;
        p.h[c] -= take;
        ball.area += take * COL;
      }
      ball.r = Math.min(MAX_BALL, Math.max(2.5, Math.sqrt(ball.area / Math.PI)));
    }

    function burst(x, y, r) {
      var n = Math.round(8 + r * 1.3);
      for (var i = 0; i < n; i++) {
        var a = -Math.PI * Math.random(), sp = 60 + Math.random() * 180;
        bits.push({ x: x + (Math.random() - 0.5) * r, y: y + (Math.random() - 0.5) * r,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: 1 + Math.random() * 1.8, life: 0.6 + Math.random() * 0.5, t: 0 });
      }
    }

    function deposit(p, rect, x, area) {
      // A thrown ball that lands spreads part of its snow where it hits.
      var c = colAt(p, x - rect.left);
      if (c < 0) return;
      var per = (area * 0.5) / COL / 7;
      for (var o = -3; o <= 3; o++) addSnow(p, c + o, per);
    }

    function ballScreen(b) {
      if (b.state === "held" || b.state === "flying") return { x: b.sx, y: b.sy };
      var r = b.pile._r;
      if (!r) return null;
      var c = colAt(b.pile, b.x);
      if (c < 0) return null;
      return { x: r.left + b.x, y: r.top + b.pile.base[c] - b.pile.h[c] - b.r + 1 };
    }

    function ballAt(x, y) {
      for (var i = balls.length - 1; i >= 0; i--) {
        var at = ballScreen(balls[i]);
        if (at && (at.x - x) * (at.x - x) + (at.y - y) * (at.y - y) < (balls[i].r + 5) * (balls[i].r + 5)) return balls[i];
      }
      return null;
    }

    function release(b, fly, from) {
      var at = from || ballScreen(b);
      if (!at) { balls.splice(balls.indexOf(b), 1); return; }
      b.sx = at.x; b.sy = at.y; b.state = "flying";
      b.vx = fly ? fly.vx : 0; b.vy = fly ? fly.vy : 0;
    }

    function rollAndPush(p, rect, dt) {
      // Sideways sweeps along the top of a pile roll the snow into a ball.
      if (Date.now() - mouse.t > 120 || Math.abs(mouse.vx) < 40 || held) return;
      var dir = mouse.vx > 0 ? 1 : -1, xRel = mouse.x - rect.left;
      var c = colAt(p, xRel);
      if (c < 0) return;
      var surf = rect.top + p.base[c] - p.h[c];
      // Is the cursor up against a ball on this pile?
      for (var i = 0; i < balls.length; i++) {
        var b = balls[i];
        if (b.pile !== p || (b.state !== "rest" && b.state !== "pushed")) continue;
        var at = ballScreen(b);
        if (!at) continue;
        var dx = at.x - mouse.x, dy = at.y - mouse.y;
        if (dx * dir > -b.r * 0.5 && Math.abs(dx) < b.r + 16 && Math.abs(dy) < b.r + 16) {
          var nx = xRel + dir * (b.r + 3);
          var speed = Math.min(420, Math.abs(mouse.vx) * 0.6);
          if (colAt(p, nx) < 0) {
            // Pushed past the end of the surface: it tips over the edge and drops.
            release(b, { vx: dir * Math.min(260, speed * 0.6), vy: 0 }, { x: rect.left + nx, y: at.y });
            return;
          }
          gather(p, b.x, nx, b);
          b.rot = (b.rot || 0) + (nx - b.x) / b.r;
          b.x = nx; b.state = "pushed"; b.lastPush = Date.now(); b.v = dir * speed;
          return;
        }
      }
      // Otherwise start a new ball where the cursor skims the snow.
      if (mouse.y > surf - 22 && mouse.y < surf + 10 && p.h[c] > 1) {
        if (balls.length >= MAX_BALLS) {
          var old = balls.shift(), oa = ballScreen(old);
          if (oa) burst(oa.x, oa.y, old.r);
        }
        var nb = { pile: p, x: xRel + dir * 4, r: 2.5, area: Math.PI * 6, state: "pushed", lastPush: Date.now(), v: 0 };
        gather(p, xRel, nb.x, nb);
        balls.push(nb);
      }
    }

    function stepBalls(dt) {
      for (var i = balls.length - 1; i >= 0; i--) {
        var b = balls[i];
        if (b.pile && piles.indexOf(b.pile) < 0) { balls.splice(i, 1); continue; } // its page part is gone
        if (b.state === "pushed" && Date.now() - b.lastPush > 150) { b.state = "rest"; b.v = (b.v || 0) * 0.5; }
        if (b.state === "rest") {
          var pr = b.pile._r, pc = colAt(b.pile, b.x);
          if (!pr || pc < 0) continue;
          var ph = b.pile.h, pb = b.pile.base;
          // Slope of the snow's top under the ball (screen y grows downward).
          var cl = colAt(b.pile, b.x - COL * 2), cr2 = colAt(b.pile, b.x + COL * 2);
          var yl = cl < 0 ? null : pb[cl] - ph[cl], yr = cr2 < 0 ? null : pb[cr2] - ph[cr2];
          var slope = yl === null || yr === null ? 0 : (yr - yl) / (COL * 4);
          var v = b.v || 0;
          v += GRAVITY * 0.6 * slope * dt;        // rolls downhill
          v *= Math.exp(-3.2 * dt);               // snow is sticky: it slows quickly
          if (Math.abs(v) < 4 && Math.abs(slope) < 0.18) v = 0;
          if (v !== 0) {
            var nx2 = b.x + v * dt, ncol = colAt(b.pile, nx2);
            if (ncol < 0) {
              // Rolled off the end: drop from where it was.
              var at2 = ballScreen(b);
              release(b, { vx: v * 0.8, vy: 0 }, at2 ? { x: pr.left + nx2, y: at2.y } : null);
              continue;
            }
            if (Math.abs(nx2 - b.x) > 0.01) gather(b.pile, b.x, nx2, b);
            b.rot = (b.rot || 0) + (nx2 - b.x) / b.r;
            b.x = nx2;
          }
          b.v = v;
        }
        if (b.state === "held") {
          b.sx = mouse.x; b.sy = mouse.y;
        } else if (b.state === "flying") {
          var oy = b.sy;
          b.vy += GRAVITY * dt;
          b.sx += b.vx * dt;
          b.sy += b.vy * dt;
          b.vx *= 0.995;
          b.rot = (b.rot || 0) + (b.vx / Math.max(3, b.r)) * dt;
          // Hitting the side or the bottom of the window: puff.
          if (b.sx < b.r || b.sx > W - b.r || b.sy > H - b.r) {
            burst(Math.max(b.r, Math.min(W - b.r, b.sx)), Math.min(H - b.r, b.sy), b.r);
            balls.splice(i, 1);
            continue;
          }
          if (b.vy > 0) {
            for (var j = 0; j < piles.length; j++) {
              var p = piles[j], r = p._r;
              if (!r || b.sx < r.left || b.sx >= r.right) continue;
              var c = colAt(p, b.sx - r.left);
              if (c < 0) continue;
              var surf = r.top + p.base[c] - p.h[c];
              if (oy + b.r <= surf && b.sy + b.r >= surf) {
                if (b.vy < 520 && Math.abs(b.vx) < 320) {
                  // A soft landing (rolled off a ledge, or a gentle toss): it stays a ball and keeps rolling.
                  b.pile = p; b.x = b.sx - r.left; b.state = "rest"; b.v = b.vx * 0.6;
                  addSnow(p, c, 0.6);
                } else {
                  burst(b.sx, surf - b.r * 0.5, b.r);
                  deposit(p, r, b.sx, b.area);
                  balls.splice(i, 1);
                }
                break;
              }
            }
          }
        }
      }
      for (var k = bits.length - 1; k >= 0; k--) {
        var q = bits[k];
        q.t += dt;
        if (q.t > q.life) { bits.splice(k, 1); continue; }
        q.vy += 500 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
      }
      // The hand cursor over a ball shows it can be grabbed.
      var want = held ? "grabbing" : ballAt(mouse.x, mouse.y) ? "grab" : "";
      if (want || cursorSet) {
        document.documentElement.style.cursor = want;
        cursorSet = !!want;
      }
    }

    var LUMPS = 11;
    function lumps(b) {
      // Packed snow is never a perfect sphere: each ball gets its own bumpy outline.
      if (!b.lump) {
        b.lump = new Array(LUMPS);
        for (var i = 0; i < LUMPS; i++) b.lump[i] = 0.86 + Math.random() * 0.2;
        b.rot = Math.random() * Math.PI * 2;
      }
      return b.lump;
    }
    function drawBall(g, x, y, r, b) {
      var L = lumps(b), rot = b.rot || 0;
      var gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(1, "#dbe7f0");
      g.beginPath();
      // A smooth closed curve through the bumpy points (midpoint quadratic curves).
      var pts = [];
      for (var i = 0; i < LUMPS; i++) {
        var a = rot + (i / LUMPS) * Math.PI * 2;
        pts.push([x + Math.cos(a) * r * L[i], y + Math.sin(a) * r * L[i]]);
      }
      var m0 = [(pts[LUMPS - 1][0] + pts[0][0]) / 2, (pts[LUMPS - 1][1] + pts[0][1]) / 2];
      g.moveTo(m0[0], m0[1]);
      for (var j = 0; j < LUMPS; j++) {
        var c = pts[j], nx = pts[(j + 1) % LUMPS];
        g.quadraticCurveTo(c[0], c[1], (c[0] + nx[0]) / 2, (c[1] + nx[1]) / 2);
      }
      g.closePath();
      g.fillStyle = gr;
      g.shadowColor = "rgba(62,123,157,0.5)";
      g.shadowBlur = 6;
      g.fill();
      g.shadowBlur = 0;
    }

    function drawBalls() {
      // Balls in the hand or in the air (resting ones are drawn with their pile).
      for (var i = 0; i < balls.length; i++) {
        var b = balls[i];
        if (b.state !== "held" && b.state !== "flying") continue;
        drawBall(ctx, b.sx, b.sy, b.r, b);
      }
      for (var k = 0; k < bits.length; k++) {
        var q = bits[k];
        ctx.globalAlpha = Math.max(0, 1 - q.t / q.life);
        ctx.beginPath();
        if (q.sq === undefined) { q.sq = 0.55 + Math.random() * 0.45; q.tilt = Math.random() * Math.PI; }
        ctx.ellipse(q.x, q.y, q.s * 1.15, q.s * q.sq, q.tilt + q.t * 3, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(62,123,157,0.8)";
        ctx.shadowBlur = 3;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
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
        p0._r = rects[s];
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
          ctx.ellipse(f.x, f.y, f.r, f.r * f.sq, f.tilt + f.phase * f.spin, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255," + f.a + ")";
          ctx.shadowColor = "rgba(62,123,157,0.8)";
          ctx.shadowBlur = 4;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      for (var k = 0; k < piles.length; k++) {
        if (!rects[k]) continue;
        rollAndPush(piles[k], rects[k], dt);
        if (Math.abs(mouse.vx) < 40) sweep(piles[k], rects[k], dt); // slow or up-down moves just brush
        settle(piles[k], rects[k]);
        drawPile(piles[k], rects[k], piles[k].clip ? clipCache : null);
      }
      stepBalls(dt);
      drawBalls();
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
      piles.forEach(function (p) { if (p.cv) { p.cv.style.display = "none"; p.drawn = false; } });
      if (cursorSet) { document.documentElement.style.cursor = ""; cursorSet = false; }
    }
    function sync() {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.title = on ? "Turn snow off" : "Turn snow on";
      if (on && !reduce.matches && !document.hidden) start();
      else stop();
    }

    function point(e) {
      var now = Date.now(), dt = Math.max(8, now - mouse.t) / 1000;
      if (now - mouse.t < 200) {
        mouse.vx = mouse.vx * 0.5 + ((e.clientX - mouse.x) / dt) * 0.5;
        mouse.vy = mouse.vy * 0.5 + ((e.clientY - mouse.y) / dt) * 0.5;
      } else { mouse.vx = 0; mouse.vy = 0; }
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = now;
    }
    function down(e) {
      point(e);
      if (!raf || e.pointerType === "touch") return;
      var b = ballAt(e.clientX, e.clientY);
      if (!b) return;
      e.preventDefault(); // a snowball sits on top: don't select text or follow a link under it
      var at = ballScreen(b);
      b.sx = at.x; b.sy = at.y; b.state = "held";
      held = b;
      press = { x: e.clientX, y: e.clientY, t: Date.now() };
      eatClick = true;
    }
    function up(e) {
      if (!held) return;
      var b = held;
      held = null;
      setTimeout(function () { eatClick = false; }, 400); // never swallow a later, unrelated click
      var moved = Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y);
      if (moved < 5 && Date.now() - press.t < 300) {
        burst(b.sx, b.sy, b.r); // a click pops it
        balls.splice(balls.indexOf(b), 1);
      } else {
        b.state = "flying";
        b.vx = Math.max(-900, Math.min(900, mouse.vx * 0.7));
        b.vy = Math.max(-900, Math.min(900, mouse.vy * 0.7));
      }
    }
    window.addEventListener("pointermove", point, { passive: true });
    window.addEventListener("pointerdown", down, { capture: true });
    window.addEventListener("pointerup", up, { capture: true });
    window.addEventListener("click", function (e) {
      if (eatClick) { eatClick = false; e.preventDefault(); e.stopPropagation(); }
    }, { capture: true });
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
