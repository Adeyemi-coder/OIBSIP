/**
 * TaskPulse - mobile.js  (v3, load LAST)
 * Phones only:
 *  - a short quick-add hint so it isn't cut off
 *  - The Pulse starts folded (tap its bar to open it; remembered)
 *  - a "More" button in the bottom bar (Playground, Focus sounds, Settings, Install)
 *  - a one-time "Install TaskPulse" pop-up (never a nav icon)
 *  - hides a second floating microphone that duplicates the one in the quick-add bar
 */
(() => {
  "use strict";
  const mq = window.matchMedia("(max-width: 760px)");

  /* ---------- short hint ---------- */
  const input = document.getElementById("quick-input");
  const SHORT = "Pin a task…";
  const fit = () => { if (input && mq.matches && input.placeholder !== SHORT) input.placeholder = SHORT; };
  if (input) new MutationObserver(fit).observe(input, { attributes: true, attributeFilter: ["placeholder"] });
  const onChange = () => { fit(); if (!mq.matches && typeof renderAll === "function") renderAll(); };
  if (mq.addEventListener) mq.addEventListener("change", onChange); else if (mq.addListener) mq.addListener(onChange);
  fit();

  /* ---------- The Pulse starts folded on phones (once) ---------- */
  try {
    if (mq.matches && typeof settings === "object" && settings.pulseCollapsed === undefined) {
      settings.pulseCollapsed = true;
      saveSettings();
      const pulse = document.getElementById("pulse");
      if (pulse) pulse.classList.add("is-collapsed");
      const toggle = document.getElementById("pulse-toggle");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    }
  } catch { /* leave The Pulse as it is */ }

  /* ---------- "More" in the bottom bar ---------- */
  const nav = document.querySelector(".topnav");
  if (nav) {
    const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const ICON = {
      dots: svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
      play: svg('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'),
      music: svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
      gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
      down: svg('<path d="M12 3v12M7 11l5 5 5-5M5 21h14"/>'),
    };

    const more = document.createElement("button");
    more.type = "button";
    more.className = "more-btn";
    more.setAttribute("aria-label", "More");
    more.setAttribute("aria-haspopup", "menu");
    more.setAttribute("aria-expanded", "false");
    more.innerHTML = ICON.dots;
    nav.append(more);

    const sheet = document.createElement("div");
    sheet.className = "more-sheet";
    sheet.setAttribute("role", "menu");
    sheet.hidden = true;
    document.body.append(sheet);

    const hasPlay = () => Boolean(document.querySelector('[data-view-link="play"]') || document.querySelector('[data-view="play"]'));
    const entries = () => {
      const list = [];
      if (hasPlay()) list.push(["Playground", ICON.play, () => { const a = document.querySelector('[data-view-link="play"]'); if (a) a.click(); else location.hash = "#play"; }]);
      if (document.querySelector(".sound-toggle")) list.push(["Focus sounds", ICON.music, () => document.querySelector(".sound-toggle").click()]);
      list.push(["Settings", ICON.gear, () => { const b = document.getElementById("settings-btn"); if (b) b.click(); }]);
      if (window.taskpulseInstall && window.taskpulseInstall.available()) list.push(["Install app", ICON.down, () => window.taskpulseInstall.prompt()]);
      return list;
    };

    const close = () => { sheet.hidden = true; more.setAttribute("aria-expanded", "false"); };
    const open = () => {
      sheet.replaceChildren(...entries().map(([label, icon, run]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitem");
        b.innerHTML = `${icon}<span></span>`;
        b.lastChild.textContent = label;
        b.addEventListener("click", () => { close(); run(); });
        return b;
      }));
      sheet.hidden = false;
      more.setAttribute("aria-expanded", "true");
      const first = sheet.querySelector("button");
      if (first) first.focus({ preventScroll: true });
    };
    more.addEventListener("click", (e) => { e.stopPropagation(); if (sheet.hidden) open(); else close(); });
    document.addEventListener("click", (e) => { if (!sheet.hidden && !sheet.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sheet.hidden) { close(); more.focus(); } });
    const mark = () => more.classList.toggle("is-current", location.hash === "#play");
    window.addEventListener("hashchange", () => { close(); mark(); });
    mark();
  }

  /* ---------- hide a duplicate floating mic (the quick-add bar already has one) ---------- */
  const SKIP = ".sound-dock,.nav-wrapper,.toast-region,.hand-layer,dialog,#confetti-layer,.more-sheet,.install-card,.install-pop,.ken,.skip-link,#pulse";
  function findDuplicateFabs() {
    if (!mq.matches) return;
    for (const node of document.querySelectorAll("body > *, body > * > *")) {
      if (node.dataset.dupFab || node.closest(SKIP)) continue;
      if (getComputedStyle(node).position !== "fixed") continue;
      const r = node.getBoundingClientRect();
      if (r.width < 36 || r.width > 84 || Math.abs(r.width - r.height) > 8) continue;
      if (r.right < window.innerWidth - 120 || r.bottom < window.innerHeight - 220) continue;
      const hint = `${node.className} ${node.id} ${node.getAttribute("aria-label") || ""} ${node.textContent}`;
      if (!node.querySelector("svg") && !/mic|voice|🎤/i.test(hint)) continue;
      node.dataset.dupFab = "1";
      console.info("TaskPulse mobile.js hid a floating button on phones:", node.outerHTML.slice(0, 200));
    }
  }
  setTimeout(findDuplicateFabs, 600);
  setTimeout(findDuplicateFabs, 2500);
  let fabTimer = 0;
  new MutationObserver(() => { clearTimeout(fabTimer); fabTimer = setTimeout(findDuplicateFabs, 300); }).observe(document.body, { childList: true });

  /* ---------- Install pop-up (instead of an icon in the nav) ---------- */
  (() => {
    const KEY = "taskpulse:install:dismissed";
    const standalone = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const recentlyDismissed = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 7 * 864e5; } catch { return false; } };
    let deferred = null, shown = false;

    const canNative = () => Boolean(deferred) || Boolean(window.taskpulseInstall && window.taskpulseInstall.available && window.taskpulseInstall.available());
    const runNative = async () => {
      if (window.taskpulseInstall && window.taskpulseInstall.available && window.taskpulseInstall.available()) return window.taskpulseInstall.prompt();
      if (deferred) { const e = deferred; deferred = null; e.prompt(); try { await e.userChoice; } catch { /* ignore */ } }
    };

    function show() {
      if (shown || standalone() || recentlyDismissed()) return;
      if (document.querySelector(".install-card:not([hidden])")) return;   // the app already shows its own card
      if (!canNative() && !isIOS) return;
      shown = true;
      const pop = document.createElement("div");
      pop.className = "install-pop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Install TaskPulse");
      const native = canNative();
      pop.innerHTML = `<span class="ip-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 11l5 5 5-5M5 21h14"/></svg></span>
        <strong>Install TaskPulse</strong>
        <p></p>
        <div class="ip-actions"><button type="button" class="ip-no">Not now</button>${native ? '<button type="button" class="ip-go">Install</button>' : ""}</div>`;
      pop.querySelector("p").textContent = native
        ? "Add it to your home screen for one-tap access, even offline."
        : "Tap the Share button, then “Add to Home Screen”.";
      const dismiss = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ } pop.remove(); };
      pop.querySelector(".ip-no").addEventListener("click", dismiss);
      const go = pop.querySelector(".ip-go");
      if (go) go.addEventListener("click", async () => { await runNative(); pop.remove(); });
      document.body.append(pop);
    }

    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; setTimeout(show, 4000); });
    window.addEventListener("appinstalled", () => { document.querySelector(".install-pop")?.remove(); });
    setTimeout(show, 6000);   // iOS Safari has no install event, so show the how-to once
  })();
  /* ==========================================================================
   CRITICAL LAYOUT FIX: Force DOM elements into the correct top-to-bottom order
   ========================================================================== */
