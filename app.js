
/* Vesitracker — shared core.
   Loaded by index.html and asetukset.html. Everything both pages need:
   the spring engine, the press helper, and the stored day data. */
var VT = (function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };

  /* ============================================================
     1. Motion primitives
     One rAF clock. Springs, not transitions: a spring animates from
     its current on-screen value, so it can be re-targeted or grabbed
     mid-flight without a jump.
     ============================================================ */
  var reduce = matchMedia("(prefers-reduced-motion: reduce)");
  var running = [], rafId = 0, lastT = 0;

  function pump(now) {
    rafId = 0;
    var dt = lastT ? Math.min(0.032, (now - lastT) / 1000) : 0.016;
    lastT = now;
    for (var i = running.length - 1; i >= 0; i--) {
      if (!running[i].step(dt)) { running[i]._on = false; running.splice(i, 1); }
    }
    if (running.length) rafId = requestAnimationFrame(pump); else lastT = 0;
  }
  function wake(s) {
    if (s._on) return;
    s._on = true; running.push(s);
    if (!rafId) { lastT = 0; rafId = requestAnimationFrame(pump); }
  }

  // damping = ratio (1.0 critically damped, <1 overshoots)
  // response = seconds to reach the target — not a duration; a spring has none
  function Spring(v, o) {
    o = o || {};
    this.x = this.tx = v; this.v = 0;
    this.zeta = o.damping != null ? o.damping : 1;
    this.T = o.response || 0.4;
    this.eps = o.epsilon || 0.002;
    this.cb = o.onUpdate || null;
    this.onRest = o.onRest || null;
    this._on = false;
  }
  Spring.prototype.step = function (dt) {
    var w = 6.2831853 / this.T, k = w * w, c = 2 * this.zeta * w;
    var n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (var i = 0; i < n; i++) {
      this.v += (-k * (this.x - this.tx) - c * this.v) * h;
      this.x += this.v * h;
    }
    var settled = Math.abs(this.x - this.tx) < this.eps && Math.abs(this.v) < this.eps * 8;
    if (settled) { this.x = this.tx; this.v = 0; }
    if (this.cb) this.cb(this.x, this);
    if (settled && this.onRest) this.onRest();
    return !settled;
  };
  // Re-target keeps the current velocity — that is what makes a reversal
  // feel continuous instead of hitting a brick wall.
  Spring.prototype.to = function (t, vel) {
    this.tx = t;
    if (vel != null) this.v = vel;
    if (reduce.matches) {
      this.x = t; this.v = 0;
      if (this.cb) this.cb(this.x, this);
      if (this.onRest) this.onRest();
      return this;
    }
    wake(this); return this;
  };
  Spring.prototype.set = function (x) {           // 1:1 with the finger
    this.x = this.tx = x; this.v = 0;
    if (this.cb) this.cb(this.x, this); return this;
  };
  Spring.prototype.jump = function (x) {
    this.x = this.tx = x; this.v = 0;
    if (this.cb) this.cb(this.x, this); return this;
  };
  Spring.prototype.kick = function (v) {          // hand momentum in
    if (reduce.matches) return this;
    this.v += v; wake(this); return this;
  };

  // Where a flick would come to rest — the scroll-deceleration model,
  // not the textbook v^2/2a. Snap to the target nearest *this*, not the release point.
  function project(v, rate) {
    rate = rate || 0.998;
    return (v / 1000) * rate / (1 - rate);
  }
  // Past a boundary, resist progressively instead of stopping dead
  function rubber(over, dim, c) {
    c = c || 0.55;
    return (over * dim * c) / (dim + c * Math.abs(over));
  }
  function velocityOf(hist) {                      // px/s from a short sample history
    if (hist.length < 2) return 0;
    var b = hist[hist.length - 1], a = hist[0];
    for (var i = hist.length - 2; i >= 0; i--) { a = hist[i]; if (b[1] - hist[i][1] >= 16) break; }
    var dt = (b[1] - a[1]) / 1000;
    return dt > 0 ? (b[0] - a[0]) / dt : 0;
  }
  function haptic(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* Press feedback on pointer-DOWN, commit on pointer-UP, cancel by
     dragging away and un-cancel by coming back. Keyboard clicks (detail 0) commit too. */
  function pressable(el, commit) {
    el.dataset.press = "0";
    var down = false, sx = 0, sy = 0;
    el.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      down = true; sx = e.clientX; sy = e.clientY;
      el.dataset.press = "1";
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener("pointermove", function (e) {
      if (!down) return;
      var far = Math.abs(e.clientX - sx) > 14 || Math.abs(e.clientY - sy) > 14;
      el.dataset.press = far ? "0" : "1";
    });
    el.addEventListener("pointerup", function (e) {
      if (!down) return;
      down = false;
      var ok = el.dataset.press === "1";
      el.dataset.press = "0";
      if (ok) commit(e);
    });
    el.addEventListener("pointercancel", function () { down = false; el.dataset.press = "0"; });
    el.addEventListener("click", function (e) { if (e.detail === 0) commit(e); });
    return el;
  }

  /* ============================================================
     2. Data — unchanged shape, so existing history survives
     ============================================================ */
  /* Sizes carry their own caffeine in mg — a category can mix products with
     wildly different doses, so a per-ml factor would lie. `customCaff` is the
     mg/ml applied only to a hand-typed amount, and the hint says so out loud. */
  var DRINKS = [
    { id: "vesi", name: "Vesi", color: "#0a84ff", customCaff: 0,
      hint: "Oma määrä kirjataan vetenä.",
      sizes: [
        { l: "2 dl",   s: "vesilasi",     ml: 200, c: 0 },
        { l: "4 dl",   s: "pieni shaker", ml: 400, c: 0 },
        { l: "6 dl",   s: "iso shaker",   ml: 600, c: 0 },
        { l: "7,1 dl", s: "Stanley",      ml: 710, c: 0 }
      ] },
    { id: "energia", name: "Energia", color: "#ff375f", customCaff: 0.4, named: true,
      hint: "Oma määrä lasketaan kahvina, 0,4 mg kofeiinia/ml.",
      sizes: [
        { l: "Celsius", s: "3,5 dl · 200 mg", ml: 350, c: 200 },
        { l: "Nocco",   s: "3,3 dl · 180 mg", ml: 330, c: 180 },
        { l: "Kahvi",   s: "2 dl · 80 mg",    ml: 200, c: 80 }
      ] },
    { id: "pwo", name: "PWO", color: "#bf5af2", customCaff: 0, named: true,
      hint: "PWO-kirjaus merkitsee päivän treenipäiväksi. Oma määrä kirjataan pelkkänä nesteenä.",
      sizes: [
        { l: "Puls stim free", s: "3 dl · 0 mg",     ml: 300, c: 0 },
        { l: "MyProtein",      s: "3,5 dl · 150 mg", ml: 350, c: 150 }
      ] },
    { id: "muut", name: "Muut", color: "#ff9f0a", customCaff: 0, named: true,
      hint: "Oma määrä kirjataan ilman kofeiinia.",
      sizes: [
        { l: "Appelsiinimehu", s: "2 dl",            ml: 200, c: 0 },
        { l: "Mansikkamehu",   s: "2,5 dl · laimea", ml: 250, c: 0 },
        { l: "Dexal",          s: "5 dl · metsämarja", ml: 500, c: 0 },
        { l: "Pepsi Max",      s: "3,3 dl · 40 mg",  ml: 330, c: 40 }
      ] }
  ];
  /* Entries written by the first version have no caffeine of their own —
     fall back to the old per-ml factors so that history still adds up. */
  var LEGACY = {
    kahvi: { name: "Kahvi",         color: "#8b5e3c", perMl: 0.38 },
    tee:   { name: "Tee",           color: "#7fa650", perMl: 0.16 },
    urh:   { name: "Urheilujuoma",  color: "#e08a3c", perMl: 0 }
  };
  var KEY = "vesitracker.v1";
  var sel = "vesi";

  function defaults() { return { goalBase: 2400, goalTrain: 3000, wakeH: 7, sleepH: 23, days: {} }; }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      var d = JSON.parse(raw), base = defaults();
      for (var k in base) if (!(k in d)) d[k] = base[k];
      if (!(d.sleepH > d.wakeH)) { d.wakeH = base.wakeH; d.sleepH = base.sleepH; }
      return d;
    } catch (e) { return defaults(); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  var state = load();

  function keyOf(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function today() { return keyOf(new Date()); }
  function day(k) {
    if (!state.days[k]) state.days[k] = { training: false, entries: [] };
    return state.days[k];
  }
  function goalFor(k) { return (state.days[k] && state.days[k].training) ? state.goalTrain : state.goalBase; }
  function totalFor(k) {
    var d = state.days[k];
    return d ? d.entries.reduce(function (s, e) { return s + e.ml; }, 0) : 0;
  }
  function drink(id) {
    for (var i = 0; i < DRINKS.length; i++) if (DRINKS[i].id === id) return DRINKS[i];
    return null;
  }
  function entryInfo(e) {
    var d = drink(e.id), lg = LEGACY[e.id];
    return {
      name:  e.n || (d ? d.name : lg ? lg.name : "Juoma"),
      color: d ? d.color : lg ? lg.color : "#8b97a3",
      caff:  e.c != null ? e.c : (lg ? e.ml * lg.perMl : 0)
    };
  }
  function streak() {
    var n = 0, d = new Date();
    if (totalFor(keyOf(d)) < goalFor(keyOf(d))) d.setDate(d.getDate() - 1);
    for (var i = 0; i < 400; i++) {
      var kk = keyOf(d);
      if (state.days[kk] && totalFor(kk) >= goalFor(kk)) { n++; d.setDate(d.getDate() - 1); } else break;
    }
    return n;
  }

  /* ---------- training day ----------
     Two ways in: logging a pre-workout marks the day automatically, or the
     switch in settings sets it by hand. A hand-set day is locked — automation
     never overrides a decision the user made on purpose. */
  function setTraining(on, manual) {
    var d = day(today());
    d.training = !!on;
    if (manual) d.trainLock = true;
    save();
  }
  function isTraining() { return !!day(today()).training; }
  function isLocked()   { return !!day(today()).trainLock; }
  // Returns true only when it actually changed something worth telling about.
  function autoTraining() {
    var d = day(today());
    if (d.trainLock || d.training) return false;
    d.training = true;
    save();
    return true;
  }

  return {
    $: $, reduce: reduce, Spring: Spring,
    project: project, rubber: rubber, velocityOf: velocityOf,
    haptic: haptic, clamp: clamp, pressable: pressable,
    DRINKS: DRINKS, LEGACY: LEGACY, KEY: KEY,
    state: state, save: save,
    keyOf: keyOf, today: today, day: day,
    goalFor: goalFor, totalFor: totalFor, drink: drink,
    entryInfo: entryInfo, streak: streak,
    setTraining: setTraining, isTraining: isTraining,
    isLocked: isLocked, autoTraining: autoTraining
  };
})();
