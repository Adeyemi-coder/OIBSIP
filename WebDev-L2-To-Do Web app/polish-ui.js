/**
 * TaskPulse - polish-ui.js  (phones only, load after mobile.js)
 *  - swipe a note right to finish it, left to delete it (the Undo toast still appears)
 *  - floating buttons fade away while you scroll, so they never sit on a note's buttons
 * Delete this file (and polish-ui.css) to undo it.
 */
(() => {
  "use strict";
  const mq = window.matchMedia("(max-width: 760px)");

  /* ---------- fade floating buttons while scrolling ---------- */
  let scrollTimer = 0;
  window.addEventListener("scroll", () => {
    if (!mq.matches) return;
    document.body.classList.add("is-scrolling");
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => document.body.classList.remove("is-scrolling"), 450);
  }, { passive: true });

  /* ---------- Ken moves into the "More" menu on phones (no floating button to collide with notes) ---------- */
  const sheet = document.querySelector(".more-sheet");
  if (sheet) {
    const addKen = () => {
      if (sheet.hidden || sheet.querySelector("[data-ken]")) return;
      const first = sheet.querySelector("button");
      if (!first || typeof (window.ken && window.ken.open) !== "function") return;
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "menuitem"); b.dataset.ken = "1";
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Ask Ken (voice)</span>';
      b.addEventListener("click", () => {
        sheet.hidden = true;
        const more = document.querySelector(".more-btn"); if (more) more.setAttribute("aria-expanded", "false");
        window.ken.open();
      });
      first.before(b);
    };
    new MutationObserver(addKen).observe(sheet, { attributes: true, attributeFilter: ["hidden"], childList: true });
  }

  /* ---------- swipe actions ---------- */
  const board = document.getElementById("board");
  if (!board) return;
  const THRESHOLD = 90, HINT = 24;
  let st = null, swallowClick = 0;

  const reset = (note) => {
    note.classList.remove("is-swiping");
    note.style.removeProperty("--sx");
    delete note.dataset.swipe;
  };

  board.addEventListener("pointerdown", (e) => {
    if (!mq.matches || e.pointerType !== "touch") return;
    const note = e.target.closest(".note");
    if (!note || note.classList.contains("is-preview") || note.classList.contains("is-leaving")) return;
    if (e.target.closest("button, a, input, select, textarea, .note-actions")) return;
    e.stopPropagation();           // on a phone a sideways touch is a swipe, not "drag the note around"
    st = { note, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dir: null };
  }, true);

  board.addEventListener("pointermove", (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (st.dir === null) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { st = null; return; }   // it is a scroll
      if (Math.abs(dx) < 10) return;
      st.dir = "h";
      st.note.classList.add("is-swiping");
      try { st.note.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    st.dx = dx;
    const lim = Math.max(-150, Math.min(150, dx));
    st.note.style.setProperty("--sx", lim + "px");
    const was = st.note.dataset.swipe || "";
    const now = lim > HINT ? "done" : lim < -HINT ? "delete" : "";
    if (now) st.note.dataset.swipe = now; else delete st.note.dataset.swipe;
    if (now && now !== was && navigator.vibrate) navigator.vibrate(8);
  });

  const finish = (e, cancelled) => {
    if (!st || (e && e.pointerId !== st.id)) return;
    const { note, dx, dir } = st; st = null;
    if (dir !== "h") return;
    reset(note);
    const act = cancelled ? "" : dx >= THRESHOLD ? "toggle" : dx <= -THRESHOLD ? "delete" : "";
    const btn = act ? note.querySelector(`[data-action="${act}"]`) : null;
    if (btn) btn.click();                      // press the note's own button, so everything the app does for it still happens
    swallowClick = Date.now() + 350;           // ...then ignore the stray tap the finger lift can cause
  };
  board.addEventListener("pointerup", (e) => finish(e, false));
  board.addEventListener("pointercancel", (e) => finish(e, true));
  board.addEventListener("click", (e) => { if (Date.now() < swallowClick) { e.stopPropagation(); e.preventDefault(); } }, true);

  /* ---------- one-time hint ---------- */
  setTimeout(() => {
    try {
      if (!mq.matches || localStorage.getItem("taskpulse:swipe-tip") || !board.querySelector(".note")) return;
      localStorage.setItem("taskpulse:swipe-tip", "1");
      if (typeof window.toast === "function") window.toast("Tip: swipe a note right to finish it, left to delete it.");
    } catch { /* ignore */ }
  }, 2500);
})();