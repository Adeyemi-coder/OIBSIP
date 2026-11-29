/* =====================================================================
   Scene: OFFICE (3D)
   Units: the grid is cells (1 cell = 0.5 m). Parts are described in METRES
   from the item's top-left floor corner: x right, y up, z towards you.
   To make your own scene copy scene-template.js. See PLAYGROUND.md.
   ===================================================================== */
(() => {
  "use strict";
  if (!window.Playground) { console.error("scene-office.js must load AFTER playground.js"); return; }
  const { box, cyl, sph, panel, FACE_YAW, FACE_VEC } = window.Playground.util;

  /* an office chair centred at (cx, cz), facing `face` */
  function chair(cx, cz, face, color = "#3a4556") {
    const f = FACE_VEC[face] || [0, -1], yaw = FACE_YAW[face] ?? Math.PI;
    const bx = -f[0] * 0.21, bz = -f[1] * 0.21, sx = -f[1], sz = f[0];
    const metal = "#2b3038";
    const parts = [
      cyl(cx, 0.06, cz, 0.025, 0.34, metal, { spec: 0.5 }),
      box(cx - 0.27, 0.04, cz - 0.022, 0.54, 0.03, 0.044, metal, { spec: 0.4 }),
      box(cx - 0.27, 0.04, cz - 0.022, 0.54, 0.03, 0.044, metal, { ry: Math.PI / 2, spec: 0.4 }),
      box(cx - 0.23, 0.40, cz - 0.22, 0.46, 0.07, 0.44, color, { pat: 3 }),
      { s: "box", p: [cx + bx, 0.69, cz + bz], d: [0.44, 0.4, 0.06], c: color, ry: yaw, pat: 3 },
      { s: "box", p: [cx + bx * 1.1, 0.5, cz + bz * 1.1], d: [0.07, 0.2, 0.05], c: metal, ry: yaw },
    ];
    for (const [dx, dz] of [[0.27, 0], [-0.27, 0], [0, 0.27], [0, -0.27]]) parts.push(sph(cx + dx, 0.035, cz + dz, 0.03, "#15181e"));
    for (const k of [-1, 1]) parts.push({ s: "box", p: [cx + sx * 0.24 * k, 0.58, cz + sz * 0.24 * k], d: [0.05, 0.035, 0.3], c: metal, ry: yaw });
    return parts;
  }

  const types = {
    /* ---------- the desk: this is where ONE task sits ---------- */
    desk: {
      w: 3, h: 2, label: "Desk", addable: true, seat: { x: 1, y: 2, face: "up" },
      parts(it) {
        const wood = "#c9a273", metal = "#2b3038";
        const p = [
          box(0, 0.72, 0, 1.5, 0.04, 1.0, wood, { spec: 0.3, pat: 3 }),
          box(0.03, 0, 0.04, 0.04, 0.72, 0.04, metal, { spec: 0.4 }), box(1.43, 0, 0.04, 0.04, 0.72, 0.04, metal, { spec: 0.4 }),
          box(0.03, 0, 0.92, 0.04, 0.72, 0.04, metal, { spec: 0.4 }),
          box(0.08, 0.5, 0.04, 1.0, 0.2, 0.02, "#b5895a"),                                 // modesty rail
          box(1.06, 0.08, 0.08, 0.4, 0.64, 0.84, "#dfe3ea", { spec: 0.2 }),                 // drawer unit
          box(1.08, 0.5, 0.92, 0.36, 0.005, 0.0, "#dfe3ea"),
          box(1.1, 0.5, 0.925, 0.32, 0.008, 0.008, "#9aa3af"), box(1.1, 0.3, 0.925, 0.32, 0.008, 0.008, "#9aa3af"),
          box(1.22, 0.58, 0.925, 0.08, 0.02, 0.012, "#5b6471", { spec: 0.6 }), box(1.22, 0.38, 0.925, 0.08, 0.02, 0.012, "#5b6471", { spec: 0.6 }),
          // monitor
          box(0.6, 0.76, 0.24, 0.22, 0.012, 0.16, "#1b1f27", { spec: 0.4 }), box(0.7, 0.77, 0.3, 0.03, 0.2, 0.03, "#1b1f27", { spec: 0.4 }),
          box(0.4, 0.95, 0.27, 0.7, 0.4, 0.03, "#12151b", { spec: 0.5 }),
          // keyboard, mouse, mug, notepad, pen
          box(0.5, 0.762, 0.56, 0.42, 0.015, 0.14, "#e8ebf0", { spec: 0.3 }), box(1.0, 0.762, 0.58, 0.06, 0.022, 0.1, "#cfd5de", { spec: 0.4 }),
          cyl(0.22, 0.76, 0.42, 0.042, 0.09, "#fafafa", { spec: 0.4 }), cyl(0.22, 0.845, 0.42, 0.036, 0.004, "#4a2c1a"),
          box(0.12, 0.762, 0.62, 0.2, 0.01, 0.26, "#fde68a", { ry: 0.12 }),
          box(0.34, 0.77, 0.7, 0.14, 0.008, 0.008, "#2563eb", { ry: -0.5 }),
        ];
        return p.concat(chair((it.seat.x + 0.5) * 0.5, (it.seat.y + 0.5) * 0.5, it.seat.face));
      },
      dyn(it, { person, time }) {
        const on = !!person, out = [];
        // screen: lit + moving "text" lines while someone works
        out.push(panel(0.75, 1.15, 0.2855, 0.64, 0.34, on ? "#2b6bdc" : "#0b0e14", { emis: on ? 0.9 : 0.02, noShadow: true }));
        if (on) {
          for (let i = 0; i < 4; i++) {
            const w = 0.14 + 0.32 * Math.abs(Math.sin(time * 0.5 + i * 1.7 + it.x));
            out.push(box(0.46, 1.27 - i * 0.065, 0.2862, w, 0.016, 0.001, "#e6efff", { emis: 0.9, noShadow: true }));
          }
          if (person.task.isStat) {
            const a = 0.5 + 0.5 * Math.sin(time * 7);
            out.push(sph(1.3, 0.8, 0.14, 0.035, "#ff3b30", { emis: 0.6 + a, noShadow: true }));
            out.push(box(1.27, 0.762, 0.11, 0.06, 0.035, 0.06, "#7f1d1d"));
          }
        }
        return out;
      },
    },

    plant: {
      w: 1, h: 1, label: "Plant", addable: true,
      parts() {
        const p = [cyl(0.25, 0, 0.25, 0.14, 0.26, "#b45309", { spec: 0.1 }), cyl(0.25, 0.26, 0.25, 0.125, 0.015, "#3b2a1c")];
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2, g = i % 2 ? "#2f9e44" : "#3fb950";
          p.push({ s: "sph", p: [0.25 + Math.cos(a) * 0.06, 0.52 + (i % 3) * 0.07, 0.25 + Math.sin(a) * 0.06], d: [0.1, 0.42, 0.04], c: g, ry: -a, rz: -0.55 - (i % 3) * 0.12, pat: 3, spec: 0.15 });
        }
        return p;
      },
    },

    tree: {
      w: 1, h: 1, label: "Tree", addable: true,
      parts() {
        const p = [cyl(0.25, 0, 0.25, 0.17, 0.3, "#475569", { spec: 0.2 }), cyl(0.25, 0.3, 0.25, 0.03, 1.0, "#6b4a2b")];
        for (const [x, y, z, r, c] of [[0.25, 1.55, 0.25, 0.3, "#2f9e44"], [0.08, 1.35, 0.3, 0.2, "#37b24d"], [0.42, 1.4, 0.18, 0.22, "#2b8a3e"], [0.25, 1.8, 0.2, 0.17, "#51cf66"]]) p.push(sph(x, y, z, r, c, { pat: 3 }));
        return p;
      },
    },

    printer: {
      w: 2, h: 1, label: "Printer", addable: true,
      parts() {
        return [
          box(0.04, 0, 0.04, 0.04, 0.7, 0.4, "#2b3038"), box(0.92, 0, 0.04, 0.04, 0.7, 0.4, "#2b3038"), box(0.04, 0.35, 0.04, 0.92, 0.02, 0.42, "#cbd5e1"),
          box(0, 0.7, 0, 1.0, 0.26, 0.5, "#e6e9ee", { spec: 0.3 }), box(0.08, 0.96, 0.08, 0.84, 0.03, 0.34, "#c3cad4"),
          box(0.14, 0.78, 0.48, 0.72, 0.012, 0.18, "#ffffff"), box(0.06, 0.85, 0.5, 0.2, 0.05, 0.004, "#38bdf8", { emis: 0.5 }),
        ];
      },
      dyn(it, { time }) { return [sph(0.9, 0.9, 0.505, 0.012, Math.sin(time * 3) > 0 ? "#4ade80" : "#14532d", { emis: 1, noShadow: true })]; },
    },

    kitchen: {
      w: 6, h: 1, label: "Kitchen", addable: false,
      parts() {
        const p = [
          box(0, 0, 0.02, 3.0, 0.86, 0.5, "#d3d9e2", { spec: 0.2 }), box(-0.02, 0.86, 0, 3.04, 0.04, 0.54, "#6b7280", { spec: 0.4 }),
          box(0.04, 0.05, 0.52, 0.88, 0.7, 0.01, "#bfc7d3"), box(1.04, 0.05, 0.52, 0.88, 0.7, 0.01, "#bfc7d3"), box(2.04, 0.05, 0.52, 0.88, 0.7, 0.01, "#bfc7d3"),
          box(0.4, 0.5, 0.526, 0.16, 0.02, 0.012, "#5b6471"), box(1.4, 0.5, 0.526, 0.16, 0.02, 0.012, "#5b6471"), box(2.4, 0.5, 0.526, 0.16, 0.02, 0.012, "#5b6471"),
          // coffee machine
          box(0.15, 0.9, 0.08, 0.3, 0.38, 0.3, "#1b1f27", { spec: 0.5 }), box(0.2, 0.9, 0.3, 0.2, 0.02, 0.14, "#9ca3af"), cyl(0.3, 0.92, 0.36, 0.035, 0.08, "#fafafa", { spec: 0.4 }),
          sph(0.38, 1.22, 0.385, 0.012, "#ef4444", { emis: 1 }),
          // microwave, kettle, mugs
          box(1.3, 0.9, 0.08, 0.5, 0.3, 0.36, "#e5e7eb", { spec: 0.4 }), box(1.35, 0.94, 0.445, 0.3, 0.22, 0.004, "#11151c", { spec: 0.6 }),
          cyl(2.4, 0.9, 0.25, 0.09, 0.2, "#cbd5e1", { spec: 0.7 }),
          cyl(0.7, 0.9, 0.38, 0.04, 0.09, "#38bdf8", { spec: 0.4 }), cyl(0.8, 0.9, 0.34, 0.04, 0.09, "#f472b6", { spec: 0.4 }),
          // sink
          box(2.0, 0.875, 0.1, 0.5, 0.012, 0.34, "#9aa3af", { spec: 0.6 }), cyl(2.25, 0.9, 0.08, 0.012, 0.22, "#9aa3af", { spec: 0.7 }),
          // upper cabinets
          box(0, 1.5, 0.0, 1.2, 0.6, 0.3, "#e6e9ee", { spec: 0.2 }), box(1.8, 1.5, 0.0, 1.2, 0.6, 0.3, "#e6e9ee", { spec: 0.2 }),
          box(0.58, 1.55, 0.302, 0.04, 0.5, 0.01, "#9aa3af"), box(1.8, 1.55, 0.302, 0.04, 0.5, 0.01, "#9aa3af"),
        ];
        return p;
      },
    },

    cooler: {
      w: 1, h: 1, label: "Water", addable: true,
      parts() {
        return [
          box(0.08, 0, 0.08, 0.34, 0.9, 0.34, "#f1f5f9", { spec: 0.4 }), cyl(0.25, 0.9, 0.25, 0.14, 0.38, "#7dd3fc", { spec: 0.8, emis: 0.2, noShadow: true }),
          box(0.2, 0.62, 0.42, 0.1, 0.04, 0.03, "#2563eb"), box(0.2, 0.55, 0.42, 0.1, 0.04, 0.03, "#ef4444"),
        ];
      },
    },

    sofa: {
      w: 4, h: 2, label: "Sofa", addable: true,
      parts() {
        const c = "#6d4fc2", c2 = "#7c5ed6";
        return [
          box(0.05, 0.08, 0.1, 1.9, 0.3, 0.85, c, { pat: 3 }), box(0.05, 0.38, 0.1, 1.9, 0.5, 0.22, c, { pat: 3 }),
          box(0.0, 0.08, 0.1, 0.16, 0.55, 0.85, "#5b3fb0", { pat: 3 }), box(1.84, 0.08, 0.1, 0.16, 0.55, 0.85, "#5b3fb0", { pat: 3 }),
          box(0.17, 0.38, 0.3, 0.55, 0.1, 0.63, c2, { pat: 3 }), box(0.73, 0.38, 0.3, 0.55, 0.1, 0.63, c2, { pat: 3 }), box(1.29, 0.38, 0.3, 0.55, 0.1, 0.63, c2, { pat: 3 }),
          box(0.2, 0.5, 0.3, 0.4, 0.4, 0.12, c2, { pat: 3, rx: -0.15 }), box(0.7, 0.5, 0.3, 0.4, 0.4, 0.12, c2, { pat: 3, rx: -0.15 }), box(1.25, 0.5, 0.3, 0.4, 0.4, 0.12, c2, { pat: 3, rx: -0.15 }),
          box(0.14, 0.0, 0.14, 0.05, 0.08, 0.05, "#2b3038"), box(1.8, 0.0, 0.14, 0.05, 0.08, 0.05, "#2b3038"), box(0.14, 0.0, 0.85, 0.05, 0.08, 0.05, "#2b3038"), box(1.8, 0.0, 0.85, 0.05, 0.08, 0.05, "#2b3038"),
          box(1.35, 0.5, 0.45, 0.28, 0.28, 0.1, "#f59e0b", { pat: 3, rz: 0.4, ry: -0.3 }),
        ];
      },
    },

    table: {
      w: 2, h: 1, label: "Table", addable: true,
      parts() {
        return [
          box(0.05, 0.38, 0.05, 0.9, 0.04, 0.4, "#a16207", { spec: 0.35, pat: 3 }), box(0.1, 0, 0.1, 0.04, 0.38, 0.04, "#2b3038"), box(0.86, 0, 0.1, 0.04, 0.38, 0.04, "#2b3038"),
          box(0.1, 0, 0.36, 0.04, 0.38, 0.04, "#2b3038"), box(0.86, 0, 0.36, 0.04, 0.38, 0.04, "#2b3038"),
          cyl(0.3, 0.42, 0.25, 0.04, 0.08, "#fafafa", { spec: 0.4 }), box(0.55, 0.42, 0.15, 0.25, 0.015, 0.18, "#ef4444"),
        ];
      },
    },

    shelf: {
      w: 3, h: 1, label: "Shelf", addable: true,
      parts() {
        const wood = "#7a4a26", books = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#14b8a6", "#f472b6"];
        const p = [box(0, 0, 0, 1.5, 1.9, 0.04, "#5b3a1e"), box(0, 0, 0, 0.04, 1.9, 0.38, wood), box(1.46, 0, 0, 0.04, 1.9, 0.38, wood), box(0, 1.86, 0, 1.5, 0.04, 0.38, wood)];
        for (let s = 0; s < 5; s++) {
          p.push(box(0.04, 0.02 + s * 0.46, 0, 1.42, 0.03, 0.38, wood));
          let x = 0.07;
          for (let i = 0; i < 14 && x < 1.38; i++) { const w = 0.03 + ((i * 7 + s * 3) % 4) * 0.012, hh = 0.24 + ((i * 5 + s) % 4) * 0.035; p.push(box(x, 0.05 + s * 0.46, 0.05, w, hh, 0.24, books[(i + s * 2) % books.length], { pat: 3 })); x += w + 0.004; }
        }
        return p;
      },
    },

    rug: {
      w: 6, h: 3, label: "Rug", addable: true, solid: false,
      parts() { return [box(0, 0.002, 0, 3.0, 0.012, 1.5, "#4c5fa8", { pat: 3 }), box(0.1, 0.014, 0.1, 2.8, 0.004, 1.3, "#7c8dd8", { pat: 3 }), box(0.25, 0.018, 0.25, 2.5, 0.002, 1.0, "#4c5fa8", { pat: 3 })]; },
    },

    reception: {
      w: 5, h: 2, label: "Reception", addable: true,
      parts() {
        return [
          box(0, 0, 0, 2.5, 1.05, 0.12, "#e5e9f0", { spec: 0.3 }), box(0, 0, 0.12, 0.12, 1.05, 0.88, "#cbd2dc"), box(0, 1.03, 0, 2.5, 0.05, 0.6, "#7a4a26", { spec: 0.4, pat: 3 }),
          box(0.12, 0, 0.12, 2.38, 0.72, 0.84, "#d9dee7"), box(0.2, 0.72, 0.15, 2.2, 0.04, 0.8, "#c9a273", { pat: 3 }),
          box(1.0, 1.08, 0.2, 0.45, 0.3, 0.03, "#12151b"), box(1.2, 1.08, 0.18, 0.04, 0.15, 0.04, "#1b1f27"),
          cyl(1.9, 1.08, 0.3, 0.05, 0.03, "#fbbf24", { spec: 0.8 }), cyl(1.9, 1.11, 0.3, 0.015, 0.03, "#fbbf24", { spec: 0.8 }),
          box(0.3, 1.08, 0.3, 0.3, 0.02, 0.2, "#fff"),
        ];
      },
    },

    /* ----- wall decorations. `wall:'back'` hides them when that wall is hidden. `fixed` = not draggable ----- */
    board: {
      w: 5, h: 1, wall: "back", fixed: true, solid: false,
      parts() { return [box(0, 1.3, 0.0, 2.5, 0.95, 0.05, "#10141c", { spec: 0.4 }), panel(1.25, 1.775, 0.054, 2.36, 0.8, "#ffffff", { tex: "score", emis: 0.6, noShadow: true })]; },
    },
    clock: {
      w: 1, h: 1, wall: "back", fixed: true, solid: false,
      parts() { return [cyl(0.25, 1.9, 0.02, 0.27, 0.04, "#1f2937", { rx: Math.PI / 2, spec: 0.4 }), panel(0.25, 2.17, 0.044, 0.46, 0.46, "#fff", { tex: "clock", emis: 0.5, noShadow: true })]; },
    },
    poster: {
      w: 2, h: 1, wall: "back", fixed: true, solid: false,
      parts() { return [box(0.1, 1.2, 0.0, 0.8, 1.0, 0.03, "#111827"), box(0.15, 1.25, 0.03, 0.7, 0.9, 0.004, "#38bdf8"), box(0.15, 1.25, 0.034, 0.7, 0.3, 0.004, "#0ea5e9"), sph(0.5, 1.9, 0.04, 0.12, "#fde047", { emis: 0.4 }), box(0.15, 1.25, 0.034, 0.7, 0.2, 0.004, "#16a34a")]; },
    },
  };

  /* ----- items: x,y = top-left CELL (1 cell = 0.5 m) ----- */
  const items = [];
  let n = 1;
  for (const y of [3, 9]) for (const x of [2, 7, 12, 17, 22]) items.push({ id: `desk-${n++}`, type: "desk", x, y, seat: { x: 1, y: 2, face: "up" } });
  items.push(
    { id: "board", type: "board", x: 19, y: 0 }, { id: "clock", type: "clock", x: 17, y: 0 }, { id: "poster", type: "poster", x: 14, y: 0 },
    { id: "kitchen", type: "kitchen", x: 26, y: 0 }, { id: "cooler", type: "cooler", x: 25, y: 0 },
    { id: "rug", type: "rug", x: 26, y: 6 }, { id: "sofa", type: "sofa", x: 27, y: 4 }, { id: "table", type: "table", x: 28, y: 7 },
    { id: "printer", type: "printer", x: 27, y: 12 },
    { id: "shelf-1", type: "shelf", x: 0, y: 16 }, { id: "shelf-2", type: "shelf", x: 3, y: 16 },
    { id: "reception", type: "reception", x: 21, y: 17 },
    { id: "plant-1", type: "plant", x: 0, y: 0 }, { id: "plant-2", type: "plant", x: 12, y: 0 }, { id: "tree-1", type: "tree", x: 31, y: 9 },
    { id: "tree-2", type: "tree", x: 11, y: 17 }, { id: "plant-3", type: "plant", x: 31, y: 18 },
  );

  window.Playground.registerScene({
    id: "office", name: "Office", cols: 32, rows: 20, unit: 0.5,
    door: { x: 15, y: 19 },
    queue: [{ x: 13, y: 17 }, { x: 15, y: 17 }, { x: 17, y: 17 }, { x: 14, y: 16 }, { x: 16, y: 16 }, { x: 18, y: 16 }],
    ground: "#232a36",
    floor: { color: "#6f7b91", pattern: 1, spec: 0.08 },
    walls: {
      height: 2.8, thick: 0.2, color: "#efeae1", trim: "#7b8794", base: "#4b5563", low: 0.34,
      open: {
        back: [{ at: 0.8, w: 2.0, sill: 0.9, h: 1.4 }, { at: 3.6, w: 2.0, sill: 0.9, h: 1.4 }, { at: 6.4, w: 1.8, sill: 0.9, h: 1.4 }],
        left: [{ at: 1.3, w: 2.0, sill: 0.9, h: 1.4 }, { at: 4.4, w: 2.0, sill: 0.9, h: 1.4 }, { at: 7.2, w: 1.6, sill: 0.9, h: 1.4 }],
        right: [{ at: 4.2, w: 2.0, sill: 0.9, h: 1.4 }],
        front: [{ at: 7.0, w: 1.0, sill: 0, h: 2.15, door: true }, { at: 2.0, w: 2.2, sill: 0.9, h: 1.4 }, { at: 11.0, w: 2.2, sill: 0.9, h: 1.4 }],
      },
    },
    /* live textures drawn on the wall board and clock */
    textures: {
      score: {
        w: 512, h: 170, every: 1000,
        draw(ctx, w, h, world) {
          ctx.fillStyle = "#06090f"; ctx.fillRect(0, 0, w, h);
          ctx.textBaseline = "middle"; ctx.font = "700 34px ui-monospace, Menlo, Consolas, monospace";
          const row = (label, val, y, color) => { ctx.fillStyle = "#8aa0b8"; ctx.textAlign = "left"; ctx.fillText(label, 24, y); ctx.fillStyle = color; ctx.textAlign = "right"; ctx.fillText(String(val), w - 24, y); };
          row("DONE TODAY", world.doneToday, 36, "#4ade80");
          row("STAT OPEN", world.statOpen, 85, world.statOpen ? "#f87171" : "#64748b");
          row("OVERDUE", world.overdue, 134, world.overdue ? "#fbbf24" : "#64748b");
        },
      },
      clock: {
        w: 256, h: 256, every: 1000,
        draw(ctx, w, h) {
          const d = new Date(), c = w / 2;
          ctx.clearRect(0, 0, w, h); ctx.fillStyle = "#fbfbfd"; ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = "#111827"; ctx.fillStyle = "#111827"; ctx.lineCap = "round";
          for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.lineWidth = i % 3 ? 4 : 8; ctx.beginPath(); ctx.moveTo(c + Math.sin(a) * c * 0.8, c - Math.cos(a) * c * 0.8); ctx.lineTo(c + Math.sin(a) * c * 0.92, c - Math.cos(a) * c * 0.92); ctx.stroke(); }
          const hand = (a, len, wd, col) => { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.sin(a) * c * len, c - Math.cos(a) * c * len); ctx.stroke(); };
          hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, 0.5, 11, "#111827");
          hand((d.getMinutes() + d.getSeconds() / 60) / 60 * Math.PI * 2, 0.76, 7, "#111827");
          hand(d.getSeconds() / 60 * Math.PI * 2, 0.82, 3, "#dc2626");
          ctx.fillStyle = "#dc2626"; ctx.beginPath(); ctx.arc(c, c, 8, 0, 7); ctx.fill();
        },
      },
    },
    types,
    items,
    /** called when someone finishes a task. Add sounds or more effects here */
    onEvent(kind, person, world) { /* kind is "done" */ },
  });
})();