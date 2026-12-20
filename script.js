/* Portfolio of Ankur Kumar: theme, menu, patch lab, filters, contact form. */
(function () {
  "use strict";

  var root = document.documentElement;
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }

  /* ---------- toast ---------- */
  var toastEl = $("#toast");
  var toastTimer = 0;
  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2200);
  }

  /* ---------- theme ---------- */
  var themeBtn = $("#theme-toggle");
  function syncThemeButton() {
    if (themeBtn) themeBtn.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
  }
  syncThemeButton();
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch (e) { /* storage can be blocked */ }
      syncThemeButton();
      document.dispatchEvent(new CustomEvent("themechange"));
    });
  }

  /* ---------- menu ---------- */
  var header = $(".site");
  var menuBtn = $("#menu-toggle");
  function setMenu(open) {
    if (!header || !menuBtn) return;
    if (open) header.setAttribute("data-open", ""); else header.removeAttribute("data-open");
    menuBtn.setAttribute("aria-expanded", String(open));
  }
  if (menuBtn) {
    menuBtn.addEventListener("click", function () { setMenu(!header.hasAttribute("data-open")); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && header.hasAttribute("data-open")) { setMenu(false); menuBtn.focus(); }
    });
    $$("#site-nav a").forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });
  }

  var year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  /* Animate a section only when the visitor opens it, not when the page loads. */
  $$("details.more > summary").forEach(function (s) {
    s.addEventListener("click", function () { s.parentNode.classList.add("anim"); });
  });

  /* ---------- expand all / collapse all ---------- */
  $$("[data-toggle-all]").forEach(function (btn) {
    var scope = $(btn.getAttribute("data-toggle-all"));
    if (!scope) return;
    function all() { return $$("details.more", scope).filter(function (d) { return !d.closest("[hidden]"); }); }
    function label() {
      var open = all().every(function (d) { return d.open; });
      btn.textContent = open ? "Collapse all" : "Expand all";
    }
    btn.addEventListener("click", function () {
      var list = all();
      var open = list.every(function (d) { return d.open; });
      list.forEach(function (d) { d.open = !open; });
      label();
    });
    scope.addEventListener("toggle", label, true);
    label();
  });

  /* ---------- patch lab (home) ---------- */
  function initLab() {
    var canvas = $("#lab-canvas");
    if (!canvas || !canvas.getContext) return;
    var slider = $("#lab-slider");
    var count = $("#lab-count");
    var readout = $("#lab-readout");
    var N = 14;
    var TOTAL = N * N;
    var DEFAULT_READOUT = readout ? readout.textContent : "";
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var ctx = canvas.getContext("2d");
    var img = new Image();

    var scores = [];
    var order = [];
    var target = new Float32Array(TOTAL).fill(1);
    var alpha = new Float32Array(TOTAL).fill(1);
    var overrides = new Map();
    var hover = -1;
    var raf = 0;
    var dpr = 1;
    var introTimer = 0;
    var introRaf = 0;

    /* Score each patch by how much edge detail it holds, weighted toward the middle of the frame. */
    function analyse() {
      var S = 224, P = S / N;
      var off = document.createElement("canvas");
      off.width = off.height = S;
      var c = off.getContext("2d", { willReadFrequently: true });
      c.drawImage(img, 0, 0, S, S);
      var d = c.getImageData(0, 0, S, S).data;
      var lum = new Float32Array(S * S);
      for (var i = 0; i < S * S; i++) lum[i] = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2];
      var raw = new Array(TOTAL).fill(0);
      for (var y = 1; y < S - 1; y++) {
        for (var x = 1; x < S - 1; x++) {
          var gx = lum[y * S + x + 1] - lum[y * S + x - 1];
          var gy = lum[(y + 1) * S + x] - lum[(y - 1) * S + x];
          raw[Math.floor(y / P) * N + Math.floor(x / P)] += Math.sqrt(gx * gx + gy * gy);
        }
      }
      var maxRaw = Math.max.apply(null, raw) || 1;
      scores = raw.map(function (v, i) {
        var cx = ((i % N) + 0.5) / N - 0.5;
        var cy = (Math.floor(i / N) + 0.5) / N - 0.5;
        var centre = Math.exp(-(cx * cx) / (2 * 0.2 * 0.2) - (cy * cy) / (2 * 0.27 * 0.27));
        return centre * (0.45 + 0.55 * (v / maxRaw));
      });
      var maxScore = Math.max.apply(null, scores) || 1;
      scores = scores.map(function (s) { return s / maxScore; });
      order = scores.map(function (_, i) { return i; }).sort(function (a, b) { return scores[b] - scores[a]; });
    }

    function keptCount() {
      var n = 0;
      for (var i = 0; i < TOTAL; i++) if (target[i] === 1) n++;
      return n;
    }

    function retarget() {
      var keep = Math.round(TOTAL * slider.value / 100);
      var kept = new Set(order.slice(0, keep));
      for (var i = 0; i < TOTAL; i++) {
        var k = kept.has(i);
        if (overrides.has(i)) k = overrides.get(i);
        target[i] = k ? 1 : 0;
      }
      var n = keptCount();
      count.textContent = n + " of " + TOTAL;
      slider.setAttribute("aria-valuetext", n + " of " + TOTAL + " patches kept");
      showReadout(hover);
      kick();
    }

    function showReadout(i) {
      if (!readout) return;
      if (i < 0) { readout.textContent = DEFAULT_READOUT; return; }
      readout.textContent = "Patch " + (i + 1) + ": detail score " + scores[i].toFixed(2) + ", " + (target[i] === 1 ? "kept" : "pruned");
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = canvas.clientWidth;
      canvas.width = canvas.height = Math.max(1, Math.round(w * dpr));
      draw();
    }

    function draw() {
      if (!img.naturalWidth) return;
      var cs = getComputedStyle(root);
      var off = cs.getPropertyValue("--tile-off").trim() || "#e1e6ed";
      var marker = cs.getPropertyValue("--marker").trim() || "#ffc21a";
      var W = canvas.width;
      var cell = W / N;
      var gap = Math.max(1, Math.round(dpr));
      var sw = img.naturalWidth / N;
      ctx.clearRect(0, 0, W, W);
      for (var i = 0; i < TOTAL; i++) {
        var col = i % N, row = (i / N) | 0;
        var x = col * cell + gap / 2, y = row * cell + gap / 2, s = cell - gap;
        ctx.fillStyle = off;
        ctx.fillRect(x, y, s, s);
        if (alpha[i] > 0.01) {
          ctx.globalAlpha = alpha[i];
          ctx.drawImage(img, col * sw, row * sw, sw, sw, x, y, s, s);
          ctx.globalAlpha = 1;
        }
      }
      if (hover >= 0) {
        var hc = hover % N, hr = (hover / N) | 0;
        ctx.lineWidth = Math.max(2, 2.5 * dpr);
        ctx.strokeStyle = marker;
        ctx.strokeRect(hc * cell + ctx.lineWidth / 2, hr * cell + ctx.lineWidth / 2, cell - ctx.lineWidth, cell - ctx.lineWidth);
      }
    }

    function step() {
      var moving = false;
      for (var i = 0; i < TOTAL; i++) {
        var d = target[i] - alpha[i];
        if (Math.abs(d) > 0.01) { alpha[i] += d * 0.22; moving = true; } else { alpha[i] = target[i]; }
      }
      draw();
      raf = moving ? requestAnimationFrame(step) : 0;
    }
    function kick() {
      if (reduce) { alpha.set(target); draw(); return; }
      if (!raf) raf = requestAnimationFrame(step);
    }

    function cellAt(e) {
      var r = canvas.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (x < 0 || y < 0 || x >= 1 || y >= 1) return -1;
      return Math.floor(y * N) * N + Math.floor(x * N);
    }

    function stopIntro() {
      clearTimeout(introTimer);
      cancelAnimationFrame(introRaf);
    }

    canvas.addEventListener("pointermove", function (e) {
      var i = cellAt(e);
      if (i !== hover) { hover = i; showReadout(i); draw(); }
    });
    canvas.addEventListener("pointerleave", function () { hover = -1; showReadout(-1); draw(); });
    canvas.addEventListener("click", function (e) {
      var i = cellAt(e);
      if (i < 0) return;
      stopIntro();
      hover = i;
      overrides.set(i, target[i] !== 1);
      retarget();
    });
    slider.addEventListener("input", function () { stopIntro(); overrides.clear(); retarget(); });
    window.addEventListener("resize", resize);
    document.addEventListener("themechange", draw);

    /* After the photo appears, prune it once so the control is easy to spot. */
    function intro() {
      var END = 45;
      if (reduce) { slider.value = END; retarget(); return; }
      introTimer = setTimeout(function () {
        var start = performance.now(), dur = 1500;
        (function tick(now) {
          var t = Math.min(1, (now - start) / dur);
          var eased = 1 - Math.pow(1 - t, 3);
          slider.value = Math.round(100 - (100 - END) * eased);
          retarget();
          if (t < 1) introRaf = requestAnimationFrame(tick);
        })(start);
      }, 900);
    }

    img.onload = function () {
      analyse();
      resize();
      slider.value = 100;
      retarget();
      intro();
    };
    img.onerror = function () {
      canvas.hidden = true;
      var fb = $("#lab-fallback");
      if (fb) fb.hidden = false;
      var ctl = $(".lab-controls");
      if (ctl) ctl.hidden = true;
      if (readout) readout.hidden = true;
    };
    img.src = "images/profile.jpg";
  }

  /* ---------- project filter ---------- */
  function initProjects() {
    var chips = $$("[data-filter]");
    if (!chips.length) return;
    var items = $$(".project");
    var status = $("#filter-status");
    var labels = {};
    chips.forEach(function (c) { labels[c.getAttribute("data-filter")] = c.textContent.trim(); });

    function apply(tag, updateUrl) {
      if (!labels[tag]) tag = "all";
      var n = 0;
      items.forEach(function (it) {
        var show = tag === "all" || it.getAttribute("data-tags").split("|").indexOf(tag) !== -1;
        it.hidden = !show;
        if (show) n++;
      });
      chips.forEach(function (c) { c.setAttribute("aria-pressed", String(c.getAttribute("data-filter") === tag)); });
      if (status) {
        status.textContent = tag === "all"
          ? "Showing all " + items.length + " projects"
          : "Showing " + n + " of " + items.length + " projects tagged " + labels[tag].toLowerCase();
      }
      if (updateUrl && window.history && history.replaceState) {
        history.replaceState(null, "", tag === "all" ? location.pathname : "?tag=" + encodeURIComponent(tag));
      }
    }
    chips.forEach(function (c) {
      c.addEventListener("click", function () { apply(c.getAttribute("data-filter"), true); });
    });
    apply(new URLSearchParams(location.search).get("tag") || "all", false);
  }

  /* ---------- skills filter ---------- */
  function initSkills() {
    var input = $("#skill-filter");
    if (!input) return;
    var groups = $$(".skill-group");
    var empty = $("#skill-empty");
    input.addEventListener("input", function () {
      var q = input.value.trim().toLowerCase();
      var total = 0;
      groups.forEach(function (g) {
        var n = 0;
        $$(".skill", g).forEach(function (li) {
          var show = !q || li.textContent.toLowerCase().indexOf(q) !== -1;
          li.hidden = !show;
          if (show) n++;
        });
        g.hidden = n === 0;
        total += n;
      });
      empty.hidden = total > 0;
      if (!total) empty.textContent = "No skill matches \u201C" + input.value.trim() + "\u201D. Clear the filter to see every skill.";
    });
  }

  /* ---------- contact ---------- */
  function initContact() {
    var copyBtn = $("[data-copy]");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var text = copyBtn.getAttribute("data-copy");
        function fallback() {
          var ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          var ok = false;
          try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
          document.body.removeChild(ta);
          toast(ok ? "Email copied" : "Copy failed. Select the address and copy it yourself.");
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { toast("Email copied"); }, fallback);
        } else { fallback(); }
      });
    }

    var form = $("#message-form");
    if (!form) return;
    var msg = $("#message");
    var err = $("#message-error");
    msg.addEventListener("input", function () { err.hidden = true; msg.removeAttribute("aria-invalid"); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var body = msg.value.trim();
      if (!body) {
        err.textContent = "Write a message before opening your email app.";
        err.hidden = false;
        msg.setAttribute("aria-invalid", "true");
        msg.focus();
        return;
      }
      var name = $("#name").value.trim();
      var subject = "Message from " + (name || "your portfolio");
      var text = body + (name ? "\n\n" + name : "");
      toast("Opening your email app");
      window.location.href = "mailto:" + form.getAttribute("data-email") +
        "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(text);
    });
  }

  initLab();
  initProjects();
  initSkills();
  initContact();
})();