(function enforceMobileBoardLayout() {
  const applyLayout = () => {
    if (window.innerWidth > 760) return; // Only run on mobile
    
    const view = document.querySelector('section[data-view="board"]');
    if (!view) return;

    // Grab all the pieces
    const header = view.querySelector('.view-head');
    const board = view.querySelector('.board');
    const quickAdd = document.getElementById('quick-form');
    const pulse = document.getElementById('pulse') || document.querySelector('.pulse');
    const filter = document.querySelector('.filter-bar') || document.querySelector('.filter-toggle');
    const nowbar = document.getElementById('nowbar');
    const carryBanner = document.getElementById('carry-banner');
    const toolbar = view.querySelector('.toolbar');
    const emptyState = view.querySelector('.canvas-empty');

    // If the essential parts are missing, abort
    if (!header || !board) return;

    // The exact order we want them to appear visually
    const strictOrder = [
      header, 
      pulse, 
      filter, 
      quickAdd, 
      nowbar, 
      carryBanner, 
      toolbar, 
      board, 
      emptyState
    ].filter(Boolean);

    // Gather any other stray elements so we don't delete them
    const allChildren = Array.from(view.children);
    const leftovers = allChildren.filter(el => !strictOrder.includes(el));

    // Rebuild the view safely
    const fragment = document.createDocumentFragment();
    strictOrder.forEach(el => fragment.appendChild(el));
    leftovers.forEach(el => fragment.appendChild(el));
    
    // Apply the new order to the DOM
    view.appendChild(fragment);
  };

  // Run instantly, and again after a short delay to catch late-rendering elements
  setTimeout(applyLayout, 50);
  setTimeout(applyLayout, 300);
  
  // Re-run if the window resizes or the user navigates back to the board
  window.addEventListener('resize', applyLayout);
  window.addEventListener('hashchange', () => setTimeout(applyLayout, 50));
})();
})();