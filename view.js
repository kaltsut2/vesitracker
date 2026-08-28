(function () {
  "use strict";
  var $ = VT.$, Spring = VT.Spring, clamp = VT.clamp, haptic = VT.haptic,
      pressable = VT.pressable, project = VT.project, rubber = VT.rubber,
      velocityOf = VT.velocityOf, DRINKS = VT.DRINKS, save = VT.save,
      today = VT.today, day = VT.day, keyOf = VT.keyOf, goalFor = VT.goalFor,
      totalFor = VT.totalFor, drink = VT.drink, entryInfo = VT.entryInfo,
      streak = VT.streak;
  var sel = "vesi";

  /* ============================================================
     3. The springs that drive the view
     ============================================================ */
  var liquid = $("liquid");
  var liquidMet = document.createElementNS("http://www.w3.org/2000/svg", "path");
  liquidMet.setAttribute("fill", "var(--green)");
  liquidMet.setAttribute("opacity", "0");
  liquid.parentNode.appendChild(liquidMet);   // sits over the blue, faded in when the goal is met

  var VW = 140, VH = 260, TOPY = 52, BOTY = 249;
  function liquidPath(f, amp) {
    var y = BOTY - clamp(f, 0, 1) * (BOTY - TOPY);
    var d = "";
    for (var x = 0; x <= VW; x += 8) {
      var yy = y + Math.sin(x / VW * Math.PI * 2.2) * amp;
      d += (x === 0 ? "M" : " L") + x + " " + yy.toFixed(2);
    }
    return d + " L" + VW + " 268 L0 268 Z";
  }

  /* The figures sit inside the bottle, so the water rises behind them. Draw them
     twice — ink on the empty glass, white below the surface — and clip the white
     copy to the liquid line every frame. Contrast holds at any fill level. */
  var gaugeInk = $("gaugeInk");
  var gaugeLiq = gaugeInk.cloneNode(true);
  gaugeLiq.removeAttribute("id");
  gaugeLiq.className = "gauge-num on-liq";
  gaugeLiq.setAttribute("aria-hidden", "true");
  gaugeInk.parentNode.appendChild(gaugeLiq);
  var FIELDS = {};
  ["pct", "total", "left"].forEach(function (n) {
    FIELDS[n] = [gaugeInk.querySelector('[data-f="' + n + '"]'),
                 gaugeLiq.querySelector('[data-f="' + n + '"]')];
  });
  function setF(name, txt) {
    var f = FIELDS[name];
    if (f[0].textContent !== txt) { f[0].textContent = txt; f[1].textContent = txt; }
  }

  function paintLiquid() {
    var f = clamp(fillSp.x, 0, 1);
    var d = liquidPath(fillSp.x, sloshSp.x);
    liquid.setAttribute("d", d);
    liquidMet.setAttribute("d", d);
    liquidMet.setAttribute("opacity", (metSp.x * 0.92).toFixed(3));
    var surfPct = ((BOTY - f * (BOTY - TOPY)) / VH * 100).toFixed(2) + "% 0 0 0";
    gaugeLiq.style.webkitClipPath = "inset(" + surfPct + ")";
    gaugeLiq.style.clipPath = "inset(" + surfPct + ")";
    setF("pct", String(Math.round(f * 100)));
  }

  // Filling is a commit with momentum behind it — a touch of overshoot earns its place
  var fillSp  = new Spring(0, { damping: 0.82, response: 0.55, epsilon: 0.0006, onUpdate: paintLiquid });
  // The surface sloshes and settles. Amplitude oscillates; it is not a perpetual loop.
  var sloshSp = new Spring(0, { damping: 0.3, response: 0.5, epsilon: 0.02, onUpdate: paintLiquid });
  var metSp   = new Spring(0, { damping: 1, response: 0.45, epsilon: 0.002, onUpdate: paintLiquid });

  var totalSp = new Spring(0, { damping: 1, response: 0.5, epsilon: 0.4, onUpdate: function (x) {
    setF("total", String(Math.round(x)));
  }});

  /* Crossing the day's goal happens once. Underdamped on purpose — this is the
     one place in the app where a bounce is earned. */
  var gaugeEl = document.querySelector(".gauge");
  var pulseSp = new Spring(0, { damping: 0.45, response: 0.5, epsilon: 0.0015,
    onUpdate: function (v) { gaugeEl.style.transform = "scale(" + (1 + v * 0.03).toFixed(4) + ")"; },
    onRest: function () { gaugeEl.style.transform = ""; gaugeEl.style.willChange = ""; }
  });

  var segInd = $("segInd");
  // X and width get their own springs — a single spring on two dimensions desyncs
  var segX = new Spring(0, { damping: 1, response: 0.35, epsilon: 0.05, onUpdate: function (x) {
    segInd.style.transform = "translate3d(" + x + "px,0,0)";
  }});
  var segW = new Spring(0, { damping: 1, response: 0.35, epsilon: 0.05, onUpdate: function (w) {
    segInd.style.width = w + "px";
  }});

  /* ============================================================
     4. Rendering
     ============================================================ */
  function renderSeg() {
    var seg = $("seg");
    Array.prototype.slice.call(seg.querySelectorAll("button")).forEach(function (b) { seg.removeChild(b); });
    DRINKS.forEach(function (d) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", d.id === sel ? "true" : "false");
      b.textContent = d.name;
      pressable(b, function () {
        if (sel === d.id) return;
        var from = 0, to = 0;
        for (var j = 0; j < DRINKS.length; j++) {
          if (DRINKS[j].id === sel) from = j;
          if (DRINKS[j].id === d.id) to = j;
        }
        sel = d.id;
        haptic(6);
        renderSeg(); renderAmounts(to > from ? 1 : -1); layoutSeg();
      });
      seg.appendChild(b);
    });
  }
  function layoutSeg(instant) {
    var btns = $("seg").querySelectorAll("button");
    for (var i = 0; i < DRINKS.length; i++) {
      if (DRINKS[i].id === sel && btns[i]) {
        if (instant) { segX.jump(btns[i].offsetLeft); segW.jump(btns[i].offsetWidth); }
        else { segX.to(btns[i].offsetLeft); segW.to(btns[i].offsetWidth); }
        return;
      }
    }
  }

  function renderAmounts(dir) {
    var d = drink(sel), el = $("amts");
    el.innerHTML = "";
    d.sizes.forEach(function (s) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "amt";
      b.setAttribute("aria-label", s.l + ", " + s.ml + " millilitraa" + (s.c ? ", " + s.c + " mg kofeiinia" : ""));
      b.innerHTML = '<span class="n">' + s.l + '</span><span class="sub">' + s.s + "</span>";
      pressable(b, function () { add(d, s.ml, s.c, d.named ? s.l : d.name); });
      el.appendChild(b);
    });
    $("customHint").textContent = d.hint;
    if (dir) {
      // The indicator slides; the grid under it should not teleport. Start the
      // new grid offset in the direction of travel, then let it settle.
      el.style.transition = "none";
      el.style.opacity = "0";
      el.style.transform = "translate3d(" + (dir * 6) + "px,0,0)";
      void el.offsetHeight;                       // commit the start state
      el.style.transition = "";
      el.style.opacity = "";
      el.style.transform = "";
    }
  }

  function add(cat, ml, caffMg, label) {
    if (!ml || ml <= 0) return;
    var k = today(), d = day(k);
    var before = totalFor(k);
    var now = new Date();
    d.entries.push({
      id: cat.id, ml: Math.round(ml), h: now.getHours(), m: now.getMinutes(),
      c: Math.round(caffMg || 0), n: label
    });
    pendingChange = { kind: "in", row: 0 };   // newest first, so it lands on top

    // A pre-workout in the log is evidence of a training day. Do this before
    // reading the goal, so the goal below is the one that now applies.
    var marked = cat.id === "pwo" && VT.autoTraining();

    save();
    var goal = goalFor(k), after = totalFor(k);
    // Slosh scales with how much was poured in; feedback fires on the same frame as the visual
    sloshSp.kick(clamp(ml / 26, 2.5, 15));
    if (before < goal && after >= goal) {
      haptic([14, 45, 22]);
      gaugeEl.style.willChange = "transform";
      pulseSp.kick(4.2);
    } else haptic(9);
    render();

    // Raising the goal by 600 ml behind the user's back would be rude. Say it,
    // and make it one tap to undo — the undo also locks the day against a retry.
    if (marked) {
      toast("Treenipäivä · tavoite " + goal + " ml", "Kumoa", function () {
        VT.setTraining(false, true);
        haptic(7);
        render();
      });
    }
  }

  var firstPaint = true;
  function renderToday() {
    var k = today(), d = day(k), goal = goalFor(k), tot = totalFor(k);
    var f = goal > 0 ? clamp(tot / goal, 0, 1) : 0;

    totalSp.to(tot);
    fillSp.to(f);
    metSp.to(tot >= goal ? 1 : 0);

    setF("left", tot >= goal ? "tavoite täynnä" : "−" + (goal - tot) + " ml");

    var caff = d.entries.reduce(function (s, e) { return s + entryInfo(e).caff; }, 0);
    var cEl = $("caff");
    cEl.textContent = Math.round(caff) + " mg";
    cEl.className = "v" + (caff > 400 ? " warn" : "");

    var water = d.entries.filter(function (e) { return e.id === "vesi"; })
                         .reduce(function (s, e) { return s + e.ml; }, 0);
    $("wateronly").textContent = water + " ml";

    var st = streak();
    $("streak").textContent = st + " pv";
    $("streak").className = "v" + (st > 0 ? " ok" : "");

    // Training day is set by the logger page, not here — show it, don't offer it.
    $("trainBadge").hidden = !d.training;

    // pace
    var now = new Date(), hNow = now.getHours() + now.getMinutes() / 60;
    var p = $("pace"), g = $("paceGlyph"), t = $("paceTxt");
    if (tot >= goal) {
      p.className = "pace done"; g.textContent = "✓"; t.textContent = "Tavoite täynnä. Hyvä.";
    } else if (hNow < VT.state.wakeH || hNow >= VT.state.sleepH) {
      p.className = "pace"; g.textContent = "○"; t.textContent = "Puuttuu " + (goal - tot) + " ml.";
    } else {
      var should = Math.round(goal * (hNow - VT.state.wakeH) / (VT.state.sleepH - VT.state.wakeH));
      var diff = tot - should;
      if (diff >= 0) { p.className = "pace"; g.textContent = "↑"; t.textContent = diff + " ml edellä tahtia."; }
      else { p.className = "pace behind"; g.textContent = "↓"; t.textContent = "Jäljessä " + (-diff) + " ml."; }
    }

    renderLog(d);
  }

  /* ---- log rows, each one swipe-to-delete ---- */
  var openSwipe = null;

  /* Adding or deleting a row makes every row below it jump by exactly one row
     height. Measure that delta and spring it away — the list reflows instead of
     teleporting. One spring drives every shifted row: they all move together. */
  var shiftRows = [], enterRow = null;
  var shiftSp = new Spring(0, { damping: 1, response: 0.34, epsilon: 0.15,
    onUpdate: function (y) {
      var t = "translate3d(0," + y.toFixed(2) + "px,0)";
      for (var i = 0; i < shiftRows.length; i++) shiftRows[i].style.transform = t;
    },
    onRest: function () {
      for (var i = 0; i < shiftRows.length; i++) {
        shiftRows[i].style.transform = ""; shiftRows[i].style.willChange = "";
      }
      shiftRows = [];
    }
  });
  var enterSp = new Spring(1, { damping: 1, response: 0.32, epsilon: 0.004,
    onUpdate: function (v) {
      if (!enterRow) return;
      enterRow.style.opacity = v.toFixed(3);
      enterRow.style.transform = "translate3d(0," + ((1 - v) * -9).toFixed(2) + "px,0)";
    },
    onRest: function () {
      if (enterRow) { enterRow.style.opacity = ""; enterRow.style.transform = ""; enterRow.style.willChange = ""; }
      enterRow = null;
    }
  });
  function animateLog(change, rows) {
    if (!change || !rows.length) return;
    shiftSp.jump(0);                       // drop any in-flight run; those rows are gone
    enterRow = null;
    var i = change.row, H;
    if (change.kind === "in") {
      if (i >= rows.length) return;
      H = rows[i].offsetHeight + 1;        // + the 1px gap between rows
      enterRow = rows[i];
      enterRow.style.willChange = "opacity, transform";
      enterSp.jump(0); enterSp.to(1);
      shiftRows = rows.slice(i + 1);
      shiftSp.jump(-H);
    } else {
      H = change.h;
      shiftRows = rows.slice(i);
      shiftSp.jump(H);
    }
    for (var k = 0; k < shiftRows.length; k++) shiftRows[k].style.willChange = "transform";
    shiftSp.to(0);
  }

  var logSig = null, pendingChange = null;
  function renderLog(d) {
    var change = pendingChange; pendingChange = null;
    var sig = d.entries.map(function (e) { return e.n + "|" + e.ml + "|" + e.h + ":" + e.m; }).join(",");
    if (sig === logSig && !change) return;   // nothing moved — leave the DOM (and any open row) alone
    logSig = sig;

    var log = $("log");
    log.innerHTML = "";
    openSwipe = null;
    $("logHint").hidden = d.entries.length < 1;
    if (!d.entries.length) {
      log.innerHTML = '<div class="empty">Ei vielä kirjauksia tänään.</div>';
      return;
    }
    d.entries.slice().reverse().forEach(function (e, ri) {
      var idx = d.entries.length - 1 - ri, dr = entryInfo(e);
      var wrap = document.createElement("div");
      wrap.className = "swipe";
      var act = document.createElement("div");
      act.className = "swipe-act";
      var del = document.createElement("button");
      del.type = "button"; del.textContent = "Poista";
      del.setAttribute("aria-label", "Poista " + dr.name + " " + e.ml + " ml");
      act.appendChild(del);
      var front = document.createElement("div");
      front.className = "swipe-front";
      front.innerHTML = '<span class="dot" style="background:' + dr.color + '"></span>' +
        '<span class="nm">' + dr.name + '</span><span class="ml">' + e.ml + ' ml</span>' +
        '<span class="t">' + String(e.h).padStart(2, "0") + ":" + String(e.m).padStart(2, "0") + "</span>";
      wrap.appendChild(act); wrap.appendChild(front);
      log.appendChild(wrap);

      var doDelete = function () { removeEntry(idx, wrap.offsetHeight + 1); };
      pressable(del, doDelete);
      attachSwipe(front, act, doDelete);
    });
    animateLog(change, Array.prototype.slice.call(log.children));
  }

  function attachSwipe(front, act, onDelete) {
    var sp = new Spring(0, { damping: 1, response: 0.34, epsilon: 0.08,
      onUpdate: function (x) { front.style.transform = "translate3d(" + x.toFixed(2) + "px,0,0)"; },
      onRest: function () { if (sp.x === 0) { act.style.visibility = "hidden"; front.style.willChange = ""; } }
    });
    var W = 88, dragging = false, startX = 0, base = 0, hist = [], decided = false;

    front.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      W = act.offsetWidth || 88;
      dragging = true; decided = false;
      startX = e.clientX; base = sp.x;
      hist = [[e.clientX, e.timeStamp]];
      try { front.setPointerCapture(e.pointerId); } catch (err) {}
    });
    front.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var dx = e.clientX - startX;
      if (!decided) {
        if (Math.abs(dx) < 10) return;                 // hysteresis before committing to a direction
        decided = true;
        act.style.visibility = "visible";
        front.style.willChange = "transform";
        if (openSwipe && openSwipe !== sp) openSwipe.to(0);
        openSwipe = sp;
      }
      var x = base + dx;
      if (x > 0) x = rubber(x, W);                      // soft boundary, not a hard stop
      else if (x < -W) x = -W - rubber(-(x + W), W);
      hist.push([e.clientX, e.timeStamp]);
      if (hist.length > 6) hist.shift();
      sp.set(x);                                        // 1:1 with the finger, the whole way
    });
    function release() {
      if (!dragging) return;
      dragging = false;
      if (!decided) return;                             // it was a tap, not a swipe
      var v = velocityOf(hist);
      var landing = sp.x + project(v);                  // where the flick is *going*
      if (landing < -W * 2.4) { haptic(18); onDelete(); return; }
      var target = landing < -W / 2 ? -W : 0;
      if (target === 0) { if (openSwipe === sp) openSwipe = null; }
      else haptic(6);
      sp.to(target, v);                                 // continue at the finger's exact speed
    }
    front.addEventListener("pointerup", release);
    front.addEventListener("pointercancel", release);
    front.addEventListener("lostpointercapture", release);
  }

  document.addEventListener("pointerdown", function (e) {
    if (openSwipe && !e.target.closest(".swipe")) { openSwipe.to(0); openSwipe = null; }
  }, true);

  /* ---- undo, so a destructive tap is never final ---- */
  var pending = null, toastTimer = 0;
  function removeEntry(idx, rowH) {
    var k = today(), d = day(k);
    if (idx < 0 || idx >= d.entries.length) return;
    pending = { k: k, idx: idx, entry: d.entries[idx] };
    var renderedRow = d.entries.length - 1 - idx;
    d.entries.splice(idx, 1);
    pendingChange = { kind: "out", row: renderedRow, h: rowH || 45 };
    save(); render();
    toast(pending.entry.ml + " ml poistettu", "Kumoa", function () {
      var dd = day(pending.k), at = Math.min(pending.idx, dd.entries.length);
      dd.entries.splice(at, 0, pending.entry);
      pendingChange = { kind: "in", row: dd.entries.length - 1 - at };
      pending = null; save(); render(); haptic(9);
    });
  }

  var toastEl = $("toast");
  var toastSp = new Spring(200, { damping: 0.85, response: 0.4, epsilon: 0.1,
    onUpdate: function (y) { toastEl.style.transform = "translate3d(0," + y.toFixed(1) + "px,0)"; },
    onRest: function () { if (toastSp.tx > 0) toastEl.style.visibility = "hidden"; }
  });
  function toast(msg, label, fn) {
    clearTimeout(toastTimer);
    $("toastMsg").textContent = msg;
    var b = $("toastAction");
    b.textContent = label;
    b.onclick = null;
    var nb = b.cloneNode(true);
    b.parentNode.replaceChild(nb, b);
    nb.id = "toastAction";
    pressable(nb, function () { hideToast(); fn(); });
    toastEl.style.visibility = "visible";
    toastSp.to(0);
    toastTimer = setTimeout(hideToast, 5000);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    toastSp.to(toastEl.offsetHeight + 40);
  }

  /* ---- week chart, built once and updated ---- */
  var WNAMES = ["su", "ma", "ti", "ke", "to", "pe", "la"];
  var bars = [], barSprings = [], labels = [], goalLine;
  (function buildWeek() {
    var w = $("week"), l = $("wlabels");
    goalLine = document.createElement("div");
    goalLine.className = "goalline";
    goalLine.innerHTML = "<span>tavoite</span>";
    w.appendChild(goalLine);
    for (var i = 0; i < 7; i++) {
      var col = document.createElement("div");
      col.className = "wcol";
      var b = document.createElement("div");
      b.className = "bar";
      col.appendChild(b); w.appendChild(col);
      bars.push(b);
      barSprings.push(new Spring(0, { damping: 1, response: 0.42, epsilon: 0.05,
        onUpdate: (function (el) { return function (h) { el.style.height = Math.max(2, h) + "%"; }; })(b) }));
      var lab = document.createElement("div");
      l.appendChild(lab); labels.push(lab);
    }
  })();

  function renderWeek() {
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var k = keyOf(d);
      days.push({ k: k, d: d, tot: totalFor(k), goal: goalFor(k) });
    }
    var max = Math.max(1, Math.max.apply(null, days.map(function (x) { return Math.max(x.tot, x.goal); }))) * 1.1;
    goalLine.style.bottom = (VT.state.goalBase / max * 100) + "%";
    var tk = today();
    days.forEach(function (x, i) {
      bars[i].className = "bar" + (x.tot >= x.goal && x.tot > 0 ? " met" : "") + (x.k === tk ? " today" : "");
      bars[i].title = x.tot + " ml / " + x.goal + " ml";
      if (firstPaint) barSprings[i].jump(x.tot / max * 100);
      else barSprings[i].to(x.tot / max * 100);
      labels[i].className = x.k === tk ? "now" : "";
      labels[i].innerHTML = "<b>" + WNAMES[x.d.getDay()] + "</b>" +
        (x.tot >= 1000 ? (x.tot / 1000).toFixed(1).replace(".", ",") + " l" : x.tot + " ml");
    });
  }

  function render() { renderToday(); renderWeek(); firstPaint = false; }

  /* ============================================================
     5. Gestures
     ============================================================ */
  /* --- custom amount --- */
  var customIn = $("customMl"), addBtn = $("addCustom");
  function syncAdd() {
    var v = parseInt(customIn.value.replace(/\D/g, ""), 10);
    addBtn.disabled = !(v > 0 && v <= 3000);
  }
  customIn.addEventListener("input", function () {
    var clean = customIn.value.replace(/\D/g, "");
    if (clean !== customIn.value) customIn.value = clean;
    syncAdd();
  });
  customIn.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !addBtn.disabled) { e.preventDefault(); doCustom(); }
  });
  function doCustom() {
    var d = drink(sel), ml = parseInt(customIn.value, 10);
    add(d, ml, ml * (d.customCaff || 0), d.name);
    customIn.value = ""; syncAdd(); customIn.blur();
  }
  pressable(addBtn, function () { if (!addBtn.disabled) doCustom(); });

  /* --- scroll edge effect: chrome materialises as content slides under it --- */
  var chrome = $("chrome");
  function onScroll() {
    chrome.style.setProperty("--op", clamp(window.scrollY / 26, 0, 1).toFixed(3));
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ============================================================
     6. Init
     ============================================================ */
  var MONTHS = ["tammikuuta","helmikuuta","maaliskuuta","huhtikuuta","toukokuuta","kesäkuuta",
                "heinäkuuta","elokuuta","syyskuuta","lokakuuta","marraskuuta","joulukuuta"];
  var WDAYS = ["Sunnuntai","Maanantai","Tiistai","Keskiviikko","Torstai","Perjantai","Lauantai"];
  function stampDate() {
    var n = new Date();
    $("datesub").textContent = WDAYS[n.getDay()] + " " + n.getDate() + ". " + MONTHS[n.getMonth()];
  }

  stampDate();
  day(today());
  renderSeg();
  renderAmounts();
  syncAdd();
  render();
  onScroll();
  requestAnimationFrame(function () {
    layoutSeg(true);
    toastSp.jump(toastEl.offsetHeight + 40);
  });
  window.addEventListener("resize", function () { layoutSeg(true); });

  var lastDay = today();
  setInterval(function () {
    if (today() !== lastDay) { lastDay = today(); stampDate(); day(lastDay); }
    render();
  }, 60000);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) { if (today() !== lastDay) { lastDay = today(); stampDate(); day(lastDay); } render(); }
  });
})();
