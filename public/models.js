// Every object in the flat, built from simple shapes. No downloads.
import * as THREE from "./vendor/three.js";
import { TYPES } from "./level.js";

const { RoundedBoxGeometry, mergeGeometries } = THREE;
const col = new THREE.Color();

// Collects coloured shapes and fuses them into one geometry, so each kind of thing is one draw call.
export class Kit {
  constructor() { this.list = []; }
  add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    col.set(color);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    this.list.push(g);
    return this;
  }
  // sizes here are full widths, not halves
  box(w, h, d, c, x, y, z, rx, ry, rz, r = 0.04) { return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), c, x, y, z, rx, ry, rz); }
  slab(w, h, d, c, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz); }
  cyl(r1, r2, h, c, x, y, z, rx, ry, rz, n = 18) { return this.add(new THREE.CylinderGeometry(r1, r2, h, n), c, x, y, z, rx, ry, rz); }
  ball(r, c, x, y, z, sx = 1, sy = 1, sz = 1) { const g = new THREE.SphereGeometry(r, 18, 12); g.scale(sx, sy, sz); return this.add(g, c, x, y, z); }
  cone(r, h, c, x, y, z, rx, ry, rz, n = 16) { return this.add(new THREE.ConeGeometry(r, h, n), c, x, y, z, rx, ry, rz); }
  ring(r, t, c, x, y, z, rx, ry, rz, arc = Math.PI * 2) { return this.add(new THREE.TorusGeometry(r, t, 8, 20, arc), c, x, y, z, rx, ry, rz); }
  lathe(pts, c, x = 0, y = 0, z = 0) { return this.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 20), c, x, y, z); }
  done() { return mergeGeometries(this.list); }
}

const H = Math.PI / 2, WOOD = "#a8673a", DARK = "#6e3f22", INK = "#22202a";
const legs = (k, t, c) => t.parts.slice(1).forEach(([a, b, d, x, y, z]) => k.box(a * 2, b * 2, d * 2, c, x, y, z));

