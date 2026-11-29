/**
 * TaskPulse - share.js  (load AFTER app.js, upgrade.js and extras.js)
 * "Share on WhatsApp": a clean, WhatsApp-formatted handover (Healthcare) or daily summary (Flow).
 * Review and edit the message first, then send it to a colleague or a ward group.
 */
(() => {
  "use strict";

  const actions = document.querySelector(".report-actions");
  if (!actions) return;

  const WA_MAX = 5500;                       // longest message that is safe inside a wa.me link
  const PREF_KEY = "taskpulse:share:v1";
  const prefs = { detail: true, done: true, link: true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY) || "{}")); } catch { /* defaults */ }
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* blocked */ } };

  const isGeneral = () => settings.mode !== "clinical";
  // WhatsApp treats * _ ~ ` as formatting, so keep them out of user text.
  const clean = (s) => String(s || "").replace(/[*~`]/g, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const shortDay = (key) => (parseDateKey(key) ?? new Date()).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

  /* ---------- The message ---------- */
  function buildMessage(opt) {
    const g = isGeneral(), date = state.viewDate;
    const tasks = store.getTasks();
    const sameDay = (iso) => Boolean(iso) && toDateKey(new Date(iso)) === date;
    const byTime = (a, b) => a.date.localeCompare(b.date) || startKey(a).localeCompare(startKey(b)) || a.createdAt.localeCompare(b.createdAt);

    const doneAll = tasks.filter((t) => t.status === STATUS.COMPLETED && sameDay(t.completedAt))
      .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    const open = tasks.filter((t) => t.status === STATUS.PENDING && t.date <= date).sort(byTime);
    const statOpen = open.filter((t) => t.isStat);
    const otherOpen = open.filter((t) => !t.isStat);
    const later = tasks.filter((t) => t.status === STATUS.PENDING && t.date > date).length;

    const line = (t, detail) => {
      let s = `• ${t.timeBlock ? `${t.timeBlock.replace("-", "–")} ` : ""}${clean(t.title)}`;
      if (t.contextTag) s += ` _(${clean(t.contextTag)})_`;
      if (t.assignee && t.assignee !== "Me") s += ` → ${clean(t.assignee)}`;
      if (t.status === STATUS.PENDING && t.date < date) s += ` ↻ ${shortDay(t.date)}`;
      const rows = [s];
      if (detail) {
        t.checklist.filter((i) => !i.done).forEach((i) => rows.push(`   ◻ ${clean(i.text)}`));
        const finished = t.checklist.filter((i) => i.done).length;
        if (finished) rows.push(`   _${finished}/${t.checklist.length} steps done_`);
        if (t.notes) rows.push(`   📝 ${clean(t.notes).slice(0, 200)}`);
      }
      return rows.join("\n");
    };
    const section = (head, list, detail) => (list.length ? [head, ...list.map((t) => line(t, detail)), ""] : []);

    const from = clean(settings.name);
    const shift = !g && settings.shift ? ` · ${clean(settings.shift)} shift` : "";
    const out = [g ? "*📋 DAILY SUMMARY*" : "*🩺 SHIFT HANDOVER*", `_${shortDay(date)}${shift}_`];
    if (from) out.push(`From: ${from}`);
    out.push("", `${doneAll.length} done · ${open.length} open${statOpen.length ? ` · ${statOpen.length} ${g ? "urgent" : "STAT"}` : ""}${later ? ` · ${later} later` : ""}`, "");
    out.push(...section(`🔴 *${g ? "Urgent" : "STAT: needs action first"} (${statOpen.length})*`, statOpen, opt.detail));
    out.push(...section(`🟡 *Still open (${otherOpen.length})*`, otherOpen, opt.detail));
    if (opt.done) out.push(...section(`✅ *Done (${doneAll.length})*`, doneAll, false));
    if (!open.length && !doneAll.length) out.push("No tasks recorded for this day.", "");

    const publicLink = /^https?:$/.test(location.protocol) && !/^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);
    out.push(opt.link && publicLink ? `_Sent from TaskPulse_ ${location.href.split("#")[0]}` : "_Sent from TaskPulse_");
    return out.join("\n");
  }

  /* ---------- Dialog ---------- */
  const dlg = document.createElement("dialog");
  dlg.className = "dialog share-dialog";
  dlg.setAttribute("aria-labelledby", "share-title");
  dlg.innerHTML =
    '<div class="dialog-head"><h2 id="share-title">Share on WhatsApp</h2>' +
    '<button type="button" class="icon-btn" data-share-close aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
    '<div class="dialog-body">' +
    '<p class="share-privacy" id="share-privacy" hidden>Use bed numbers or initials. Don\'t put full patient names in tasks you share.</p>' +
    '<div class="share-opts">' +
    '<label class="check"><input type="checkbox" id="share-detail"><span>Include steps and notes</span></label>' +
    '<label class="check"><input type="checkbox" id="share-done"><span>Include completed tasks</span></label>' +
    '<label class="check"><input type="checkbox" id="share-link"><span>Add a link to TaskPulse</span></label>' +
    '</div>' +
    '<label class="field"><span class="field-label">Message (you can edit it)</span><textarea id="share-text" rows="12" spellcheck="false"></textarea></label>' +
    '<p class="share-count" id="share-count"></p>' +
    '<label class="field"><span class="field-label">Send to a number (optional)</span>' +
    '<input type="tel" id="share-phone" inputmode="tel" placeholder="2348012345678" autocomplete="off"></label>' +
    '<p class="share-hint" id="share-hint">Leave the number empty to pick a person or a group inside WhatsApp.</p>' +
    '</div>' +
    '<div class="dialog-foot"><button type="button" class="btn btn-glass btn-sm" id="share-copy">Copy</button>' +
    '<button type="button" class="btn btn-glass btn-sm" id="share-native" hidden>Share…</button><span class="spacer"></span>' +
    '<button type="button" class="btn btn-ghost btn-sm" data-share-close>Cancel</button>' +
    '<button type="button" class="btn btn-wa btn-sm" id="share-send">Send on WhatsApp</button></div>';
  document.body.append(dlg);

  const $s = (id) => dlg.querySelector(`#${id}`);
  const ta = $s("share-text"), phone = $s("share-phone"), hint = $s("share-hint"), sendBtn = $s("share-send");
  const HINT = "Leave the number empty to pick a person or a group inside WhatsApp.";

  function tooLong() { return encodeURIComponent(ta.value).length > WA_MAX; }

  function refreshMeta() {
    $s("share-count").textContent = `${ta.value.length} characters`;
    sendBtn.textContent = tooLong() ? "Copy & open WhatsApp" : "Send on WhatsApp";
    if (tooLong()) hint.textContent = "This message is too long for a direct link. It will be copied; paste it into the chat. Or turn off steps and notes.";
    else if (hint.dataset.error !== "1") hint.textContent = HINT;
  }

  function regenerate() {
    prefs.detail = $s("share-detail").checked;
    prefs.done = $s("share-done").checked;
    prefs.link = $s("share-link").checked;
    savePrefs();
    ta.value = buildMessage(prefs);
    refreshMeta();
  }

  /** International digits only, e.g. 2348012345678. Returns "" (none), a number, or false (invalid). */
  function readNumber() {
    const raw = phone.value.trim();
    hint.dataset.error = "";
    if (!raw) return "";
    const digits = raw.replace(/\D/g, "");
    if ((!raw.startsWith("+") && digits.startsWith("0")) || digits.length < 8 || digits.length > 15) {
      hint.dataset.error = "1";
      hint.textContent = "Use the international format with no leading 0, e.g. 2348012345678.";
      phone.focus();
      return false;
    }
    return digits;
  }

  function open() {
    $s("share-title").textContent = isGeneral() ? "Share your daily summary" : "Share handover on WhatsApp";
    $s("share-privacy").hidden = isGeneral();
    $s("share-detail").checked = prefs.detail;
    $s("share-done").checked = prefs.done;
    $s("share-link").checked = prefs.link;
    $s("share-native").hidden = typeof navigator.share !== "function";
    hint.dataset.error = "";
    regenerate();
    if (!dlg.open) dlg.showModal();
  }

  ["share-detail", "share-done", "share-link"].forEach((id) => $s(id).addEventListener("change", regenerate));
  ta.addEventListener("input", refreshMeta);
  phone.addEventListener("input", () => { hint.dataset.error = ""; refreshMeta(); });

  dlg.querySelectorAll("[data-share-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  $s("share-copy").addEventListener("click", async () => {
    try { await copyText(ta.value); toast("Message copied."); } catch { toast("Couldn't copy. Select the text and copy it."); }
  });

  $s("share-native").addEventListener("click", async () => {
    try { await navigator.share({ text: ta.value }); dlg.close(); } catch { /* cancelled */ }
  });

  sendBtn.addEventListener("click", async () => {
    const text = ta.value.trim();
    if (!text) return;
    const number = readNumber();
    if (number === false) return;
    const base = `https://wa.me/${number}`;
    const encoded = encodeURIComponent(text);
    if (encoded.length > WA_MAX) {
      try { await copyText(text); toast("Copied. Paste it into the WhatsApp chat."); } catch { toast("Couldn't copy. Select the text and copy it first."); return; }
      window.open(base, "_blank", "noopener");
    } else {
      window.open(`${base}?text=${encoded}`, "_blank", "noopener");
    }
    dlg.close();
  });

  /* ---------- The button ---------- */
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "share-whatsapp";
  btn.className = "btn btn-wa";
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.7-5.2A8.5 8.5 0 1 1 21 12z"/></svg> <span>Share on WhatsApp</span>';
  btn.addEventListener("click", open);
  const copyBtn = document.getElementById("copy-report");
  if (copyBtn) copyBtn.after(btn); else actions.prepend(btn);

  window.taskpulseShare = { open, buildMessage: (o) => buildMessage({ ...prefs, ...o }) };
})();