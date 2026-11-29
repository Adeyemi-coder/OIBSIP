/* =====================================================================
   SCENE TEMPLATE (3D)  -  a small working "Home" scene
   ---------------------------------------------------------------------
   To make a new scene (Class, Ward, Library, Cafe ...):
     1. Copy this file, e.g. scene-ward.js
     2. Change id, name, size, types and items
     3. Add  <script src="scene-ward.js"></script>  in index.html,
        AFTER playground.js. A new tab appears by itself.

   The basics
     - The floor plan is a grid of CELLS (cols x rows). 1 cell = `unit` metres (0.5).
     - A type's  parts(item)  returns 3D pieces in METRES from the item's
       top-left floor corner: x = right, y = up, z = towards the front.
         box(x, y, z, w, h, d, colour)     (x,y,z = left/bottom/back corner)
         cyl(cx, y, cz, radius, h, colour) (centre of the bottom)
         sph(cx, cy, cz, radius, colour)
         panel(cx, cy, cz, w, h, colour)   (flat, faces front; {tex:"name"} for a live texture)
       Options: {spec: 0..1 shininess, emis: 0..1 glow, pat: 3 = soft fabric, rx/ry/rz: tilt}
     - dyn(item, {person, time}) returns extra parts drawn each frame, e.g. a screen
       that lights up when `person` is sitting there.
     - An item with  seat:{x,y,face}  holds ONE task. x,y = the chair cell relative to the
       item's corner; face = "up" | "down" | "left" | "right" (the way the person looks).
       The cell may be inside the furniture (a couch), people will sit on it.
     - solid:false = people can walk over it (rugs). fixed:true = cannot be dragged.
       wall:"back"  = wall decoration, hidden when that wall is hidden.
       addable:true = shows a "+ Label" button in Edit layout (give it a default seat to make a desk).
   ===================================================================== */