const BUILD = {
  hamster: k => k.ball(0.15, "#e8a951", 0, 0, 0, 1, 0.92, 1.25).ball(0.12, "#fff1d8", 0, -0.045, 0.04, 0.95, 0.8, 1.3).ball(0.055, "#fff1d8", 0.075, -0.01, 0.13).ball(0.055, "#fff1d8", -0.075, -0.01, 0.13).ball(0.04, "#c98436", 0.09, 0.13, 0.05, 1, 1, 0.5).ball(0.04, "#c98436", -0.09, 0.13, 0.05, 1, 1, 0.5)
    .ball(0.025, INK, 0.06, 0.05, 0.165).ball(0.025, INK, -0.06, 0.05, 0.165).ball(0.009, "#fff", 0.066, 0.06, 0.187).ball(0.009, "#fff", -0.054, 0.06, 0.187).ball(0.017, "#ff8fa3", 0, 0.01, 0.195).ball(0.03, "#ffc2b0", 0.08, -0.13, 0.09, 1, 0.6, 1.3).ball(0.03, "#ffc2b0", -0.08, -0.13, 0.09, 1, 0.6, 1.3).ball(0.02, "#ffc2b0", 0, 0, -0.2),
  mug: k => k.cyl(0.11, 0.1, 0.24, "#ff5a4f").cyl(0.09, 0.09, 0.01, "#4a2a18", 0, 0.118).ring(0.065, 0.02, "#ff5a4f", 0.13, 0, 0),
  plate: k => k.cyl(0.22, 0.13, 0.05, "#f7f3ea").cyl(0.14, 0.14, 0.012, "#6db3d8", 0, 0.024),
  glass: k => k.lathe([[0, 0.02], [0.05, 0.04], [0.09, 0.1], [0.08, 0.2]], "#d8f0f7").cyl(0.075, 0.03, 0.07, "#a3123a", 0, 0.085).cyl(0.012, 0.012, 0.2, "#d8f0f7", 0, -0.08).cyl(0.08, 0.08, 0.015, "#d8f0f7", 0, -0.19),
  bottle: k => k.cyl(0.1, 0.1, 0.34, "#1f5a34", 0, -0.11).cyl(0.035, 0.1, 0.1, "#1f5a34", 0, 0.11).cyl(0.035, 0.035, 0.14, "#1f5a34", 0, 0.2).cyl(0.04, 0.04, 0.05, "#c9a227", 0, 0.26).cyl(0.103, 0.103, 0.16, "#f3e6c4", 0, -0.12),
  vase: k => k.lathe([[0, -0.3], [0.1, -0.3], [0.17, -0.1], [0.15, 0.08], [0.06, 0.18], [0.1, 0.3]], "#2f6fd0").cyl(0.166, 0.16, 0.05, "#f7f3ea", 0, -0.06).ball(0.07, "#ff7eb0", 0, 0.42).ball(0.06, "#ffd23f", 0.09, 0.36).ball(0.06, "#ff5a4f", -0.08, 0.37, 0.03).cyl(0.012, 0.012, 0.2, "#4b9b46", 0, 0.32),
  urn: k => k.lathe([[0, -0.24], [0.1, -0.24], [0.08, -0.2], [0.18, 0], [0.14, 0.12], [0.1, 0.14]], "#c9a227").cone(0.13, 0.08, "#8a6b12", 0, 0.18).ball(0.03, "#c9a227", 0, 0.23).box(0.17, 0.08, 0.02, "#f7f3ea", 0, 0, 0.17),
  cactus: k => k.cyl(0.15, 0.11, 0.2, "#d8703a", 0, -0.15).cyl(0.075, 0.085, 0.3, "#3f9b4a", 0, 0.06).ball(0.075, "#3f9b4a", 0, 0.2).ball(0.045, "#3f9b4a", 0.12, 0.12, 0, 1, 1.6, 1).ball(0.045, "#3f9b4a", -0.11, 0.05, 0, 1, 1.6, 1).ball(0.04, "#ff7eb0", 0, 0.27),
  book: k => k.box(0.12, 0.38, 0.28, "#ffffff", 0, 0, 0, 0, 0, 0, 0.01).slab(0.09, 0.365, 0.01, "#fff8e0", 0, 0, 0.14).slab(0.125, 0.04, 0.282, "#22202a", 0, 0.1),
  photo: k => k.box(0.34, 0.4, 0.05, "#c9a227").slab(0.27, 0.32, 0.01, "#bfe3f5", 0, 0, 0.026).ball(0.05, "#f0b58c", -0.05, 0.02, 0.02, 1, 1, 0.3).ball(0.05, "#8a5a3a", 0.06, 0.03, 0.02, 1, 1, 0.3).slab(0.23, 0.1, 0.012, "#e4574a", 0, -0.09, 0.028),
  laptop: k => k.box(0.6, 0.035, 0.42, "#b9bec9", 0, -0.02, 0).slab(0.52, 0.01, 0.2, INK, 0, 0, -0.05).box(0.6, 0.4, 0.025, "#b9bec9", 0, 0.17, -0.25, -0.25).slab(0.54, 0.34, 0.01, "#3b82f6", 0, 0.17, -0.232, -0.25).slab(0.3, 0.03, 0.012, "#fff", -0.05, 0.22, -0.238, -0.25).slab(0.2, 0.03, 0.012, "#fff", -0.1, 0.15, -0.22, -0.25),
  console: k => k.box(0.56, 0.16, 0.4, "#f1f1f4").slab(0.02, 0.165, 0.405, INK, 0.1).ball(0.02, "#2ee6a8", -0.2, 0.02, 0.2),
  tv: k => k.box(2.1, 1.16, 0.1, INK, 0, 0.04).slab(1.98, 1.02, 0.01, "#2a8fd6", 0, 0.05, 0.052).ball(0.3, "#ffd23f", 0.5, 0.2, 0.05, 1, 1, 0.05).slab(1.98, 0.3, 0.012, "#4caf50", 0, -0.31, 0.053).ball(0.2, "#fff", -0.5, 0.25, 0.05, 1.8, 0.8, 0.05).box(0.7, 0.06, 0.16, INK, 0, -0.59),
  speaker: k => k.box(0.34, 0.72, 0.34, "#3a3340").cyl(0.12, 0.12, 0.02, INK, 0, -0.12, 0.17, H).cyl(0.07, 0.1, 0.03, "#8d8896", 0, -0.12, 0.175, H).cyl(0.06, 0.06, 0.02, "#8d8896", 0, 0.17, 0.17, H),
  tank: k => k.box(1.24, 0.06, 0.6, INK, 0, -0.33).box(1.24, 0.05, 0.6, INK, 0, 0.335).slab(1.2, 0.6, 0.56, "#7fd3ee", 0, 0.01).slab(1.21, 0.09, 0.57, "#f2d59a", 0, -0.26).ball(0.09, "#ff8a1f", 0.1, 0.02, 0.28, 1.4, 0.9, 0.3).cone(0.08, 0.1, "#ff8a1f", -0.06, 0.02, 0.28, 0, 0, -H).ball(0.018, INK, 0.16, 0.04, 0.31).cone(0.05, 0.3, "#3f9b4a", -0.4, -0.08, 0.28).cone(0.05, 0.22, "#3f9b4a", -0.3, -0.12, 0.28),
  lamp: k => k.cyl(0.2, 0.22, 0.05, INK, 0, -0.82).cyl(0.02, 0.02, 1.3, INK, 0, -0.2).cyl(0.14, 0.28, 0.36, "#ffe39a", 0, 0.62),
  guitar: k => k.cyl(0.23, 0.23, 0.12, "#e0913a", 0, -0.36, 0, H).cyl(0.17, 0.17, 0.12, "#e0913a", 0, -0.08, 0, H).cyl(0.07, 0.07, 0.13, INK, 0, -0.18, 0, H).box(0.07, 0.6, 0.05, DARK, 0, 0.28, 0.03).box(0.13, 0.16, 0.05, DARK, 0, 0.58, 0.02),
  piano: k => { k.box(0.6, 1.44, 1.9, "#2b2230", -0.12, 0).box(0.34, 0.09, 1.8, "#2b2230", 0.25, -0.06).slab(0.24, 0.03, 1.66, "#fffdf4", 0.27, 0); for (let i = 0; i < 15; i++) if (i % 7 !== 2 && i % 7 !== 6) k.slab(0.13, 0.04, 0.05, INK, 0.21, 0.02, -0.77 + i * 0.11); k.box(0.02, 0.36, 0.5, "#fffdf4", 0.19, 0.3).box(0.1, 0.62, 0.1, "#2b2230", 0.36, -0.4, 0.84).box(0.1, 0.62, 0.1, "#2b2230", 0.36, -0.4, -0.84); return k; },
  painting: k => k.box(1.5, 1.1, 0.07, "#c9a227").slab(1.3, 0.9, 0.01, "#fbe9ef", 0, 0, 0.036).ring(0.33, 0.075, "#ffd23f", 0, 0.17, 0.04, 0, 0, Math.PI + 0.35, Math.PI - 0.7).ball(0.04, DARK, -0.33, 0.03, 0.05).slab(0.5, 0.045, 0.02, "#a9b0bb", 0.02, -0.16, 0.05, 0, 0, 0.35),
  mirror: k => k.box(0.07, 1.2, 0.9, "#f7f3ea").slab(0.01, 1.06, 0.76, "#bfe6f2", 0.036).slab(0.012, 0.9, 0.07, "#fff", 0.037, 0, 0.12, 0.5),
  toaster: k => k.box(0.44, 0.32, 0.26, "#ff5a4f", 0, 0, 0, 0, 0, 0, 0.08).slab(0.32, 0.01, 0.04, INK, 0, 0.158, 0.05).slab(0.32, 0.01, 0.04, INK, 0, 0.158, -0.05).box(0.24, 0.12, 0.03, "#e2a758", 0, 0.18, 0.05).box(0.04, 0.05, 0.05, INK, 0.23, 0.03),
  microwave: k => k.box(0.72, 0.44, 0.5, "#e9ecf1").slab(0.46, 0.3, 0.01, INK, -0.08, 0, 0.251).slab(0.12, 0.06, 0.012, "#2ee6a8", 0.26, 0.12, 0.251).box(0.03, 0.3, 0.03, "#8d8896", 0.17, 0, 0.26),
  blender: k => k.cyl(0.11, 0.14, 0.2, INK, 0, -0.18).cyl(0.13, 0.09, 0.3, "#9be28f", 0, 0.07).cyl(0.13, 0.13, 0.05, INK, 0, 0.245),
  melon: k => { k.ball(0.24, "#2f8f45"); for (let i = 0; i < 5; i++) k.ring(0.236, 0.013, "#166132", 0, 0, 0, 0, i * 0.628, 0); return k; },
  cake: k => { k.cyl(0.32, 0.32, 0.2, "#ffc1da", 0, -0.1).cyl(0.22, 0.22, 0.16, "#fffdf4", 0, 0.08); for (let i = 0; i < 9; i++) k.ball(0.04, "#ff5a4f", Math.cos(i * 0.698) * 0.28, 0.02, Math.sin(i * 0.698) * 0.28); for (let i = 0; i < 4; i++) { const x = Math.cos(i * H) * 0.11, z = Math.sin(i * H) * 0.11; k.cyl(0.015, 0.015, 0.13, "#3b82f6", x, 0.22, z).ball(0.022, "#ffb020", x, 0.3, z, 1, 1.5, 1); } return k; },
  fridge: k => k.box(1.1, 2.3, 0.96, "#9fd8cf", 0, 0, 0, 0, 0, 0, 0.09).slab(1.06, 0.02, 0.97, "#5b9a90", 0, 0.42).box(0.05, 0.34, 0.06, "#f1f1f4", -0.42, 0.68, 0.5).box(0.05, 0.6, 0.06, "#f1f1f4", -0.42, 0, 0.5).slab(0.26, 0.3, 0.01, "#fffdf4", 0.15, 0.1, 0.484, 0, 0, 0.08).ball(0.04, "#ff5a4f", 0.15, 0.24, 0.49, 1, 1, 0.4).slab(0.18, 0.18, 0.01, "#ffd23f", 0.3, 0.75, 0.484, 0, 0, -0.1),
  chair: (k, t) => { k.box(0.52, 0.08, 0.52, "#f2b33d"); legs(k, t, WOOD); return k; },
  table: (k, t) => { k.box(2.7, 0.12, 1.5, WOOD); legs(k, t, DARK); return k.slab(0.7, 0.01, 1.5, "#e4574a", 0, 0.062); },
  coffee: (k, t) => { k.box(1.9, 0.1, 1, "#d9a066"); legs(k, t, DARK); return k; },
  shelf: (k, t) => { t.parts.forEach(([a, b, c, x, y, z]) => k.box(a * 2, b * 2, c * 2, WOOD, x, y, z, 0, 0, 0, 0.02)); return k; },
  tvstand: k => k.box(3, 0.5, 0.6, DARK, 0, 0.05).box(0.95, 0.38, 0.02, WOOD, -1, 0.05, 0.3).box(0.95, 0.38, 0.02, WOOD, 0, 0.05, 0.3).box(0.95, 0.38, 0.02, WOOD, 1, 0.05, 0.3).box(0.08, 0.12, 0.4, INK, -1.3, -0.25).box(0.08, 0.12, 0.4, INK, 1.3, -0.25),
  sofa: k => k.box(2.7, 0.42, 1.1, "#e4574a", 0, -0.17, 0, 0, 0, 0, 0.1).box(2.7, 0.7, 0.34, "#e4574a", 0, 0.26, 0.4, 0, 0, 0, 0.12).box(0.34, 0.5, 1.1, "#c9443a", 1.2, 0.1, 0, 0, 0, 0, 0.12).box(0.34, 0.5, 1.1, "#c9443a", -1.2, 0.1, 0, 0, 0, 0, 0.12).box(1, 0.14, 0.8, "#ef7065", 0.52, 0.06, -0.12, 0, 0, 0, 0.06).box(1, 0.14, 0.8, "#ef7065", -0.52, 0.06, -0.12, 0, 0, 0, 0.06),
  pillow: k => k.ball(0.33, "#35b0a7", 0, 0, 0, 0.95, 0.42, 0.95),
  roll: k => k.cyl(0.12, 0.12, 0.22, "#fffdf8").cyl(0.045, 0.045, 0.225, "#b08c66"),
  duck: k => k.ball(0.12, "#ffd23f", 0, -0.03, 0, 1, 0.8, 1.2).ball(0.08, "#ffd23f", 0, 0.09, 0.06).cone(0.035, 0.07, "#ff8a1f", 0, 0.08, 0.16, H).ball(0.015, INK, 0.045, 0.12, 0.12).ball(0.015, INK, -0.045, 0.12, 0.12),
  perfume: k => k.box(0.16, 0.17, 0.1, "#c79bf2", 0, -0.03).cyl(0.03, 0.03, 0.07, "#c9a227", 0, 0.09),
  bin: k => k.cyl(0.24, 0.19, 0.64, "#8d93a1", 0, 0, 0, 0, 0, 0, 14).cyl(0.2, 0.2, 0.02, INK, 0, 0.315).ball(0.09, "#fffdf4", 0.05, 0.32, 0.03),
  cuke: k => k.add(new THREE.CapsuleGeometry(0.075, 0.34, 6, 14), "#2f8f3a", 0, 0, 0, 0, 0, H).ball(0.02, "#a7d46f", 0.24).ball(0.018, "#a7d46f", 0.05, 0.07, 0.02).ball(0.018, "#a7d46f", -0.1, 0.06, -0.03).ball(0.018, "#a7d46f", 0.13, 0.05, 0.05),
  dog: k => k.ball(0.45, "#c98a4b", 0, -0.02, 0, 1.2, 0.55, 0.85).ball(0.25, "#c98a4b", 0.55, 0.02, 0.1, 1, 0.85, 0.95).ball(0.14, "#f0d2a4", 0.75, -0.05, 0.13, 1.1, 0.7, 0.9).ball(0.05, INK, 0.89, -0.02, 0.14).ball(0.13, "#8a5a2b", 0.5, 0.03, 0.34, 0.7, 1.3, 0.4).ball(0.13, "#8a5a2b", 0.5, 0.03, -0.14, 0.7, 1.3, 0.4).slab(0.09, 0.012, 0.02, INK, 0.68, 0.08, 0.27).slab(0.09, 0.012, 0.02, INK, 0.7, 0.09, 0.0).ring(0.19, 0.03, "#e4002b", 0.36, 0, 0.06, 0, H).add(new THREE.CapsuleGeometry(0.05, 0.36, 4, 8), "#c98a4b", -0.62, -0.05, 0.2, 0, 0.7, H).add(new THREE.CapsuleGeometry(0.07, 0.3, 4, 8), "#c98a4b", 0.35, -0.17, 0.42, 0, 0.2, H),
  parcel: k => k.box(0.6, 0.52, 0.6, "#d6a468", 0, 0, 0, 0, 0, 0, 0.02).slab(0.61, 0.525, 0.11, "#f3dcae", 0, 0, 0).slab(0.3, 0.012, 0.18, "#fffdf4", 0.1, 0.262, 0.17).slab(0.02, 0.2, 0.26, "#e4002b", 0.301, 0, 0.12).cone(0.1, 0.13, "#e4002b", 0.3, 0.02, -0.12, 0, 0, H, 4),
};
// What each thing leaves behind.
export const BITS = {
  mug: ["#ff5a4f", "#4a2a18"], plate: ["#f7f3ea", "#6db3d8"], glass: ["#d8f0f7", "#a3123a"], bottle: ["#1f5a34", "#7d1230"], vase: ["#2f6fd0", "#f7f3ea", "#ff7eb0"], urn: ["#c9a227", "#9a9a9a", "#b5b5b5"],
  cactus: ["#3f9b4a", "#d8703a"], book: ["#fff8e0", "#ffffff"], photo: ["#c9a227", "#bfe3f5"], laptop: ["#b9bec9", "#3b82f6", "#22202a"], console: ["#f1f1f4", "#22202a"], tv: ["#22202a", "#2a8fd6", "#4caf50"],
  speaker: ["#3a3340", "#8d8896"], tank: ["#7fd3ee", "#bfeaf7", "#f2d59a"], lamp: ["#ffe39a", "#22202a"], guitar: ["#e0913a", "#6e3f22"], piano: ["#2b2230", "#fffdf4", "#22202a"], painting: ["#c9a227", "#fbe9ef", "#ffd23f"],
  mirror: ["#bfe6f2", "#f7f3ea"], toaster: ["#ff5a4f", "#e2a758"], microwave: ["#e9ecf1", "#22202a"], blender: ["#9be28f", "#22202a"], melon: ["#ff4d5e", "#2f8f45", "#ff4d5e"], cake: ["#ffc1da", "#fffdf4", "#ff5a4f"],
  fridge: ["#9fd8cf", "#f1f1f4", "#ff5a4f", "#ffd23f"], chair: ["#f2b33d", "#a8673a"], table: ["#a8673a", "#6e3f22"], coffee: ["#d9a066", "#6e3f22"], shelf: ["#a8673a", "#6e3f22"], tvstand: ["#6e3f22", "#a8673a"],
  sofa: ["#e4574a", "#fffdf4", "#ef7065"], roll: ["#fffdf8"], perfume: ["#c79bf2", "#c9a227"], parcel: ["#d6a468", "#f3dcae"],
};
export const propGeometry = k => BUILD[k](new Kit(), TYPES[k]).done();

