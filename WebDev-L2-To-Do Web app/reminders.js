/* TaskPulse — Reminder engine v5. */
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
  let prefs    = Object.assign({ sound: true, volume: 0.8, notifications: true }, jget(PREFS_KEY, {}));
  const timers = new Map();
  let swReg    = null;
  let audioCtx = null;
  let unlocked = false;
  let reconcileQueued = false;

  function T() { try { return (typeof store !== "undefined") ? store : null; } catch { return null; } }
  const tasks  = () => { const s = T(); return s && s.getTasks ? s.getTasks() : []; };
  const byId   = (id) => { const s = T(); return s && s.getTask ? s.getTask(id) : tasks().find((t) => t && t.id === id); };
  const isPending = (t) => t && String(t.status).toLowerCase() === "pending";
  const masterOn  = () => typeof settings !== "undefined" && settings && settings.reminders;

  function startEpoch(task) {
    if (!task || !task.date) return null;
    const m = /^(\d{2}):(\d{2})$/.exec((task.timeBlock || "").slice(0, 5));
    if (!m) return null;
    const [y, mo, da] = task.date.split("-").map(Number);
    return new Date(y, mo - 1, da, +m[1], +m[2], 0, 0).getTime();
  }

  function reminderOf(task) {
    if (!task) return null;
    
    // -1 means the user clicked "Clear" on a custom reminder. No bell, no alarm.
    if (task.reminderAdvance === -1) return null;
    
    // Custom reminder (user typed a number or set a date)
    if (Number.isFinite(task.reminderAt) || task.reminderAdvance > 0) {
      return { at: task.reminderAt || 0, advanceMin: task.reminderAdvance || 0, isCustom: true };
    }
    
    // Default reminder (fires exactly at start time, NO bell)
    const s = startEpoch(task);
    if (s) return { at: s, advanceMin: 0, isCustom: false };
    
    return null;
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
    try { 
      if (c.state === "suspended") await c.resume(); 
      const buffer = c.createBuffer(1, 1, 22050);
      const source = c.createBufferSource();
      source.buffer = buffer;
      source.connect(c.destination);
      source.start(0);
    } catch {}
    unlocked = c.state === "running";
    return unlocked;
  }

  function ring() {
    if (!prefs.sound) return;
    if (typeof playAlert === "function") { try { playAlert("reminder"); } catch {} }
    
    try { if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 250]); } catch {}

    const c = ctx();
    if (!c) return;
    if (c.state === "suspended") { c.resume().catch(() => {}); }
    if (c.state !== "running") return;

    const t0 = c.currentTime + 0.05;
    const g = c.createGain();
    // Two square waves are summed per beep, so halve it to avoid clipping at 100%.
    // (The volume slider was saved but never applied before.)
    const vol = Math.min(1, Math.max(0, Number(prefs.volume)));
    g.gain.value = (Number.isFinite(vol) ? vol : 0.8) * 0.5;
    g.connect(c.destination);

    const frequencies = [1000, 1200]; 
    for (let i = 0; i < 3; i++) { 
      const startTime = t0 + (i * 0.4); 
      frequencies.forEach((freq, idx) => {
        const o = c.createOscillator();
        o.type = "square"; 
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

  /* ---------- Notifications ---------- */
  const notifOk = () => "Notification" in window;
  const perm    = () => notifOk() ? Notification.permission : "unsupported";

  // `serviceWorker.ready` NEVER resolves when no worker is registered (file://, failed
  // registration, SW disabled). Awaiting it bare froze every notification, so we only
  // wait if a registration exists, and never for more than 2 seconds.
  async function swReady() {
    if (swReg) return swReg;
    if (!("serviceWorker" in navigator)) return null;
    try {
      const existing = navigator.serviceWorker.getRegistration
        ? await navigator.serviceWorker.getRegistration() : null;
      const ready = navigator.serviceWorker.ready;
      const reg = await Promise.race([
        ready,
        new Promise((res) => setTimeout(() => res(existing || null), existing ? 2000 : 150)),
      ]);
      swReg = reg || null;
    } catch { swReg = null; }
    return swReg;
  }
  async function requestPermission() {
    if (!notifOk()) return "unsupported";
    if (Notification.permission !== "default") return Notification.permission;
    try { return await Notification.requestPermission(); } catch { return Notification.permission; }
  }
  async function notify(task, isLate, force) {
    if (!force) {
      if (!prefs.notifications) return;
      if (!masterOn()) return;
    }
    if (perm() !== "granted") return;
    const opts = {
      body: isLate ? "This task is now late." : (task.timeBlock ? "Scheduled " + task.timeBlock.slice(0, 5) : (task.isStat ? "Urgent" : "Task due")),
      tag: "tp-task-" + task.id, renotify: true,
      requireInteraction: !!task.isStat,
      data: { taskId: task.id, url: "./" },
      icon: "./icons/icon-192.png", badge: "./icons/favicon-48.png",
    };
    const reg = await swReady();
    if (reg && reg.showNotification) {
      try { await reg.showNotification((isLate ? "Late: " : "Reminder: ") + task.title, opts); return; } catch {}
    }
    try { new Notification((isLate ? "Late: " : "Reminder: ") + task.title, opts); } catch {}
  }

  /* ---------- Timers ---------- */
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
        // If the due time was within the last 2 hours, fire it now (even if late)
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

    const isLate = due < nowMs() - 60000; // More than 1 min past due = Late
    ring();
    notify(task, isLate);
    banner(task, isLate);
  }

  let bannerEl = null;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

  function banner(task, isLate, isTest) {
    dismissBanner();
    const el = document.createElement("div");
    el.className = "tp-reminder-banner";
    el.setAttribute("role", "alert");
    el.innerHTML = `
      <div class="tp-reminder-body">
        <strong>${esc(task.title)}</strong>
        <span>${isLate ? "⚠️ Task is late!" : (task.timeBlock ? "Reminder · " + esc(task.timeBlock.slice(0, 5)) : "Reminder")}</span>
      </div>
      <div class="tp-reminder-actions">
        <button type="button" data-act="open">Open</button>
        <button type="button" data-act="done">Done</button>
        <button type="button" data-act="snooze">+10m</button>
        <button type="button" data-act="close" aria-label="Dismiss">×</button>
      </div>`;
    if (isTest) el.querySelectorAll('[data-act="open"],[data-act="done"],[data-act="snooze"]').forEach((b) => b.remove());
    const openBtn = el.querySelector('[data-act="open"]'), doneBtn = el.querySelector('[data-act="done"]'), snoozeBtn = el.querySelector('[data-act="snooze"]');
    if (openBtn) openBtn.onclick = () => { openTaskFromReminder(task.id); dismissBanner(); };
    if (doneBtn) doneBtn.onclick = () => { try { if (typeof toggleTask === "function") toggleTask(task.id); } catch {} dismissBanner(); };
    if (snoozeBtn) snoozeBtn.onclick = () => {
      // The button says +10m: snooze from NOW, not from the original due time
      // (the old code added only 60 000 ms = 1 minute to the due time).
      Reminders.set(task.id, { at: nowMs() + 10 * 60000, advanceMin: 0 });
      dismissBanner();
    };
    el.querySelector('[data-act="close"]').onclick  = dismissBanner;
    document.body.appendChild(el);
    bannerEl = el;
    setTimeout(() => { if (bannerEl === el) dismissBanner(); }, 60000);
  }
  function dismissBanner() { if (bannerEl) { try { bannerEl.remove(); } catch {} bannerEl = null; } }

  function openTaskFromReminder(id) {
    try {
      if (!byId(id)) return;
      const note = document.querySelector(`.note[data-id="${CSS.escape(id)}"], .wk-card[data-id="${CSS.escape(id)}"]`);
      if (note) { note.click(); return; }
      if (typeof openEditor === "function") openEditor(id);
    } catch {}
  }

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
      try { T()?.updateTask(taskId, { reminderAt: null, reminderAdvance: -1 }); } catch {}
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
      try { new Notification("TaskPulse test", { body: "Notifications are working.", tag: "tp-test" }); return "granted"; } catch {}
      return "failed"; // permission is fine but the browser refused to show it
    },
    /** End-to-end check: after `sec` seconds rings, notifies and shows the banner, ignoring the master switch. */
    testFire(sec = 10) {
      const task = { id: "tp-test-task", title: "Test reminder", timeBlock: "", isStat: false };
      setTimeout(() => { ring(); notify(task, false, true); banner(task, false, true); }, Math.max(1, sec) * 1000);
      return sec;
    },
    /** Run TaskPulseReminders.diagnose() in the console to see exactly why a reminder is or isn't firing. */
    async diagnose() {
      const reg = await swReady();
      const now = nowMs();
      const rows = tasks().filter((t) => isPending(t)).map((t) => {
        const rem = reminderOf(t); const due = dueEpoch(t, rem);
        return {
          title: t.title, date: t.date, time: t.timeBlock || "(none)",
          custom: !!(rem && rem.isCustom),
          due: due ? new Date(due).toLocaleString() : "NEVER (needs a start time or exact reminder time)",
          inMin: due ? Math.round((due - now) / 60000) : null,
          armed: timers.has(t.id), alreadyFired: (fired[t.id] || 0) >= (due || Infinity),
        };
      });
      const info = {
        masterSwitch: !!masterOn(), notificationPermission: perm(), serviceWorker: !!reg,
        audio: audioCtx ? audioCtx.state : "not created yet (click/tap the page once)",
        secureContext: window.isSecureContext, origin: location.origin, prefs,
      };
      console.log("TaskPulse reminders:", info); console.table(rows);
      return { info, rows };
    },
    unlockAudio, reconcile, openTaskFromReminder,
    _state() { return { fired, prefs, perm: perm(), swReady: !!swReg, armed: [...timers.keys()] }; },
  };
  window.TaskPulseReminders = Reminders;

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (ev) => {
      const d = ev.data;
      if (!d || d.type !== "tp-reminder-click" || !d.taskId) return;
      openTaskFromReminder(d.taskId);
    });
  }

  window.addEventListener("storage", (e) => {
    if (e.key === FIRED_KEY) { fired = jget(FIRED_KEY, {}); }
    if (e.key === PREFS_KEY) { prefs = Object.assign(prefs, jget(PREFS_KEY, {})); queueReconcile(); }
  });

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
@media(max-width:760px){.tp-reminder-banner{bottom:calc(88px + env(safe-area-inset-bottom,0px))}}
@media print{.tp-reminder-banner{display:none}}`;
    document.head.appendChild(s);
  }

  function boot() {
    const s = T();
    if (!s || typeof s.onChange !== "function") { setTimeout(boot, 300); return; }

    s.onChange((ev) => {
      if (!ev) return;
      if (ev.type === "delete" && ev.task && ev.task.id) {
        clearTimer(ev.task.id);
        delete fired[ev.task.id]; jset(FIRED_KEY, fired);
      }
      // NOTE: we deliberately do NOT clear `fired` on every update. Editing a note,
      // ticking a checklist item or dragging a card is an "update", and clearing the
      // record there made an already-fired reminder ring again. Rescheduling is handled
      // by reconcile(): a new, later due time is greater than the stored fired time.
      if (ev.type === "save-error" && typeof toast === "function") {
        try { toast("Couldn't save tasks — storage may be full.", { tone: "alert" }); } catch {}
      }
      queueReconcile();
    });

    swReady().then(reconcile);
    reconcile();
    // Safety net: timers are throttled or skipped when the laptop sleeps or the tab is
    // backgrounded, so also re-check every 20 s (cheap; fire() de-duplicates).
    setInterval(queueReconcile, 20000);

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