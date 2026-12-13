/* TaskPulse — Reminder engine v3.
   Requires: store.js with reminderAt / reminderAdvance fields (v2.1+).
   Listens to store.onChange for every mutation, arms one timer per task,
   fires sound + notification + in-app banner when a task is due.

   Public API — window.TaskPulseReminders:
     set(taskId, {advanceMin} | {at})
     clear(taskId)
     get(taskId) -> {at, advanceMin} | null
     prefs() / setPrefs({sound, volume, notifications})
     requestPermission() / perm() / notifSupported()
     testSound() / testNotification()
     reconcile()      (call after any settings.reminders change)
     openTaskFromReminder(taskId)  (respects upgrade.js preview) */
(() => {
  "use strict";

  const FIRED_KEY = "taskpulse:reminders:fired:v1";
  const PREFS_KEY = "taskpulse:reminders:prefs:v1";
  const GRACE_MS  = 2 * 3600 * 1000;
  const MAX_TIMER = 2 ** 31 - 1;

  const jget = (k, fb) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } };
  const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const nowMs = () => Date.now();

  let fired    = jget(FIRED_KEY, {});
  // Default volume bumped to 0.8 so it's clearly audible
  let prefs    = Object.assign({ sound: true, volume: 0.8, notifications: true }, jget(PREFS_KEY, {}));
  const timers = new Map();
  let swReg    = null;
  let audioCtx = null;
  let unlocked = false;
  let reconcileQueued = false;

  /* ---------- store access (TDZ-safe) ---------- */
  function T() { try { return (typeof store !== "undefined") ? store : null; } catch { return null; } }
  const tasks  = () => { const s = T(); return s && s.getTasks ? s.getTasks() : []; };
  const byId   = (id) => { const s = T(); return s && s.getTask ? s.getTask(id) : tasks().find((t) => t && t.id === id); };
  const isPending = (t) => t && String(t.status).toLowerCase() === "pending";
  const masterOn  = () => typeof settings !== "undefined" && settings && settings.reminders;

  function reminderOf(task) {
    if (!task) return null;
    if (Number.isFinite(task.reminderAt) || task.reminderAdvance > 0) {
      return { at: task.reminderAt || 0, advanceMin: task.reminderAdvance || 0 };
    }
    return null;
  }

  function startEpoch(task) {
    if (!task || !task.date) return null;
    const m = /^(\d{2}):(\d{2})$/.exec((task.timeBlock || "").slice(0, 5));
    if (!m) return null;
    const [y, mo, da] = task.date.split("-").map(Number);
    return new Date(y, mo - 1, da, +m[1], +m[2], 0, 0).getTime();
  }
  function dueEpoch(task, rem) {
    if (!rem) return null;
    if (rem.at && !rem.advanceMin) return rem.at;
    const s = startEpoch(task);
    if (s == null) return rem.at || null;
    return rem.advanceMin ? s - rem.advanceMin * 60000 : (rem.at || s);
  }

  /* ---------- LOUD Sound Engine ---------- */
  function ctx() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    return AC ? (audioCtx = new AC()) : null;
  }
  async function unlockAudio() {
    if (unlocked) return true;
    const c = ctx(); if (!c) return false;
    try { if (c.state === "suspended") await c.resume(); } catch {}
    unlocked = c.state === "running";
    return unlocked;
  }

  function ring() {
    if (!prefs.sound) return;
    
    // If your app has its own playAlert, try it first
    if (typeof playAlert === "function") { 
      try { playAlert("reminder"); } catch {} 
    }
    
    const c = ctx(); 
    if (!c) return;
    
    // Force the audio context to wake up
    if (c.state === "suspended") {
      c.resume().catch(() => {});
    }
    
    // Don't play if the browser still refuses
    if (c.state !== "running") return;

    const t0 = c.currentTime + 0.05;
    const g = c.createGain();
    
    // Set to MAX volume (1.0) for the alarm
    g.gain.value = 1.0; 
    g.connect(c.destination);

    // A loud, repeating 3-beep alarm using "square" waves
    const frequencies = [1000, 1200]; 
    for (let i = 0; i < 3; i++) { 
      const startTime = t0 + (i * 0.4); // 0s, 0.4s, 0.8s
      frequencies.forEach((freq, idx) => {
        const o = c.createOscillator();
        o.type = "square"; // Square wave is very loud and piercing
        o.frequency.value = freq + (idx * 100); 
        
        const beepGain = c.createGain();
        beepGain.gain.setValueAtTime(0, startTime);
        beepGain.gain.linearRampToValueAtTime(1.0, startTime + 0.05);
        beepGain.gain.linearRampToValueAtTime(0, startTime + 0.25);
        
        o.connect(beepGain);
        beepGain.connect(g);
        
        o.start(startTime);
        o.stop(startTime + 0.3);
      });
    }
  }

  /* ---------- notifications ---------- */
  const notifOk = () => "Notification" in window;
  const perm    = () => notifOk() ? Notification.permission : "unsupported";

  async function swReady() {
    if (swReg) return swReg;
    if (!("serviceWorker" in navigator)) return null;
    try { swReg = await navigator.serviceWorker.ready; } catch { swReg = null; }
    return swReg;
  }
  async function requestPermission() {
    if (!notifOk()) return "unsupported";
    if (Notification.permission !== "default") return Notification.permission;
    try { return await Notification.requestPermission(); } catch { return Notification.permission; }
  }
  async function notify(task) {
    if (!prefs.notifications) return;
    if (!masterOn()) return;
    if (perm() !== "granted") return;
    const opts = {
      body: task.timeBlock ? "Scheduled " + task.timeBlock.slice(0, 5) : (task.isStat ? "Urgent" : "Task due"),
      tag: "tp-task-" + task.id, renotify: true,
      requireInteraction: !!task.isStat,
      data: { taskId: task.id, url: "./" },
    };
    const reg = await swReady();
    if (reg && reg.showNotification) {
      try { await reg.showNotification("Reminder: " + task.title, opts); return; } catch {}
    }
    try { new Notification("Reminder: " + task.title, opts); } catch {}
  }

  /* ---------- timers ---------- */
  function clearTimer(id) {
    const t = timers.get(id);
    if (t) { clearTimeout(t); timers.delete(id); }
  }
  function armTimer(task, rem) {
    clearTimer(task.id);
    const due = dueEpoch(task, rem);
    if (due == null) return;
    const delta = due - nowMs();
    if (delta <= 0) return;
    timers.set(task.id, setTimeout(() => fire(task.id), Math.min(delta, MAX_TIMER)));
  }

  /* ---------- reconcile (idempotent) ---------- */
  function reconcile() {
    reconcileQueued = false;
    const list = tasks();
    const seen = new Set();
    for (const t of list) {
      const rem = reminderOf(t);
      if (!rem) continue;
      if (!isPending(t)) { clearTimer(t.id); continue; }
      seen.add(t.id);
      const due = dueEpoch(t, rem);
      if (due == null) continue;
      const last = fired[t.id] || 0;
      if (due <= nowMs()) {
        if (last < due && nowMs() - due < GRACE_MS) fire(t.id);
        else if (last < due) { fired[t.id] = nowMs(); jset(FIRED_KEY, fired); }
        continue;
      }
      if (last >= due) continue;
      armTimer(t, rem);
    }
    for (const id of [...timers.keys()]) {
      if (!seen.has(id)) clearTimer(id);
    }
  }
  function queueReconcile() {
    if (reconcileQueued) return;
    reconcileQueued = true;
    Promise.resolve().then(reconcile);
  }

  /* ---------- fire ---------- */
  function fire(taskId) {
    const task = byId(taskId);
    const rem  = reminderOf(task);
    if (!task || !rem || !isPending(task)) { clearTimer(taskId); return; }

    const due = dueEpoch(task, rem);
    if (due == null) { clearTimer(taskId); return; }

    if (nowMs() < due) { armTimer(task, rem); return; }
    if (!masterOn()) return;

    const fresh = jget(FIRED_KEY, {});
    if ((fresh[taskId] || 0) >= due) { clearTimer(taskId); return; }

    fired = Object.assign({}, fresh, { [taskId]: nowMs() });
    jset(FIRED_KEY, fired);
    clearTimer(taskId);

    ring();
    notify(task);
    banner(task);
  }

  /* ---------- banner ---------- */
  let bannerEl = null;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

  function banner(task) {
    dismissBanner();
    const el = document.createElement("div");
    el.className = "tp-reminder-banner";
    el.setAttribute("role", "alert");
    el.innerHTML = `
      <div class="tp-reminder-body">
        <strong>${esc(task.title)}</strong>
        <span>${task.timeBlock ? "Reminder · " + esc(task.timeBlock.slice(0, 5)) : "Reminder"}</span>
      </div>
      <div class="tp-reminder-actions">
        <button type="button" data-act="open">Open</button>
        <button type="button" data-act="done">Done</button>
        <button type="button" data-act="snooze">+10m</button>
        <button type="button" data-act="close" aria-label="Dismiss">×</button>
      </div>`;
    el.querySelector('[data-act="open"]').onclick   = () => { openTaskFromReminder(task.id); dismissBanner(); };
    el.querySelector('[data-act="done"]').onclick   = () => { try { if (typeof toggleTask === "function") toggleTask(task.id); } catch {} dismissBanner(); };
    el.querySelector('[data-act="snooze"]').onclick = () => {
      const base = dueEpoch(task, reminderOf(task)) || nowMs();
      Reminders.set(task.id, { at: base + 60000, advanceMin: 0 });
      dismissBanner();
    };
    el.querySelector('[data-act="close"]').onclick  = dismissBanner;
    document.body.appendChild(el);
    bannerEl = el;
    setTimeout(() => { if (bannerEl === el) dismissBanner(); }, 60000);
  }
  function dismissBanner() { if (bannerEl) { try { bannerEl.remove(); } catch {} bannerEl = null; } }

  /* ---------- open a task (respects upgrade.js preview) ---------- */
  function openTaskFromReminder(id) {
    try {
      if (!byId(id)) return;
      const note = document.querySelector(`.note[data-id="${CSS.escape(id)}"]`);
      if (note) { note.click(); return; }
      if (typeof openEditor === "function") openEditor(id);
    } catch {}
  }

  /* ---------- public API ---------- */
  const Reminders = {
    set(taskId, opts) {
      const task = byId(taskId);
      if (!task) return false;
      const at = (opts && Number.isFinite(opts.at)) ? opts.at : 0;
      const advanceMin = (opts && Number.isInteger(opts.advanceMin) && opts.advanceMin >= 0) ? opts.advanceMin : 0;
      try {
        T().updateTask(taskId, { reminderAt: at || null, reminderAdvance: advanceMin });
        delete fired[taskId]; jset(FIRED_KEY, fired);
        queueReconcile();
        return true;
      } catch { return false; }
    },
    clear(taskId) {
      try { T()?.updateTask(taskId, { reminderAt: null, reminderAdvance: 0 }); } catch {}
      delete fired[taskId]; jset(FIRED_KEY, fired);
      clearTimer(taskId);
    },
    get(taskId) { return reminderOf(byId(taskId)); },
    prefs() { return Object.assign({}, prefs); },
    setPrefs(p) { prefs = Object.assign({}, prefs, p); jset(PREFS_KEY, prefs); queueReconcile(); },
    requestPermission, perm, notifSupported: notifOk,
    async testSound() { const ok = await unlockAudio(); if (ok) ring(); return ok; },
    async testNotification() {
      const p = await requestPermission();
      if (p !== "granted") return p;
      const reg = await swReady();
      if (reg && reg.showNotification) {
        try { await reg.showNotification("TaskPulse test", { body: "Notifications are working.", tag: "tp-test" }); return "granted"; } catch {}
      }
      try { new Notification("TaskPulse test", { body: "Notifications are working.", tag: "tp-test" }); } catch {}
      return "granted";
    },
    unlockAudio, reconcile, openTaskFromReminder,
    _state() { return { fired, prefs, perm: perm(), swReady: !!swReg, armed: [...timers.keys()] }; },
  };
  window.TaskPulseReminders = Reminders;

  /* ---------- SW message → open task ---------- */
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (ev) => {
      const d = ev.data;
      if (!d || d.type !== "tp-reminder-click" || !d.taskId) return;
      openTaskFromReminder(d.taskId);
    });
  }

  /* ---------- cross-tab sync ---------- */
  window.addEventListener("storage", (e) => {
    if (e.key === FIRED_KEY) { fired = jget(FIRED_KEY, {}); }
    if (e.key === PREFS_KEY) { prefs = Object.assign(prefs, jget(PREFS_KEY, {})); queueReconcile(); }
  });

  /* ---------- CSS ---------- */
  if (!document.getElementById("tp-rem-css")) {
    const s = document.createElement("style");
    s.id = "tp-rem-css";
    s.textContent = `
.tp-reminder-banner{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9000;
  display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:14px;
  background:var(--card-bg,#1e293b);color:var(--ink,#f8fafc);border:1px solid var(--card-border,rgba(255,255,255,.14));
  box-shadow:0 18px 40px -14px rgba(0,0,0,.6);max-width:min(620px,calc(100vw - 24px));flex-wrap:wrap}
.tp-reminder-body{display:grid;gap:2px;font-size:.92rem}
.tp-reminder-body span{font-size:.78rem;color:var(--ink-soft,#a3b1c6)}
.tp-reminder-actions{display:flex;gap:6px;margin-left:auto;flex-wrap:wrap}
.tp-reminder-actions button{border:0;border-radius:8px;padding:6px 10px;font-weight:700;cursor:pointer;
  background:color-mix(in srgb,var(--accent,#60a5fa) 22%,transparent);color:inherit;font-size:.8rem}
.tp-reminder-actions button[data-act="close"]{background:transparent;font-size:1.1rem;padding:2px 8px}
@media print{.tp-reminder-banner{display:none}}`;
    document.head.appendChild(s);
  }

  /* ---------- boot ---------- */
  function boot() {
    const s = T();
    if (!s || typeof s.onChange !== "function") { setTimeout(boot, 300); return; }

    s.onChange((ev) => {
      if (!ev) return;
      if (ev.type === "delete" && ev.task && ev.task.id) {
        clearTimer(ev.task.id);
        delete fired[ev.task.id]; jset(FIRED_KEY, fired);
      }
      if ((ev.type === "update" || ev.type === "add") && ev.task && ev.task.id) {
        delete fired[ev.task.id]; jset(FIRED_KEY, fired);
      }
      if (ev.type === "save-error" && typeof toast === "function") {
        try { toast("Couldn't save tasks — storage may be full.", { tone: "alert" }); } catch {}
      }
      queueReconcile();
    });

    swReady().then(reconcile);
    reconcile();

    document.addEventListener("visibilitychange", () => { if (!document.hidden) queueReconcile(); });
    window.addEventListener("focus", queueReconcile);
    window.addEventListener("pageshow", queueReconcile);
    window.addEventListener("online", queueReconcile);

    const unlock = () => { unlockAudio().then((ok) => {
      if (ok) {
        document.removeEventListener("pointerdown", unlock, true);
        document.removeEventListener("keydown", unlock, true);
      }
    }); };
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);

    try {
      const params = new URLSearchParams(location.search);
      const remId = params.get("tp-reminder");
      if (remId) {
        const u = new URL(location.href);
        u.searchParams.delete("tp-reminder");
        history.replaceState({}, "", u);
        setTimeout(() => openTaskFromReminder(remId), 500);
      }
    } catch {}
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();