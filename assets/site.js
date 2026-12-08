/* ============================================================
   Shared script: theme toggle + all illustrations.
   Every element with data-illus="name" is rendered by illus[name].
   Elements with data-mini get the small (card thumbnail) version.
   ============================================================ */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var REDUCE = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- theme ---------------- */
  var themeHooks = [];
  var P = {};
  function readPalette() {
    var cs = getComputedStyle(document.documentElement);
    ["bg", "surface", "surface-2", "ink", "muted", "faint", "line", "edge", "accent", "green", "warm",
      "accent-soft", "green-soft", "warm-soft"].forEach(function (k) {
      P[k] = cs.getPropertyValue("--" + k).trim();
    });
  }
  function themeChanged() { readPalette(); themeHooks.forEach(function (f) { f(); }); }
  function onTheme(f) { themeHooks.push(f); }
  readPalette();

  var toggle = document.getElementById("theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var root = document.documentElement;
      var cur = root.getAttribute("data-theme") ||
        (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      var next = cur === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) { /* ignore */ }
      themeChanged();
    });
  }
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (mq.addEventListener) mq.addEventListener("change", themeChanged);
  }

  /* ---------------- helpers ---------------- */
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    var u = 1 - r(), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function S(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function svgIn(host, w, h, label) {
    var s = S("svg", { viewBox: "0 0 " + w + " " + h, preserveAspectRatio: "xMidYMid meet" });
    if (label) { s.setAttribute("role", "img"); s.setAttribute("aria-label", label); }
    else s.setAttribute("aria-hidden", "true");
    host.appendChild(s);
    return s;
  }
  function T(parent, x, y, str, cls, anchor, extra) {
    var a = { x: x, y: y, "class": cls || "i-label" };
    if (anchor) a["text-anchor"] = anchor;
    if (extra) for (var k in extra) a[k] = extra[k];
    var t = S("text", a, parent);
    t.textContent = str;
    return t;
  }
  function line(parent, x1, y1, x2, y2, cls, extra) {
    var a = { x1: x1, y1: y1, x2: x2, y2: y2, "class": cls || "i-edge" };
    if (extra) for (var k in extra) a[k] = extra[k];
    return S("line", a, parent);
  }
  function poly(parent, pts, cls, extra) {
    var a = { points: pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" "), "class": cls };
    if (extra) for (var k in extra) a[k] = extra[k];
    return S("polyline", a, parent);
  }
  function out(host, key) {
    var fig = host.closest("figure") || document;
    return fig.querySelector('[data-out="' + key + '"]');
  }
  function ctrl(host, sel) {
    var fig = host.closest("figure") || document;
    return fig.querySelector(sel);
  }
  function whenVisible(el, cb) {
    if (!("IntersectionObserver" in window)) { cb(true); return; }
    new IntersectionObserver(function (es) { es.forEach(function (e) { cb(e.isIntersecting); }); }).observe(el);
  }

  /* Canvas that fills its host, is DPR-aware, and redraws on resize / theme change. */
  function mountCanvas(host, redraw) {
    var c = document.createElement("canvas");
    c.setAttribute("aria-hidden", "true");
    host.appendChild(c);
    var ctx = c.getContext("2d");
    var st = { c: c, ctx: ctx, w: 0, h: 0, onResize: null };
    var first = true;
    function size() {
      var w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      if (w === st.w && h === st.h) return;
      var d = Math.min(window.devicePixelRatio || 1, 2);
      var ow = st.w, oh = st.h;
      st.w = w; st.h = h;
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (first) return; // the caller draws for the first time itself
      if (st.onResize) st.onResize(ow, oh);
      redraw();
    }
    st.size = size;
    size();
    first = false;
    if (window.ResizeObserver) new ResizeObserver(size).observe(host);
    else window.addEventListener("resize", size);
    onTheme(redraw);
    return st;
  }

  /* ============================================================
     Random graph G(n, p) with a force-directed layout
     ============================================================ */
  function Gnp(n, seed) {
    var r = rng(seed);
    this.n = n;
    this.U = new Float32Array(n * n);
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) this.U[i * n + j] = r();
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.r = r;
  }
  Gnp.prototype.place = function (w, h) {
    for (var i = 0; i < this.n; i++) {
      this.x[i] = w * (0.12 + 0.76 * this.r());
      this.y[i] = h * (0.12 + 0.76 * this.r());
    }
  };
  Gnp.prototype.edges = function (p) {
    var n = this.n, U = this.U, E = [];
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) if (U[i * n + j] < p) E.push(i, j);
    return E;
  };
  function components(n, E) {
    var par = new Int32Array(n);
    for (var i = 0; i < n; i++) par[i] = i;
    function f(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
    for (var k = 0; k < E.length; k += 2) { var a = f(E[k]), b = f(E[k + 1]); if (a !== b) par[a] = b; }
    var size = new Int32Array(n), root = new Int32Array(n), best = 0, bestR = 0, isolated = 0, comps = 0;
    for (i = 0; i < n; i++) { root[i] = f(i); size[root[i]]++; }
    for (i = 0; i < n; i++) {
      if (size[i] > best) { best = size[i]; bestR = i; }
      if (size[i] > 0) comps++;
      if (size[root[i]] === 1) isolated++;
    }
    return { root: root, giant: bestR, giantSize: best, isolated: isolated, comps: comps };
  }
  function layoutStep(g, E, w, h, temp, kScale) {
    var n = g.n, x = g.x, y = g.y;
    var A = w * h, k = Math.sqrt(A / n) * (kScale || 0.75), k2 = k * k;
    var R = 0.42 * Math.min(w, h), grav = 1.1 * k2 * n / (R * R * R);
    var dx = new Float64Array(n), dy = new Float64Array(n);
    var i, j, ddx, ddy, d2, f;
    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n; j++) {
        ddx = x[i] - x[j]; ddy = y[i] - y[j];
        d2 = ddx * ddx + ddy * ddy + 0.01;
        f = k2 / d2;
        dx[i] += ddx * f; dy[i] += ddy * f;
        dx[j] -= ddx * f; dy[j] -= ddy * f;
      }
    }
    for (var e = 0; e < E.length; e += 2) {
      i = E[e]; j = E[e + 1];
      ddx = x[i] - x[j]; ddy = y[i] - y[j];
      f = Math.sqrt(ddx * ddx + ddy * ddy) / k;
      dx[i] -= ddx * f; dy[i] -= ddy * f;
      dx[j] += ddx * f; dy[j] += ddy * f;
    }
    var cx = w / 2, cy = h / 2, m = 14;
    for (i = 0; i < n; i++) {
      var gx = cx - x[i], gy = cy - y[i];
      var gd = Math.sqrt(gx * gx + gy * gy);
      dx[i] += gx * grav * gd; dy[i] += gy * grav * gd;
      var len = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) + 1e-9;
      var step = Math.min(len * 0.06, temp);
      x[i] += dx[i] / len * step; y[i] += dy[i] / len * step;
      if (x[i] < m) x[i] = m; if (x[i] > w - m) x[i] = w - m;
      if (y[i] < m) y[i] = m; if (y[i] > h - m - 18) y[i] = h - m - 18;
    }
  }
  function drawGraph(ctx, g, E, info, w, h, nodeR) {
    ctx.clearRect(0, 0, w, h);
    var x = g.x, y = g.y, root = info.root, gi = info.giant, big = info.giantSize > 2;
    ctx.lineWidth = 1;
    ctx.strokeStyle = P.edge;
    ctx.beginPath();
    for (var e = 0; e < E.length; e += 2) {
      var a = E[e], b = E[e + 1];
      if (big && root[a] === gi) continue;
      ctx.moveTo(x[a], y[a]); ctx.lineTo(x[b], y[b]);
    }
    ctx.stroke();
    if (big) {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = P.accent;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      for (e = 0; e < E.length; e += 2) {
        a = E[e]; b = E[e + 1];
        if (root[a] !== gi) continue;
        ctx.moveTo(x[a], y[a]); ctx.lineTo(x[b], y[b]);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (var i = 0; i < g.n; i++) {
      var inG = big && root[i] === gi;
      ctx.beginPath();
      ctx.arc(x[i], y[i], inG ? nodeR + 0.6 : nodeR, 0, 6.2832);
      ctx.fillStyle = inG ? P.accent : P.surface;
      ctx.fill();
      if (!inG) { ctx.lineWidth = 1.3; ctx.strokeStyle = P.muted; ctx.stroke(); }
    }
  }
  function rescale(g, ow, oh, w, h) {
    if (!ow || !oh) return;
    for (var i = 0; i < g.n; i++) { g.x[i] *= w / ow; g.y[i] *= h / oh; }
  }

  var illus = {};

  /* Hero: a G(n, p) graph growing as p increases, giant component in colour. */
  illus.hero = function (host) {
    var n = 80, seed = 11, cMax = 2.6, T = 15, HOLD = 4.5;
    var g = new Gnp(n, seed), c = 0, E = [], info = components(n, []), t0 = null, running = false, visible = true;
    var outC = out(host, "c"), outG = out(host, "giant");
    var st = mountCanvas(host, draw);
    g.place(st.w, st.h);
    for (var s = 0; s < 80; s++) layoutStep(g, [], st.w, st.h, 8);
    st.onResize = function (ow, oh) { rescale(g, ow, oh, st.w, st.h); };
    function draw() {
      if (!st.w) return;
      drawGraph(st.ctx, g, E, info, st.w, st.h, 3.4);
      if (outC) outC.textContent = "c = np = " + c.toFixed(2);
      if (outG) outG.textContent = "largest component: " + info.giantSize + " / " + n;
    }
    function update(cc, temp) {
      c = cc; E = g.edges(c / n); info = components(n, E);
      layoutStep(g, E, st.w, st.h, temp);
    }
    if (REDUCE) {
      update(1.9, 0);
      for (s = 0; s < 400; s++) layoutStep(g, E, st.w, st.h, s < 200 ? 6 : 1.5);
      draw();
      return;
    }
    function frame(ts) {
      if (!visible) { running = false; t0 = null; return; }
      if (t0 === null) t0 = ts - (c / cMax) * T * 1000;
      var el = (ts - t0) / 1000;
      if (el < T) update(cMax * el / T, 2.2);
      else if (el < T + HOLD) update(cMax, 1.2);
      else {
        var ng = new Gnp(n, ++seed);
        ng.x = g.x; ng.y = g.y; g = ng;
        t0 = ts; update(0, 2.2);
      }
      draw();
      requestAnimationFrame(frame);
    }
    whenVisible(host, function (v) {
      visible = v;
      if (v && !running) { running = true; requestAnimationFrame(frame); }
    });
  };

  /* G(n, p) explorer with a slider (project page) or a static thumbnail (data-mini). */
  illus.gnp = function (host) {
    var mini = host.hasAttribute("data-mini");
    var n = mini ? 64 : 120, g = new Gnp(n, mini ? 5 : 21), c = mini ? 1.6 : 1.2;
    var E = [], info;
    var st = mountCanvas(host, draw);
    g.place(st.w, st.h);
    st.onResize = function (ow, oh) { rescale(g, ow, oh, st.w, st.h); };
    function recompute() { E = g.edges(c / n); info = components(n, E); }
    function draw() {
      if (!st.w || !info) return;
      drawGraph(st.ctx, g, E, info, st.w, st.h, mini ? 2.8 : 3.4);
    }
    recompute();
    if (mini) {
      for (var s = 0; s < 500; s++) layoutStep(g, E, st.w, st.h, s < 250 ? 8 : 1.5, 0.7);
      draw();
      return;
    }
    var slider = ctrl(host, 'input[data-role="c"]');
    var oc = out(host, "c"), og = out(host, "giant"), oi = out(host, "isolated"), ok = out(host, "connected");
    function readouts() {
      if (oc) oc.textContent = c.toFixed(2);
      if (og) og.textContent = info.giantSize + " / " + n;
      if (oi) oi.textContent = info.isolated;
      if (ok) ok.textContent = info.comps === 1 ? "yes" : "no (" + info.comps + " pieces)";
    }
    readouts();
    for (s = 0; s < 200; s++) layoutStep(g, E, st.w, st.h, 8, 0.7);
    draw();
    var energy = 0, running = false, visible = true;
    function frame() {
      if (!visible || energy <= 0) { running = false; return; }
      energy--;
      layoutStep(g, E, st.w, st.h, 2.5, 0.7);
      draw();
      requestAnimationFrame(frame);
    }
    function kick() {
      energy = REDUCE ? 0 : 240;
      if (REDUCE) { for (var q = 0; q < 200; q++) layoutStep(g, E, st.w, st.h, 3, 0.7); draw(); return; }
      if (!running && visible) { running = true; requestAnimationFrame(frame); }
    }
    if (slider) slider.addEventListener("input", function () {
      c = parseFloat(slider.value); recompute(); readouts(); draw(); kick();
    });
    var btn = ctrl(host, 'button[data-role="resample"]');
    if (btn) btn.addEventListener("click", function () {
      var ng = new Gnp(n, (Math.random() * 1e9) | 0);
      ng.x = g.x; ng.y = g.y; g = ng; recompute(); readouts(); kick();
    });
    whenVisible(host, function (v) { visible = v; if (v && energy > 0 && !running) { running = true; requestAnimationFrame(frame); } });
  };

  /* ============================================================
     Paley graph P(13)
     ============================================================ */
  illus.paley = function (host) {
    var q = 13, QR = {}, W = 360, H = 340, cx = 180, cy = 168, R = 128;
    for (var a = 1; a < q; a++) QR[(a * a) % q] = true;
    var s = svgIn(host, W, H, "Paley graph on 13 vertices");
    var gE = S("g", null, s), gN = S("g", null, s);
    var pos = [], edges = [], nodes = [];
    for (var i = 0; i < q; i++) {
      var th = -Math.PI / 2 + 2 * Math.PI * i / q;
      pos.push([cx + R * Math.cos(th), cy + R * Math.sin(th)]);
    }
    for (i = 0; i < q; i++) for (var j = i + 1; j < q; j++) {
      if (QR[(j - i) % q]) edges.push({ i: i, j: j, el: line(gE, pos[i][0], pos[i][1], pos[j][0], pos[j][1], "i-edge") });
    }
    for (i = 0; i < q; i++) {
      var gg = S("g", { tabindex: 0, style: "cursor:pointer" }, gN);
      var circ = S("circle", { cx: pos[i][0], cy: pos[i][1], r: 12, "class": "i-node" }, gg);
      var tx = T(gg, pos[i][0], pos[i][1] + 4, String(i), "i-label ink mono", "middle");
      nodes.push({ c: circ, t: tx, g: gg });
      (function (v) {
        function on() { hi(v); }
        gg.addEventListener("mouseenter", on); gg.addEventListener("focus", on); gg.addEventListener("click", on);
      })(i);
    }
    var info = out(host, "paley");
    function hi(v) {
      edges.forEach(function (e) {
        var touch = e.i === v || e.j === v;
        e.el.setAttribute("class", touch ? "i-edge hi" : "i-edge dim");
      });
      nodes.forEach(function (nd, k) {
        var nb = k !== v && QR[((k - v) % q + q) % q];
        nd.c.setAttribute("class", k === v ? "i-node w" : nb ? "i-node hi" : "i-node");
        nd.t.setAttribute("class", "i-label mono " + (k === v || nb ? "on" : "ink"));
      });
      if (info) {
        var nbs = [];
        for (var k = 0; k < q; k++) if (k !== v && QR[((k - v) % q + q) % q]) nbs.push(k);
        info.textContent = "Vertex " + v + " is joined to " + nbs.join(", ") + " (it differs from each by a nonzero square mod 13).";
      }
    }
    hi(0);
  };

  /* ============================================================
     Rado graph: i < j adjacent iff bit i of j is 1
     ============================================================ */
  illus.rado = function (host) {
    var n = 16, W = 360, H = 340, cx = 180, cy = 166, R = 128;
    var A = [0, 1], B = [2], z = 11; // z = 2^0 + 2^1 + 2^(2+1)
    var s = svgIn(host, W, H, "Rado graph on vertices 0 to 15");
    var gE = S("g", null, s), gN = S("g", null, s), pos = [];
    for (var i = 0; i < n; i++) {
      var th = -Math.PI / 2 + 2 * Math.PI * i / n;
      pos.push([cx + R * Math.cos(th), cy + R * Math.sin(th)]);
    }
    function adj(a, b) { var lo = Math.min(a, b), hi = Math.max(a, b); return ((hi >> lo) & 1) === 1; }
    for (i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      if (!adj(i, j)) continue;
      var isW = (i === z || j === z) && (A.indexOf(i) >= 0 || A.indexOf(j) >= 0);
      line(gE, pos[i][0], pos[i][1], pos[j][0], pos[j][1], isW ? "i-edge g" : "i-edge dim");
    }
    line(gE, pos[z][0], pos[z][1], pos[2][0], pos[2][1], "i-edge w", { "stroke-dasharray": "4 5" });
    for (i = 0; i < n; i++) {
      var cls = i === z ? "i-node hi" : A.indexOf(i) >= 0 ? "i-node g" : B.indexOf(i) >= 0 ? "i-node w" : "i-node";
      S("circle", { cx: pos[i][0], cy: pos[i][1], r: 12, "class": cls }, gN);
      T(gN, pos[i][0], pos[i][1] + 4, String(i), "i-label mono " + (cls === "i-node" ? "ink" : "on"), "middle");
    }
  };

  /* ============================================================
     Kolmogorov: a compressible vs a random adjacency matrix
     ============================================================ */
  illus.kolmo = function (host) {
    var n = 16, cell = 9, W = 400, H = 220;
    var s = svgIn(host, W, H, "Two adjacency matrices: a structured graph and a random-looking one");
    var r = rng(42), rand = [];
    for (var i = 0; i < n; i++) { rand.push([]); for (var j = 0; j < n; j++) rand[i].push(0); }
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { var b = r() < 0.5 ? 1 : 0; rand[i][j] = b; rand[j][i] = b; }
    function mat(ox, f, title, sub) {
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
        S("rect", { x: ox + j * cell, y: 26 + i * cell, width: cell - 1, height: cell - 1, rx: 1.5,
          "class": i === j ? "i-fill-soft-w" : f(i, j) ? "i-fill-a" : "i-fill-soft-a" }, s);
      }
      T(s, ox + n * cell / 2, 16, title, "i-label ink", "middle", { "font-weight": 600 });
      T(s, ox + n * cell / 2, 26 + n * cell + 20, sub[0], "i-label", "middle");
      T(s, ox + n * cell / 2, 26 + n * cell + 36, sub[1], "i-label", "middle");
    }
    mat(40, function (i, j) { return (i < 8) !== (j < 8); }, "Structured", ["“complete bipartite, 8 + 8”:", "a few bytes describe it"]);
    mat(216, function (i, j) { return rand[i][j]; }, "Random-looking", ["no pattern to exploit:", "≈ all 120 bits are needed"]);
  };

  /* ============================================================
     Rumour spreading on the complete graph (animated)
     ============================================================ */
  illus.rumour = function (host) {
    var mini = host.hasAttribute("data-mini");
    var n = mini ? 42 : 72, proto = host.getAttribute("data-protocol") || "push";
    var DUR = mini ? 950 : 1250, HOLD = 1800;
    var r = rng(9), pos = [], inf, fresh, calls = [], round = 0, phaseStart = null, holdUntil = 0, visible = true, running = false;
    for (var i = 0; i < n; i++) {
      var rr = Math.sqrt((i + 0.5) / n), th = i * 2.399963;
      pos.push([rr * Math.cos(th), rr * Math.sin(th)]);
    }
    var oR = out(host, "round");
    var st = mountCanvas(host, draw);
    function reset() {
      inf = new Uint8Array(n); fresh = new Uint8Array(n);
      inf[(r() * n) | 0] = 1; round = 0; plan();
    }
    function pick(i) { var j = (r() * (n - 1)) | 0; return j >= i ? j + 1 : j; }
    function plan() {
      calls = [];
      for (var i = 0; i < n; i++) {
        var j;
        if (proto === "push") { if (inf[i]) { j = pick(i); calls.push([i, j, !inf[j]]); } }
        else if (proto === "pull") { if (!inf[i]) { j = pick(i); calls.push([i, j, !!inf[j]]); } }
        else { j = pick(i); calls.push([i, j, inf[i] !== inf[j]]); }
      }
    }
    function apply() {
      fresh = new Uint8Array(n);
      calls.forEach(function (c) {
        if (!c[2]) return;
        var tgt = inf[c[0]] ? c[1] : c[0];
        if (!inf[tgt]) fresh[tgt] = 1;
      });
      for (var i = 0; i < n; i++) if (fresh[i]) inf[i] = 1;
      round++;
    }
    function count() { var k = 0; for (var i = 0; i < n; i++) k += inf[i]; return k; }
    function xy(p) {
      var R = Math.min(st.w, st.h) * (mini ? 0.42 : 0.43);
      return [st.w / 2 + p[0] * R, (mini ? st.h / 2 : st.h / 2 - 6) + p[1] * R];
    }
    var prog = 0;
    function draw() {
      if (!st.w || !inf) return;
      var ctx = st.ctx;
      ctx.clearRect(0, 0, st.w, st.h);
      ctx.lineCap = "round";
      calls.forEach(function (c) {
        var a = xy(pos[c[0]]), b = xy(pos[c[1]]);
        var t = Math.min(1, prog * 1.6);
        ctx.strokeStyle = c[2] ? P.accent : P.edge;
        ctx.lineWidth = c[2] ? 1.8 : 1;
        ctx.globalAlpha = c[2] ? 0.85 : 0.6;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]);
        ctx.lineTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); ctx.stroke();
      });
      ctx.globalAlpha = 1;
      var nr = mini ? 4 : 5.5;
      for (var i = 0; i < n; i++) {
        var p = xy(pos[i]);
        ctx.beginPath(); ctx.arc(p[0], p[1], nr, 0, 6.2832);
        if (inf[i]) { ctx.fillStyle = fresh[i] ? P.green : P.accent; ctx.fill(); }
        else { ctx.fillStyle = P.surface; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = P.muted; ctx.stroke(); }
      }
      if (oR) oR.textContent = "round " + round + " · informed " + count() + " / " + n;
    }
    reset();
    function frame(ts) {
      if (!visible) { running = false; phaseStart = null; return; }
      if (ts < holdUntil) { requestAnimationFrame(frame); return; }
      if (phaseStart === null) phaseStart = ts;
      prog = (ts - phaseStart) / DUR;
      if (prog >= 1) {
        apply(); prog = 0; phaseStart = ts;
        if (count() === n) { calls = []; draw(); holdUntil = ts + HOLD; phaseStart = null; reset(); fresh = new Uint8Array(n); requestAnimationFrame(frame); return; }
        plan();
      }
      draw();
      requestAnimationFrame(frame);
    }
    if (REDUCE) { for (var q = 0; q < 3; q++) { apply(); plan(); } prog = 1; draw(); }
    else whenVisible(host, function (v) { visible = v; if (v && !running) { running = true; requestAnimationFrame(frame); } });
    var fig = host.closest("figure");
    if (fig) fig.querySelectorAll("button[data-proto]").forEach(function (b) {
      b.addEventListener("click", function () {
        proto = b.getAttribute("data-proto");
        fig.querySelectorAll("button[data-proto]").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        reset(); phaseStart = null; holdUntil = 0; prog = 0; draw();
      });
    });
  };

  /* Informed fraction per round, simulated live in the browser. */
  illus.rumourchart = function (host) {
    var n = 10000, runs = 20, maxR = 30, r = rng(2026);
    function sim(proto) {
      var acc = new Float64Array(maxR + 1), cnt = new Float64Array(maxR + 1);
      for (var run = 0; run < runs; run++) {
        var inf = new Uint8Array(n), k = 1; inf[0] = 1;
        for (var t = 0; t <= maxR; t++) {
          acc[t] += k / n; cnt[t]++;
          if (k === n) continue;
          var nw = [];
          for (var i = 0; i < n; i++) {
            var push = proto !== "pull", pull = proto !== "push";
            if ((push && inf[i]) || (pull && !inf[i])) {
              var j = (r() * (n - 1)) | 0; if (j >= i) j++;
              if (inf[i] && !inf[j]) nw.push(j);
              else if (!inf[i] && inf[j]) nw.push(i);
            }
          }
          for (i = 0; i < nw.length; i++) if (!inf[nw[i]]) { inf[nw[i]] = 1; k++; }
        }
      }
      var res = []; for (var q = 0; q <= maxR; q++) res.push(acc[q] / cnt[q]);
      return res;
    }
    var W = 560, H = 300, L = 46, Rr = 20, Tp = 34, B = 40;
    var s = svgIn(host, W, H, "Fraction of informed nodes per round for push, pull and push-pull");
    var X = function (t) { return L + (W - L - Rr) * t / maxR; }, Y = function (f) { return Tp + (H - Tp - B) * (1 - f); };
    for (var g = 0; g <= 4; g++) {
      line(s, L, Y(g / 4), W - Rr, Y(g / 4), "i-grid");
      T(s, L - 8, Y(g / 4) + 4, (g * 25) + "%", "i-label", "end");
    }
    for (var t = 0; t <= maxR; t += 5) T(s, X(t), H - B + 18, String(t), "i-label", "middle");
    T(s, (L + W - Rr) / 2, H - 6, "round", "i-label", "middle");
    var series = [["push", "i-stroke-a", "Push"], ["pull", "i-stroke-w", "Pull"], ["pp", "i-stroke-g", "Push & Pull"]];
    var lx = L + 10;
    series.forEach(function (sr) {
      var d = sim(sr[0]);
      poly(s, d.map(function (f, t) { return [X(t), Y(f)]; }), "i-line " + sr[1]);
      line(s, lx, 16, lx + 18, 16, "i-line " + sr[1]);
      T(s, lx + 24, 20, sr[2], "i-label ink");
      lx += 110;
    });
    var lg = Math.log(n);
    T(s, W - Rr - 6, Y(0.1), "n = 10,000 · log₂ n ≈ " + (lg / Math.LN2).toFixed(1) + " · ln n ≈ " + lg.toFixed(1), "i-label", "end");
  };

  /* ============================================================
     Neighbourhood-stable seating (interactive)
     ============================================================ */
  var SEAT_PREFS = { a: ["c"], b: ["a", "d"], c: [], d: ["b", "c"] };
  function seatUtil(order, k) {
    var me = order[k], u = 0;
    [k - 1, k + 1].forEach(function (q) { if (q >= 0 && q < order.length && SEAT_PREFS[me].indexOf(order[q]) >= 0) u++; });
    return u;
  }
  function blocking(order, k) {
    var sw = order.slice(); var t = sw[k]; sw[k] = sw[k + 1]; sw[k + 1] = t;
    return seatUtil(sw, k + 1) > seatUtil(order, k) && seatUtil(sw, k) > seatUtil(order, k + 1);
  }
  illus.seating = function (host) {
    var start = ["a", "d", "b", "c"], order = start.slice();
    function render() {
      host.innerHTML = "";
      var row = document.createElement("div"); row.className = "seats";
      order.forEach(function (gst, k) {
        if (k > 0) { var ln = document.createElement("div"); ln.className = "seat-link"; row.appendChild(ln); }
        var seat = document.createElement("div"); seat.className = "seat";
        var u = seatUtil(order, k);
        seat.innerHTML = '<span class="sid">seat v' + (k + 1) + '</span><div class="guest">' + gst +
          '</div><span class="u' + (u > 0 ? " pos" : "") + '">u = ' + u + "</span>";
        row.appendChild(seat);
      });
      host.appendChild(row);
      var bar = document.createElement("div"); bar.className = "swapbar";
      var blocks = [];
      for (var k = 0; k + 1 < order.length; k++) {
        var b = document.createElement("button");
        var isB = blocking(order, k);
        if (isB) { b.className = "block"; blocks.push(order[k] + " and " + order[k + 1]); }
        b.textContent = "swap " + order[k] + " ↔ " + order[k + 1];
        (function (kk) { b.addEventListener("click", function () { var t = order[kk]; order[kk] = order[kk + 1]; order[kk + 1] = t; render(); }); })(k);
        bar.appendChild(b);
      }
      var rs = document.createElement("button"); rs.textContent = "reset";
      rs.addEventListener("click", function () { order = start.slice(); render(); });
      bar.appendChild(rs);
      host.appendChild(bar);
      var stt = document.createElement("div"); stt.className = "ns-status";
      stt.innerHTML = blocks.length
        ? '<span class="bad">Not neighbourhood stable.</span> ' + blocks.join("; ") + " would both be happier after swapping seats."
        : '<span class="ok">Neighbourhood stable.</span> No two neighbours both gain from swapping.';
      host.appendChild(stt);
      var pr = document.createElement("div"); pr.className = "prefs";
      pr.innerHTML = "<span>a likes c</span><span>b likes a, d</span><span>c likes nobody</span><span>d likes b, c</span>";
      host.appendChild(pr);
    }
    render();
  };
  illus.seatmini = function (host) {
    var s = svgIn(host, 320, 180);
    var xs = [60, 127, 194, 261], y = 108, names = ["a", "d", "b", "c"], us = [0, 1, 1, 0];
    for (var k = 0; k < 3; k++) line(s, xs[k] + 18, y, xs[k + 1] - 18, y, "i-edge", { "stroke-width": 3 });
    S("path", { d: "M127 80 C 140 40, 181 40, 194 80", "class": "i-edge w", "marker-end": "", fill: "none", "stroke-width": 2.4 }, s);
    S("path", { d: "M188 72 L194 82 L199 71", "class": "i-edge w", "stroke-width": 2.4 }, s);
    S("path", { d: "M121 71 L127 82 L133 72", "class": "i-edge w", "stroke-width": 2.4 }, s);
    T(s, 160.5, 38, "swap?", "i-label", "middle", { style: "fill:var(--warm);font-weight:600" });
    for (k = 0; k < 4; k++) {
      S("circle", { cx: xs[k], cy: y, r: 18, "class": k === 1 || k === 2 ? "i-node hi" : "i-node" }, s);
      T(s, xs[k], y + 5, names[k], "i-label " + (k === 1 || k === 2 ? "on" : "ink"), "middle", { style: "font:600 15px var(--serif)" });
      T(s, xs[k], y + 38, "u=" + us[k], "i-label mono", "middle");
    }
  };

  /* ============================================================
     PPO: clipped surrogate objective
     ============================================================ */
  illus.ppoclip = function (host) {
    var W = 560, H = 230, eps = 0.2;
    var s = svgIn(host, W, H, "PPO clipped objective as a function of the probability ratio");
    function panel(ox, A) {
      var pw = 230, top = 34, ph = 150;
      var X = function (r) { return ox + pw * r / 2; };
      var lo = A > 0 ? -0.15 : -2.1, hi = A > 0 ? 2.1 : 0.15;
      var Y = function (v) { return top + ph * (hi - v) / (hi - lo); };
      S("rect", { x: X(1 - eps), y: top, width: X(1 + eps) - X(1 - eps), height: ph, "class": "i-fill-soft-a" }, s);
      line(s, ox, Y(0), ox + pw, Y(0), "i-axis");
      line(s, ox, top, ox, top + ph, "i-axis");
      var un = [], cl = [];
      for (var i = 0; i <= 100; i++) {
        var r = 2 * i / 100, c = Math.min(Math.max(r, 1 - eps), 1 + eps);
        un.push([X(r), Y(r * A)]); cl.push([X(r), Y(Math.min(r * A, c * A))]);
      }
      poly(s, un, "i-line i-stroke-m", { "stroke-dasharray": "4 5", "stroke-width": 1.6 });
      poly(s, cl, "i-line i-stroke-a", { "stroke-width": 3 });
      T(s, ox + pw / 2, 18, A > 0 ? "advantage A > 0" : "advantage A < 0", "i-label ink", "middle", { "font-weight": 600 });
      T(s, X(1 - eps), top + ph + 16, "1−ε", "i-label", "middle");
      T(s, X(1 + eps), top + ph + 16, "1+ε", "i-label", "middle");
      T(s, ox + pw, top + ph + 16, "r", "i-label", "end");
    }
    panel(40, 1); panel(310, -1);
    T(s, W / 2, H - 6, "solid: clipped objective L^CLIP  ·  dashed: unclipped r·A  ·  shaded: trust band, ε = 0.2", "i-label", "middle");
  };

  /* Final evaluation returns (real results from the CS778 report). */
  var PPO_DATA = [
    { env: "HalfCheetah", v: [[1229, 109], [5066, 123], [4632, 1883]] },
    { env: "Walker2d", v: [[396, 2], [2693, 1040], [4937, 487]] }
  ];
  illus.ppobars = function (host) {
    var mini = host.hasAttribute("data-mini");
    var W = mini ? 320 : 560, H = mini ? 180 : 300, L = mini ? 20 : 54, Rr = 16, Tp = mini ? 34 : 40, B = mini ? 26 : 40, max = 7000;
    var s = svgIn(host, W, H, mini ? null : "Evaluation returns of VPG, TRPO and PPO on HalfCheetah and Walker2d");
    var Y = function (v) { return Tp + (H - Tp - B) * (1 - v / max); };
    if (!mini) for (var g = 0; g <= 6000; g += 2000) {
      line(s, L, Y(g), W - Rr, Y(g), "i-grid");
      T(s, L - 8, Y(g) + 4, g ? (g / 1000) + "k" : "0", "i-label", "end");
    }
    line(s, L, Y(0), W - Rr, Y(0), "i-axis");
    var cls = ["i-fill-m", "i-fill-w", "i-fill-a"], names = ["VPG", "TRPO", "PPO"];
    var gw = (W - L - Rr) / 2, bw = mini ? 30 : 46, gap = mini ? 8 : 14;
    PPO_DATA.forEach(function (d, gi) {
      var x0 = L + gi * gw + (gw - 3 * bw - 2 * gap) / 2;
      d.v.forEach(function (mv, k) {
        var x = x0 + k * (bw + gap);
        S("rect", { x: x, y: Y(mv[0]), width: bw, height: Y(0) - Y(mv[0]), rx: 4, "class": cls[k] }, s);
        var cxm = x + bw / 2, lo = Math.max(0, mv[0] - mv[1]), hi = mv[0] + mv[1];
        line(s, cxm, Y(lo), cxm, Y(hi), "i-axis", { style: "stroke:var(--ink);stroke-width:1.3" });
        line(s, cxm - 5, Y(hi), cxm + 5, Y(hi), "i-axis", { style: "stroke:var(--ink);stroke-width:1.3" });
        if (!mini) T(s, cxm, Y(hi) - 7, String(mv[0]), "i-label ink mono", "middle");
      });
      T(s, L + gi * gw + gw / 2, H - (mini ? 8 : 14), d.env, "i-label ink", "middle", mini ? null : { "font-weight": 600 });
    });
    var lx = L + (mini ? 4 : 10);
    names.forEach(function (nm, k) {
      S("rect", { x: lx, y: mini ? 10 : 12, width: 12, height: 12, rx: 3, "class": cls[k] }, s);
      T(s, lx + 17, mini ? 20 : 22, nm, "i-label ink");
      lx += mini ? 56 : 70;
    });
  };

  /* ============================================================
     Drift-diffusion model
     ============================================================ */
  illus.ddm = function (host) {
    var mini = host.hasAttribute("data-mini");
    var W = mini ? 320 : 560, H = mini ? 180 : 350;
    var s = svgIn(host, W, H, mini ? null : "Drift-diffusion model: noisy evidence accumulates until it hits a boundary");
    var L = mini ? 16 : 70, Rr = mini ? 16 : 24, top = mini ? 46 : 92, bot = mini ? 134 : 232;
    var a = 2, z = 1, v = 0.55, dt = 0.01, Tmax = 3, r = rng(7);
    var X = function (t) { return L + (W - L - Rr) * t / Tmax; }, Y = function (e) { return bot - (bot - top) * e / a; };
    function walk() {
      var e = z, t = 0, pts = [[X(0), Y(z)]];
      while (t < Tmax) {
        e += v * dt + Math.sqrt(dt) * gauss(r); t += dt;
        if (e >= a) { pts.push([X(t), Y(a)]); return { pts: pts, up: true, t: t }; }
        if (e <= 0) { pts.push([X(t), Y(0)]); return { pts: pts, up: false, t: t }; }
        pts.push([X(t), Y(e)]);
      }
      return { pts: pts, up: null, t: t };
    }
    if (!mini) {
      var bins = 25, hu = new Float64Array(bins), hl = new Float64Array(bins), mx = 0;
      for (var q = 0; q < 3000; q++) {
        var w = walk(); if (w.up === null) continue;
        var bi = Math.min(bins - 1, Math.floor(w.t / Tmax * bins));
        if (w.up) hu[bi]++; else hl[bi]++;
      }
      for (q = 0; q < bins; q++) mx = Math.max(mx, hu[q], hl[q]);
      var bwid = (W - L - Rr) / bins;
      for (q = 0; q < bins; q++) {
        var hU = 56 * hu[q] / mx, hL = 56 * hl[q] / mx;
        S("rect", { x: L + q * bwid + 1, y: top - 6 - hU, width: bwid - 2, height: hU, rx: 2, "class": "i-fill-a", opacity: 0.35 }, s);
        S("rect", { x: L + q * bwid + 1, y: bot + 6, width: bwid - 2, height: hL, rx: 2, "class": "i-fill-w", opacity: 0.35 }, s);
      }
    }
    line(s, L, top, W - Rr, top, "i-axis", { style: "stroke:var(--accent);stroke-width:2" });
    line(s, L, bot, W - Rr, bot, "i-axis", { style: "stroke:var(--warm);stroke-width:2" });
    line(s, L, Y(z), W - Rr, Y(z), "i-grid", { "stroke-dasharray": "3 5" });
    var paths = mini ? 9 : 14, drawn = 0;
    while (drawn < paths) {
      var wk = walk(); if (wk.up === null) continue;
      poly(s, wk.pts, "i-line " + (wk.up ? "i-stroke-a" : "i-stroke-w"), { "stroke-width": mini ? 1.3 : 1.5, opacity: 0.75 });
      S("circle", { cx: wk.pts[wk.pts.length - 1][0], cy: wk.pts[wk.pts.length - 1][1], r: mini ? 2.5 : 3, "class": wk.up ? "i-fill-a" : "i-fill-w" }, s);
      drawn++;
    }
    line(s, X(0), Y(z), X(0.9), Y(z + v * 0.9), "i-line", { style: "stroke:var(--ink);stroke-width:2", "stroke-dasharray": "1 0" });
    if (!mini) {
      T(s, X(0.9) + 6, Y(z + v * 0.9) + 4, "drift rate v", "i-label ink", null, { "font-weight": 600, style: "paint-order:stroke;stroke:var(--surface);stroke-width:5px" });
      T(s, L - 10, top + 4, "a", "i-label ink mono", "end");
      T(s, L - 10, bot + 4, "0", "i-label ink mono", "end");
      T(s, L - 10, Y(z) + 4, "z", "i-label ink mono", "end");
      T(s, W - Rr, top - 70, "upper boundary: picks the currently best option", "i-label", "end");
      T(s, W - Rr, bot + 80, "lower boundary: picks another option", "i-label", "end");
      T(s, L, H - 6, "time →  (histograms: when each boundary is reached, 3,000 simulated trials)", "i-label");
    }
  };

  /* ============================================================
     Lead–lag (synthetic) and speed-up bars
     ============================================================ */
  illus.leadlag = function (host) {
    var mini = host.hasAttribute("data-mini");
    var W = mini ? 320 : 560, H = mini ? 180 : 360, N = 160, lag = 6, r = rng(31);
    var s = svgIn(host, W, H, mini ? null : "Synthetic example of a leader and a lagging follower, and their cross-correlation");
    var ra = [], rb = [];
    for (var t = 0; t < N + 30; t++) ra.push(gauss(r));
    for (t = 0; t < N + 30; t++) rb.push(t >= lag ? 0.85 * ra[t - lag] + 0.5 * gauss(r) : gauss(r));
    ra = ra.slice(30); rb = rb.slice(30);
    var pa = [0], pb = [0];
    for (t = 1; t < N; t++) { pa.push(pa[t - 1] + ra[t]); pb.push(pb[t - 1] + rb[t]); }
    var mn = Math.min.apply(null, pa.concat(pb)), mx = Math.max.apply(null, pa.concat(pb));
    var L = mini ? 14 : 40, Rr = mini ? 14 : 20, top = mini ? 30 : 34, ph = mini ? 130 : 150;
    var X = function (i) { return L + (W - L - Rr) * i / (N - 1); }, Y = function (v) { return top + ph * (mx - v) / (mx - mn); };
    poly(s, pa.map(function (v, i) { return [X(i), Y(v)]; }), "i-line i-stroke-a", { "stroke-width": 1.8 });
    poly(s, pb.map(function (v, i) { return [X(i), Y(v) + 0]; }), "i-line i-stroke-w", { "stroke-width": 1.8 });
    T(s, L, mini ? 18 : 20, "leader", "i-label", null, { style: "fill:var(--accent);font-weight:600" });
    T(s, L + (mini ? 50 : 56), mini ? 18 : 20, "follower (moves " + lag + " ticks later)", "i-label", null, { style: "fill:var(--warm);font-weight:600" });
    if (mini) return;
    T(s, W - Rr, 20, "synthetic data", "i-label", "end", { "font-style": "italic" });
    var K = 15, cc = [], best = 0;
    function corr(k) {
      var xs = [], ys = [];
      for (var i = 0; i < N; i++) { var j = i + k; if (j >= 0 && j < N) { xs.push(ra[i]); ys.push(rb[j]); } }
      var mxs = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length, mys = ys.reduce(function (a, b) { return a + b; }, 0) / ys.length;
      var sxy = 0, sxx = 0, syy = 0;
      for (i = 0; i < xs.length; i++) { sxy += (xs[i] - mxs) * (ys[i] - mys); sxx += (xs[i] - mxs) * (xs[i] - mxs); syy += (ys[i] - mys) * (ys[i] - mys); }
      return sxy / Math.sqrt(sxx * syy);
    }
    for (var k = -K; k <= K; k++) { var c = corr(k); cc.push(c); if (Math.abs(c) > Math.abs(cc[best])) best = cc.length - 1; }
    var t2 = 232, h2 = 90, base = t2 + h2;
    var bw = (W - L - Rr) / (2 * K + 1);
    line(s, L, base, W - Rr, base, "i-axis");
    cc.forEach(function (c, i) {
      var hgt = Math.max(0, c) * h2, neg = Math.min(0, c) * h2;
      S("rect", { x: L + i * bw + 2, y: base - hgt, width: bw - 4, height: Math.max(1, hgt - neg), rx: 2, "class": i === best ? "i-fill-w" : "i-fill-m", opacity: i === best ? 1 : 0.5 }, s);
    });
    for (k = -K; k <= K; k += 5) T(s, L + (k + K) * bw + bw / 2, base + 16, String(k), "i-label mono", "middle");
    T(s, L + best * bw + bw / 2, base - cc[best] * h2 - 8, "peak at lag +" + (best - K), "i-label ink", "middle", { "font-weight": 600 });
    T(s, L, t2 - 12, "cross-correlation of returns by lag", "i-label ink", null, { "font-weight": 600 });
  };
  illus.speedup = function (host) {
    var W = 560, H = 140, L = 120, Rr = 30;
    var s = svgIn(host, W, H, "Backtest and parameter search time: over 4.5 hours before, 15 minutes after");
    var X = function (m) { return L + (W - L - Rr) * m / 270; };
    S("rect", { x: L, y: 26, width: X(270) - L, height: 30, rx: 6, "class": "i-fill-m", opacity: 0.55 }, s);
    S("rect", { x: L, y: 76, width: X(15) - L, height: 30, rx: 6, "class": "i-fill-g" }, s);
    T(s, L - 12, 46, "before", "i-label ink", "end");
    T(s, L - 12, 96, "after", "i-label ink", "end");
    T(s, X(270) - 10, 46, "4.5+ hours", "i-label ink", "end", { "font-weight": 600 });
    T(s, X(15) + 10, 96, "15 minutes  (18× faster)", "i-label ink", null, { "font-weight": 600 });
    T(s, L, 128, "backtest + parameter search over 15.6M order-book rows per day", "i-label");
  };

  /* ============================================================
     FINN, Sahara, GemOS, MINI-MIPS thumbnails and figures
     ============================================================ */
  illus.finnmini = function (host) {
    var s = svgIn(host, 320, 180);
    S("rect", { x: 112, y: 10, width: 96, height: 186, rx: 14, "class": "i-fill-s", style: "stroke:var(--muted);stroke-width:1.5" }, s);
    S("rect", { x: 146, y: 17, width: 28, height: 4, rx: 2, "class": "i-fill-m" }, s);
    var cards = [["i-fill-soft-w", "i-fill-w", 46], ["i-fill-soft-a", "i-fill-a", 30], ["i-fill-soft-g", "i-fill-g", 38]];
    cards.forEach(function (c, k) {
      var y = 30 + k * 48;
      S("rect", { x: 120, y: y, width: 80, height: 40, rx: 6, "class": c[0] }, s);
      S("rect", { x: 126, y: y + 7, width: 18, height: 6, rx: 3, "class": c[1] }, s);
      S("rect", { x: 126, y: y + 18, width: c[2], height: 4, rx: 2, "class": "i-fill-m", opacity: 0.6 }, s);
      S("rect", { x: 126, y: y + 27, width: 60, height: 4, rx: 2, "class": "i-fill-m", opacity: 0.35 }, s);
    });
    T(s, 96, 56, "Brief", "i-label ink", "end", { "font-weight": 600 });
    T(s, 96, 104, "Ask", "i-label ink", "end", { "font-weight": 600 });
    T(s, 96, 152, "Network", "i-label ink", "end", { "font-weight": 600 });
    T(s, 224, 56, "what changed", "i-label");
    T(s, 224, 104, "why it matters", "i-label");
    T(s, 224, 152, "who to call", "i-label");
  };
  illus.finndonut = function (host) {
    var s = svgIn(host, 300, 220, "93% of 190 filings classified by rules, 7% left to a model");
    var cx = 110, cy = 110, R = 70, w = 24, frac = 0.93;
    function arc(f0, f1, cls) {
      var a0 = -Math.PI / 2 + 2 * Math.PI * f0, a1 = -Math.PI / 2 + 2 * Math.PI * f1;
      var large = f1 - f0 > 0.5 ? 1 : 0;
      S("path", { d: "M" + (cx + R * Math.cos(a0)) + " " + (cy + R * Math.sin(a0)) + " A" + R + " " + R + " 0 " + large + " 1 " + (cx + R * Math.cos(a1)) + " " + (cy + R * Math.sin(a1)),
        fill: "none", "class": cls, "stroke-width": w }, s);
    }
    arc(0, frac, "i-stroke-g"); arc(frac + 0.004, 0.996, "i-stroke-w");
    T(s, cx, cy + 2, "93%", "i-label ink", "middle", { style: "font:600 26px var(--serif)" });
    T(s, cx, cy + 22, "by rules", "i-label", "middle");
    S("rect", { x: 200, y: 84, width: 12, height: 12, rx: 3, "class": "i-fill-g" }, s);
    T(s, 218, 94, "rules (code)", "i-label ink");
    S("rect", { x: 200, y: 112, width: 12, height: 12, rx: 3, "class": "i-fill-w" }, s);
    T(s, 218, 122, "fast LLM", "i-label ink");
  };
  illus.saharamini = function (host) {
    var s = svgIn(host, 320, 180);
    var boxes = [[20, "Next.js", "frontend", "i-fill-soft-a"], [120, "FastAPI", "100+ endpoints", "i-fill-soft-g"], [220, "PostgreSQL", "31 models", "i-fill-soft-w"]];
    boxes.forEach(function (b, k) {
      S("rect", { x: b[0], y: 62, width: 80, height: 56, rx: 10, "class": b[3], style: "stroke:var(--line)" }, s);
      T(s, b[0] + 40, 87, b[1], "i-label ink", "middle", { "font-weight": 600 });
      T(s, b[0] + 40, 104, b[2], "i-label", "middle");
      if (k < 2) {
        line(s, b[0] + 82, 90, b[0] + 118, 90, "i-edge", { "stroke-width": 1.6 });
        S("path", { d: "M" + (b[0] + 112) + " 85 L" + (b[0] + 118) + " 90 L" + (b[0] + 112) + " 95", "class": "i-edge", "stroke-width": 1.6 }, s);
      }
    });
    S("path", { d: "M60 60 C 60 26, 160 26, 160 60", "class": "i-edge hi", "stroke-dasharray": "4 4" }, s);
    T(s, 110, 28, "WebSocket chat", "i-label", "middle", { style: "fill:var(--accent)" });
    T(s, 160, 150, "250+ users · 19 routers", "i-label", "middle");
  };
  illus.tamatch = function (host) {
    var s = svgIn(host, 560, 260, "Schematic: matching TAs to teams by skill overlap");
    var tas = [["TA 1", "React · SQL"], ["TA 2", "ML · Python"], ["TA 3", "Django · SQL"], ["TA 4", "Android"]];
    var teams = [["Team A", "React, SQL, Node"], ["Team B", "Python, ML"], ["Team C", "Android, Kotlin"]];
    var ov = [[2, 0, 0], [0, 2, 0], [1, 0, 0], [0, 0, 1]], pick = [[0, 0], [1, 1], [3, 2]];
    var ly = function (i) { return 40 + i * 58; }, ry = function (j) { return 62 + j * 70; };
    for (var i = 0; i < 4; i++) for (var j = 0; j < 3; j++) {
      if (!ov[i][j]) continue;
      var chosen = pick.some(function (p) { return p[0] === i && p[1] === j; });
      line(s, 190, ly(i), 370, ry(j), chosen ? "i-edge g" : "i-edge", { "stroke-width": 1.5 + 2 * ov[i][j], opacity: chosen ? 1 : 0.7 });
    }
    tas.forEach(function (t, i) {
      S("rect", { x: 40, y: ly(i) - 20, width: 150, height: 40, rx: 10, "class": "i-fill-soft-a", style: "stroke:var(--line)" }, s);
      T(s, 52, ly(i) - 3, t[0], "i-label ink", null, { "font-weight": 600 });
      T(s, 52, ly(i) + 12, t[1], "i-label");
    });
    teams.forEach(function (t, j) {
      S("rect", { x: 370, y: ry(j) - 22, width: 160, height: 44, rx: 10, "class": "i-fill-soft-w", style: "stroke:var(--line)" }, s);
      T(s, 382, ry(j) - 4, t[0], "i-label ink", null, { "font-weight": 600 });
      T(s, 382, ry(j) + 12, "needs " + t[1], "i-label");
    });
  };
  illus.gantt = function (host) {
    var mini = host.hasAttribute("data-mini");
    var W = mini ? 320 : 560, H = mini ? 180 : 200;
    var s = svgIn(host, W, H, mini ? null : "Round-robin schedule of three processes with a fixed time slice");
    var procs = [["P1", 5, "i-fill-a"], ["P2", 3, "i-fill-g"], ["P3", 4, "i-fill-w"]];
    var rem = procs.map(function (p) { return p[1]; }), seq = [], q = 2;
    while (rem.some(function (x) { return x > 0; })) {
      for (var i = 0; i < 3; i++) if (rem[i] > 0) { var d = Math.min(q, rem[i]); seq.push([i, d]); rem[i] -= d; }
    }
    var total = seq.reduce(function (a, b) { return a + b[1]; }, 0);
    var L = mini ? 40 : 60, Rr = 20, top = mini ? 36 : 40, rh = mini ? 30 : 34;
    var X = function (t) { return L + (W - L - Rr) * t / total; };
    procs.forEach(function (p, i) {
      T(s, L - 10, top + i * (rh + 8) + rh / 2 + 4, p[0], "i-label ink mono", "end");
      line(s, L, top + i * (rh + 8) + rh / 2, W - Rr, top + i * (rh + 8) + rh / 2, "i-grid");
    });
    var t = 0;
    seq.forEach(function (sg) {
      var y = top + sg[0] * (rh + 8);
      S("rect", { x: X(t) + 1, y: y, width: X(t + sg[1]) - X(t) - 2, height: rh, rx: 5, "class": procs[sg[0]][2] }, s);
      t += sg[1];
    });
    var axisY = top + 3 * (rh + 8) + 6;
    line(s, L, axisY, W - Rr, axisY, "i-axis");
    for (t = 0; t <= total; t += q) {
      line(s, X(t), axisY, X(t), axisY + 5, "i-axis");
      if (!mini) T(s, X(t), axisY + 18, String(t), "i-label mono", "middle");
    }
    if (!mini) T(s, W - Rr, axisY + 18, "ticks (slice = " + q + ")", "i-label", "end");
    T(s, L, mini ? 22 : 24, "round-robin scheduling", "i-label ink", null, { "font-weight": 600 });
  };
  illus.mipsmini = function (host) {
    var s = svgIn(host, 320, 180);
    var blocks = ["PC", "IM", "RF", "ALU", "DM"], x0 = 22, bw = 44, gp = 12;
    blocks.forEach(function (b, k) {
      var x = x0 + k * (bw + gp);
      S("rect", { x: x, y: 28, width: bw, height: 40, rx: 8, "class": k === 3 ? "i-fill-soft-a" : "i-fill-soft-g", style: "stroke:var(--line)" }, s);
      T(s, x + bw / 2, 52, b, "i-label ink mono", "middle", { "font-weight": 600 });
      if (k < 4) line(s, x + bw + 1, 48, x + bw + gp - 1, 48, "i-edge", { "stroke-width": 1.6 });
    });
    var bx = 22, by = 100, cw = 8.6, bits = "01000000110100000000000000000000"; // 6.5
    for (var i = 0; i < 32; i++) {
      var cls = i === 0 ? "i-fill-w" : i < 9 ? "i-fill-a" : "i-fill-g";
      S("rect", { x: bx + i * cw, y: by, width: cw - 1.5, height: 22, rx: 2, "class": cls, opacity: bits[i] === "1" ? 0.95 : 0.25 }, s);
    }
    T(s, bx + 3.5, by - 7, "sign", "i-label", "start");
    T(s, bx + 5 * cw, by + 38, "exponent (8)", "i-label", "middle");
    T(s, bx + 20.5 * cw, by + 38, "mantissa (23)", "i-label", "middle");
    T(s, 160, by + 62, "6.5 in IEEE-754 single precision", "i-label ink", "middle");
  };

  /* IEEE-754 bit viewer (MINI-MIPS page). */
  illus.ieee = function (host) {
    var input = ctrl(host, 'input[data-role="float"]');
    var o = out(host, "float");
    function render() {
      var v = parseFloat(input ? input.value : "6.5");
      if (isNaN(v) && input && input.value.trim().toLowerCase() !== "nan") v = 0;
      var f = new Float32Array(1), u = new Uint32Array(f.buffer);
      f[0] = v;
      var bits = (u[0] >>> 0).toString(2).padStart(32, "0");
      host.innerHTML = "";
      var row = document.createElement("div"); row.className = "bits";
      for (var i = 0; i < 32; i++) {
        if (i === 1 || i === 9) { var g = document.createElement("span"); g.className = "gap"; row.appendChild(g); }
        var sp = document.createElement("span");
        sp.className = i === 0 ? "s" : i < 9 ? "e" : "m";
        sp.textContent = bits[i];
        row.appendChild(sp);
      }
      host.appendChild(row);
      var sign = bits[0] === "1" ? -1 : 1, ex = parseInt(bits.slice(1, 9), 2), man = parseInt(bits.slice(9), 2);
      var leg = document.createElement("div"); leg.className = "bits-legend";
      var desc;
      if (ex === 255) desc = man ? "NaN (exponent all ones, mantissa nonzero)" : (sign < 0 ? "−∞" : "+∞");
      else if (ex === 0) desc = man ? "subnormal (the MINI-MIPS adder flushes these to zero)" : "zero";
      else desc = (sign < 0 ? "−" : "+") + "1." + bits.slice(9).replace(/0+$/, "") + "₂ × 2^" + (ex - 127);
      leg.innerHTML = "<span>sign <code>" + bits[0] + "</code></span><span>exponent <code>" + ex + "</code> (bias 127)</span><span>value <code>" + desc + "</code></span>";
      host.appendChild(leg);
      if (o) o.textContent = "stored as " + f[0];
    }
    if (input) input.addEventListener("input", render);
    render();
  };

  /* ============================================================
     Chromatic Neighbours: the optimal configuration R_k
     ============================================================ */
  function chromatic(k) {
    var n = 6 * k + 3, g = new Uint8Array(n * n);
    for (var i = 0; i < k; i++) {
      var o = 3 * i, m = n - 6 * i, local = [], c;
      for (c = 2; c <= m - 3; c += 2) local.push([0, c]);
      for (c = 1; c <= m - 2; c += 2) local.push([1, c]);
      local.forEach(function (p) {
        var r = p[0], cc = p[1];
        for (var rot = 0; rot < 4; rot++) {
          g[(o + r) * n + o + cc] = 1;
          var t = r; r = cc; cc = m - 1 - t;
        }
      });
    }
    var ce = (n - 1) / 2;
    g[(ce - 1) * n + ce] = g[(ce + 1) * n + ce] = g[ce * n + ce - 1] = g[ce * n + ce + 1] = 1;
    return { n: n, g: g };
  }
  function checkProper(cfg) {
    var n = cfg.n, g = cfg.g, count = 0;
    function at(i, j) { return i >= 0 && j >= 0 && i < n && j < n && g[i * n + j]; }
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      if (!g[i * n + j]) continue;
      count++;
      if (at(i + 1, j) || at(i - 1, j) || at(i, j + 1) || at(i, j - 1)) return { ok: false, count: count };
      var d = (at(i + 1, j + 1) ? 1 : 0) + (at(i + 1, j - 1) ? 1 : 0) + (at(i - 1, j + 1) ? 1 : 0) + (at(i - 1, j - 1) ? 1 : 0);
      if (d !== 2) return { ok: false, count: count };
    }
    return { ok: true, count: count };
  }
  illus.chromatic = function (host) {
    var mini = host.hasAttribute("data-mini");
    var k = parseInt(host.getAttribute("data-k") || "2", 10), cfg = chromatic(k);
    var slider = ctrl(host, 'input[data-role="k"]');
    var oN = out(host, "n"), oC = out(host, "count"), oF = out(host, "formula"), oV = out(host, "valid");
    var st = mountCanvas(host, draw);
    function draw() {
      if (!st.w) return;
      var ctx = st.ctx, n = cfg.n, pad = mini ? 12 : 18;
      var size = Math.min(st.w, st.h) - 2 * pad, cs = size / n;
      var ox = (st.w - size) / 2, oy = (st.h - size) / 2;
      ctx.clearRect(0, 0, st.w, st.h);
      ctx.fillStyle = P["surface-2"];
      ctx.fillRect(ox, oy, size, size);
      var gapPx = cs > 6 ? 1 : 0;
      ctx.fillStyle = P.green;
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
        if (cfg.g[i * n + j]) ctx.fillRect(ox + j * cs + gapPx / 2, oy + i * cs + gapPx / 2, cs - gapPx, cs - gapPx);
      }
      if (cs > 6) {
        ctx.strokeStyle = P.line; ctx.lineWidth = 1; ctx.beginPath();
        for (i = 0; i <= n; i++) {
          ctx.moveTo(ox + i * cs, oy); ctx.lineTo(ox + i * cs, oy + size);
          ctx.moveTo(ox, oy + i * cs); ctx.lineTo(ox + size, oy + i * cs);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = P.muted; ctx.lineWidth = 1.2; ctx.strokeRect(ox, oy, size, size);
    }
    function update() {
      cfg = chromatic(k);
      var chk = checkProper(cfg), f = 12 * k * k + 12 * k + 4;
      if (oN) oN.textContent = cfg.n + " × " + cfg.n;
      if (oC) oC.textContent = chk.count;
      if (oF) oF.textContent = "12k² + 12k + 4 = " + f + " (k = " + k + ")";
      if (oV) oV.textContent = chk.ok && chk.count === f ? "✓ proper, and matches the formula" : "✗ check failed";
      draw();
    }
    if (slider) slider.addEventListener("input", function () { k = parseInt(slider.value, 10); update(); });
    update();
  };

  /* ---------------- boot ---------------- */
  function boot() {
    document.querySelectorAll("[data-illus]").forEach(function (h) {
      var f = illus[h.getAttribute("data-illus")];
      if (!f) return;
      try { f(h); } catch (e) { if (window.console) console.error("illustration failed:", h.getAttribute("data-illus"), e); }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
