/*
 * PhySoc winter theme: gentle snowfall plus a few frosty touches (css/winter.css).
 *
 * - Turns itself on from 1 December to the end of February, so nobody has to
 *   remember to remove it. Add ?winter=on or ?winter=off to a URL to preview.
 * - Light: about 70 flakes on a laptop, 35 on a phone, paused when the tab is hidden.
 * - Off for anyone whose device asks for reduced motion, and a button in the
 *   corner lets anyone switch the snow off (remembered in this browser).
 * - A few larger flakes are drawn with six-fold symmetry, like real ice crystals.
 */
(function () {
  var q = new URLSearchParams(location.search).get("winter");
  var month = new Date().getMonth(); // 0 = January
  var season = month === 11 || month <= 1;
  if (q === "off" || (!season && q !== "on")) return;

  var root = document.documentElement;
  root.classList.add("winter");

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    // Snowdrifts on the banner and the footer.
    var hero = document.querySelector(".hero-slider-container");
    if (hero) {
      var d1 = document.createElement("div");
      d1.className = "winter-drift winter-drift--bottom";
      d1.setAttribute("aria-hidden", "true");
      hero.appendChild(d1);
    }
    var footer = document.querySelector("footer");
    if (footer) {
      if (getComputedStyle(footer).position === "static") footer.style.position = "relative";
      var d2 = document.createElement("div");
      d2.className = "winter-drift winter-drift--top";
      d2.setAttribute("aria-hidden", "true");
      footer.appendChild(d2);
    }

    // A snow cap on the sleeping cat in the footer.
    var cat = document.querySelector('footer img[src*="ocf-hosted-penguin"]');
    if (cat) {
      var wrap = document.createElement("span");
      wrap.className = "winter-cat";
      cat.parentNode.insertBefore(wrap, cat);
      wrap.appendChild(cat);
      var cap = document.createElement("span");
      cap.className = "winter-cat-cap";
      cap.setAttribute("aria-hidden", "true");
      cap.style.cssText = "left:9%;top:8%;width:56%;height:20%";
      cap.innerHTML = '<svg viewBox="0 0 100 30" width="100%" height="100%" preserveAspectRatio="none"><path d="M1 30 C4 16 18 2 44 1 C66 0 86 4 99 17 C96 20 90 21 84 20 C70 17 54 16 40 18 C24 21 10 26 1 30Z" fill="#fff" stroke="#9cc3da" stroke-width="1"/></svg>';
      wrap.appendChild(cap);
    }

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

    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = W < 700 ? 35 : 70;
      while (flakes.length < n) flakes.push(make(true));
      flakes.length = n;
    }

    function make(anywhere) {
      var big = Math.random() < 0.12;
      return {
        x: Math.random() * W,
        y: anywhere ? Math.random() * H : -10,
        r: big ? 6 + Math.random() * 4 : 1.4 + Math.random() * 2.4,
        big: big,
        vy: big ? 18 + Math.random() * 14 : 22 + Math.random() * 30, // px per second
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

    function frame(t) {
      var dt = last ? Math.min((t - last) / 1000, 0.05) : 0.016;
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.phase += dt;
        f.y += f.vy * dt;
        f.x += Math.sin(f.phase) * f.sway * dt;
        if (f.y > H + 10) flakes[i] = f = make(false);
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

    btn.addEventListener("click", function () {
      on = !on;
      try { localStorage.setItem("physoc-snow", on ? "on" : "off"); } catch (e) {}
      sync();
    });
    document.addEventListener("visibilitychange", sync);
    if (reduce.addEventListener) reduce.addEventListener("change", sync);
    window.addEventListener("resize", resize);

    resize();
    sync();
  });
})();
