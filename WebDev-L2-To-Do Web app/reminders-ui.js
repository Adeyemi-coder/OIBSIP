/* TaskPulse — Reminders settings UI + per-task editor row.
   Requires: reminders.js (window.TaskPulseReminders).
   Injects:
     • "Reminders" section into #settings-dialog .settings-form
     • Per-task reminder row into #note-fields (appended; unaffected by reset/write)
     • 🔔 badge on .note cards that have a reminder
   Hooks: wraps window.openEditor to capture the editing task id.
   Safe to load before or after upgrade.js — works with both plain editor
   and upgrade.js's preview → Edit flow. */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const toastSafe = (m) => { try { if (typeof toast === "function") toast(m); } catch {} };

  const toLocalDT = (ms) => {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const stopEnter = (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } };

  /* ============================================================
     PART 1 — Settings section
     ============================================================ */
  function refreshSettingsSection() {
    const R = window.TaskPulseReminders; if (!R) return;
    const master = $("rem-master");
    if (!master) return;   // not mounted yet
    let masterOn = false;
    try { masterOn = typeof settings !== "undefined" && settings && !!settings.reminders; } catch {}
    master.checked = masterOn;
    const p = R.prefs();
    $("rem-sound").checked = !!p.sound;
    $("rem-volume").value = p.volume;

    const perm = R.perm();
    $("rem-perm-status").textContent =
      perm === "granted"  ? "Notifications: allowed" :
      perm === "denied"   ? "Notifications: blocked — enable in your browser's site settings, then reload." :
      perm === "default"  ? "Notifications: not yet requested. Click “Test notification” to enable." :
                            "Notifications: not supported in this browser.";
    $("rem-perm-status").style.color =
      perm === "denied" ? "var(--late, #dc2626)" :
      perm === "granted" ? "var(--ok, #16a34a)" : "";

    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    
    // Fixed the broken ternary logic here
    $("rem-bg-note").textContent =
      standalone ? "Reminders fire while TaskPulse is open or backgrounded." :
      isIOS ? "On iPhone, install TaskPulse to your Home Screen for reliable reminders." :
      "Tip: install TaskPulse to your home screen for reliable reminders on mobile.";
  }

  function mountSettings() {
    const form = document.querySelector("#settings-dialog .settings-form");
    if (!form) { setTimeout(mountSettings, 400); return; }
    if (form.querySelector("#reminders-settings")) return;

    const sec = document.createElement("section");
    sec.className = "settings-section";
    sec.id = "reminders-settings";
    sec.innerHTML = `
      <h3>Reminders</h3>
      <label class="check"><input type="checkbox" id="rem-master"><span>Enable task reminders</span></label>
      <label class="check"><input type="checkbox" id="rem-sound"><span>Play reminder sound</span></label>
      <label class="field"><span class="field-label">Volume</span>
        <input type="range" id="rem-volume" min="0" max="1" step="0.05" value="0.6"></label>
      <p class="meta-line" id="rem-perm-status">Checking…</p>
      <p class="meta-line" id="rem-bg-note"></p>
      <div class="data-actions">
        <button type="button" class="btn btn-glass btn-sm" id="rem-test-notif">Test notification</button>
        <button type="button" class="btn btn-glass btn-sm" id="rem-test-sound">Test sound</button>
      </div>`;
    form.append(sec);

    const master = $("rem-master"), sound = $("rem-sound"), vol = $("rem-volume");

    master.addEventListener("change", () => {
      try {
        if (typeof settings !== "undefined" && settings) {
          settings.reminders = master.checked;
          if (typeof saveSettings === "function") saveSettings();
        }
      } catch {}
      // Ask for permission on enable — but only once, and only if default
      if (master.checked && window.TaskPulseReminders.perm() === "default") {
        window.TaskPulseReminders.requestPermission().then(() => refreshSettingsSection());
      }
      // Re-arm timers so enabling/disabling takes effect immediately
      window.TaskPulseReminders.reconcile();
      refreshSettingsSection();
    });

    sound.addEventListener("change", () => {
      window.TaskPulseReminders.setPrefs({ sound: sound.checked });
    });
    vol.addEventListener("input", () => {
      window.TaskPulseReminders.setPrefs({ volume: +vol.value });
    });

    $("rem-test-notif").addEventListener("click", async () => {
      const R = window.TaskPulseReminders;
      const p = R.perm();
      if (p === "unsupported") { toastSafe("Notifications aren't supported in this browser."); return; }
      if (p === "denied")      { toastSafe("Notifications are blocked. Enable them in your browser's site settings, then reload."); return; }
      const result = await R.testNotification();
      if (result === "granted")      toastSafe("Test notification sent.");
      else if (result === "denied")  toastSafe("Permission was denied.");
      else                            toastSafe("Notification permission: " + result);
      refreshSettingsSection();
    });

    $("rem-test-sound").addEventListener("click", async () => {
      const ok = await window.TaskPulseReminders.testSound();
      if (!ok) toastSafe("Click anywhere on the page first to enable audio playback, then try again.");
    });

    refreshSettingsSection();
    // Re-sync when the dialog opens via any path
    const dlg = $("settings-dialog");
    if (dlg) dlg.addEventListener("click", () => setTimeout(refreshSettingsSection, 50), true);
  }
  mountSettings();

  /* ============================================================
     PART 2 — Per-task reminder row inside #note-fields
     ============================================================ */
  let currentId = null;

  function mountEditorRow() {
    const fields = $("note-fields");
    if (!fields || !fields.children.length) { setTimeout(mountEditorRow, 400); return; }
    if (fields.querySelector("#task-reminder-row")) return;

    const row = document.createElement("div");
    row.id = "task-reminder-row";
    row.className = "field";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Reminder");
    row.innerHTML = `
      <span class="field-label">Reminder</span>
      <div class="time-inputs" style="flex-wrap:wrap">
        <label><span class="visually-hidden">Minutes before start</span>
          <input type="number" id="task-rem-min" min="0" max="1440" step="5"
                 placeholder="min before" autocomplete="off" inputmode="numeric" style="width:8em"></label>
        <span class="time-sep">or</span>
        <label><span class="visually-hidden">Exact time</span>
          <input type="datetime-local" id="task-rem-at"></label>
        <button type="button" class="btn btn-glass btn-sm" id="task-rem-clear">Clear</button>
      </div>`;
    fields.append(row);

    const minInput = row.querySelector("#task-rem-min");
    const atInput  = row.querySelector("#task-rem-at");
    const clearBtn = row.querySelector("#task-rem-clear");

    minInput.addEventListener("keydown", stopEnter);
    atInput.addEventListener("keydown", stopEnter);

    function updateCardBadge(id) {
      const note = document.querySelector(`.note[data-id="${CSS.escape(id)}"]`);
      if (!note) return;
      const has = !!window.TaskPulseReminders.get(id);
      if (has) note.setAttribute("data-has-reminder", "1");
      else note.removeAttribute("data-has-reminder");
    }

    minInput.addEventListener("change", () => {
      if (!currentId) return;
      const n = parseInt(minInput.value, 10);
      if (!isFinite(n) || n < 0) { toastSafe("Enter minutes ≥ 0."); return; }
      atInput.value = "";
      if (window.TaskPulseReminders.set(currentId, { advanceMin: n })) {
        updateCardBadge(currentId);
        toastSafe(n === 0 ? "Reminder set at task start." : `Reminder set ${n} min before.`);
      }
    });

    atInput.addEventListener("change", () => {
      if (!currentId) return;
      const ms = atInput.value ? new Date(atInput.value).getTime() : 0;
      if (!ms) return;
      if (ms <= Date.now()) { toastSafe("That time is in the past."); atInput.value = ""; return; }
      minInput.value = "";
      if (window.TaskPulseReminders.set(currentId, { at: ms, advanceMin: 0 })) {
        updateCardBadge(currentId);
        toastSafe("Reminder time set.");
      }
    });

    clearBtn.addEventListener("click", () => {
      if (!currentId) return;
      window.TaskPulseReminders.clear(currentId);
      minInput.value = ""; atInput.value = "";
      updateCardBadge(currentId);
      toastSafe("Reminder removed.");
    });

    // Populate the row when the editor opens — wrap openEditor once
    if (typeof window.openEditor === "function" && !window.openEditor.__tpRemWrap) {
      const orig = window.openEditor;
      const wrapped = function (id) {
        currentId = id;
        const result = orig.apply(this, arguments);
        try {
          const task = window.TaskPulseReminders && store && store.getTask ? store.getTask(id) : null;
          if (!task) { minInput.value = ""; atInput.value = ""; }
          else {
            minInput.value = task.reminderAdvance > 0 ? String(task.reminderAdvance) : "";
            atInput.value  = task.reminderAt ? toLocalDT(task.reminderAt) : "";
          }
        } catch {}
        return result;
      };
      wrapped.__tpRemWrap = true;
      window.openEditor = wrapped;
    }
  }
  mountEditorRow();

  /* ============================================================
     PART 3 — 🔔 badge on note cards
     ============================================================ */
  function syncCards() {
    const R = window.TaskPulseReminders;
    if (!R) return;
    document.querySelectorAll(".note[data-id]").forEach((card) => {
      if (R.get(card.dataset.id)) card.setAttribute("data-has-reminder", "1");
      else card.removeAttribute("data-has-reminder");
    });
  }

  document.addEventListener("taskpulse:rendered", syncCards);

  const board = $("board");
  if (board) new MutationObserver(syncCards).observe(board, { childList: true, subtree: true });

  try {
    if (typeof store !== "undefined" && store && typeof store.onChange === "function") {
      store.onChange((ev) => {
        if (!ev) return;
        if (ev.type === "update" || ev.type === "add" || ev.type === "restore" || ev.type === "delete" || ev.type === "external") {
          Promise.resolve().then(syncCards);
        }
      });
    }
  } catch {}

  syncCards();

  /* ============================================================
     PART 4 — CSS (section layout + 🔔 badge)
     ============================================================ */
  if (!document.getElementById("tp-rem-ui-css")) {
    const style = document.createElement("style");
    style.id = "tp-rem-ui-css";
    style.textContent = `
#reminders-settings .data-actions{display:flex;flex-wrap:wrap;gap:8px}
#reminders-settings .meta-line{white-space:normal}
#task-reminder-row .time-inputs{gap:8px;align-items:center}
#task-reminder-row input[type="number"],
#task-reminder-row input[type="datetime-local"]{
  padding:8px 10px;border-radius:10px;border:1.5px solid var(--input-border,#334155);
  background:var(--input-bg,#0f172a);color:inherit;font:inherit;font-size:14px;
}
[data-has-reminder="1"] .note-time::after{content:" 🔔";font-size:.85em;opacity:.75}
@media(max-width:520px){
  #task-reminder-row .time-inputs{flex-direction:column;align-items:stretch}
  #task-reminder-row .time-sep{text-align:center}
}`;
    document.head.appendChild(style);
  }

  /* ============================================================
     PART 5 — REMOVE NTFY (Phone Notifications) Completely
     ============================================================ */
  function destroyNtfy() {
    // 1. Force the setting to OFF in local storage so no network requests are made
    try {
      if (typeof settings !== "undefined" && settings) {
        if (settings.phone || settings.phoneTopic) {
          settings.phone = false;
          settings.phoneTopic = "";
          if (typeof saveSettings === "function") saveSettings();
        }
      }
    } catch {}

    // 2. Hunt down the UI box in the settings dialog and rip it out
    const form = document.querySelector("#settings-dialog .settings-form");
    if (form) {
      // Find labels or sections containing the ntfy text
      Array.from(form.querySelectorAll(".settings-section, section, div")).forEach((el) => {
        if (el.textContent.includes("Send reminders to my phone") || 
            el.textContent.includes("Install the free ntfy app") ||
            el.textContent.includes("Subscribe to the topic")) {
          el.remove();
        }
      });
    }
  }

  // Run immediately, and then again after a delay in case the other script (mobile.js) loads late
  destroyNtfy();
  setTimeout(destroyNtfy, 1000);
  setTimeout(destroyNtfy, 3000);

})();