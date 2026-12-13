/**
 * TaskPulse - streak.js  (load AFTER app.js, extras.js and pulse-audio.js)
 *  1. Days-in-a-row streak: a day counts when you complete at least one task.
 *     Rest days / days off keep a streak alive without adding to it.
 *  2. A gentle confetti shower when you clear your whole board, and a bigger burst at
 *     streak milestones (3, 7, 14, 30, 60, 100 days).
 * Everything is stored on this device only.
 */
(() => {
  "use strict";

  // 1. PREVENT DOUBLE-LOADING
  if (window.taskpulseStreak) return;

  const header = document.querySelector(".date-nav");
  if (!header) return;

  const KEY = "taskpulse:streak:v1";
  const MILESTONES = [3, 7, 14, 30, 60, 100, 200, 365];
  const MAX_REST_PER_WEEK = 2;
  const isClinical = () => settings.mode === "clinical";
  const restWord = () => (isClinical() ? "day off" : "rest day");

  /* ---------- Saved data ---------- */
  let data = { done: [], rest: [], perfect: [], best: 0 };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "{}");
    ["done", "rest", "perfect"].forEach((k) => { if (Array.isArray(p[k])) data[k] = p[k].filter((s) => typeof s === "string" && parseDateKey(s)); });
    if (Number.isInteger(p.best) && p.best > 0) data.best = p.best;
  } catch { /* start fresh */ }

  const uniqueSorted = (a) => [...new Set(a)].sort().slice(-400);
  function save() {
    data.done = uniqueSorted(data.done);
    data.rest = uniqueSorted(data.rest);
    data.perfect = uniqueSorted(data.perfect);
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* blocked */ }
  }

  /** Days you finished tasks on before this feature existed count too. */
  function backfill() {
    // 2. PERFORMANCE FIX: Use a Set for O(1) lookups instead of Array.includes in a loop
    const doneSet = new Set(data.done);
    let added = false;
    
    for (const t of store.getTasks()) {
      if (!t.completedAt) continue;
      const key = toDateKey(new Date(t.completedAt));
      if (!doneSet.has(key)) { 
        data.done.push(key); 
        doneSet.add(key); // keep the set updated
        added = true; 
      }
    }
    if (added) save();
  }

  /* ---------- The numbers ---------- */
  function compute(now = new Date()) {
    const today = toDateKey(now);
    const D = new Set(data.done), R = new Set(data.rest);
    const doneToday = D.has(today), restToday = R.has(today);
    let cursor = doneToday || restToday ? today : addDays(today, -1);
    let n = 0, guard = 0;
    while ((D.has(cursor) || R.has(cursor)) && guard++ < 1000) {
      if (D.has(cursor)) n += 1;
      cursor = addDays(cursor, -1);
    }
    let status = "none";
    if (n > 0) status = doneToday ? "done" : restToday ? "rest" : "risk";
    else if (restToday) status = "rest";
    const best = Math.max(data.best, n);
    const weekStart = addDays(today, -6);
    const restUsed = data.rest.filter((k) => k >= weekStart).length;
    return { today, n, status, best, doneToday, restToday, restUsed, canRest: !doneToday && !restToday && restUsed < MAX_REST_PER_WEEK, D, R, P: new Set(data.perfect) };
  }

  /* ---------- The pill next to the day picker ---------- */
  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "streak-pill";
  pill.setAttribute("aria-haspopup", "dialog");
  pill.innerHTML = '<span class="flame" aria-hidden="true">🔥</span><span class="streak-num">0</span><span class="streak-unit">days</span>';
  header.after(pill);
  const numEl = pill.querySelector(".streak-num"), unitEl = pill.querySelector(".streak-unit");

  let lastN = null, info = compute();

  function render({ announce = false } = {}) {
    info = compute();
    if (info.best > data.best) { data.best = info.best; save(); }
    pill.dataset.state = info.status;
    numEl.textContent = String(info.n);
    unitEl.textContent = info.n === 1 ? "day" : "days";
    const hint = info.status === "risk" ? "Finish a task today to keep it going."
      : info.status === "rest" ? `Resting today. Your streak is safe.`
      : info.status === "done" ? "You're on it today."
      : "Complete a task to start a streak.";
    pill.title = `${info.n}-day streak. ${hint}`;
    pill.setAttribute("aria-label", `${info.n}-day streak. ${hint} Open details.`);
    if (lastN !== null && info.n > lastN) {
      pill.classList.remove("bump");
      void pill.offsetWidth;
      pill.classList.add("bump");
      if (announce && MILESTONES.includes(info.n)) milestone(info.n);
    }
    lastN = info.n;
    if (dlg.open) drawDialog();
  }

  /* ---------- Confetti ---------- */
  let canvas = document.getElementById("confetti-layer");
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "confetti-layer";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
  }
  
  const ctx = canvas.getContext ? canvas.getContext("2d") : null;
  let parts = [], raf = 0, last = 0, W = 0, H = 0, dpr = 1;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function palette() {
    const cs = getComputedStyle(document.body);
    return [cs.getPropertyValue("--accent").trim() || "#60a5fa", cs.getPropertyValue("--accent-solid").trim() || "#2563eb", "#fbbf24", "#10b981", "#ec4899", "#8b5cf6", "#f97316"];
  }

  function spawn(kind) {
    const colors = palette();
    const make = (o) => ({ w: rnd(6, 11), h: rnd(3, 6), rot: rnd(0, 6.28), vr: rnd(-0.2, 0.2), flip: rnd(0, 6.28), vf: rnd(0.05, 0.16),
      color: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < 0.22, phase: rnd(0, 6.28), alpha: 1, age: 0, ...o });
    if (kind === "burst") {
      for (let i = 0; i < 230; i += 1) {
        const left = i % 2 === 0, ang = rnd(1.0, 1.45), sp = rnd(10, 18);
        parts.push(make({ x: left ? W * 0.04 : W * 0.96, y: H * 0.96, vx: (left ? 1 : -1) * Math.cos(ang) * sp, vy: -Math.sin(ang) * sp,
          g: 0.28, drag: 0.985, sway: 0, life: 170 }));
      }
    } else {
      for (let i = 0; i < 120; i += 1) {
        parts.push(make({ x: rnd(0, W), y: rnd(-H * 0.35, -20), vx: rnd(-0.6, 0.6), vy: rnd(1.2, 3.2), g: 0.012, drag: 0.997, sway: rnd(0.4, 1.3), life: 9999 }));
      }
    }
  }

  function frame(t) {
    const k = Math.min(2.5, (t - last) / 16.67 || 1);
    last = t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    parts = parts.filter((p) => {
      p.age += k;
      p.vx *= Math.pow(p.drag, k);
      p.vy = p.vy * Math.pow(p.drag, k) + p.g * k;
      p.phase += 0.04 * k;
      p.x += (p.vx + Math.sin(p.phase) * p.sway) * k;
      p.y += p.vy * k;
      p.rot += p.vr * k;
      p.flip += p.vf * k;
      if (p.life < 9999 && p.age > p.life - 40) p.alpha = Math.max(0, (p.life - p.age) / 40);
      if (p.y > H + 30 || p.alpha <= 0) return false;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.flip));
      ctx.fillStyle = p.color;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.h, 0, 6.283); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
      return true;
    });
    if (parts.length) raf = requestAnimationFrame(frame);
    else { ctx.clearRect(0, 0, W, H); raf = 0; }
  }

  function confetti(kind) {
    if (!ctx || !motionOn()) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    spawn(kind);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  /* ---------- Celebrations ---------- */
  let lastMilestoneAt = 0, lastClearAt = 0;

  function milestone(n) {
    lastMilestoneAt = Date.now();
    setTimeout(() => confetti("burst"), 250);
    toast(`🔥 ${n}-day streak! Keep it going.`, { timeout: 7000 });
    if (window.taskpulsePulseAudio && window.taskpulsePulseAudio.cleared) setTimeout(() => window.taskpulsePulseAudio.cleared(), 900);
  }

  function celebrateClear() {
    const now = Date.now();
    if (now - lastClearAt < 8000) return;
    lastClearAt = now;
    const today = toDateKey();
    if (!data.perfect.includes(today)) { data.perfect.push(today); save(); render(); }
    if (now - lastMilestoneAt > 2500) setTimeout(() => confetti("rain"), 350);
    toast(info.n > 1 ? `All clear. Nicely done. 🔥 ${info.n}-day streak` : "All clear. Nicely done.", { timeout: 5000 });
  }

  /* ---------- Reading the board ---------- */
  const statusById = new Map();
  const remember = () => { statusById.clear(); store.getTasks().forEach((t) => statusById.set(t.id, t.status)); };
  remember();
  store.onChange((e) => {
    const t = e.task;
    if (e.type === "add" || e.type === "restore") statusById.set(t.id, t.status);
    else if (e.type === "delete") statusById.delete(t.id);
    else if (e.type === "update") {
      const prev = statusById.get(t.id);
      statusById.set(t.id, t.status);
      if (t.status === STATUS.COMPLETED && prev !== STATUS.COMPLETED) {
        const today = toDateKey();
        if (!data.done.includes(today)) { data.done.push(today); save(); render({ announce: true }); }
      }
    } else if (e.type === "import" || e.type === "external") { remember(); backfill(); render(); }
    else remember();
  });

  let lastPending = null, lastKey = null;
  function checkCleared() {
    const s = store.getStats(state.viewDate);
    if (lastKey === state.viewDate && lastPending > 0 && s.pending === 0 && s.total > 0 && state.viewDate === toDateKey()) celebrateClear();
    lastPending = s.pending;
    lastKey = state.viewDate;
  }

  // 3. RENDERALL SAFE WRAPPER
  if (typeof window.renderAll === "function") {
    const baseRenderAll = window.renderAll;
    window.renderAll = function () { 
      baseRenderAll(); 
      checkCleared(); 
    };
  }

  /* ---------- Details dialog ---------- */
  const dlg = document.createElement("dialog");
  dlg.className = "dialog streak-dialog";
  dlg.setAttribute("aria-labelledby", "streak-title");
  dlg.innerHTML =
    '<div class="dialog-head"><h2 id="streak-title">Your streak</h2><button type="button" class="icon-btn" data-sk-close aria-label="Close">' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
    '<div class="dialog-body" id="sk-body"></div>' +
    '<div class="dialog-foot"><span class="spacer"></span><button type="button" class="btn btn-primary btn-sm" data-sk-close>Done</button></div>';
  document.body.append(dlg);
  dlg.querySelectorAll("[data-sk-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function drawDialog() {
    const body = dlg.querySelector("#sk-body");
    const hero = h("div", `sk-hero sk-${info.status}`);
    hero.append(h("span", "sk-flame", "🔥"), h("span", "sk-big", String(info.n)), h("span", "sk-label", info.n === 1 ? "day in a row" : "days in a row"));
    const line = h("p", "sk-line", info.status === "done" ? "You've done something today. Streak secured."
      : info.status === "risk" ? "Complete one task today to keep your streak alive."
      : info.status === "rest" ? `Enjoy your ${restWord()}. Your streak is safe.`
      : "Complete a task today to start a streak.");

    const stats = h("div", "sk-stats");
    [["Best", info.best], ["Cleared boards", data.perfect.length], ["Active days", data.done.length]].forEach(([l, v]) => {
      const c = h("div", "sk-stat"); c.append(h("b", "", String(v)), h("span", "", l)); stats.append(c);
    });

    const grid = h("div", "sk-days");
    grid.setAttribute("role", "img");
    grid.setAttribute("aria-label", "Your last 14 days");
    for (let i = 13; i >= 0; i -= 1) {
      const key = addDays(info.today, -i), d = parseDateKey(key);
      const kind = info.P.has(key) ? "perfect" : info.D.has(key) ? "done" : info.R.has(key) ? "rest" : "empty";
      const cell = h("span", `sk-day ${kind}${i === 0 ? " today" : ""}`, kind === "perfect" ? "★" : kind === "done" ? "✓" : kind === "rest" ? "☾" : d.toLocaleDateString(undefined, { weekday: "narrow" }));
      cell.title = `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${kind === "perfect" ? "board cleared" : kind === "done" ? "tasks completed" : kind === "rest" ? restWord() : "no activity"}`;
      grid.append(cell);
    }
    const legend = h("p", "sk-legend", `✓ done   ★ cleared the board   ☾ ${restWord()}`);

    const rest = h("div", "sk-rest");
    const left = MAX_REST_PER_WEEK - info.restUsed;
    const btn = h("button", "btn btn-glass btn-sm", `Take today as a ${restWord()}`);
    btn.type = "button";
    btn.disabled = !info.canRest;
    btn.addEventListener("click", () => { data.rest.push(info.today); save(); render(); });
    rest.append(btn, h("p", "sk-hint", info.restToday ? `Today is marked as a ${restWord()}.`
      : info.doneToday ? "You already did something today."
      : left > 0 ? `Keeps your streak alive without a task. ${left} left this week.`
      : `No ${restWord()}s left this week.`));

    body.replaceChildren(hero, line, stats, grid, legend, rest);
  }

  pill.addEventListener("click", () => { render(); drawDialog(); if (!dlg.open) dlg.showModal(); });

  /* ---------- Start ---------- */
  backfill();
  render();
  setInterval(() => render(), 60000);           // flips to "at risk" after midnight
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  window.taskpulseStreak = {
    info: () => ({ n: info.n, status: info.status, best: info.best, cleared: data.perfect.length }),
    celebrate: (kind = "rain") => confetti(kind),
    particles: () => parts.length,
  };
})();