// ---- cats -------------------------------------------------------------------

// base, belly and muzzle, points (ears, tail tip, stripes)
export const COAT = [
  ["#f29a3f", "#fff1dc", "#cf6f1d", "Orange"], ["#2c2a35", "#ffffff", "#2c2a35", "Tuxedo"], ["#9aa3b5", "#eef1f6", "#6b7488", "Gerald"], ["#fff8ee", "#ffffff", "#f0932f", "Calico"],
  ["#f0dcc0", "#fff6e6", "#5a3d2e", "Siamese"], ["#f3b8a8", "#fbd5c9", "#e59686", "Naked"], ["#17151d", "#17151d", "#2e2a3a", "Void"], ["#8a6242", "#e8cfae", "#4d3320", "Burnt Toast"],
  ["#ffffff", "#ffffff", "#f6eef2", "Mushu"], ["#121017", "#121017", "#1e1b27", "Bean"],
];
export const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
const mesh = (kit, m = mat) => { const o = new THREE.Mesh(kit.done(), m); o.castShadow = true; return o; };

const GUN = {
  1: () => new Kit().box(0.26, 0.28, 0.36, "#ff7a1a", 0, 0, -0.05, 0, 0, 0, 0.08).cyl(0.07, 0.09, 0.75, "#22202a", 0, 0.02, 0.45, H).cyl(0.1, 0.075, 0.14, "#3a3340", 0, 0.02, 0.86, H).ring(0.09, 0.025, "#22202a", 0, 0.17, -0.05, 0, H),
  2: () => new Kit().cyl(0.045, 0.045, 0.85, "#4a4f5c", 0.045, 0.05, 0.42, H).cyl(0.045, 0.045, 0.85, "#4a4f5c", -0.045, 0.05, 0.42, H).box(0.14, 0.13, 0.36, "#8a4f2a", 0, 0.02, 0.12).box(0.12, 0.19, 0.42, "#8a4f2a", 0, -0.04, -0.26, 0.2),
  3: () => new Kit().cyl(0.14, 0.14, 1.25, "#5d7a3a", 0, 0.08, 0.15, H).cyl(0.18, 0.14, 0.12, "#3e5427", 0, 0.08, 0.78, H).cyl(0.14, 0.19, 0.12, "#3e5427", 0, 0.08, -0.5, H).cone(0.12, 0.26, "#e4002b", 0, 0.08, 0.95, H).box(0.05, 0.13, 0.05, "#22202a", 0.12, 0.24, 0.2).slab(0.02, 0.09, 0.3, "#ffd23f", 0.141, 0.08, 0.1),
};
export const gunMesh = g => mesh(GUN[g]());