(() => {
  "use strict";
  if (!window.Playground) { console.error("Load playground.js before this scene"); return; }
  const { box, cyl, sph, FACE_YAW, FACE_VEC } = window.Playground.util;

  function chair(cx, cz, face, color) {
    const f = FACE_VEC[face] || [0, -1], yaw = FACE_YAW[face] ?? Math.PI;
    return [
      cyl(cx, 0, cz, 0.2, 0.42, color, { pat: 3 }),
      { s: "box", p: [cx - f[0] * 0.2, 0.7, cz - f[1] * 0.2], d: [0.4, 0.45, 0.06], c: color, ry: yaw, pat: 3 },
    ];
  }

  const types = {
    /* a small desk with a laptop and a lamp */
    homedesk: {
      w: 3, h: 2, label: "Desk", addable: true, seat: { x: 1, y: 2, face: "up" },
      parts(it) {
        return [
          box(0, 0.72, 0, 1.5, 0.04, 0.9, "#e8d3ab", { spec: 0.3, pat: 3 }),
          box(0.04, 0, 0.04, 0.05, 0.72, 0.05, "#7a5a36"), box(1.41, 0, 0.04, 0.05, 0.72, 0.05, "#7a5a36"),
          box(0.04, 0, 0.8, 0.05, 0.72, 0.05, "#7a5a36"), box(1.41, 0, 0.8, 0.05, 0.72, 0.05, "#7a5a36"),
          box(0.5, 0.76, 0.5, 0.5, 0.015, 0.3, "#cbd5e1", { spec: 0.5 }),                     // laptop base
          box(0.5, 0.775, 0.26, 0.5, 0.3, 0.012, "#9aa3af", { spec: 0.5, rx: -0.2 }),          // laptop lid
          cyl(1.25, 0.76, 0.2, 0.07, 0.015, "#334155"), cyl(1.25, 0.77, 0.2, 0.012, 0.35, "#334155"), sph(1.25, 1.14, 0.25, 0.08, "#fde68a", { emis: 0.3 }),
        ].concat(chair((it.seat.x + 0.5) * 0.5, (it.seat.y + 0.5) * 0.5, it.seat.face, "#be123c"));
      },
      dyn(it, { person }) {
        return person ? [{ s: "quad", p: [0.75, 0.9, 0.268], d: [0.46, 0.24, 1], c: "#38bdf8", emis: 0.9, rx: -0.2, noShadow: true }] : [];
      },
    },
    /* a couch people sit ON: the seat cell is inside it */
    couch: {
      w: 4, h: 2, label: "Couch", addable: false,
      parts() {
        const c = "#0d9488";
        return [
          box(0.05, 0.08, 0.1, 1.9, 0.3, 0.85, c, { pat: 3 }), box(0.05, 0.38, 0.1, 1.9, 0.55, 0.2, c, { pat: 3 }),
          box(0, 0.08, 0.1, 0.16, 0.55, 0.85, "#0f766e", { pat: 3 }), box(1.84, 0.08, 0.1, 0.16, 0.55, 0.85, "#0f766e", { pat: 3 }),
          box(0.17, 0.38, 0.3, 0.8, 0.1, 0.63, "#14b8a6", { pat: 3 }), box(0.97, 0.38, 0.3, 0.8, 0.1, 0.63, "#14b8a6", { pat: 3 }),
          box(1.4, 0.5, 0.4, 0.3, 0.3, 0.1, "#fb7185", { pat: 3, rz: 0.3 }),
        ];
      },
    },
    plant: {
      w: 1, h: 1, label: "Plant", addable: true,
      parts() { return [cyl(0.25, 0, 0.25, 0.14, 0.26, "#b45309"), sph(0.25, 0.55, 0.25, 0.2, "#22c55e", { pat: 3 }), sph(0.2, 0.7, 0.28, 0.14, "#4ade80", { pat: 3 })]; },
    },
    rug: {
      w: 6, h: 3, label: "Rug", addable: true, solid: false,
      parts() { return [box(0, 0.002, 0, 3.0, 0.012, 1.5, "#f3c969", { pat: 3 }), box(0.12, 0.014, 0.12, 2.76, 0.004, 1.26, "#e8a93a", { pat: 3 })]; },
    },
  };

  window.Playground.registerScene({
    id: "home", name: "Home", cols: 22, rows: 14, unit: 0.5,
    door: { x: 10, y: 13 },
    queue: [{ x: 9, y: 11 }, { x: 11, y: 11 }, { x: 10, y: 10 }],
    ground: "#232a36",
    floor: { color: "#c8a06a", pattern: 2, spec: 0.2 },        // pattern 2 = wood planks, 1 = carpet tiles, 0 = plain
    walls: {
      height: 2.7, thick: 0.18, color: "#fbf1da", trim: "#a98e66", base: "#8b6b3e",
      open: {
        back: [{ at: 1.2, w: 1.8, sill: 0.9, h: 1.3 }, { at: 4.6, w: 1.8, sill: 0.9, h: 1.3 }, { at: 8.0, w: 1.8, sill: 0.9, h: 1.3 }],
        left: [{ at: 2.5, w: 1.8, sill: 0.9, h: 1.3 }],
        right: [{ at: 2.5, w: 1.8, sill: 0.9, h: 1.3 }],
        front: [{ at: 5.0, w: 1.0, sill: 0, h: 2.1, door: true }],
      },
    },
    types,
    items: [
      { id: "d1", type: "homedesk", x: 2, y: 3, seat: { x: 1, y: 2, face: "up" } },
      { id: "d2", type: "homedesk", x: 8, y: 3, seat: { x: 1, y: 2, face: "up" } },
      { id: "d3", type: "homedesk", x: 15, y: 3, seat: { x: 1, y: 2, face: "up" } },
      { id: "c1", type: "couch", x: 3, y: 8, seat: { x: 1, y: 1, face: "down" } },
      { id: "c2", type: "couch", x: 14, y: 8, seat: { x: 1, y: 1, face: "down" } },
      { id: "r1", type: "rug", x: 8, y: 7 },
      { id: "p1", type: "plant", x: 0, y: 0 }, { id: "p2", type: "plant", x: 21, y: 0 }, { id: "p3", type: "plant", x: 21, y: 12 },
    ],
  });
})();