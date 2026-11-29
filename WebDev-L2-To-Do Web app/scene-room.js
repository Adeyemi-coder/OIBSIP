/* =====================================================================
   Scene: ROOM (3D)  -  a cozy bedroom + study.
   Seats: 3 study desks, the bed, 2 beanbags, an armchair.
   Copy the pattern to make your own. See PLAYGROUND.md.
   ===================================================================== */
(() => {
  "use strict";
  if (!window.Playground) { console.error("scene-room.js must load AFTER playground.js"); return; }
  const { box, cyl, sph, panel, FACE_YAW, FACE_VEC } = window.Playground.util;

  function chair(cx, cz, face, color) {
    const f = FACE_VEC[face] || [0, -1], yaw = FACE_YAW[face] ?? Math.PI;
    return [
      cyl(cx, 0, cz, 0.04, 0.4, "#6b4a2b"), cyl(cx, 0, cz, 0.19, 0.04, "#6b4a2b"),
      box(cx - 0.21, 0.4, cz - 0.21, 0.42, 0.06, 0.42, color, { pat: 3 }),
      { s: "box", p: [cx - f[0] * 0.2, 0.68, cz - f[1] * 0.2], d: [0.4, 0.4, 0.05], c: color, ry: yaw, pat: 3 },
    ];
  }

  const types = {
    studydesk: {
      w: 3, h: 2, label: "Study desk", addable: true, seat: { x: 1, y: 2, face: "up" },
      parts(it) {
        const wood = "#d9b98a", leg = "#6b4a2b";
        const p = [
          box(0, 0.72, 0, 1.5, 0.04, 0.9, wood, { spec: 0.3, pat: 3 }),
          box(0.04, 0, 0.04, 0.05, 0.72, 0.05, leg), box(1.41, 0, 0.04, 0.05, 0.72, 0.05, leg), box(0.04, 0, 0.81, 0.05, 0.72, 0.05, leg), box(1.41, 0, 0.81, 0.05, 0.72, 0.05, leg),
          box(0.04, 0.5, 0.06, 1.42, 0.2, 0.02, "#c4a173"),
          box(0.5, 0.762, 0.5, 0.5, 0.015, 0.3, "#cbd5e1", { spec: 0.5 }), box(0.5, 0.775, 0.26, 0.5, 0.3, 0.012, "#9aa3af", { spec: 0.5, rx: -0.2 }),
          box(0.1, 0.76, 0.18, 0.3, 0.05, 0.22, "#ef4444", { ry: 0.1 }), box(0.12, 0.81, 0.2, 0.27, 0.05, 0.2, "#3b82f6", { ry: -0.08 }),
          cyl(0.2, 0.76, 0.62, 0.04, 0.09, "#fafafa", { spec: 0.4 }),
          cyl(1.25, 0.76, 0.2, 0.08, 0.015, "#334155"), cyl(1.25, 0.77, 0.2, 0.012, 0.3, "#334155"),
          { s: "cyl", p: [1.25, 1.1, 0.26], d: [0.2, 0.14, 0.2], c: "#fde68a", rx: 0.5 },
        ];
        return p.concat(chair((it.seat.x + 0.5) * 0.5, (it.seat.y + 0.5) * 0.5, it.seat.face, "#7c3aed"));
      },
      dyn(it, { person, light }) {
        const out = [], night = light ? light.night : 0;
        out.push(sph(1.25, 1.02, 0.3, 0.05, "#fff6c9", { emis: 0.3 + night * 1.2, noShadow: true }));
        if (person) out.push({ s: "quad", p: [0.75, 0.93, 0.272], d: [0.46, 0.24, 1], c: "#38bdf8", emis: 0.9, rx: -0.2, noShadow: true });
        return out;
      },
    },

    bed: {
      w: 4, h: 4, label: "Bed", addable: false,
      parts() {
        return [
          box(0.05, 0.1, 0.05, 1.9, 0.3, 1.95, "#8b5e34", { spec: 0.15 }),                                  // frame
          box(0.1, 0.4, 0.1, 1.8, 0.14, 1.85, "#f8fafc", { pat: 3 }),                                        // mattress
          box(0.1, 0.5, 0.75, 1.8, 0.08, 1.2, "#6366f1", { pat: 3 }), box(0.1, 0.57, 0.95, 1.8, 0.02, 0.08, "#a5b4fc", { pat: 3 }), // duvet
          box(0.0, 0.1, 0.0, 2.0, 1.05, 0.08, "#6b4a2b", { spec: 0.15 }),                                    // headboard
          box(0.22, 0.54, 0.18, 0.6, 0.12, 0.34, "#ffffff", { pat: 3 }), box(1.18, 0.54, 0.18, 0.6, 0.12, 0.34, "#ffffff", { pat: 3 }),
          box(0.04, 0.0, 0.04, 0.08, 0.1, 0.08, "#3f2a17"), box(1.88, 0.0, 0.04, 0.08, 0.1, 0.08, "#3f2a17"), box(0.04, 0.0, 1.9, 0.08, 0.1, 0.08, "#3f2a17"), box(1.88, 0.0, 1.9, 0.08, 0.1, 0.08, "#3f2a17"),
        ];
      },
    },

    beanbag: {
      w: 2, h: 2, label: "Beanbag", addable: true, seat: { x: 1, y: 1, face: "down" },
      parts(it) {
        const c = it.x % 2 ? "#f97316" : "#14b8a6";
        return [{ s: "sph", p: [0.5, 0.26, 0.5], d: [0.92, 0.52, 0.92], c, pat: 3 }, { s: "sph", p: [0.5, 0.5, 0.2], d: [0.7, 0.5, 0.35], c, pat: 3 }];
      },
    },

    armchair: {
      w: 2, h: 2, label: "Armchair", addable: true, seat: { x: 1, y: 1, face: "down" },
      parts() {
        const c = "#2563eb";
        return [
          box(0.04, 0.08, 0.06, 0.92, 0.3, 0.88, c, { pat: 3 }), box(0.04, 0.38, 0.06, 0.92, 0.55, 0.2, c, { pat: 3 }),
          box(0.0, 0.08, 0.06, 0.14, 0.5, 0.88, "#1d4ed8", { pat: 3 }), box(0.86, 0.08, 0.06, 0.14, 0.5, 0.88, "#1d4ed8", { pat: 3 }),
          box(0.16, 0.38, 0.26, 0.68, 0.09, 0.66, "#3b82f6", { pat: 3 }),
          box(0.08, 0.0, 0.1, 0.05, 0.08, 0.05, "#3f2a17"), box(0.88, 0.0, 0.1, 0.05, 0.08, 0.05, "#3f2a17"), box(0.08, 0.0, 0.88, 0.05, 0.08, 0.05, "#3f2a17"), box(0.88, 0.0, 0.88, 0.05, 0.08, 0.05, "#3f2a17"),
        ];
      },
    },

    wardrobe: {
      w: 4, h: 1, label: "Wardrobe", addable: true,
      parts() {
        return [
          box(0, 0, 0, 2.0, 2.1, 0.5, "#e5d3b3", { spec: 0.2 }), box(0.98, 0.1, 0.5, 0.04, 1.9, 0.008, "#9a7b4f"),
          box(0.85, 1.0, 0.505, 0.04, 0.2, 0.02, "#6b4a2b", { spec: 0.6 }), box(1.11, 1.0, 0.505, 0.04, 0.2, 0.02, "#6b4a2b", { spec: 0.6 }),
          box(0.05, 0.05, 0.5, 0.9, 1.95, 0.004, "#d9c3a0"), box(1.05, 0.05, 0.5, 0.9, 1.95, 0.004, "#d9c3a0"),
        ];
      },
    },

    bookcase: {
      w: 3, h: 1, label: "Bookcase", addable: true,
      parts() {
        const wood = "#9a6b3f", books = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#14b8a6", "#f472b6"];
        const p = [box(0, 0, 0, 1.5, 1.4, 0.04, "#6b4a2b"), box(0, 0, 0, 0.04, 1.4, 0.35, wood), box(1.46, 0, 0, 0.04, 1.4, 0.35, wood), box(0, 1.36, 0, 1.5, 0.04, 0.35, wood)];
        for (let s = 0; s < 3; s++) {
          p.push(box(0.04, 0.02 + s * 0.45, 0, 1.42, 0.03, 0.35, wood));
          let x = 0.07;
          for (let i = 0; i < 14 && x < 1.38; i++) { const w = 0.03 + ((i * 5 + s) % 4) * 0.012, hh = 0.22 + ((i * 3 + s) % 4) * 0.04; p.push(box(x, 0.05 + s * 0.45, 0.05, w, hh, 0.22, books[(i + s) % books.length], { pat: 3 })); x += w + 0.004; }
        }
        return p;
      },
    },

    nightstand: {
      w: 1, h: 1, label: "Nightstand", addable: true,
      parts() { return [box(0.05, 0, 0.05, 0.4, 0.5, 0.4, "#c4a173", { spec: 0.2 }), box(0.1, 0.3, 0.45, 0.3, 0.008, 0.008, "#6b4a2b"), cyl(0.25, 0.5, 0.25, 0.05, 0.02, "#334155"), cyl(0.25, 0.52, 0.25, 0.01, 0.18, "#334155"), cyl(0.25, 0.68, 0.25, 0.09, 0.1, "#fde68a", { emis: 0.35 })]; },
    },

    plant: {
      w: 1, h: 1, label: "Plant", addable: true,
      parts() {
        const p = [cyl(0.25, 0, 0.25, 0.14, 0.26, "#b45309")];
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.push({ s: "sph", p: [0.25 + Math.cos(a) * 0.06, 0.52 + (i % 3) * 0.07, 0.25 + Math.sin(a) * 0.06], d: [0.1, 0.42, 0.04], c: i % 2 ? "#2f9e44" : "#3fb950", ry: -a, rz: -0.55, pat: 3 }); }
        return p;
      },
    },

    rug: {
      w: 8, h: 4, label: "Rug", addable: true, solid: false,
      parts() { return [box(0, 0.002, 0, 4.0, 0.012, 2.0, "#e9c46a", { pat: 3 }), box(0.12, 0.014, 0.12, 3.76, 0.004, 1.76, "#f4a261", { pat: 3 }), box(0.3, 0.018, 0.3, 3.4, 0.002, 1.4, "#e9c46a", { pat: 3 })]; },
    },

    poster: {
      w: 2, h: 1, wall: "back", fixed: true, solid: false,
      parts() { return [box(0.1, 1.2, 0.0, 0.8, 1.0, 0.03, "#111827"), box(0.15, 1.25, 0.03, 0.7, 0.9, 0.004, "#fb7185"), sph(0.5, 1.78, 0.04, 0.16, "#fde047", { emis: 0.4 }), box(0.15, 1.25, 0.034, 0.7, 0.25, 0.004, "#7c3aed")]; },
    },
  };

  const items = [
    { id: "desk-1", type: "studydesk", x: 2, y: 3, seat: { x: 1, y: 2, face: "up" } },
    { id: "desk-2", type: "studydesk", x: 8, y: 3, seat: { x: 1, y: 2, face: "up" } },
    { id: "desk-3", type: "studydesk", x: 13, y: 3, seat: { x: 1, y: 2, face: "up" } },
    { id: "bed", type: "bed", x: 19, y: 3, seat: { x: 1, y: 2, face: "down" } },
    { id: "ns-1", type: "nightstand", x: 18, y: 3 }, { id: "ns-2", type: "nightstand", x: 23, y: 3 },
    { id: "wardrobe", type: "wardrobe", x: 19, y: 0 },
    { id: "bean-1", type: "beanbag", x: 4, y: 9, seat: { x: 1, y: 1, face: "down" } },
    { id: "bean-2", type: "beanbag", x: 7, y: 9, seat: { x: 1, y: 1, face: "down" } },
    { id: "arm-1", type: "armchair", x: 13, y: 9, seat: { x: 1, y: 1, face: "down" } },
    { id: "rug", type: "rug", x: 3, y: 8 }, { id: "bookcase", type: "bookcase", x: 17, y: 11 },
    { id: "poster", type: "poster", x: 9, y: 0 }, { id: "poster-2", type: "poster", x: 12, y: 0 },
    { id: "plant-1", type: "plant", x: 0, y: 0 }, { id: "plant-2", type: "plant", x: 23, y: 14 }, { id: "plant-3", type: "plant", x: 0, y: 14 },
  ];

  window.Playground.registerScene({
    id: "room", name: "Room", cols: 24, rows: 16, unit: 0.5,
    door: { x: 10, y: 15 },
    queue: [{ x: 9, y: 13 }, { x: 11, y: 13 }, { x: 10, y: 12 }, { x: 12, y: 12 }],
    ground: "#232a36",
    floor: { color: "#c9a06b", pattern: 2, spec: 0.25 },
    walls: {
      height: 2.7, thick: 0.18, color: "#f4e9d6", trim: "#a98e66", base: "#8b6b3e", low: 0.32,
      open: {
        back: [{ at: 0.8, w: 2.0, sill: 0.9, h: 1.3 }, { at: 3.6, w: 2.0, sill: 0.9, h: 1.3 }, { at: 6.2, w: 1.6, sill: 0.9, h: 1.3 }],
        left: [{ at: 1.8, w: 2.0, sill: 0.9, h: 1.3 }, { at: 4.8, w: 1.8, sill: 0.9, h: 1.3 }],
        right: [{ at: 2.2, w: 2.0, sill: 0.9, h: 1.3 }],
        front: [{ at: 5.0, w: 1.0, sill: 0, h: 2.1, door: true }],
      },
    },
    types, items,
  });
})();