export function makeCat(coat) {
  const [base, belly, tip] = COAT[coat], g = new THREE.Group(), naked = coat === 5, stripes = coat === 0 || coat === 7 || coat === 2;
  const body = new Kit().add(new THREE.CapsuleGeometry(0.2, 0.34, 8, 16), base, 0, 0, 0, H).ball(0.17, belly, 0, -0.06, 0.08, 0.95, 0.9, 1.5);
  if (stripes) for (const z of [-0.2, -0.07, 0.06]) body.ring(0.198, 0.017, tip, 0, 0.004, z, 0, 0, 0.4, Math.PI - 0.8);
  if (coat === 3) body.ball(0.13, "#f0932f", 0.1, 0.08, -0.1, 1, 0.9, 1.2).ball(0.1, "#2c2a35", -0.12, 0.06, 0.1, 0.8, 1, 1.2);
  if (naked) for (const z of [-0.12, 0, 0.12]) body.ring(0.2, 0.01, tip, 0, 0, z);
  const torso = mesh(body);
  const head = new Kit().ball(0.25, base, 0, 0, 0, 1.08, 0.94, 0.95).ball(0.085, belly, 0.055, -0.08, 0.2, 1, 0.8, 0.8).ball(0.085, belly, -0.055, -0.08, 0.2, 1, 0.8, 0.8).ball(0.03, "#ff8fa3", 0, -0.035, 0.27, 1.2, 0.8, 0.8);
  const ear = naked ? 1.45 : 1;
  for (const s of [1, -1]) {
    head.cone(0.1 * ear, 0.21 * ear, (tip === base && coat !== 6) || coat === 8 ? base : tip, s * 0.16, 0.24, 0, 0, Math.PI / 4, -s * 0.28, 4).cone(0.055 * ear, 0.13 * ear, "#ffb3c1", s * 0.158, 0.23, 0.04, 0.1, Math.PI / 4, -s * 0.28, 4);
    if (!naked) for (const y of [-0.05, -0.09]) head.slab(0.2, 0.006, 0.006, "#ffffff", s * 0.24, y, 0.2, 0, s * -0.4, s * (y + 0.07) * 4);
  }
  if (coat === 4) head.ball(0.15, tip, 0, -0.03, 0.12, 1, 0.95, 1);
  if (stripes) for (const x of [-0.07, 0, 0.07]) head.slab(0.022, 0.12, 0.02, tip, x, 0.18, 0.15, -0.8);
  const face = mesh(head);
  // Two enormous eyes that don't quite agree with each other.
  const eyes = [1, -1].map(s => {
    const white = mesh(new Kit().ball(0.088, { 6: "#ffe14d", 8: "#a9dcff", 9: "#9be86f" }[coat] ?? "#ffffff"), glow), pupil = mesh(new Kit().ball(0.042, "#15131a").ball(0.014, "#ffffff", 0.016, 0.018, 0.034), glow);
    white.position.set(s * 0.1, 0.055, 0.185); white.castShadow = pupil.castShadow = false;
    white.add(pupil); face.add(white);
    return { pupil, x: 0, y: 0, vx: 0, vy: 0 };
  });
  const mouth = mesh(new Kit().ball(0.055, "#7a1226", 0, 0, 0, 1, 1.2, 0.5));
  mouth.position.set(0, -0.16, 0.2); mouth.visible = false; face.add(mouth);
  const legsAt = [[0.11, 0.17], [-0.11, 0.17], [0.11, -0.19], [-0.11, -0.19]].map(([x, z]) => {
    const l = mesh(new Kit().add(new THREE.CapsuleGeometry(0.058, 0.16, 4, 10), base, 0, -0.1).ball(0.068, coat === 4 ? tip : belly, 0, -0.2, 0.02, 1, 0.65, 1.2));
    l.position.set(x, -0.06, z);
    return l;
  });
  const tail = [];
  let on = torso;
  for (let i = 0; i < 6; i++) {
    const s = mesh(new Kit().add(new THREE.CapsuleGeometry(0.045 - i * 0.003, 0.09, 4, 8), i > 3 ? tip : base, 0, 0.055));
    s.position.set(0, i ? 0.11 : 0.06, i ? 0 : -0.34);
    on.add(s); on = s; tail.push(s);
  }
  const halo = mesh(new Kit().ring(0.17, 0.025, "#ffe14d", 0, 0, 0, H), glow); halo.position.set(0, 0.42, 0); halo.visible = false; halo.castShadow = false; face.add(halo);
  const horns = mesh(new Kit().cone(0.045, 0.16, "#e4002b", 0.07, 0, 0, 0, 0, -0.3).cone(0.045, 0.16, "#e4002b", -0.07, 0, 0, 0, 0, 0.3)); horns.position.set(0, 0.29, 0.05); horns.visible = false; face.add(horns);
  const mount = new THREE.Group(); mount.position.set(0, 0.32, -0.02);
  const guns = [1, 2, 3].map(n => { const m = gunMesh(n); m.visible = false; mount.add(m); return m; });
  torso.position.y = 0.04; face.position.set(0, 0.25, 0.33);
  const inner = new THREE.Group();
  inner.add(torso, face, ...legsAt, mount); g.add(inner);
  g.scale.setScalar(1.08);
  return { g, inner, torso, face, eyes, mouth, legs: legsAt, tail, halo, horns, mount, guns, coat };
}

