/**
 * TaskPulse - pulse-audio.js  (load AFTER extras.js and focus-sound.js)
 *
 * PULSE AUDIO: sound that follows your day.
 *  1. Day heartbeat: while a focus sound plays, a soft heartbeat fades in under it as your
 *     day gets busier (urgent + late tasks), at the same bpm shown on The Pulse. The Pulse dot
 *     beats in time with it. Clear the backlog and it fades away.
 *  2. Action sounds, synced to the hand animation: pin press, done chime, paper "unpin",
 *     and a gentle chord when you finish everything.
 * All sounds are generated live: no files, works offline.
 */
(() => {
  "use strict";

  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  /* ---------- Settings ---------- */
  const KEY = "taskpulse:pulseaudio:v1";
  const cfg = { heart: true, fx: true };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { /* defaults */ }
  cfg.heart = cfg.heart !== false;
  cfg.fx = cfg.fx !== false;
  const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* blocked */ } };

  const gainFor = (v) => Math.pow(v / 100, 2) * 0.9;           // same curve as the focus sounds
  function readVolume() {
    try { const p = JSON.parse(localStorage.getItem("taskpulse:focus:v2") || "{}"); if (Number.isFinite(p.volume)) return p.volume; } catch { /* ignore */ }
    return 40;
  }

  /* ---------- Audio engine ---------- */
  let ctx = null, out = null, fxMaster = null, heartMaster = null, noiseBuf = null;
  let volume = readVolume(), focusPlaying = false;
  let intensity = 0, bpm = 60, label = "Calm";

  function ensure() {
    if (!ctx) {
      ctx = new AC();
      out = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      out.connect(comp);
      comp.connect(ctx.destination);
      fxMaster = ctx.createGain();
      fxMaster.connect(out);
      heartMaster = ctx.createGain();
      heartMaster.gain.value = 0;
      heartMaster.connect(out);
      setLevels();
    }
    return ctx;
  }
  function ready() {
    const c = ensure();
    if (c.state !== "running") c.resume().catch(() => {});
    return c;
  }
  function setLevels() {
    if (!ctx) return;
    fxMaster.gain.setTargetAtTime(volume > 0 ? gainFor(volume) * 1.4 + 0.08 : 0, ctx.currentTime, 0.05);
    applyHeart();
  }
  const wake = () => { if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {}); };
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("keydown", wake, true);

  function whiteNoise() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }

  /* Sound building blocks */
  function envelope(g, t, attack, peak, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function thump(t, f0, f1, peak, dur, dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
    envelope(g, t, 0.006, peak, dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.08);
  }
  function tick(t, peak) {
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = whiteNoise();
    bp.type = "bandpass";
    bp.frequency.value = 1800;
    bp.Q.value = 1.1;
    envelope(g, t, 0.002, peak, 0.03);
    s.connect(bp);
    bp.connect(g);
    g.connect(fxMaster);
    s.start(t, Math.random() * 0.5, 0.08);
  }
  function note(t, freq, peak, decay) {
    [[1, 1], [2, 0.28]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq * mult;
      envelope(g, t, 0.012, peak * amp, decay);
      o.connect(g);
      g.connect(fxMaster);
      o.start(t);
      o.stop(t + decay + 0.1);
    });
  }
  const fxOn = () => cfg.fx && volume > 0;

  /* The four action sounds */
  function pinSound(urgent) {
    if (!fxOn()) return;
    const t = ready().currentTime + 0.005;
    thump(t, 150, 55, 0.55, 0.14, fxMaster);
    tick(t, 0.22);
    if (urgent) thump(t + 0.12, 120, 48, 0.45, 0.16, fxMaster);
  }
  function doneSound() {
    if (!fxOn()) return;
    const t = ready().currentTime + 0.005;
    note(t, 523.25, 0.2, 0.9);
    note(t + 0.09, 783.99, 0.18, 1.1);
  }
  function removeSound() {
    if (!fxOn()) return;
    const c = ready(), t = c.currentTime + 0.005;
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = whiteNoise();
    bp.type = "bandpass";
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(350, t + 0.28);
    envelope(g, t, 0.02, 0.22, 0.3);
    s.connect(bp);
    bp.connect(g);
    g.connect(fxMaster);
    s.start(t, 0.1, 0.45);
  }
  function clearedSound() {
    if (!fxOn()) return;
    const t = ready().currentTime + 0.005;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(t + i * 0.13, f, 0.13, 1.6));
  }

  /* ---------- Day heartbeat ---------- */
  let heartRunning = false, nextBeat = 0, beatTimer = 0, pad = null;
  const wantHeart = () => cfg.heart && focusPlaying && volume > 0;

  function applyHeart() {
    if (!ctx) return;
    const now = ctx.currentTime, on = wantHeart();
    heartMaster.gain.setTargetAtTime(on ? gainFor(volume) * 1.5 * Math.min(1, intensity) : 0, now, 0.8);
    if (pad) pad.gain.gain.setTargetAtTime(on ? intensity * 0.22 : 0, now, 1.2);
  }

  function kickDot() {
    if (document.hidden) return;
    const dot = document.querySelector(".pulse-dot");
    if (dot && typeof dot.animate === "function") dot.animate([{ scale: "1" }, { scale: "1.9" }, { scale: "1" }], { duration: 260, easing: "ease-out" });
  }

  function beat(t) {
    thump(t, 75, 42, 0.9, 0.18, heartMaster);
    thump(t + 0.17, 62, 38, 0.6, 0.15, heartMaster);
    setTimeout(kickDot, Math.max(0, (t - ctx.currentTime) * 1000));
  }

  function schedule() {
    if (!heartRunning) return;
    const horizon = ctx.currentTime + 1.2;
    while (nextBeat < horizon) {
      if (intensity > 0.03) beat(nextBeat);
      nextBeat += 60 / bpm;
    }
    beatTimer = setTimeout(schedule, 150);
  }

  function startHeart() {
    const c = ready();
    heartRunning = true;
    nextBeat = c.currentTime + 0.15;
    if (!pad) {
      const g = c.createGain(), lp = c.createBiquadFilter();
      g.gain.value = 0;
      lp.type = "lowpass";
      lp.frequency.value = 180;
      g.connect(lp);
      lp.connect(heartMaster);
      const oscs = [55, 82.41].map((f, i) => {
        const o = c.createOscillator(), og = c.createGain();
        o.frequency.value = f;
        og.gain.value = i ? 0.5 : 1;
        o.connect(og);
        og.connect(g);
        o.start();
        return o;
      });
      pad = { gain: g, oscs };
    }
    schedule();
  }

  function stopHeart() {
    heartRunning = false;
    clearTimeout(beatTimer);
    setTimeout(() => {
      if (heartRunning || !pad) return;
      pad.oscs.forEach((o) => { try { o.stop(); } catch { /* done */ } });
      try { pad.gain.disconnect(); } catch { /* done */ }
      pad = null;
    }, 2500);
  }

  function syncHeart() {
    const want = wantHeart();
    if (want && !heartRunning) startHeart();
    else if (!want && heartRunning) stopHeart();
    applyHeart();
  }

  /* ---------- Reading the day ---------- */
  let lastPending = null, lastKey = null;
  function refresh() {
    const s = store.getStats(state.viewDate);
    const score = s.overdue * 3 + s.statOpen * 2 + Math.max(0, s.pending - 6) * 0.5;
    intensity = Math.min(1, Math.max(0, (score - 1) / 8));
    bpm = Math.round(Math.min(160, Math.max(56, 58 + s.pending * 2 + s.statOpen * 6 + s.overdue * 8)));
    if (!s.total && !s.carried) label = "Calm";
    else if (s.total && !s.pending && !s.statOpen) label = "All clear";
    else label = score < 3 ? "Steady" : score < 7 ? "Busy" : "Critical";

    if (lastKey === state.viewDate && lastPending > 0 && s.pending === 0 && s.total > 0) setTimeout(clearedSound, 450);
    lastPending = s.pending;
    lastKey = state.viewDate;

    updateUi();
    applyHeart();
    syncHeart();
  }

  const baseRenderAll = window.renderAll;
  window.renderAll = function () { baseRenderAll(); refresh(); };
  setInterval(refresh, 30000);

  // Follow the focus sound (it keeps its state private, so we watch it lightly).
  setInterval(() => {
    const playing = Boolean(window.taskpulseSound && window.taskpulseSound.playing);
    const v = readVolume();
    if (playing !== focusPlaying || v !== volume) {
      focusPlaying = playing;
      volume = v;
      setLevels();
      syncHeart();
      updateUi();
    }
  }, 400);

  /* ---------- Action sounds, in time with the animation ---------- */
  const statusById = new Map();
  const rememberAll = () => { statusById.clear(); store.getTasks().forEach((t) => statusById.set(t.id, t.status)); };
  rememberAll();
  store.onChange((e) => {
    const t = e.task;
    if (e.type === "add" || e.type === "restore") {
      statusById.set(t.id, t.status);
      if (!motionOn()) pinSound(t.isStat);       // with animation on, the hand's press plays it
    } else if (e.type === "update") {
      const prev = statusById.get(t.id);
      statusById.set(t.id, t.status);
      if (t.status === STATUS.COMPLETED && prev !== STATUS.COMPLETED) doneSound();
    } else if (e.type === "delete") {
      statusById.delete(t.id);
      if (!motionOn()) removeSound();            // with animation on, the pull plays it
    } else {
      rememberAll();
    }
  });

  new MutationObserver((muts) => {
    for (const m of muts) {
      const n = m.target;
      if (!(n instanceof Element)) continue;
      const was = m.oldValue || "";
      if (n.classList.contains("pin-pop") && !was.includes("pin-pop")) pinSound(n.classList.contains("is-stat"));
      if (n.classList.contains("pin-out") && !was.includes("pin-out")) removeSound();
    }
  }).observe(document.getElementById("board"), { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });

  /* ---------- Controls inside the sound panel ---------- */
  const panel = document.querySelector(".sound-panel");
  let stateEl = null, meterEl = null;
  if (panel) {
    const sec = document.createElement("div");
    sec.className = "pa-section";
    sec.innerHTML =
      '<div class="pa-title">Pulse Audio</div>' +
      '<label class="pa-row"><span>Day heartbeat<small>Fades in under your sound as the day gets busy</small></span><input type="checkbox" id="pa-heart"></label>' +
      '<label class="pa-row"><span>Action sounds<small>Pin, done and unpin</small></span><input type="checkbox" id="pa-fx"></label>' +
      '<div class="pa-meter" aria-hidden="true"><i></i></div><p class="pa-state" id="pa-state" role="status"></p>';
    panel.append(sec);
    stateEl = sec.querySelector("#pa-state");
    meterEl = sec.querySelector(".pa-meter i");
    const heart = sec.querySelector("#pa-heart"), fx = sec.querySelector("#pa-fx");
    heart.checked = cfg.heart;
    fx.checked = cfg.fx;
    heart.addEventListener("change", () => { cfg.heart = heart.checked; saveCfg(); syncHeart(); updateUi(); });
    fx.addEventListener("change", () => { cfg.fx = fx.checked; saveCfg(); if (cfg.fx) pinSound(false); });
  }

  function updateUi() {
    if (!stateEl) return;
    let text = `Day load: ${label} · ${bpm} bpm`;
    if (cfg.heart && !focusPlaying) text += ". Start a focus sound to hear your day's heartbeat.";
    else if (cfg.heart && intensity <= 0.03) text += ". Quiet for now. It fades in as urgent or late tasks build up.";
    stateEl.textContent = text;
    meterEl.style.width = `${Math.round(intensity * 100)}%`;
  }

  window.taskpulsePulseAudio = {
    pin: pinSound, done: doneSound, remove: removeSound, cleared: clearedSound,
    state: () => ({ heartRunning, intensity, bpm, label, focusPlaying, volume, cfg: { ...cfg } }),
  };

  refresh();
})();