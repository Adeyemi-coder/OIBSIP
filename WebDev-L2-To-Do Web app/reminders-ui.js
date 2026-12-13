/* TaskPulse — Reminders settings UI + per-task editor row. */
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

  function refreshSettingsSection() {
    const R = window.TaskPulseReminders; if (!R) return;
    const master = $("rem-master");
    if (!master) return; 
    let masterOn = false;
    try { masterOn = typeof settings !== "undefined" && settings && !!settings.reminders; } catch {}
    master.checked = masterOn;
    
    const p = R.prefs();
    if ($("rem-sound")) $("rem-sound").checked = !!p.sound;
    if ($("rem-volume")) $("rem-volume").value = p.volume;

    const perm = R.perm();
    const statusEl = $("rem-perm-status");
    if (statusEl) {
      statusEl.textContent =
        perm === "granted"  ? "Notifications: allowed" :
        perm === "denied"   ? "Notifications: blocked — enable in your browser's site settings, then reload." :
        perm === "default"  ? "Notifications: not yet requested. Click “Test notification” to enable." :
                              "Notifications: not supported in this browser.";
      statusEl.style.color =
        perm === "denied" ? "var(--late, #dc2626)" :
        perm === "granted" ? "var(--ok, #16a34a)" : "";
    }

    const bgNote = $("rem-bg-note");
    if (bgNote) {
      const standalone = window.matchMedia("(display-mode: standalone)").matches;
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      bgNote.textContent =
        standalone ? "Reminders fire while TaskPulse is open or backgrounded." :
        isIOS ? "On iPhone, install TaskPulse to your Home Screen for reliable reminders." :
        "Tip: install TaskPulse to your home screen for reliable reminders on mobile.";
    }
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
        <input type="range" id="rem-volume" min="0" max="1" step="0.05" value="0.8"></label>
      <p class="meta-line" id="rem-perm-status">Checking…</p>
      <p class="meta-line" id="rem-bg-note"></p>
      <div class="data-actions">
        <button type="button" class="btn btn-glass btn-sm" id="rem-test-notif">Test notification</button>
        <button type="button" class="btn btn-glass btn-sm" id="rem-test-sound">Test sound</button>
        <button type="button" class="btn btn-glass btn-sm" id="rem-test-full">Test full reminder (10s)</button>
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
      if (master.checked && window.TaskPulseReminders.perm() === "default") {
        window.TaskPulseReminders.requestPermission().then(() => refreshSettingsSection());
      }
      window.TaskPulseReminders.reconcile();
      refreshSettingsSection();
    });

    sound.addEventListener("change", () => window.TaskPulseReminders.setPrefs({ sound: sound.checked }));
    vol.addEventListener("input", () => window.TaskPulseReminders.setPrefs({ volume: +vol.value }));

    $("rem-test-notif").addEventListener("click", async () => {
      const R = window.TaskPulseReminders;
      const p = R.perm();
      if (p === "unsupported") { toastSafe("Notifications aren't supported in this browser."); return; }
      if (p === "denied")      { toastSafe("Notifications are blocked. Enable them in your browser's site settings, then reload."); return; }
      const result = await R.testNotification();
      if (result === "granted")      toastSafe("Test notification sent.");
      else if (result === "denied")  toastSafe("Permission was denied.");
      else if (result === "failed")  toastSafe("Allowed, but the browser refused to show it. Open the site over https or localhost.");
      else                            toastSafe("Notification permission: " + result);
      refreshSettingsSection();
    });

    // End-to-end: alarm + notification + banner after 10 s, even if the master switch is off.
    $("rem-test-full").addEventListener("click", async () => {
      const R = window.TaskPulseReminders;
      await R.unlockAudio();
      if (R.perm() === "default") await R.requestPermission();
      R.testFire(10);
      toastSafe("Test reminder in 10 seconds. Switch to another tab to test the pop-up.");
      refreshSettingsSection();
    });

    $("rem-test-sound").addEventListener("click", async () => {
      const ok = await window.TaskPulseReminders.testSound();
      if (!ok) toastSafe("Click anywhere on the page first to enable audio playback, then try again.");
    });

    refreshSettingsSection();
    const dlg = $("settings-dialog");
    if (dlg) dlg.addEventListener("click", () => setTimeout(refreshSettingsSection, 50), true);
  }
  mountSettings();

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
      <span class="field-label">Custom Reminder (Optional)</span>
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
      document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach(card => {
        const rem = window.TaskPulseReminders.get(id);
        // Only show bell if user set a custom reminder
        if (rem && rem.isCustom) card.setAttribute("data-has-reminder", "1");
        else card.removeAttribute("data-has-reminder");
      });
    }

    minInput.addEventListener("change", () => {
      if (!currentId) return;
      if (minInput.value === "") {
        window.TaskPulseReminders.clear(currentId);
        updateCardBadge(currentId);
        return;
      }
      const n = parseInt(minInput.value, 10);
      if (!isFinite(n) || n < 0) { toastSafe("Enter minutes ≥ 0."); return; }
      atInput.value = "";
      if (n === 0) {
        // 0 min before == the default reminder at start time, so no custom reminder to store.
        window.TaskPulseReminders.clear(currentId);
        window.TaskPulseReminders.set(currentId, { advanceMin: 0 });
        updateCardBadge(currentId);
        toastSafe("Reminder at task start (default).");
        return;
      }
      if (window.TaskPulseReminders.set(currentId, { advanceMin: n })) {
        updateCardBadge(currentId);
        let hasTime = true;
        try { const t = store.getTask(currentId); hasTime = !!(t && t.timeBlock); } catch {}
        toastSafe(hasTime ? `Reminder set ${n} min before.`
                          : `Saved, but this task has no start time yet, so ${n} min before has nothing to count from. Add a time, or use "Exact time".`);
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
      toastSafe("Custom reminder cleared. (Default at start time is still active).");
    });

    function fillFromTask(id) {
      try {
        const task = id && store && store.getTask ? store.getTask(id) : null;
        if (!task) { minInput.value = ""; atInput.value = ""; return; }
        minInput.value = task.reminderAdvance > 0 ? String(task.reminderAdvance) : "";
        atInput.value  = task.reminderAt ? toLocalDT(task.reminderAt) : "";
      } catch {}
    }

    // Fallback: if openEditor isn't a window property (const/arrow/module scope) the wrapper
    // below never installs and currentId stays null, so every reminder field silently did nothing.
    // Track the clicked card instead.
    document.addEventListener("click", (e) => {
      const card = e.target.closest && e.target.closest(".note[data-id], .wk-card[data-id]");
      if (!card) return;
      currentId = card.dataset.id;
      setTimeout(() => fillFromTask(currentId), 0);
    }, true);

    if (typeof window.openEditor === "function" && !window.openEditor.__tpRemWrap) {
      const orig = window.openEditor;
      const wrapped = function (id) {
        currentId = id;
        const result = orig.apply(this, arguments);
        fillFromTask(id);
        return result;
      };
      wrapped.__tpRemWrap = true;
      window.openEditor = wrapped;
    }
  }
  mountEditorRow();

  function syncCards() {
    const R = window.TaskPulseReminders;
    if (!R) return;
    document.querySelectorAll(".note[data-id], .wk-card[data-id]").forEach((card) => {
      const rem = R.get(card.dataset.id);
      if (rem && rem.isCustom) card.setAttribute("data-has-reminder", "1");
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
[data-has-reminder="1"] .note-time::after{content:" 🔔";font-size:.85em;opacity:.85;margin-left:4px}
[data-has-reminder="1"] .wk-meta::after{content:" 🔔";font-size:.85em;opacity:.85;margin-left:4px}
@media(max-width:520px){
  #task-reminder-row .time-inputs{flex-direction:column;align-items:stretch}
  #task-reminder-row .time-sep{text-align:center}
}`;
    document.head.appendChild(style);
  }

  function destroyNtfy() {
    try {
      if (typeof settings !== "undefined" && settings) {
        if (settings.phone || settings.phoneTopic) {
          settings.phone = false;
          settings.phoneTopic = "";
          if (typeof saveSettings === "function") saveSettings();
        }
      }
    } catch {}

    // Only remove the leaf phone/ntfy <section>. The old version also matched every wrapper
    // <div>, and a wrapper's textContent includes the ntfy text, so it could delete the whole
    // settings form (including the new Reminders section).
    const form = document.querySelector("#settings-dialog .settings-form");
    if (form) {
      const phrases = ["Send reminders to my phone", "Install the free ntfy app", "Subscribe to the topic"];
      Array.from(form.querySelectorAll(".settings-section, section")).forEach((el) => {
        if (el.id === "reminders-settings" || el.querySelector("#reminders-settings")) return;
        if (el.querySelector(".settings-section, section")) return; // not a leaf
        if (phrases.some((p) => el.textContent.includes(p))) el.remove();
      });
    }
  }
  destroyNtfy();
  setTimeout(destroyNtfy, 1000);
  setTimeout(destroyNtfy, 3000);

})();