export function makeRobot() {
  const g = new THREE.Group();
  const b = mesh(new Kit().cyl(0.42, 0.44, 0.2, "#2e2c38", 0, 0, 0, 0, 0, 0, 28).cyl(0.36, 0.38, 0.05, "#4c4959", 0, 0.115).cyl(0.09, 0.09, 0.03, "#e4002b", 0, 0.15, -0.12)
    .slab(0.17, 0.03, 0.02, "#22202a", 0.12, 0.09, 0.4, 0, 0, -0.35).slab(0.17, 0.03, 0.02, "#22202a", -0.12, 0.09, 0.4, 0, 0, 0.35)
    .box(0.09, 0.09, 0.28, "#22202a", 0, 0.2, 0.2).slab(0.02, 0.13, 0.56, "#dfe6ee", 0, 0.21, 0.6).slab(0.45, 0.012, 0.09, "#cfd3da", 0, 0.255, 0.16).slab(0.012, 0.13, 0.09, "#cfd3da", 0.22, 0.2, 0.16).slab(0.012, 0.13, 0.09, "#cfd3da", -0.22, 0.2, 0.16));
  const eyes = mesh(new Kit().ball(0.045, "#ff2a2a", 0.13, 0.04, 0.41).ball(0.045, "#ff2a2a", -0.13, 0.04, 0.41), glow);
  g.add(b, eyes);
  return g;
}

