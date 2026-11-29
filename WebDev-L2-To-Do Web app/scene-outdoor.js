/* =====================================================================
   Scene: OUTDOOR PARK (3D)  -  grass, benches, picnic tables, pond,
   fountain, trees and lamps that glow at night. No walls: the camera
   can look from any side. Copy the pattern to make your own scene.
   ===================================================================== */
(() => {
  "use strict";
  if (!window.Playground) { console.error("scene-outdoor.js must load AFTER playground.js"); return; }
  const { box, cyl, sph, FACE_YAW, FACE_VEC } = window.Playground.util;
  const wood = "#a8743f", woodDark = "#6b4a2b", metal = "#2b3038";

  const types = {
    /* ONE person sits on a bench (seat cell is on the bench) */
    bench: {
      w: 4, h: 1, label: "Bench", addable: true, seat: { x: 1, y: 0, face: "down" },
      parts() {
        const p = [box(0.05, 0.0, 0.05, 0.06, 0.45, 0.4, metal), box(1.89, 0.0, 0.05, 0.06, 0.45, 0.4, metal)];
        for (let i = 0; i < 4; i++) p.push(box(0.0, 0.43, 0.04 + i * 0.1, 2.0, 0.04, 0.085, wood, { pat: 3, spec: 0.1 }));
        for (let i = 0; i < 3; i++) p.push(box(0.0, 0.62 + i * 0.12, 0.02, 2.0, 0.09, 0.04, wood, { pat: 3, spec: 0.1 }));
        p.push(box(0.05, 0.43, 0.02, 0.06, 0.5, 0.04, metal), box(1.89, 0.43, 0.02, 0.06, 0.5, 0.04, metal));
        return p;
      },
    },

    picnic: {
      w: 4, h: 4, label: "Picnic table", addable: true, seat: { x: 1, y: 3, face: "up" },
      parts() {
        const p = [box(0.0, 0.72, 0.5, 2.0, 0.05, 1.0, wood, { pat: 3 }), box(0.0, 0.43, 0.0, 2.0, 0.05, 0.38, wood, { pat: 3 }), box(0.0, 0.43, 1.62, 2.0, 0.05, 0.38, wood, { pat: 3 })];
        for (const x of [0.2, 1.75]) p.push(box(x, 0.0, 0.2, 0.06, 0.74, 1.6, woodDark), box(x - 0.02, 0.38, 0.12, 0.1, 0.05, 0.12, woodDark));
        p.push(cyl(1.4, 0.77, 0.9, 0.07, 0.1, "#ffffff", { spec: 0.4 }), box(0.4, 0.77, 0.7, 0.4, 0.01, 0.4, "#ef4444"), box(0.4, 0.78, 0.7, 0.4, 0.004, 0.08, "#ffffff"));
        return p;
      },
    },

    tree: {
      w: 2, h: 2, label: "Tree", addable: true,
      parts(it) {
        const g = [["#2f9e44", "#37b24d", "#2b8a3e"], ["#3b9d3b", "#4cb050", "#2f8a3a"], ["#5c940d", "#66a80f", "#4a7c0b"]][(it.x + it.y) % 3];
        return [
          cyl(0.5, 0, 0.5, 0.11, 1.7, "#6b4a2b", { pat: 3 }), cyl(0.5, 0, 0.5, 0.17, 0.2, "#6b4a2b", { pat: 3 }),
          sph(0.5, 2.1, 0.5, 0.62, g[0], { pat: 3 }), sph(0.15, 1.8, 0.55, 0.4, g[1], { pat: 3 }), sph(0.85, 1.85, 0.4, 0.42, g[2], { pat: 3 }), sph(0.5, 2.6, 0.45, 0.4, g[1], { pat: 3 }), sph(0.55, 1.9, 0.9, 0.36, g[2], { pat: 3 }),
        ];
      },
    },

    bush: {
      w: 1, h: 1, label: "Bush", addable: true,
      parts() { return [sph(0.25, 0.25, 0.25, 0.26, "#2f8a3a", { pat: 3 }), sph(0.12, 0.2, 0.3, 0.18, "#3a9c45", { pat: 3 }), sph(0.38, 0.22, 0.2, 0.17, "#2b7d35", { pat: 3 })]; },
    },

    flowers: {
      w: 3, h: 1, label: "Flowers", addable: true, solid: false,
      parts() {
        const p = [box(0.0, 0.0, 0.0, 1.5, 0.08, 0.5, "#5b3a22", { pat: 3 })], cols = ["#f43f5e", "#facc15", "#a855f7", "#fb923c", "#f472b6", "#ffffff"];
        for (let i = 0; i < 14; i++) { const x = 0.1 + (i % 7) * 0.2, z = 0.12 + Math.floor(i / 7) * 0.26 + ((i * 7) % 3) * 0.03; p.push(cyl(x, 0.08, z, 0.008, 0.2, "#2f9e44"), sph(x, 0.31, z, 0.05, cols[i % cols.length], { pat: 3 })); }
        return p;
      },
    },

    lamp: {
      w: 1, h: 1, label: "Lamp", addable: true,
      parts() { return [cyl(0.25, 0, 0.25, 0.08, 0.1, metal, { spec: 0.4 }), cyl(0.25, 0.1, 0.25, 0.025, 2.0, metal, { spec: 0.4 }), box(0.15, 2.08, 0.15, 0.2, 0.05, 0.2, metal)]; },
      dyn(it, { light }) {
        const n = light ? light.night : 0;
        return [{ s: "sph", p: [0.25, 2.0, 0.25], d: [0.18, 0.22, 0.18], c: "#fff3c4", emis: 0.25 + n * 1.6, noShadow: true }];
      },
    },

    pond: {
      w: 6, h: 4, label: "Pond", addable: false,
      parts() {
        const p = [box(0.1, 0.004, 0.1, 2.8, 0.03, 1.8, "#3b9fd9", { spec: 0.9, emis: 0.12, noShadow: true })];
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, x = 1.5 + Math.cos(a) * 1.5, z = 1.0 + Math.sin(a) * 1.0; p.push({ s: "sph", p: [x, 0.07, z], d: [0.34, 0.2, 0.3], c: i % 2 ? "#8b8f97" : "#a3a7af", pat: 3 }); }
        for (const [x, z] of [[0.8, 0.8], [2.0, 1.2], [1.4, 1.5]]) p.push({ s: "cyl", p: [x, 0.03, z], d: [0.3, 0.02, 0.3], c: "#2f9e44", noShadow: true });
        return p;
      },
    },

    fountain: {
      w: 3, h: 3, label: "Fountain", addable: false,
      parts() {
        return [cyl(0.75, 0, 0.75, 0.7, 0.28, "#c9ced6", { spec: 0.3 }), cyl(0.75, 0.28, 0.75, 0.62, 0.02, "#3b9fd9", { spec: 0.9, emis: 0.12 }), cyl(0.75, 0.28, 0.75, 0.12, 0.7, "#c9ced6", { spec: 0.3 }), cyl(0.75, 0.95, 0.75, 0.3, 0.06, "#c9ced6", { spec: 0.3 })];
      },
      dyn(it, { time }) {
        const out = [];
        for (let i = 0; i < 7; i++) { const t = (time * 0.9 + i / 7) % 1, a = i * 0.9; out.push(sph(0.75 + Math.cos(a) * 0.45 * t, 1.1 + Math.sin(t * Math.PI) * 0.5 - t * 0.25, 0.75 + Math.sin(a) * 0.45 * t, 0.035, "#cfeeff", { emis: 0.4, noShadow: true })); }
        return out;
      },
    },

    path: {
      w: 2, h: 12, label: "Path", addable: false, solid: false, fixed: true,
      parts(it) { const L = (it.h || 12) * 0.5; return [box(0, 0.002, 0, 1.0, 0.01, L, "#d6c49a", { pat: 3 }), box(0.06, 0.012, 0, 0.88, 0.004, L, "#e3d3a8", { pat: 3 })]; },
    },

    fence: {
      w: 1, h: 1, fixed: true,
      parts(it) {
        const vertical = (it.h || 1) > (it.w || 1), L = (vertical ? it.h : it.w) * 0.5, p = [];
        const at = (a, y, w, h, d, c) => (vertical ? box(-d / 2 + 0.25, y, a, d, h, w, c, { pat: 3 }) : box(a, y, -d / 2 + 0.25, w, h, d, c, { pat: 3 }));
        for (let a = 0; a < L; a += 0.5) p.push(at(a + 0.2, 0, 0.06, 1.0, 0.06, "#e8dcc4"));
        p.push(at(0, 0.3, L, 0.06, 0.04, "#e8dcc4"), at(0, 0.7, L, 0.06, 0.04, "#e8dcc4"));
        return p;
      },
    },

    gate: {
      w: 4, h: 1, fixed: true, solid: false,
      parts() { return [box(0.0, 0, 0.1, 0.22, 2.3, 0.22, "#8b8f97", { pat: 3 }), box(1.78, 0, 0.1, 0.22, 2.3, 0.22, "#8b8f97", { pat: 3 }), box(0.0, 2.3, 0.08, 2.0, 0.18, 0.26, "#6b4a2b", { pat: 3 }), box(0.5, 2.0, 0.17, 1.0, 0.28, 0.04, "#f5e6c8")]; },
    },
  };

  const items = [];
  // fences around the park, with a gap for the gate at the front
  items.push(
    { id: "fence-back", type: "fence", x: 0, y: 0, w: 30, h: 1 },
    { id: "fence-left", type: "fence", x: 0, y: 0, w: 1, h: 19 },
    { id: "fence-right", type: "fence", x: 29, y: 0, w: 1, h: 19 },
    { id: "fence-fl", type: "fence", x: 0, y: 19, w: 12, h: 1 },
    { id: "fence-fr", type: "fence", x: 17, y: 19, w: 13, h: 1 },
    { id: "gate", type: "gate", x: 12, y: 19 },
    { id: "path", type: "path", x: 14, y: 8, w: 2, h: 11 },
  );
  items.push(
    { id: "pic-1", type: "picnic", x: 3, y: 3, seat: { x: 1, y: 3, face: "up" } },
    { id: "pic-2", type: "picnic", x: 20, y: 3, seat: { x: 1, y: 3, face: "up" } },
    { id: "pic-3", type: "picnic", x: 6, y: 11, seat: { x: 1, y: 3, face: "up" } },
    { id: "bench-1", type: "bench", x: 9, y: 8, seat: { x: 1, y: 0, face: "down" } },
    { id: "bench-2", type: "bench", x: 21, y: 9, seat: { x: 1, y: 0, face: "down" } },
    { id: "bench-3", type: "bench", x: 21, y: 13, seat: { x: 1, y: 0, face: "down" } },
    { id: "bench-4", type: "bench", x: 9, y: 15, seat: { x: 1, y: 0, face: "down" } },
    { id: "fountain", type: "fountain", x: 13, y: 3 },
    { id: "pond", type: "pond", x: 22, y: 15 },
    { id: "tree-1", type: "tree", x: 1, y: 1 }, { id: "tree-2", type: "tree", x: 10, y: 1 }, { id: "tree-3", type: "tree", x: 26, y: 1 },
    { id: "tree-4", type: "tree", x: 1, y: 8 }, { id: "tree-5", type: "tree", x: 26, y: 8 }, { id: "tree-6", type: "tree", x: 1, y: 16 },
    { id: "bush-1", type: "bush", x: 8, y: 8 }, { id: "bush-2", type: "bush", x: 13, y: 8 }, { id: "bush-3", type: "bush", x: 16, y: 8 },
    { id: "flowers-1", type: "flowers", x: 11, y: 11 }, { id: "flowers-2", type: "flowers", x: 17, y: 11 },
    { id: "lamp-1", type: "lamp", x: 13, y: 12 }, { id: "lamp-2", type: "lamp", x: 16, y: 12 }, { id: "lamp-3", type: "lamp", x: 13, y: 16 }, { id: "lamp-4", type: "lamp", x: 16, y: 16 },
  );

  window.Playground.registerScene({
    id: "outdoor", name: "Outdoor", cols: 30, rows: 20, unit: 0.5,
    door: { x: 14, y: 19 },
    queue: [{ x: 13, y: 17 }, { x: 15, y: 17 }, { x: 14, y: 16 }, { x: 12, y: 17 }, { x: 16, y: 17 }, { x: 14, y: 14 }],
    ground: "#4d7c3a",
    floor: { color: "#5b9a46", pattern: 3, spec: 0.02 },
    types, items,
  });
})();
