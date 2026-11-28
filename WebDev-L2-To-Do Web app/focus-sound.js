/**
 * TaskPulse - focus-sound.js  (replaces your focus-sound.js AND my sound.js: load only this one)
 * Your 4 recorded sounds (/audio/) + 6 generated ones = 10 sounds.
 * One audio engine, a real Off button, a volume slider that also works on iPhone.
 */
(() => {
  "use strict";

  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  const SOUNDS = [
    { id: "rain",   name: "Rainfall",     icon: "🌧️", file: "audio/rain-ambience.mp3" },
    { id: "storm",  name: "Thunderstorm", icon: "⛈️", file: "audio/thunderstorm-ambience.mp3" },
    { id: "forest", name: "Forest",       icon: "🌲", file: "audio/forest-ambience.mp3" },
    { id: "cafe",   name: "Café murmur",  icon: "☕", file: "audio/community-cafe.mp3" },
    { id: "ocean",  name: "Ocean waves",  icon: "🌊" },
    { id: "wind",   name: "Wind",         icon: "🍃" },
    { id: "fire",   name: "Fireplace",    icon: "🔥" },
    { id: "brown",  name: "Brown noise",  icon: "🟤" },
    { id: "pink",   name: "Pink noise",   icon: "🌸" },
    { id: "white",  name: "White noise",  icon: "⚪" },
  ];
  const find = (id) => SOUNDS.find((s) => s.id === id);

  /* ---------- Preferences (reads the old formats safely) ---------- */
  const KEY = "taskpulse:focus:v2", OLD_KEY = "taskpulse:sound:v1";
  const prefs = { sound: "rain", volume: 40 };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY) || "{}") || {};
    const s = p.sound || p.preset;
    if (find(s)) prefs.sound = s;
    if (typeof p.volume === "number" && Number.isFinite(p.volume)) {
      prefs.volume = Math.min(100, Math.max(0, Math.round(p.volume <= 1 ? p.volume * 100 : p.volume)));
    }
  } catch { /* defaults */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* blocked */ } };
  const gainFor = (v) => Math.pow(v / 100, 2) * 0.9;

  /* ---------- Engine ---------- */
  let ctx = null, master = null, current = null, pending = null, seq = 0, suspendTimer = 0;
  const buffers = {};

  function ensure() {
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = gainFor(prefs.volume);
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    return ctx;
  }

  function noise(kind) {
    if (buffers[kind]) return buffers[kind];
    const len = ctx.sampleRate * 4, fade = 4096, raw = new Float32Array(len + fade);
    if (kind === "white") {
      for (let i = 0; i < raw.length; i += 1) raw[i] = Math.random() * 2 - 1;
    } else if (kind === "pink") {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < raw.length; i += 1) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;    b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;    b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    } else {
      let last = 0;
      for (let i = 0; i < raw.length; i += 1) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last * 3.5; }
    }
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = i < fade ? raw[i] * (i / fade) + raw[len + i] * (1 - i / fade) : raw[i];
    buffers[kind] = buf;
    return buf;
  }

  /** Generated sounds (ocean, wind, fire and the three noises). */
  function buildSynth(id) {
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(master);
    const sources = [], schedulers = [];
    let stopped = false;
    const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const loop = (kind) => { const s = ctx.createBufferSource(); s.buffer = noise(kind); s.loop = true; sources.push(s); return s; };
    const lfo = (hz, depth, param) => { const o = ctx.createOscillator(); o.frequency.value = hz; const g = gain(depth); o.connect(g); g.connect(param); sources.push(o); };
    const chain = (...n) => { for (let i = 0; i < n.length - 1; i += 1) n[i].connect(n[i + 1]); };
    const sched = (min, max, fn) => {
      const h = { id: 0 };
      const run = () => { if (stopped) return; fn(); h.id = setTimeout(run, min + Math.random() * (max - min)); };
      h.id = setTimeout(run, min);
      schedulers.push(h);
    };

    if (id === "ocean") {
      const lp = filter("lowpass", 700), swell = gain(0.35), foam = gain(0.06);
      chain(loop("brown"), lp, swell, bus);
      lfo(0.11, 0.3, swell.gain);
      lfo(0.09, 350, lp.frequency);
      chain(loop("white"), filter("highpass", 2500), filter("lowpass", 6000), foam, bus);
      lfo(0.11, 0.05, foam.gain);
    } else if (id === "wind") {
      const bp = filter("bandpass", 500, 1.4), g = gain(0.7);
      chain(loop("pink"), bp, g, bus);
      lfo(0.07, 300, bp.frequency);
      lfo(0.19, 120, bp.frequency);
      lfo(0.05, 0.4, g.gain);
    } else if (id === "fire") {
      chain(loop("brown"), filter("lowpass", 380), gain(0.9), bus);
      sched(60, 420, () => {
        const s = ctx.createBufferSource(), eg = ctx.createGain(), t = ctx.currentTime;
        s.buffer = noise("white");
        eg.gain.setValueAtTime(0, t);
        eg.gain.linearRampToValueAtTime(0.15 + Math.random() * 0.5, t + 0.002);
        eg.gain.exponentialRampToValueAtTime(0.001, t + 0.03 + Math.random() * 0.08);
        chain(s, filter("highpass", 1500 + Math.random() * 3000), eg, bus);
        s.start(t, Math.random() * 3, 0.15);
      });
    } else if (id === "brown") {
      chain(loop("brown"), filter("lowpass", 1200), gain(0.9), bus);
    } else if (id === "pink") {
      chain(loop("pink"), gain(0.7), bus);
    } else {
      chain(loop("white"), filter("lowpass", 9000), gain(0.3), bus);
    }

    const t = ctx.currentTime;
    sources.forEach((s) => { if (s.buffer) s.start(t, Math.random() * 3); else s.start(t); });
    bus.gain.setTargetAtTime(1, t, 0.25);

    return {
      stop() {
        if (stopped) return;
        stopped = true;
        schedulers.forEach((h) => clearTimeout(h.id));
        const now = ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(0, now, 0.08);
        setTimeout(() => {
          sources.forEach((s) => { try { s.stop(); } catch { /* done */ } });
          try { bus.disconnect(); } catch { /* done */ }
        }, 700);
      },
    };
  }

  /** Recorded sounds from /audio/. Resolves once playback has really started. */
  async function buildFile(def) {
    const el = new Audio();
    el.loop = true;
    el.preload = "auto";
    el.src = def.file;
    pending = el;

    // A page opened from disk (file://) can't route audio through Web Audio: the browser
    // outputs pure silence. There we play the plain element and control its own volume.
    const direct = location.protocol === "file:";
    let bus = null, node = null, timer = 0;
    if (direct) {
      el.volume = 0;
    } else {
      bus = ctx.createGain();
      bus.gain.value = 0;
      node = ctx.createMediaElementSource(el);
      node.connect(bus);
      bus.connect(master);
    }

    const fadeTo = (target, ms, done) => {
      clearInterval(timer);
      const from = el.volume, steps = 12;
      let i = 0;
      timer = setInterval(() => {
        i += 1;
        el.volume = Math.min(1, Math.max(0, from + ((target - from) * i) / steps));
        if (i >= steps) { clearInterval(timer); if (done) done(); }
      }, ms / steps);
    };

    try {
      await el.play();
    } catch (err) {
      try { if (node) { node.disconnect(); bus.disconnect(); } } catch { /* ignore */ }
      throw err;
    } finally {
      if (pending === el) pending = null;
    }

    if (direct) fadeTo(gainFor(prefs.volume), 400); else bus.gain.setTargetAtTime(1, ctx.currentTime, 0.3);

    let stopped = false;
    const cleanup = () => {
      try { el.pause(); el.removeAttribute("src"); el.load(); if (node) { node.disconnect(); bus.disconnect(); } } catch { /* ignore */ }
    };
    return {
      direct,
      level() { if (direct) { clearInterval(timer); el.volume = gainFor(prefs.volume); } },
      stop() {
        if (stopped) return;
        stopped = true;
        if (direct) { fadeTo(0, 300, cleanup); return; }
        const now = ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(0, now, 0.08);
        setTimeout(cleanup, 600);
      },
    };
  }

  function abortPending() {
    if (!pending) return;
    const el = pending;
    pending = null;
    try { el.pause(); el.removeAttribute("src"); el.load(); } catch { /* ignore */ }
  }

  /* ---------- Controls ---------- */
  let loadingId = null;

  async function play(id) {
    if (id === "off") { stop(); return; }
    const def = find(id);
    if (!def) return;
    const token = ++seq;
    say("");
    abortPending();
    const old = current;
    current = null;
    old?.stop();            // detach right away so Off always has something real to stop
    loadingId = id;
    sync();

    const c = ensure();
    clearTimeout(suspendTimer);
    let voice = null;
    try {
      if (c.state !== "running") await c.resume();
      if (token !== seq) return;
      voice = def.file ? await buildFile(def) : buildSynth(id);
    } catch (err) {
      if (token === seq) {
        loadingId = null;
        say(def.file ? `Couldn't load “${def.name}”. Check that ${def.file} is uploaded.` : "Couldn't start that sound. Tap it again.");
        sync();
      }
      return;
    }
    if (token !== seq) { voice.stop(); return; }   // Off or another sound was chosen while loading
    current = voice;
    current.id = id;
    loadingId = null;
    prefs.sound = id;
    save();
    sync();
  }

  function stop() {
    seq += 1;               // cancels anything still loading
    abortPending();
    const old = current;
    current = null;
    loadingId = null;
    old?.stop();
    say("");
    sync();
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => { if (!current && !pending && ctx) ctx.suspend().catch(() => {}); }, 900);
  }

  function setVolume(v, persist) {
    prefs.volume = Math.min(100, Math.max(0, Math.round(v)));
    if (master) master.gain.setTargetAtTime(gainFor(prefs.volume), ctx.currentTime, 0.04);
    if (current && current.level) current.level();
    volOut.textContent = `${prefs.volume}%`;
    volInput.setAttribute("aria-valuetext", `${prefs.volume} percent`);
    if (persist) save();
  }

  /* ---------- UI ---------- */
  const dock = document.createElement("div");
  dock.className = "sound-dock";
  dock.innerHTML =
    '<div class="sound-panel" id="sound-panel" role="region" aria-label="Focus sounds" inert>' +
    '<div class="sound-head"><strong>Focus sounds</strong><button type="button" class="sound-close" aria-label="Close sounds">×</button></div>' +
    '<div class="sound-grid" role="group" aria-label="Choose a sound"></div>' +
    '<p class="sound-status" role="status" hidden></p>' +
    '<label class="sound-vol"><span class="sound-vol-row"><span>Volume</span><output>40%</output></span>' +
    '<input type="range" min="0" max="100" step="1" aria-label="Volume"></label>' +
    '<button type="button" class="sound-off" disabled>Turn off</button></div>' +
    '<button type="button" class="sound-toggle" aria-expanded="false" aria-controls="sound-panel" aria-label="Focus sounds">' +
    '<span class="sound-glyph" aria-hidden="true">♪</span><span class="sound-label">Focus</span></button>';
  document.body.append(dock);

  const panel = dock.querySelector(".sound-panel");
  const grid = dock.querySelector(".sound-grid");
  const toggle = dock.querySelector(".sound-toggle");
  const label = dock.querySelector(".sound-label");
  const statusEl = dock.querySelector(".sound-status");
  const offBtn = dock.querySelector(".sound-off");
  const volInput = dock.querySelector('input[type="range"]');
  const volOut = dock.querySelector("output");

  for (const s of SOUNDS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sound-chip";
    b.dataset.id = s.id;
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<span class="ic" aria-hidden="true">${s.icon}</span><span>${s.name}</span>`;
    grid.append(b);
  }

  function say(msg) { statusEl.hidden = !msg; statusEl.textContent = msg || ""; }

  function sync() {
    const on = current?.id ?? null;
    dock.classList.toggle("is-playing", Boolean(on));
    grid.querySelectorAll(".sound-chip").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.id === on));
      b.classList.toggle("is-loading", b.dataset.id === loadingId);
      b.setAttribute("aria-busy", String(b.dataset.id === loadingId));
    });
    label.textContent = on ? find(on).name : loadingId ? "Loading…" : "Focus";
    toggle.setAttribute("aria-label", on ? `Focus sounds, playing ${find(on).name}` : "Focus sounds");
    offBtn.disabled = !on && !loadingId;
  }

  function setOpen(open) {
    dock.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    panel.inert = !open;
  }

  toggle.addEventListener("click", () => setOpen(!dock.classList.contains("open")));
  dock.querySelector(".sound-close").addEventListener("click", () => { setOpen(false); toggle.focus(); });
  grid.addEventListener("click", (e) => {
    const b = e.target.closest(".sound-chip");
    if (!b) return;
    if (b.dataset.id === (current?.id ?? loadingId)) stop(); else play(b.dataset.id);
  });
  offBtn.addEventListener("click", stop);
  volInput.addEventListener("input", () => setVolume(Number(volInput.value)));
  volInput.addEventListener("change", () => setVolume(Number(volInput.value), true));
  document.addEventListener("click", (e) => { if (!dock.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && dock.classList.contains("open") && !document.querySelector("dialog[open]")) { setOpen(false); toggle.focus(); }
  });

  volInput.value = String(prefs.volume);
  setVolume(prefs.volume);
  sync();
  // No auto-start: browsers block it, and music that starts by itself is annoying.

  window.taskpulseSound = { play, stop: () => stop(), setVolume: (v) => setVolume(v * 100, true), sounds: SOUNDS, get playing() { return current?.id ?? null; } };
})();