export function makeOwner() {
  const k = new Kit();
  for (const s of [1, -1]) k.box(0.34, 1.35, 0.36, "#3c5a92", s * 0.22, 0.72, 0, 0, 0, 0, 0.1).box(0.36, 0.17, 0.62, "#f7f3ea", s * 0.22, 0.09, 0.1, 0, 0, 0, 0.07);
  k.box(0.95, 1.05, 0.55, "#f2b33d", 0, 1.85, 0, 0, 0, 0, 0.16).ball(0.36, "#e6a77d", 0, 2.72, 0, 0.95, 1.05, 0.95).ball(0.39, "#5a3420", 0, 2.85, -0.07, 1, 0.9, 0.95).ball(0.07, "#e6a77d", 0, 2.68, 0.36);
  for (const s of [1, -1]) k.ball(0.09, "#ffffff", s * 0.14, 2.76, 0.29).ball(0.04, "#15131a", s * 0.13, 2.74, 0.365).slab(0.2, 0.05, 0.04, "#5a3420", s * 0.15, 2.9, 0.33, 0, 0, s * 0.45).box(0.24, 0.9, 0.26, "#f2b33d", s * 0.6, 1.95, 0.05, -0.25, 0, s * 0.18, 0.1).ball(0.13, "#e6a77d", s * 0.68, 1.45, 0.18);
  k.box(0.6, 0.65, 0.4, "#fff6e0", 0.72, 1.05, 0.25, 0, 0, 0, 0.03).cyl(0.06, 0.06, 0.7, "#e2a758", 0.6, 1.5, 0.25, 0.1, 0, 0.2).ball(0.12, "#4caf50", 0.86, 1.42, 0.25).box(0.2, 0.05, 0.05, "#7a1226", 0, 2.53, 0.33);
  return mesh(k);
}
