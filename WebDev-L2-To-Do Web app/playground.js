/* =====================================================================
   TaskPulse Playground: 3D engine  (needs gl3d.js loaded first)
   ---------------------------------------------------------------------
     pending task  -> a person walks in and sits at a desk and types
     STAT task     -> they run, red ring + red beacon on the desk
     overdue task  -> amber tag, sweat drop
     done task     -> they cheer (confetti) and walk out the door
   You orbit / pan / zoom the camera, click a person, or step into their
   eyes with "First person".

   This file is the ENGINE. A scene (scene-office.js ...) only describes the
   room, furniture and lights, then calls  Playground.registerScene({...}).
   See PLAYGROUND.md and scene-template.js.
   ===================================================================== */
(() => {
  "use strict";

  const LS = "taskpulse:play3d:";
  const scenes = new Map();
  let booted = false, world = null, ui = null, R = null;   // R = renderer
  const { M, rgb } = window.GL3D || {};

  /* ---------- small helpers ---------- */
  const lsGet = (k, d) => { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* storage blocked */ } };
  const lsDel = (k) => { try { localStorage.removeItem(LS + k); } catch { /* ignore */ } };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const hash = (s) => { let x = 2166136261; for (const c of String(s)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
  const pick = (arr, seed) => arr[seed % arr.length];
  const tp = () => window.taskpulse;
  const reduced = () => { try { return typeof motionOn === "function" ? !motionOn() : false; } catch { return false; } };
  const say = (msg, opts) => { try { if (typeof toast === "function") toast(msg, opts); } catch { /* ignore */ } };
  const dayOf = (iso) => { try { return typeof toDateKey === "function" ? toDateKey(new Date(iso)) : String(iso).slice(0, 10); } catch { return String(iso).slice(0, 10); } };
  const todayKey = () => dayOf(new Date().toISOString());
  const FACE_YAW = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };
  const FACE_VEC = { down: [0, 1], right: [1, 0], up: [0, -1], left: [-1, 0] };

  /* ---------- helpers scene authors use to describe 3D parts ----------
     Coordinates are METRES, relative to the item's top-left floor corner:
       x = right, y = up, z = towards the camera/front of the room.        */
  const util = {
    clamp, hash, pick, lerp, FACE_YAW, FACE_VEC,
    /** box by its corner: (x,y,z) = left/bottom/back corner, (w,h,d) = size */
    box: (x, y, z, w, hh, d, c, o) => ({ s: "box", p: [x + w / 2, y + hh / 2, z + d / 2], d: [w, hh, d], c, ...o }),
    /** cylinder by the centre of its bottom */
    cyl: (cx, y, cz, r, hh, c, o) => ({ s: "cyl", p: [cx, y + hh / 2, cz], d: [r * 2, hh, r * 2], c, ...o }),
    /** sphere (or ellipsoid with o.d = [w,h,d]) by its centre */
    sph: (cx, cy, cz, r, c, o) => ({ s: "sph", p: [cx, cy, cz], d: [r * 2, r * 2, r * 2], c, ...o }),
    /** flat panel facing the front (+z). With o.tex it shows a canvas texture */
    panel: (cx, cy, cz, w, hh, c, o) => ({ s: "quad", p: [cx, cy, cz], d: [w, hh, 1], c, ...o }),
    /** rotate a point (x,z) around (cx,cz) by yaw, so parts can be placed around a rotated chair */
    around: (cx, cz, dx, dz, yaw) => [cx + dx * Math.cos(yaw) + dz * Math.sin(yaw), cz - dx * Math.sin(yaw) + dz * Math.cos(yaw)],
  };

  /* ---------- scene registry ---------- */
  function registerScene(def) {
    const problems = [];
    if (!def || typeof def !== "object") problems.push("scene must be an object");
    else {
      if (!/^[a-z0-9-]+$/.test(def.id || "")) problems.push("id must be lowercase letters, numbers or dashes");
      if (!def.name) problems.push("name is required");
      if (!(def.cols > 4 && def.rows > 4)) problems.push("cols and rows must be numbers above 4");
      if (!def.types || typeof def.types !== "object") problems.push("types object is required");
      if (!Array.isArray(def.items)) problems.push("items array is required");
      if (!def.door) problems.push("door {x,y} is required");
      if (def.items && def.types) for (const i of def.items) if (!def.types[i.type]) problems.push(`item "${i.id || i.type}" uses unknown type "${i.type}"`);
      if (def.items && !def.items.some((i) => i.seat)) problems.push("at least one item needs a seat {x,y,face}");
    }
    if (problems.length) { console.error(`Playground: scene "${def?.id}" not registered: ${problems.join("; ")}`); return false; }
    def.unit = def.unit || 0.5;
    def.queue = def.queue || [];
    scenes.set(def.id, def);
    if (booted) { renderTabs(); if (!world) selectScene(lsGet("scene", def.id)); }
    return true;
  }

  /* ---------- layout = scene items + the user's saved edits ---------- */
  function buildItems(def) {
    const saved = lsGet(`layout:${def.id}`, null) || {};
    const removed = new Set(saved.removed || []);
    const items = def.items.filter((i) => !removed.has(i.id)).map((i, idx) => {
      const id = i.id || `${i.type}-${idx}`;
      const pos = saved.pos?.[id];
      return { ...i, id, x: pos ? pos[0] : i.x, y: pos ? pos[1] : i.y };
    });
    for (const a of saved.added || []) if (def.types[a.type]) items.push({ ...a });
    return items;
  }
  function saveLayout() {
    const def = world.def;
    const base = new Map(def.items.map((i, idx) => [i.id || `${i.type}-${idx}`, i]));
    const pos = {}, added = [];
    for (const it of world.items) {
      if (it.custom) added.push({ id: it.id, type: it.type, x: it.x, y: it.y, custom: true, seat: it.seat });
      else { const b = base.get(it.id); if (b && (b.x !== it.x || b.y !== it.y)) pos[it.id] = [it.x, it.y]; }
    }
    const removed = [...base.keys()].filter((id) => !world.items.some((i) => i.id === id));
    lsSet(`layout:${def.id}`, { pos, added, removed });
  }

  /* ---------- grid + path finding (BFS) ---------- */
  const itemSize = (it, def) => { const t = def.types[it.type] || {}; return { w: it.w || t.w || 1, h: it.h || t.h || 1 }; };
  function rectOf(it, def) { const s = itemSize(it, def); return { x: it.x, y: it.y, w: s.w, h: s.h }; }
  function rebuildGrid() {
    const { def, items } = world;
    const g = new Uint8Array(def.cols * def.rows);
    for (const it of items) {
      const t = def.types[it.type] || {};
      if (t.solid === false) continue;
      const r = rectOf(it, def);
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (x >= 0 && y >= 0 && x < def.cols && y < def.rows) g[y * def.cols + x] = 1;
    }
    world.grid = g;
  }
  function findPath(from, to) {
    const { cols, rows } = world.def, g = world.grid;
    const k = (x, y) => y * cols + x;
    const sx = clamp(Math.round(from.x), 0, cols - 1), sy = clamp(Math.round(from.y), 0, rows - 1);
    const tx = clamp(to.x, 0, cols - 1), ty = clamp(to.y, 0, rows - 1);
    if (sx === tx && sy === ty) return [];
    const prev = new Int32Array(cols * rows).fill(-1);
    const q = [k(sx, sy)]; prev[q[0]] = q[0];
    for (let qi = 0; qi < q.length; qi++) {
      const cur = q[qi], cx = cur % cols, cy = (cur / cols) | 0;
      if (cx === tx && cy === ty) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const nk = k(nx, ny);
        if (prev[nk] !== -1 || (g[nk] && !(nx === tx && ny === ty))) continue;
        prev[nk] = cur; q.push(nk);
      }
    }
    if (prev[k(tx, ty)] === -1) return null;
    const path = [];
    for (let c = k(tx, ty); c !== k(sx, sy); c = prev[c]) path.push({ x: c % cols, y: (c / cols) | 0 });
    return path.reverse();
  }

  /* ---------- people ---------- */
  const SKIN = ["#f1c9a5", "#e0a97d", "#c68a5b", "#9b6a43", "#6f4a2d", "#4d3220"];
  const HAIR = ["#16100c", "#2b1d14", "#5a3a22", "#8a5a2b", "#23232b", "#6b2a12"];
  const PANTS = ["#1f2937", "#374151", "#3b4252", "#27364d", "#1e3a5f", "#4b4338"];
  const SHIRT = { Work: "#3b82f6", Clinical: "#14b8a6", Study: "#8b5cf6", Personal: "#f59e0b", General: "#64748b" };

  function makePerson(task, spawn) {
    const seed = hash(task.id);
    const cat = SHIRT[task.category] ? task.category : "General";
    return {
      id: task.id, task, seed, skin: rgb(pick(SKIN, seed)), hair: rgb(pick(HAIR, seed >> 3)), hairStyle: (seed >> 5) % 4,
      pants: rgb(pick(PANTS, seed >> 7)), shirt: rgb(SHIRT[cat]), shirtHex: SHIRT[cat],
      x: spawn.x, y: spawn.y, yaw: Math.PI, face: "up", state: "walk", seat: null, t: Math.random() * 10, sitT: 0,
      path: [], after: null, timer: 0, leaving: false, run: false, height: 0.94 + ((seed >> 11) % 12) / 100,
    };
  }
  const priority = (p) => (p.task.isStat ? 0 : isOverdue(p.task) ? 1 : 2);
  function isOverdue(t) { try { return tp().store.isOverdue(t); } catch { return false; } }
  const seatList = () => world.items.filter((i) => i.seat);
  const seatCell = (it) => ({ x: it.x + it.seat.x, y: it.y + it.seat.y });

  function goTo(p, cell, after) {
    const path = findPath(p, cell);
    p.after = after || null;
    if (!path || world.snapping || reduced()) { p.x = cell.x; p.y = cell.y; p.path = []; arrive(p); return; }
    p.path = path; p.state = p.leaving ? "leave" : "walk";
    if (!path.length) arrive(p);
  }
  function arrive(p) {
    const a = p.after; p.after = null;
    if (a === "sit") { p.state = "sit"; p.face = p.seat?.seat.face || "up"; }
    else if (a === "exit") p.state = "gone";
    else if (a === "wait") { p.state = "wait"; p.face = "up"; }
    else p.state = "idle";
  }

  function assignSeats() {
    const seats = seatList();
    const active = world.people.filter((p) => !p.leaving).sort((a, b) => priority(a) - priority(b) || a.task.createdAt.localeCompare(b.task.createdAt));
    const top = active.slice(0, seats.length);
    const taken = new Set();
    for (const p of top) if (p.seat && seats.includes(p.seat) && !taken.has(p.seat.id)) taken.add(p.seat.id); else p.seat = null;
    for (const p of top) {
      if (p.seat) continue;
      const free = seats.find((s) => !taken.has(s.id));
      p.seat = free; taken.add(free.id);
      goTo(p, seatCell(free), "sit");
    }
    active.slice(seats.length).forEach((p, i) => {
      const q = world.def.queue[i % Math.max(1, world.def.queue.length)] || world.def.door;
      if (p.seat || p.state !== "wait") { p.seat = null; goTo(p, q, "wait"); }
    });
    world.occupied = new Map(top.filter((p) => p.seat).map((p) => [p.seat.id, p]));
  }

  /* ---------- syncing tasks -> people ---------- */
  function sync(instant = false) {
    if (!world || !tp()) return;
    const tasks = tp().store.getTasks();
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const pending = tasks.filter((t) => t.status === "Pending");
    const cap = seatList().length + world.def.queue.length;

    for (const p of world.people) {
      const t = byId.get(p.id);
      if (!t) { if (!p.leaving) leave(p); continue; }
      p.task = t;
      if (t.status === "Completed" && !p.leaving) cheer(p);
    }
    const known = new Set(world.people.map((p) => p.id));
    const fresh = pending.filter((t) => !known.has(t.id)).sort((a, b) => (b.isStat - a.isStat) || a.createdAt.localeCompare(b.createdAt));
    let room = cap - world.people.filter((p) => !p.leaving).length;
    for (const t of fresh) {
      if (room-- <= 0) break;
      const p = makePerson(t, world.def.door);
      p.run = !!t.isStat;
      world.people.push(p);
    }
    world.hidden = Math.max(0, pending.length - world.people.filter((p) => !p.leaving).length);
    world.snapping = instant || reduced();
    assignSeats();
    world.snapping = false;
    world.doneToday = tasks.filter((t) => t.status === "Completed" && t.completedAt && todayKey() === dayOf(t.completedAt)).length;
    world.statOpen = pending.filter((t) => t.isStat).length;
    world.overdue = pending.filter((t) => isOverdue(t)).length;
    world.version++;
    updatePanel();
  }
  function cheer(p) {
    p.leaving = true; p.seat = null;
    if (reduced()) { p.state = "gone"; return; }
    p.state = "cheer"; p.timer = 1.6; p.path = [];
    burst(p.x, p.y, 34);
    world.def.onEvent?.("done", p, world);
  }
  function leave(p) {
    p.leaving = true; p.seat = null;
    if (reduced()) { p.state = "gone"; return; }
    p.run = false; goTo(p, world.def.door, "exit");
  }
  function burst(cx, cy, n) {
    if (reduced()) return;
    const S = world.def.unit, colors = ["#f43f5e", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#fde047"];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 0.8 + Math.random() * 1.8;
      world.parts.push({ x: (cx + 0.5) * S, y: 1.5, z: (cy + 0.5) * S, vx: Math.cos(a) * s, vy: 2.5 + Math.random() * 2.5, vz: Math.sin(a) * s, life: 0, max: 1.6 + Math.random() * 0.8, c: rgb(colors[i % colors.length]), r: Math.random() * 6 });
    }
  }

  /* ---------- simulation step ---------- */
  function angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
  function update(dt) {
    world.time += dt;
    for (const p of world.people) {
      if (reduced()) { p.sitT = p.state === "sit" ? 1 : 0; p.yaw = FACE_YAW[p.face] ?? p.yaw; }
      p.t += dt;
      if (p.state === "walk" || p.state === "leave") {
        const speed = (p.run || p.task.isStat ? 4.6 : 2.9) * world.speed;
        let move = speed * dt;
        while (move > 0 && p.path.length) {
          const n = p.path[0], dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy);
          if (d > 0.001) p.face = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
          if (d <= move) { p.x = n.x; p.y = n.y; p.path.shift(); move -= d; }
          else { p.x += (dx / d) * move; p.y += (dy / d) * move; move = 0; }
        }
        if (!p.path.length) arrive(p);
      } else if (p.state === "cheer") {
        p.timer -= dt * world.speed;
        if (p.timer <= 0) { p.leaving = true; goTo(p, world.def.door, "exit"); if (p.state === "cheer") p.state = "leave"; }
      }
      const target = p.state === "cheer" ? world.cam.az : FACE_YAW[p.face];
      p.yaw += angDiff(p.yaw, target) * Math.min(1, dt * (p.state === "sit" ? 6 : 9));
      p.sitT = clamp(p.sitT + (p.state === "sit" ? dt * 3 : -dt * 4), 0, 1);
    }
    const before = world.people.length;
    world.people = world.people.filter((p) => p.state !== "gone");
    if (world.people.length !== before) sync();
    for (const q of world.parts) { q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= 6 * dt; if (q.y < 0.02) { q.y = 0.02; q.vx *= 0.8; q.vz *= 0.8; q.vy = 0; } }
    world.parts = world.parts.filter((q) => q.life < q.max);
    world.def.update?.(world, dt);
  }

  /* =====================================================================
     3D scene building
     ===================================================================== */
  const hexOr = (c, fallback) => rgb(c || fallback);

  /** turn one part description into a draw call */
  function partDraw(part, ox, oy, oz) {
    let m = M.translate(ox + part.p[0], oy + part.p[1], oz + part.p[2]);
    if (part.ry) m = M.mul(m, M.rotY(part.ry));
    if (part.rx) m = M.mul(m, M.rotX(part.rx));
    if (part.rz) m = M.mul(m, M.rotZ(part.rz));
    m = M.mul(m, M.scale(part.d[0], part.d[1], part.d[2]));
    return { mesh: part.s, m, c: rgb(part.c || "#888888"), spec: part.spec || 0, emis: part.emis || 0, pat: part.pat || 0, noShadow: !!part.noShadow, twoSided: !!part.twoSided, texName: part.tex || null };
  }

  function compileStatic() {
    const { def, items } = world, S = def.unit, out = [];
    // ground "table" the room sits on
    const W = def.cols * S, D = def.rows * S;
    out.push(partDraw({ s: "box", p: [W / 2, -0.21, D / 2], d: [W + 120, 0.3, D + 120], c: def.ground || "#262d3a", pat: 0, noShadow: true }, 0, 0, 0));
    // floor
    const fl = def.floor || {};
    out.push(partDraw({ s: "box", p: [W / 2, -0.03, D / 2], d: [W, 0.06, D], c: fl.color || "#b9c2cf", pat: fl.pattern ?? 1, spec: fl.spec || 0.05, noShadow: true }, 0, 0, 0));
    for (const it of items) {
      const t = def.types[it.type]; if (!t?.parts) continue;
      let parts = [];
      try { parts = t.parts(it, { unit: S, util, world, def }) || []; } catch (e) { console.error("Playground: parts() failed for", it.type, e); }
      for (const part of parts) { const d = partDraw(part, it.x * S, 0, it.y * S); d.itemId = it.id; d.wall = t.wall || null; out.push(d); }
    }
    world.static = out;
    world.walls = buildWalls();
  }

  /** walls from def.walls: {height, thick, color, trim, open:{back:[{at,w,sill,h,door}],left,right,front}} */
  function buildWalls() {
    const { def } = world, cfg = def.walls; if (!cfg) return [];
    const S = def.unit, W = def.cols * S, D = def.rows * S, T = cfg.thick || 0.18, H = cfg.height || 2.8, LOW = cfg.low || 0.32;
    const color = cfg.color || "#e9e5dd", trim = cfg.trim || "#8c95a1", base = cfg.base || trim;
    const sides = {
      back: { n: [0, 0, 1], len: W + 2 * T, start: -T, c: [W / 2, 0, -T / 2] },
      front: { n: [0, 0, -1], len: W + 2 * T, start: -T, c: [W / 2, 0, D + T / 2] },
      left: { n: [1, 0, 0], len: D, start: 0, c: [-T / 2, 0, D / 2] },
      right: { n: [-1, 0, 0], len: D, start: 0, c: [W + T / 2, 0, D / 2] },
    };
    const out = [];
    for (const [name, sd] of Object.entries(sides)) {
      const full = [], low = [];
      const place = (a, b, y0, y1, c, extra) => {          // a..b along the wall, y0..y1 up
        if (b - a < 0.001 || y1 - y0 < 0.001) return null;
        const horiz = name === "back" || name === "front";
        const along = horiz ? (v) => v : (v) => v;
        const z = name === "back" ? -T : name === "front" ? D : 0, x = name === "left" ? -T : name === "right" ? W : 0;
        const part = horiz ? { s: "box", p: [along((a + b) / 2), (y0 + y1) / 2, z + T / 2], d: [b - a, y1 - y0, T], c, pat: 3, ...extra }
          : { s: "box", p: [x + T / 2, (y0 + y1) / 2, (a + b) / 2], d: [T, y1 - y0, b - a], c, pat: 3, ...extra };
        return partDraw(part, 0, 0, 0);
      };
      const opens = [...(cfg.open?.[name] || [])].sort((p, q) => p.at - q.at);
      let cur = sd.start; const end = sd.start + sd.len;
      const push = (d) => { if (d) full.push(d); };
      for (const o of opens) {
        const a = o.at, b = o.at + o.w, sill = o.sill || 0, top = sill + o.h;
        push(place(cur, a, 0, H, color)); cur = b;
        push(place(a, b, 0, sill, color)); push(place(a, b, top, H, color));
        const fr = 0.06;
        const frame = (x0, x1, y0, y1) => push(place(x0, x1, y0, y1, trim));
        if (!o.door) frame(a, b, sill - fr, sill), frame(a, b, top, top + fr);      // sill + head
        frame(a, a + fr, sill, top); frame(b - fr, b, sill, top);                    // jambs
        if (!o.door) {                                                                // glass + mullion
          const horiz = name === "back" || name === "front";
          const mid = (a + b) / 2, gy = sill + o.h / 2;
          const gp = horiz ? { s: "box", p: [mid, gy, (name === "back" ? -T : D) + T / 2], d: [o.w - 2 * fr, o.h, 0.02], c: "#bfe3ff", emis: 0.55, noShadow: true }
            : { s: "box", p: [(name === "left" ? -T : W) + T / 2, gy, mid], d: [0.02, o.h, o.w - 2 * fr], c: "#bfe3ff", emis: 0.55, noShadow: true };
          full.push(partDraw(gp, 0, 0, 0));
          if (o.w > 1.2) push(place(mid - 0.025, mid + 0.025, sill, top, trim));
        } else if (name === "front") {                                                // open door leaf
          const wl = o.w - 0.1, ang = 1.25;
          full.push(partDraw({ s: "box", p: [a + Math.cos(ang) * wl / 2 + 0.03, o.h / 2, D - Math.sin(ang) * wl / 2], d: [wl, o.h - 0.05, 0.045], c: "#5b3a22", ry: ang, spec: 0.2 }, 0, 0, 0));
        }
      }
      push(place(cur, end, 0, H, color));
      push(place(sd.start, end, 0, 0.1, base));                                       // skirting
      // low "cutaway" version used when this wall faces the camera
      let c2 = sd.start;
      for (const o of opens.filter((q) => q.door)) { if (low.length >= 0) { const d1 = place(c2, o.at, 0, LOW, color); if (d1) low.push(d1); c2 = o.at + o.w; } }
      const d2 = place(c2, end, 0, LOW, color); if (d2) low.push(d2);
      out.push({ name, n: sd.n, c: sd.c, full, low });
    }
    return out;
  }

  /* ---------- sun / sky from the time of day ---------- */
  function lighting() {
    const now = new Date();
    const hour = world.hour == null ? now.getHours() + now.getMinutes() / 60 : world.hour;
    const f = clamp(Math.sin(Math.PI * (hour - 5.5) / 14), 0, 1);             // 0 at night, 1 around noon
    const day = clamp(f * 1.8, 0, 1);
    const elev = 0.12 + 0.95 * f;
    const psi = clamp((hour - 6) / 12, 0, 1) * Math.PI;
    let hx = -0.3 - 0.8 * Math.cos(psi), hz = -0.9; const hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
    const warm = [1.0, 0.55, 0.3], white = [1.0, 0.93, 0.82], k = smooth(0.1, 0.55, f);
    const sc = day > 0.02 ? 2.3 * Math.pow(day, 1.2) : 0;
    let dir = [hx * Math.cos(elev), Math.sin(elev), hz * Math.cos(elev)];
    let col = [0, 1, 2].map((i) => lerp(warm[i], white[i], k) * sc);
    if (day <= 0.02) { dir = [-0.35, 0.8, -0.45]; col = [0.28, 0.34, 0.55]; }
    const night = 1 - day;
    return {
      hour, day, night, sun: { dir, col },
      sky: [lerp(0.3, 0.62, day), lerp(0.34, 0.69, day), lerp(0.52, 0.82, day)],
      ground: [lerp(0.2, 0.42, day), lerp(0.2, 0.38, day), lerp(0.26, 0.34, day)],
      bg: [lerp(0.05, 0.56, day), lerp(0.07, 0.68, day), lerp(0.13, 0.82, day)],
    };
  }

  /* ---------- camera ---------- */
  function homeCam(def) {
    const S = def.unit, W = def.cols * S, D = def.rows * S, big = Math.max(W, D);
    return { az: 0.3, el: 0.62, dist: big * 0.88, tx: W / 2, ty: 0.5, tz: D / 2 + 0.4, fov: 0.72, fp: null };
  }
  function cameraPose() {
    const c = world.cam;
    if (c.fp) {
      const p = world.people.find((x) => x.id === c.fp);
      if (p) {
        const S = world.def.unit, sit = p.sitT;
        const pos = personRoot(p);
        const eyeY = lerp(1.62, 1.18, sit) * p.height / 1.0;
        const look = p.yaw + (c.look || 0);
        const e = [pos[0] + Math.sin(p.yaw) * 0.1, eyeY, pos[2] + Math.cos(p.yaw) * 0.1];
        return { eye: e, target: [e[0] + Math.sin(look), e[1] - 0.06 - (sit ? 0.08 : 0), e[2] + Math.cos(look)], fov: 1.15, S };
      }
      c.fp = null; renderControls();
    }
    const ce = Math.cos(c.el);
    return { eye: [c.tx + c.dist * Math.sin(c.az) * ce, c.ty + c.dist * Math.sin(c.el), c.tz + c.dist * Math.cos(c.az) * ce], target: [c.tx, c.ty, c.tz], fov: c.fov };
  }
  function clampCam() {
    const c = world.cam, S = world.def.unit;
    c.el = clamp(c.el, 0.1, 1.5); c.dist = clamp(c.dist, 3, 36);
    c.tx = clamp(c.tx, -2, world.def.cols * S + 2); c.tz = clamp(c.tz, -2, world.def.rows * S + 2);
  }

  /* ---------- people drawing (articulated) ---------- */
  function personRoot(p) {
    const S = world.def.unit;
    let x = (p.x + 0.5) * S, z = (p.y + 0.5) * S;
    if (p.sitT > 0 && p.seat) { const f = FACE_VEC[p.seat.seat.face] || [0, -1]; x -= f[0] * 0.08 * p.sitT; z -= f[1] * 0.08 * p.sitT; }
    return [x, 0, z];
  }
  function poseOf(p) {
    const t = p.t, moving = p.state === "walk" || p.state === "leave";
    const run = p.run || p.task.isStat;
    const o = { hipY: 0.9, lean: 0, hipL: 0, hipR: 0, kneeL: 0, kneeR: 0, shL: 0.04, shR: 0.04, elL: -0.15, elR: -0.15, zL: 0.05, zR: -0.05, headP: 0, headY: 0, lift: 0, smile: 0, sweat: 0 };
    if (moving) {
      const ph = t * (run ? 13 : 9.5), amp = run ? 0.8 : 0.5, s = Math.sin(ph);
      o.hipL = s * amp; o.hipR = -s * amp;
      o.kneeL = Math.max(0, -Math.cos(ph)) * amp * 1.4; o.kneeR = Math.max(0, Math.cos(ph)) * amp * 1.4;
      o.shL = -o.hipL * 0.9; o.shR = -o.hipR * 0.9; o.elL = -0.3 - (run ? 0.9 : 0.1); o.elR = o.elL;
      o.lean = run ? 0.2 : 0.05; o.lift = Math.abs(Math.sin(ph)) * (run ? 0.06 : 0.03);
    } else if (p.state === "cheer") {
      o.lift = Math.abs(Math.sin(t * 9)) * 0.28; o.shL = o.shR = -2.85; o.zL = 0.35; o.zR = -0.35; o.elL = o.elR = -0.1; o.smile = 1; o.headP = -0.2;
      o.hipL = o.hipR = 0.15; o.kneeL = o.kneeR = 0.3;
    } else {
      o.shL += Math.sin(t * 1.4) * 0.03; o.shR -= Math.sin(t * 1.4) * 0.03;
      o.headY = Math.sin(t * 0.5 + p.seed) * 0.5 * (p.state === "wait" ? 1 : 0.4);
      if (p.state === "wait") { o.lean = Math.sin(t * 0.8) * 0.02; o.elL = o.elR = -0.5; o.shL = o.shR = -0.2; }
    }
    if (p.sitT > 0) {                    // blend towards the typing-at-desk pose
      const k = p.sitT, ty = Math.sin(t * 17 + p.seed) * 0.05, tz = Math.sin(t * 13 + 1) * 0.04;
      const mix = (key, v) => { o[key] = lerp(o[key], v, k); };
      mix("hipY", 0.5); mix("hipL", -Math.PI / 2); mix("hipR", -Math.PI / 2); mix("kneeL", Math.PI / 2); mix("kneeR", Math.PI / 2);
      mix("shL", -0.85 + tz); mix("shR", -0.85 - tz); mix("elL", -1.0 + ty); mix("elR", -1.0 - ty);
      mix("zL", 0.12); mix("zR", -0.12); mix("lean", 0.06); mix("headP", 0.22); mix("lift", 0);
      o.headY = lerp(o.headY, Math.sin(t * 0.4 + p.seed) * 0.1, k);
    }
    return o;
  }

  function personDraws(p, out) {
    const [rx, , rz] = personRoot(p), po = poseOf(p), sc = p.height;
    const root = M.mul(M.translate(rx, po.lift, rz), M.mul(M.rotY(p.yaw), M.scale(sc, sc, sc)));
    const add = (mesh, base, cx, cy, cz, sx, sy, sz, c, spec = 0, emis = 0) =>
      out.push({ mesh, m: M.mul(base, M.mul(M.translate(cx, cy, cz), M.scale(sx, sy, sz))), c, spec, emis });
    const hip = M.mul(root, M.translate(0, po.hipY, 0));
    // legs
    for (const [side, ang, knee] of [[1, po.hipL, po.kneeL], [-1, po.hipR, po.kneeR]]) {
      const th = M.mul(M.mul(hip, M.translate(side * 0.095, 0, 0)), M.rotX(ang));
      add("cyl", th, 0, -0.21, 0, 0.14, 0.42, 0.14, p.pants);
      const sh = M.mul(M.mul(th, M.translate(0, -0.42, 0)), M.rotX(knee));
      add("sph", sh, 0, 0, 0, 0.125, 0.125, 0.125, p.pants);
      add("cyl", sh, 0, -0.215, 0, 0.1, 0.43, 0.1, p.pants);
      const foot = M.mul(sh, M.translate(0, -0.43, 0));
      const fl = (ang + knee) * -1 * 0 + 0;                                        // shoes stay flat to the shin
      add("box", M.mul(foot, M.rotX(p.sitT > 0.5 ? -0.1 : 0 + fl)), 0, -0.02, 0.05, 0.1, 0.07, 0.25, rgb("#161a22"), 0.2);
    }
    add("sph", hip, 0, 0.02, 0, 0.35, 0.22, 0.23, p.pants);
    // torso
    const tor = M.mul(hip, M.rotX(po.lean));
    add("sph", tor, 0, 0.27, 0, 0.37, 0.62, 0.25, p.shirt, 0.05);
    add("sph", tor, 0, 0.52, 0, 0.4, 0.2, 0.24, p.shirt, 0.05);                      // shoulders
    add("cyl", tor, 0, 0.62, 0, 0.1, 0.1, 0.1, p.skin);                              // neck
    // arms
    for (const [side, sh, el, z] of [[1, po.shL, po.elL, po.zL], [-1, po.shR, po.elR, po.zR]]) {
      const arm = M.mul(M.mul(M.mul(tor, M.translate(side * 0.2, 0.5, 0)), M.rotZ(side > 0 ? -z : -z)), M.rotX(sh));
      add("sph", arm, 0, 0, 0, 0.115, 0.115, 0.115, p.shirt);
      add("cyl", arm, 0, -0.14, 0, 0.095, 0.3, 0.095, p.shirt);
      const fa = M.mul(M.mul(arm, M.translate(0, -0.29, 0)), M.rotX(el));
      add("cyl", fa, 0, -0.13, 0, 0.07, 0.28, 0.07, p.skin);
      add("sph", fa, 0, -0.29, 0, 0.09, 0.1, 0.07, p.skin);
    }
    // head
    const head = M.mul(M.mul(M.mul(tor, M.translate(0, 0.64, 0)), M.rotY(po.headY)), M.rotX(po.headP));
    add("sph", head, 0, 0.12, 0, 0.21, 0.25, 0.23, p.skin, 0.05);
    const hy = 0.12;
    const hair = p.hair;
    if (p.hairStyle === 3) add("sph", head, 0, hy + 0.06, -0.02, 0.34, 0.31, 0.33, hair);                       // afro
    else {
      add("sph", head, 0, hy + 0.045, -0.02, 0.225, 0.2, 0.245, hair);                                           // short cap
      if (p.hairStyle === 1) add("sph", head, 0, hy - 0.06, -0.1, 0.2, 0.34, 0.13, hair);                         // long
      if (p.hairStyle === 2) add("sph", head, 0, hy + 0.2, -0.04, 0.12, 0.12, 0.12, hair);                        // bun
    }
    add("sph", head, 0.062, hy + 0.01, 0.1, 0.03, 0.035, 0.02, rgb("#10131a"), 0.6);                             // eyes
    add("sph", head, -0.062, hy + 0.01, 0.1, 0.03, 0.035, 0.02, rgb("#10131a"), 0.6);
    add("box", head, 0, hy - 0.075, 0.108, 0.045 + po.smile * 0.05, 0.012 + po.smile * 0.018, 0.01, rgb("#7a2a2a"));
    if (po.sweat || (isOverdue(p.task) && p.task.status === "Pending" && p.state === "sit")) {
      const d = (world.time * 1.6 + p.seed) % 1;
      add("sph", head, 0.13, hy + 0.05 - d * 0.12, 0.05, 0.035, 0.05, 0.035, rgb("#7dd3fc"), 0.8, 0.3);
    }
    // alert rings on the floor
    if (p.task.isStat && p.task.status === "Pending") {
      const a = 0.5 + 0.5 * Math.sin(world.time * 6);
      out.push({ mesh: "cyl", m: M.mul(M.translate(rx, 0.012, rz), M.scale(0.95 + a * 0.1, 0.012, 0.95 + a * 0.1)), c: rgb("#ef4444"), emis: 0.5 + a * 0.6, noShadow: true });
    }
    if (world.selected === p.id) out.push({ mesh: "cyl", m: M.mul(M.translate(rx, 0.02, rz), M.scale(0.8, 0.012, 0.8)), c: rgb("#fde047"), emis: 1, noShadow: true });
  }

  /* ---------- per-frame draw list ---------- */
  function frameDraws() {
    const { def } = world, S = def.unit, L = world.light, pose = world.pose, out = [];
    const eye = pose.eye;
    const sideVisible = new Map();
    for (const w of world.walls || []) {
      const vis = w.n[0] * (eye[0] - w.c[0]) + w.n[2] * (eye[2] - w.c[2]) > 0.2;
      sideVisible.set(w.name, vis);
      out.push(...(vis ? w.full : w.low));
    }
    for (const d of world.static) {
      if (d.wall && sideVisible.get(d.wall) === false) continue;
      if (d.texName) d.tex = world.textures[d.texName]?.tex || null;
      out.push(d);
    }
    // dynamic parts (a lit monitor when someone sits there ...)
    for (const it of world.items) {
      const t = def.types[it.type]; if (!t?.dyn) continue;
      if (t.wall && sideVisible.get(t.wall) === false) continue;
      let parts = [];
      try { parts = t.dyn(it, { person: world.occupied.get(it.id) || null, time: world.time, world, light: L, util }) || []; } catch (e) { console.error("Playground: dyn() failed", e); }
      for (const part of parts) out.push(partDraw(part, it.x * S, 0, it.y * S));
    }
    for (const p of world.people) { if (world.cam.fp === p.id) continue; personDraws(p, out); }
    for (const q of world.parts) {
      const m = M.mul(M.translate(q.x, q.y, q.z), M.mul(M.rotY(q.r + q.life * 5), M.mul(M.rotX(q.life * 7), M.scale(0.06, 0.012, 0.035))));
      out.push({ mesh: "box", m, c: q.c, emis: 0.5, noShadow: true });
    }
    if (world.edit) editDraws(out);
    // sweep-down: slim "hidden people" indicator needs no 3D
    return out;
  }

  function editDraws(out) {
    const { def } = world, S = def.unit, Y = 0.014;
    const flat = (x0, z0, w, d, c, emis = 0.9, y = Y, th = 0.01) => out.push({ mesh: "box", m: M.mul(M.translate((x0 + w / 2) * S, y, (z0 + d / 2) * S), M.scale(w * S, th, d * S)), c: rgb(c), emis, noShadow: true });
    for (let x = 0; x <= def.cols; x++) flat(x - 0.02, 0, 0.04, def.rows, "#7dd3fc", 0.5, 0.008, 0.004);
    for (let y = 0; y <= def.rows; y++) flat(0, y - 0.02, def.cols, 0.04, "#7dd3fc", 0.5, 0.008, 0.004);
    for (const it of world.items) {
      if (def.types[it.type]?.fixed) continue;
      const r = rectOf(it, def), sel = world.sel === it.id, c = sel ? (world.invalid ? "#ef4444" : "#2563eb") : "#38bdf8", e = sel ? 1 : 0.6, th = sel ? 0.09 : 0.04;
      if (def.types[it.type]?.solid !== false || sel) {
        flat(r.x, r.y, r.w, th / S * 0.5, c, e, Y + 0.004); flat(r.x, r.y + r.h - th / S * 0.5, r.w, th / S * 0.5, c, e, Y + 0.004);
        flat(r.x, r.y, th / S * 0.5, r.h, c, e, Y + 0.004); flat(r.x + r.w - th / S * 0.5, r.y, th / S * 0.5, r.h, c, e, Y + 0.004);
      }
      if (it.seat) { const sc = seatCell(it); flat(sc.x + 0.08, sc.y + 0.08, 0.84, 0.84, "#22c55e", 0.9, Y + 0.002); }
    }
    flat(def.door.x + 0.06, def.door.y + 0.06, 0.88, 0.88, "#ef4444", 0.9, Y + 0.002);
  }

  /* ---------- canvas textures for scenes (scoreboard, clock ...) ---------- */
  function makeTextures() {
    world.textures = {};
    for (const [name, t] of Object.entries(world.def.textures || {})) {
      const cv = document.createElement("canvas"); cv.width = t.w || 256; cv.height = t.h || 128;
      const entry = { canvas: cv, ctx: cv.getContext("2d"), def: t, tex: null, last: -1e9, key: "" };
      try { t.draw(entry.ctx, cv.width, cv.height, world); entry.tex = R.makeTexture(cv); entry.last = performance.now(); } catch (e) { console.error("Playground: texture failed", name, e); }
      world.textures[name] = entry;
    }
  }
  function refreshTextures() {
    const now = performance.now();
    for (const t of Object.values(world.textures)) {
      if (!t.tex) continue;
      const key = `${world.version}`;
      if (now - t.last < (t.def.every ?? 1000) && t.key === key) continue;
      try { t.def.draw(t.ctx, t.canvas.width, t.canvas.height, world); R.updateTexture(t.tex, t.canvas); } catch { /* ignore */ }
      t.last = now; t.key = key;
    }
  }

  /* ---------- render one frame ---------- */
  function draw() {
    if (!world || !R) return;
    clampCam();
    world.light = lighting(); world.pose = cameraPose();
    refreshTextures();
    const L = world.light, S = world.def.unit, W = world.def.cols * S, D = world.def.rows * S;
    const draws = frameDraws();
    R.render({
      draws, eye: world.pose.eye, target: world.pose.target, fov: world.pose.fov, sun: L.sun,
      sky: L.sky, ground: L.ground, bg: L.bg, fog: L.bg, shadows: world.shadows,
      bounds: { cx: W / 2, cz: D / 2, r: Math.hypot(W, D) / 2 + 1.5 },
    });
    placeTags();
  }

  /** floating task tags are real HTML so the text stays sharp */
  function placeTags() {
    const live = new Set();
    const rect = ui.canvas.getBoundingClientRect(), stage = ui.stage.getBoundingClientRect();
    for (const p of world.people) {
      const crowded = world.people.length > 6 || ui.stage.clientWidth < 620;
      const key = p.task.isStat || isOverdue(p.task) || world.selected === p.id;
      const show = (p.state === "sit" || p.state === "wait" || world.selected === p.id) && (key || !crowded) && world.cam.fp !== p.id;
      let tag = world.tags.get(p.id);
      if (!show) { if (tag) tag.hidden = true; continue; }
      const [rx, , rz] = personRoot(p);
      const pr = R.project(rx, (p.sitT > 0.5 ? 1.5 : 1.95) * p.height, rz);
      if (!tag) { tag = h("div", "pg-tag"); ui.tags.append(tag); world.tags.set(p.id, tag); }
      live.add(p.id);
      const label = (p.task.isStat ? "STAT · " : isOverdue(p.task) ? "LATE · " : "") + (p.task.title.length > 26 ? p.task.title.slice(0, 25) + "…" : p.task.title);
      if (tag.dataset.l !== label) { tag.textContent = label; tag.dataset.l = label; }
      tag.className = "pg-tag" + (p.task.isStat ? " is-stat" : isOverdue(p.task) ? " is-late" : "") + (world.selected === p.id ? " is-sel" : "");
      if (!pr || pr.x < -0.05 || pr.x > 1.05) { tag.hidden = true; continue; }
      tag.hidden = false;
      tag.style.transform = `translate(${(rect.left - stage.left + pr.x * rect.width).toFixed(1)}px, ${(rect.top - stage.top + pr.y * rect.height).toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [id, tag] of world.tags) if (!live.has(id) && !world.people.some((p) => p.id === id)) { tag.remove(); world.tags.delete(id); }
  }

  /* ---------- main loop ---------- */
  let raf = 0, last = 0, running = false, slowTimer = 0;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    try {
      if (!world.paused) update(reduced() ? 0 : dt);
      draw();
    } catch (e) { console.error("Playground: frame failed", e); }
    if (reduced()) slowTimer = setTimeout(() => { raf = requestAnimationFrame(frame); }, 500);
    else raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !world || !R) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); clearTimeout(slowTimer); }
  const kick = () => { if (running && reduced()) { try { draw(); } catch { /* ignore */ } } };

  /* ---------- canvas sizing ---------- */
  function resize() {
    if (!world || !R) return;
    const w = Math.max(280, ui.stage.clientWidth), hh = Math.round(w < 620 ? w * 0.9 : w * 0.6);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ui.canvas.style.width = w + "px"; ui.canvas.style.height = hh + "px";
    R.resize(Math.round(w * dpr), Math.round(hh * dpr));
    if (running) { try { draw(); } catch { /* ignore */ } }
  }

  /* ---------- scene selection ---------- */
  function selectScene(id) {
    const def = scenes.get(id) || scenes.values().next().value;
    if (!def || !R) return;
    stop();
    lsSet("scene", def.id);
    world = {
      def, items: buildItems(def), people: [], parts: [], grid: null, occupied: new Map(), static: [], walls: [], textures: {}, tags: new Map(),
      time: 0, speed: lsGet("speed", 1), paused: false, shadows: lsGet("shadows", true), hour: lsGet("hour", null),
      edit: false, sel: null, selected: null, hidden: 0, doneToday: 0, statOpen: 0, overdue: 0, version: 0, cam: homeCam(def), light: null, pose: null,
    };
    ui.tags.textContent = "";
    rebuildGrid(); compileStatic(); makeTextures();
    renderTabs(); renderControls(); renderEditBar();
    resize();
    sync(true);
    if (isVisible()) start();
  }

  /* ---------- panel / DOM ---------- */
  function buildUI(root) {
    root.textContent = "";
    ui = {};
    const head = h("div", "pg-head");
    ui.tabs = h("div", "pg-tabs"); ui.tabs.setAttribute("role", "tablist"); ui.tabs.setAttribute("aria-label", "Playground scenes");
    ui.summary = h("p", "pg-summary"); ui.summary.setAttribute("aria-live", "polite");
    head.append(ui.tabs, ui.summary);

    ui.stage = h("div", "pg-stage");
    ui.canvas = h("canvas", "pg-canvas"); ui.canvas.setAttribute("role", "img"); ui.canvas.tabIndex = 0;
    ui.tags = h("div", "pg-tags"); ui.tags.setAttribute("aria-hidden", "true");
    ui.badge = h("div", "pg-waiting"); ui.badge.hidden = true;
    ui.help = h("div", "pg-help", "Drag to look around · right-drag or Shift+drag to move · scroll to zoom · click a person");
    ui.stage.append(ui.canvas, ui.tags, ui.badge, ui.help);

    ui.controls = h("div", "pg-controls");
    ui.quick = h("form", "pg-quick");
    ui.quickInput = h("input"); ui.quickInput.type = "text"; ui.quickInput.placeholder = "Hire a new task: e.g. Call lab ! #clinical"; ui.quickInput.maxLength = 140;
    ui.quickInput.setAttribute("aria-label", "Quick add a task");
    const qb = h("button", "pg-btn pg-btn--primary", "Add"); qb.type = "submit";
    ui.quick.append(ui.quickInput, qb);

    ui.info = h("div", "pg-info"); ui.info.hidden = true;
    ui.roster = h("ul", "pg-roster"); ui.roster.setAttribute("aria-label", "People in this scene");
    ui.editBar = h("div", "pg-editbar"); ui.editBar.hidden = true;

    const side = h("aside", "pg-side"); side.append(ui.quick, ui.info, ui.roster);
    const main = h("div", "pg-main"); main.append(ui.stage, ui.controls, ui.editBar);
    const wrap = h("div", "pg-layout"); wrap.append(main, side);
    root.append(head, wrap);

    ui.quick.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = ui.quickInput.value.trim(); if (!text) return;
      try {
        const parsed = TaskStore.parseQuickAdd(text);
        if (!parsed.title) { say("Type a task title first."); return; }
        tp().store.addTask(parsed); ui.quickInput.value = "";
      } catch (err) { say(err.message || "Could not add that task."); }
    });
    ui.canvas.addEventListener("pointerdown", onDown);
    ui.canvas.addEventListener("pointermove", onMove);
    ui.canvas.addEventListener("pointerup", onUp);
    ui.canvas.addEventListener("pointercancel", onUp);
    ui.canvas.addEventListener("wheel", onWheel, { passive: false });
    ui.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    ui.canvas.addEventListener("keydown", onKey);
    ui.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stop(); say("The 3D view paused (graphics reset). Switch tabs and come back to resume."); });
    ui.canvas.addEventListener("webglcontextrestored", () => { try { initRenderer(); if (world) { makeTextures(); onVisibility(); } } catch { /* ignore */ } });
    new ResizeObserver(() => resize()).observe(ui.stage);
  }

  function renderTabs() {
    if (!ui) return;
    ui.tabs.textContent = "";
    for (const def of scenes.values()) {
      const b = h("button", "pg-tab", def.name); b.type = "button"; b.setAttribute("role", "tab");
      const on = world && world.def.id === def.id;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.addEventListener("click", () => { if (!on) selectScene(def.id); });
      ui.tabs.append(b);
    }
  }

  const TIMES = [["Live time", null], ["Morning", 8], ["Noon", 12.5], ["Evening", 18], ["Night", 22]];
  function renderControls() {
    ui.controls.textContent = "";
    const mk = (label, fn, cls = "") => { const b = h("button", `pg-btn ${cls}`, label); b.type = "button"; b.addEventListener("click", fn); ui.controls.append(b); return b; };
    ui.pause = mk(world.paused ? "Resume" : "Pause", () => { world.paused = !world.paused; ui.pause.textContent = world.paused ? "Resume" : "Pause"; });
    ui.speed = mk(`Speed ${world.speed}×`, () => { world.speed = world.speed >= 3 ? 1 : world.speed + 1; lsSet("speed", world.speed); ui.speed.textContent = `Speed ${world.speed}×`; });
    mk("Reset view", () => { world.cam = homeCam(world.def); renderControls(); kick(); });
    ui.fp = mk(world.cam.fp ? "Exit first person" : "First person", () => toggleFirstPerson(), "pg-btn--ghost");
    ui.shadows = mk(`Shadows ${world.shadows ? "on" : "off"}`, () => { world.shadows = !world.shadows; lsSet("shadows", world.shadows); ui.shadows.textContent = `Shadows ${world.shadows ? "on" : "off"}`; kick(); }, "pg-btn--ghost");
    const sel = h("select", "pg-select"); sel.setAttribute("aria-label", "Time of day");
    TIMES.forEach(([n, v], i) => { const o = h("option", "", n); o.value = String(i); if (v === world.hour) o.selected = true; sel.append(o); });
    sel.addEventListener("change", () => { world.hour = TIMES[+sel.value][1]; lsSet("hour", world.hour); kick(); });
    ui.controls.append(sel);
    ui.edit = mk(world.edit ? "Done editing" : "Edit layout", toggleEdit, "pg-btn--ghost");
  }
  function toggleFirstPerson() {
    if (world.cam.fp) { world.cam.fp = null; world.cam.look = 0; }
    else {
      const p = world.people.find((x) => x.id === world.selected) || world.people.find((x) => !x.leaving);
      if (!p) { say("Nobody is here yet. Add a task first."); return; }
      world.selected = p.id; world.cam.fp = p.id; world.cam.look = 0; world.edit = false; renderEditBar();
    }
    renderControls(); updatePanel(); kick();
  }

  function renderEditBar() {
    ui.editBar.textContent = "";
    ui.editBar.hidden = !world.edit;
    if (!world.edit) return;
    ui.editBar.append(h("p", "pg-hint", "Drag furniture to move it. Green squares are chairs; the red square is the door. Drag empty floor to look around."));
    const row = h("div", "pg-editrow");
    for (const [name, t] of Object.entries(world.def.types)) {
      if (!t.addable) continue;
      const b = h("button", "pg-btn", `+ ${t.label || name}`); b.type = "button"; b.addEventListener("click", () => addItem(name)); row.append(b);
    }
    const rm = h("button", "pg-btn pg-btn--danger", "Remove selected"); rm.type = "button"; rm.addEventListener("click", removeSelected);
    const rs = h("button", "pg-btn pg-btn--ghost", "Reset layout"); rs.type = "button"; rs.addEventListener("click", resetLayout);
    row.append(rm, rs); ui.editBar.append(row);
  }

  function updatePanel() {
    if (!ui || !world) return;
    const working = world.people.filter((p) => p.seat && !p.leaving).length;
    const waiting = world.people.filter((p) => !p.seat && !p.leaving).length + world.hidden;
    const bits = [`${working} working`];
    if (waiting) bits.push(`${waiting} waiting for a desk`);
    bits.push(`${world.doneToday} done today`);
    if (world.statOpen) bits.push(`${world.statOpen} STAT`);
    if (world.overdue) bits.push(`${world.overdue} overdue`);
    ui.summary.textContent = `${world.def.name}: ${bits.join(" · ")}`;
    ui.canvas.setAttribute("aria-label", `3D ${ui.summary.textContent}`);
    ui.badge.hidden = !world.hidden; ui.badge.textContent = `+${world.hidden} waiting outside`;

    ui.roster.textContent = "";
    const list = world.people.filter((p) => !p.leaving).sort((a, b) => priority(a) - priority(b));
    if (!list.length) ui.roster.append(h("li", "pg-empty", "Nobody here yet. Add a task and someone will walk in."));
    for (const p of list) {
      const li = h("li"); const b = h("button", "pg-person"); b.type = "button";
      const dot = h("span", "pg-dot"); dot.style.background = p.shirtHex;
      b.append(dot, h("span", "pg-pname", p.task.title));
      if (p.task.isStat) b.append(h("span", "pg-badge pg-badge--stat", "STAT"));
      else if (isOverdue(p.task)) b.append(h("span", "pg-badge pg-badge--late", "Late"));
      if (!p.seat) b.append(h("span", "pg-badge", "Waiting"));
      if (world.selected === p.id) b.setAttribute("aria-pressed", "true");
      b.addEventListener("click", () => selectPerson(p.id === world.selected ? null : p.id));
      li.append(b); ui.roster.append(li);
    }
    renderInfo();
    if (ui.fp) ui.fp.textContent = world.cam.fp ? "Exit first person" : "First person";
  }

  function renderInfo() {
    const p = world.people.find((x) => x.id === world.selected);
    ui.info.hidden = !p; ui.info.textContent = "";
    if (!p) return;
    ui.info.append(h("h3", "pg-info-title", p.task.title));
    const meta = [p.task.category, p.task.date, p.task.timeBlock, p.task.assignee && p.task.assignee !== "Me" ? `for ${p.task.assignee}` : ""].filter(Boolean).join(" · ");
    ui.info.append(h("p", "pg-info-meta", meta));
    const row = h("div", "pg-editrow");
    const done = h("button", "pg-btn pg-btn--primary", "Mark done"); done.type = "button";
    done.addEventListener("click", () => { try { tp().store.toggleStatus(p.id); } catch { say("Could not update that task."); } });
    const fp = h("button", "pg-btn", world.cam.fp === p.id ? "Exit first person" : "First person"); fp.type = "button";
    fp.addEventListener("click", () => { if (world.cam.fp === p.id) toggleFirstPerson(); else { world.cam.fp = p.id; world.cam.look = 0; renderControls(); updatePanel(); kick(); } });
    row.append(done, fp); ui.info.append(row);
  }
  function selectPerson(id) { world.selected = id; updatePanel(); kick(); }

  /* ---------- input: camera + edit mode ---------- */
  const pointers = new Map();
  let gesture = null, drag = null;
  const norm = (e) => { const r = ui.canvas.getBoundingClientRect(); return { nx: (e.clientX - r.left) / r.width, ny: (e.clientY - r.top) / r.height }; };
  function floorCell(e) {
    const { nx, ny } = norm(e), ray = R.ray(nx, ny);
    if (Math.abs(ray.d[1]) < 1e-4) return null;
    const t = -ray.o[1] / ray.d[1]; if (t < 0) return null;
    const S = world.def.unit;
    return { fx: (ray.o[0] + ray.d[0] * t) / S, fy: (ray.o[2] + ray.d[2] * t) / S };
  }
  function personAt(e) {
    const r = ui.canvas.getBoundingClientRect(); let best = null, bd = 46;
    for (const p of world.people) {
      const [x, , z] = personRoot(p), pr = R.project(x, 0.95 * p.height * (p.sitT > 0.5 ? 0.75 : 1), z); if (!pr) continue;
      const d = Math.hypot(pr.x * r.width - (e.clientX - r.left), pr.y * r.height - (e.clientY - r.top));
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function itemAt(fx, fy) {
    const movable = (it) => !world.def.types[it.type]?.fixed;
    return [...world.items].reverse().filter(movable).find((it) => { const r = rectOf(it, world.def); return fx >= r.x && fx < r.x + r.w && fy >= r.y && fy < r.y + r.h && world.def.types[it.type]?.solid !== false; })
      || [...world.items].reverse().filter(movable).find((it) => { const r = rectOf(it, world.def); return fx >= r.x && fx < r.x + r.w && fy >= r.y && fy < r.y + r.h; });
  }
  function onDown(e) {
    if (!world || !R) return;
    ui.canvas.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { ui.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    ui.help.classList.add("is-gone");
    if (pointers.size === 2) { gesture = { mode: "pinch", d: pinchDist(), moved: true }; drag = null; return; }
    gesture = { mode: e.button === 2 || e.shiftKey || e.button === 1 ? "pan" : "orbit", x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    if (world.edit && !world.cam.fp) {
      const c = floorCell(e);
      const hit = c && itemAt(c.fx, c.fy);
      if (hit && gesture.mode === "orbit") {
        world.sel = hit.id; world.invalid = false;
        drag = { it: hit, ox: c.fx - hit.x, oy: c.fy - hit.y, sx: hit.x, sy: hit.y }; gesture.mode = "drag";
      } else { world.sel = null; }
      kick();
    }
  }
  const pinchDist = () => { const v = [...pointers.values()]; return v.length < 2 ? 1 : Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) || 1; };
  function onMove(e) {
    if (!pointers.has(e.pointerId) || !gesture || !world) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const cam = world.cam;
    if (gesture.mode === "pinch" && pointers.size >= 2) {
      const d = pinchDist(); cam.dist = clamp(cam.dist * (gesture.d / d), 3, 36); gesture.d = d; kick(); return;
    }
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    if (Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy) > 5) gesture.moved = true;
    gesture.x = e.clientX; gesture.y = e.clientY;
    if (gesture.mode === "drag" && drag) {
      const c = floorCell(e); if (!c) return;
      const it = drag.it, s = itemSize(it, world.def);
      it.x = clamp(Math.round(c.fx - drag.ox), 0, world.def.cols - s.w); it.y = clamp(Math.round(c.fy - drag.oy), 0, world.def.rows - s.h);
      world.invalid = !fits(it, it.x, it.y); compileStatic(); kick(); return;
    }
    if (cam.fp) { cam.look = clamp((cam.look || 0) - dx * 0.006, -1.3, 1.3); kick(); return; }
    if (gesture.mode === "orbit") { cam.az -= dx * 0.008; cam.el = clamp(cam.el + dy * 0.006, 0.1, 1.5); }
    else if (gesture.mode === "pan") panCam(-dx * cam.dist * 0.0016, -dy * cam.dist * 0.0016);
    kick();
  }
  function panCam(right, fwd) {
    const c = world.cam; c.tx += Math.cos(c.az) * right - Math.sin(c.az) * fwd; c.tz += -Math.sin(c.az) * right - Math.cos(c.az) * fwd;
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    try { ui.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!gesture || !world) return;
    if (gesture.mode === "drag" && drag) {
      const it = drag.it;
      if (world.invalid) { it.x = drag.sx; it.y = drag.sy; world.invalid = false; compileStatic(); }
      else if (it.x !== drag.sx || it.y !== drag.sy) { rebuildGrid(); saveLayout(); assignSeats(); repath(); }
      drag = null;
    } else if (!gesture.moved && gesture.mode === "orbit" && !world.edit) {
      const p = personAt(e); selectPerson(p ? (p.id === world.selected ? null : p.id) : null);
    }
    if (pointers.size < 2 && gesture?.mode === "pinch") gesture = null;
    if (pointers.size === 0) gesture = null;
    kick();
  }
  function onWheel(e) {
    if (!world) return; e.preventDefault();
    world.cam.dist = clamp(world.cam.dist * Math.exp(e.deltaY * 0.0012), 3, 36); kick();
  }
  function onKey(e) {
    if (!world) return;
    const c = world.cam, k = e.key.toLowerCase(); let used = true;
    if (k === "arrowleft" || k === "a") panCam(-0.5, 0); else if (k === "arrowright" || k === "d") panCam(0.5, 0);
    else if (k === "arrowup" || k === "w") panCam(0, 0.5); else if (k === "arrowdown" || k === "s") panCam(0, -0.5);
    else if (k === "q") c.az += 0.12; else if (k === "e") c.az -= 0.12;
    else if (k === "+" || k === "=") c.dist *= 0.9; else if (k === "-") c.dist *= 1.1;
    else if (k === "f") toggleFirstPerson();
    else if (k === "escape" && c.fp) toggleFirstPerson();
    else used = false;
    if (used) { e.preventDefault(); kick(); }
  }

  /* ---------- edit mode ---------- */
  function toggleEdit() {
    if (world.cam.fp) toggleFirstPerson();
    world.edit = !world.edit; world.sel = null;
    ui.edit.textContent = world.edit ? "Done editing" : "Edit layout";
    renderEditBar(); if (!world.edit) saveLayout(); kick();
  }
  function fits(it, x, y) {
    const { def } = world; const t = def.types[it.type]; const s = itemSize(it, def);
    if (x < 0 || y < 0 || x + s.w > def.cols || y + s.h > def.rows) return false;
    const cells = it.seat ? [[x + it.seat.x, y + it.seat.y]] : [];
    for (const [cx, cy] of cells) if (cx < 0 || cy < 0 || cx >= def.cols || cy >= def.rows) return false;
    const rect = { x, y, w: s.w, h: s.h };
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    if (t.solid !== false && hit(rect, { x: def.door.x, y: def.door.y, w: 1, h: 1 })) return false;
    for (const o of world.items) {
      if (o === it) continue;
      const r = def.types[o.type]?.solid === false ? null : rectOf(o, def);
      if (t.solid !== false && r && hit(rect, r)) return false;
      for (const [cx, cy] of cells) if (r && hit({ x: cx, y: cy, w: 1, h: 1 }, r)) return false;
      if (o.seat && t.solid !== false) { const c = seatCell(o); if (hit(rect, { x: c.x, y: c.y, w: 1, h: 1 })) return false; }
    }
    return true;
  }
  function repath() { for (const p of world.people) if (p.seat && !p.leaving) goTo(p, seatCell(p.seat), "sit"); }
  function addItem(type) {
    const t = world.def.types[type], def = world.def;
    const it = { id: `u${Date.now().toString(36)}`, type, x: 0, y: 0, custom: true, ...(t.seat ? { seat: { ...t.seat } } : {}) };
    const s = itemSize(it, def);
    for (let y = 2; y < def.rows - s.h; y++) for (let x = 1; x < def.cols - s.w; x++) {
      if (fits(it, x, y)) { it.x = x; it.y = y; world.items.push(it); world.sel = it.id; rebuildGrid(); compileStatic(); saveLayout(); sync(); kick(); return; }
    }
    say("No free space for that. Move something first.");
  }
  function removeSelected() {
    const it = world.items.find((i) => i.id === world.sel);
    if (!it) { say("Click a piece of furniture first."); return; }
    if (it.seat && seatList().length <= 1) { say("Keep at least one desk."); return; }
    world.items = world.items.filter((i) => i !== it); world.sel = null;
    rebuildGrid(); compileStatic(); saveLayout(); sync(); kick();
  }
  function resetLayout() {
    lsDel(`layout:${world.def.id}`); world.items = buildItems(world.def); world.sel = null;
    rebuildGrid(); compileStatic(); sync(); repath(); kick();
  }

  /* ---------- view lifecycle ---------- */
  function isVisible() { const v = document.querySelector('[data-view="play"]'); return !!v && !v.hidden && !document.hidden; }
  function onVisibility() {
    if (!world || !R) return;
    if (isVisible()) { resize(); sync(true); start(); } else stop();
  }

  /* ---------- boot ---------- */
  function initRenderer() {
    R = window.GL3D?.create(ui.canvas);
    if (!R) throw new Error("WebGL2 is not available");
  }
  function boot() {
    const root = document.getElementById("play-root");
    if (booted || !root || !tp()) return false;
    booted = true;
    try { if (typeof VIEW_NAMES !== "undefined" && !VIEW_NAMES.includes("play")) VIEW_NAMES.push("play"); } catch { /* ignore */ }
    buildUI(root);
    try { initRenderer(); }
    catch (e) {
      console.error("Playground:", e);
      root.textContent = "";
      const msg = h("div", "pg-info"); msg.append(h("h3", "pg-info-title", "The 3D playground needs WebGL2"), h("p", "pg-info-meta", "Your browser or device does not support it, or hardware acceleration is turned off. Try an up-to-date Chrome, Edge, Safari or Firefox."));
      root.append(msg); return true;
    }
    renderTabs();
    tp().store.onChange(() => { if (!world) return; clearTimeout(boot.t); boot.t = setTimeout(() => sync(!isVisible()), 0); });
    const view = document.querySelector('[data-view="play"]');
    new MutationObserver(onVisibility).observe(view, { attributes: true, attributeFilter: ["hidden"] });
    document.addEventListener("visibilitychange", onVisibility);
    if (scenes.size) selectScene(lsGet("scene", [...scenes.keys()][0]));
    if (location.hash === "#play" && typeof showView === "function") showView("play");
    return true;
  }

  window.Playground = { registerScene, util, version: 3, get world() { return world; }, sync, burst: (x, y, n) => world && burst(x, y, n || 20) };
  const go = () => { if (!boot()) setTimeout(() => { if (!booted) boot(); }, 250); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})();