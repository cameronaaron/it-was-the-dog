// Draws the flat from server frames. It never decides anything about the game.
import * as THREE from "./vendor/three.js";
import { TYPES, STATIC, PROPS, DOOR, lowest } from "./level.js";
import { TICK, PIVOT, GOD_PIVOT, FLAG, aim } from "./sim.js";
import { Kit, propGeometry, BITS, mat, makeCat, makeRobot, makeOwner, gunMesh } from "./models.js";

const HOLY = new THREE.MeshBasicMaterial({ vertexColors: true, color: "#fff0a0" });
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const M = new THREE.Matrix4(), P = new THREE.Vector3(), QU = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), SC = new THREE.Vector3(), V = new THREE.Vector3(), C = new THREE.Color();
const rand = (a, b) => a + Math.random() * (b - a), mix = (a, b, t) => a + (b - a) * t;
const angle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

function tiles(draw, w, h, rx, ry) {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  draw(c.getContext("2d"));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class View {
  constructor(canvas, onEvent) {
    this.canvas = canvas;
    this.onEvent = onEvent;
    this.small = Math.min(screen.width, screen.height) < 600;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#ffb68a");
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 60);
    this.look = { yaw: 0, pitch: -0.1 };
    this.cats = new Map(); this.types = new Map(); this.props = new Map();
    this.frames = []; this.events = []; this.est = null; this.late = 30; this.wait = 70; this.lag = 0; this.hold = 0; this.shake = 0; this.dist = 3.4; this.time = 0;
    this.me = null; this.roster = new Map(); this.now = null; this.rockets = new Map(); this.junk = [];
    this.lights(); this.room(); this.effects();
    this.robot = makeRobot(); this.scene.add(this.robot);
    this.owner = makeOwner(); this.owner.visible = false; this.scene.add(this.owner);
    this.size();
    new ResizeObserver(() => this.size()).observe(canvas);
  }

  size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.w = w; this.h = h;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, this.small ? 1.5 : 2));
    this.r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 86 : 70;
    this.camera.updateProjectionMatrix();
  }

  lights() {
    this.scene.add(new THREE.HemisphereLight("#fff6e8", "#c98f6a", 2.1));
    const s = new THREE.DirectionalLight("#ffe9c4", 2.6);
    s.position.set(-7, 15, 8); s.castShadow = true;
    s.shadow.mapSize.setScalar(this.small ? 1024 : 2048);
    Object.assign(s.shadow.camera, { left: -14, right: 14, top: 13, bottom: -13, near: 1, far: 34 });
    s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03;
    this.scene.add(s);
  }

  // ---- the flat itself ------------------------------------------------------

  room() {
    const floor = (x, z, w, d, map) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.002, z); m.receiveShadow = true; this.scene.add(m);
    };
    const planks = (w, d) => tiles(c => {
      ["#c98d55", "#bf8149", "#d3985f", "#c48750"].forEach((col, i) => { c.fillStyle = col; c.fillRect(0, i * 32, 256, 32); c.fillStyle = "rgba(80,40,10,.35)"; c.fillRect(0, i * 32, 256, 2); c.fillRect((i * 97) % 256, i * 32, 2, 32); });
    }, 256, 128, w / 3, d / 1.6);
    const check = (a, b, n) => (w, d) => tiles(c => { c.fillStyle = a; c.fillRect(0, 0, 128, 128); c.fillStyle = b; c.fillRect(0, 0, 64, 64); c.fillRect(64, 64, 64, 64); }, 128, 128, w / n, d / n);
    floor(-4.25, 0, 15.5, 16, planks(15.5, 16));
    floor(4.75, 4.4, 2.5, 7.2, planks(2.5, 7.2));
    floor(7.75, -3.6, 8.5, 8.8, check("#fbf3e2", "#e8604f", 1.5)(8.5, 8.8));
    floor(9, 4.4, 6, 7.2, check("#e9f7f6", "#62bdb8", 1)(6, 7.2));

    // One mesh for the whole building, and a note of which vertices belong to which piece, so pieces can go missing.
    const k = new Kit(), size = () => k.list.reduce((n, g) => n + g.attributes.position.count, 0), wall = { wall: "#2f9d97", inner: "#f7c95c" };
    this.spans = STATIC.map(() => []);
    this.gone = new Set();
    STATIC.forEach(([x, y, z, a, b, c, look], piece) => {
      const from = size();
      if (look === "wall" || look === "inner") {
        k.slab(a * 2, b * 2, c * 2, wall[look], x, y, z);
        const e = a > c ? [0, 1] : [1, 0];
        k.slab(a * 2 + 0.06 * e[0], 0.2, c * 2 + 0.06 * e[1], "#fff6e6", x, 0.1, z).slab(a * 2 + 0.1 * e[0], 0.1, c * 2 + 0.1 * e[1], "#fff6e6", x, 3.2, z);
      } else if (look === "counter") {
        k.slab(a * 2 - 0.06, b * 2 - 0.1, c * 2 - 0.06, "#fff1d6", x, y - 0.05, z).box(a * 2 + 0.06, 0.1, c * 2 + 0.06, "#7a4a2b", x, 0.95, z, 0, 0, 0, 0.03);
        const long = a > c, n = Math.max(1, Math.round((long ? a : c) * 2 / 0.75)), w = (long ? a : c) * 2 / n;
        for (let i = 0; i < n; i++) for (const s of [1, -1]) {
          const o = -(long ? a : c) + w * (i + 0.5);
          if (long) k.box(w - 0.08, 0.66, 0.03, "#ffe3b0", x + o, 0.46, z + s * (c - 0.02)).ball(0.03, "#7a4a2b", x + o + w * 0.3, 0.62, z + s * (c + 0.01));
          else k.box(0.03, 0.66, w - 0.08, "#ffe3b0", x + s * (a - 0.02), 0.46, z + o).ball(0.03, "#7a4a2b", x + s * (a + 0.01), 0.62, z + o + w * 0.3);
        }
      } else if (look === "board") k.box(a * 2, b * 2, c * 2, "#7a4a2b", x, y, z).box(0.06, 0.2, 0.3, "#7a4a2b", x - a * 0.8, y - 0.13, z).box(0.06, 0.2, 0.3, "#7a4a2b", x + a * 0.8, y - 0.13, z);
      else if (look === "wood") k.box(a * 2, b * 2, c * 2, "#6e3f22", x, y, z);
      else if (look === "post") k.cyl(a, a, b * 2, "#e6cfa2", x, y, z);
      else if (look === "carpet") k.box(a * 2, b * 2, c * 2, "#8b6fd1", x, y, z, 0, 0, 0, 0.05);
      else if (look === "tub") k.box(a * 2, 0.62, c * 2, "#fffdf8", x, 0.31, z, 0, 0, 0, 0.16).slab(a * 2 - 0.3, 0.02, c * 2 - 0.3, "#7fd3ee", x, 0.69, z).box(a * 2, 0.09, 0.14, "#fffdf8", x, 0.68, z - c + 0.07).box(a * 2, 0.09, 0.14, "#fffdf8", x, 0.68, z + c - 0.07).box(0.14, 0.09, c * 2, "#fffdf8", x - a + 0.07, 0.68, z).box(0.14, 0.09, c * 2, "#fffdf8", x + a - 0.07, 0.68, z);
      this.spans[piece].push([from, size()]);
    });
    // Fittings go when the thing they are fixed to goes.
    const on = (x, y, z) => STATIC.reduce((best, [X, Y, Z, a, b, c, look], i) => { const d = look === "floor" ? 99 : Math.hypot(Math.max(0, Math.abs(x - X) - a), Math.max(0, Math.abs(y - Y) - b), Math.max(0, Math.abs(z - Z) - c)); return d < best[1] ? [i, d] : best; }, [0, 99])[0];
    const fix = (x, y, z, draw) => { const from = size(); draw(); this.spans[on(x, y, z)].push([from, size()]); };
    // Toilet, sink, rug, dog bed, windows, stickers on the wall.
    fix(11.5, 0.3, 4.6, () => k.cyl(0.32, 0.22, 0.55, "#fffdf8", 11.5, 0.28, 4.6).ring(0.24, 0.075, "#fffdf8", 11.45, 0.6, 4.6, Math.PI / 2).cyl(0.2, 0.2, 0.02, "#49a9d8", 11.45, 0.57, 4.6));
    fix(11.86, 0.75, 4.6, () => k.box(0.28, 0.9, 0.7, "#fffdf8", 11.86, 0.75, 4.6, 0, 0, 0, 0.06).box(0.05, 0.05, 0.14, "#8d93a1", 11.7, 1.05, 4.4));
    fix(6.9, 0.5, 1.4, () => k.cyl(0.34, 0.24, 0.06, "#fffdf8", 6.9, 1.02, 1.55).cyl(0.03, 0.03, 0.24, "#8d93a1", 6.9, 1.12, 1.18));
    k.cyl(2.6, 2.6, 0.03, "#f7c95c", -6, 0.012, -3.6, 0, 0, 0, 36).cyl(2.1, 2.1, 0.032, "#e8604f", -6, 0.014, -3.6, 0, 0, 0, 36).cyl(1.4, 1.4, 0.034, "#fff1d6", -6, 0.016, -3.6, 0, 0, 0, 36);
    k.cyl(1, 1.05, 0.08, "#5b6bc0", 1.6, 0.03, 7.1).ring(0.95, 0.1, "#7484d8", 1.6, 0.09, 7.1, Math.PI / 2);
    for (const [x, z, s] of [[-9.6, -7.98, 1], [-1.5, 7.98, -1], [-8, 7.98, -1], [9, 7.98, -1], [6.9, -7.98, 1]]) {
      if (s === 1 && x > 0) continue;
      fix(x, 1.95, z + s * -0.1, () => k.box(1.9, 1.35, 0.08, "#fff6e6", x, 1.95, z).slab(1.7, 1.15, 0.02, "#9bdcf7", x, 1.95, z + s * 0.045).ball(0.22, "#ffffff", x - 0.35, 2.15, z + s * 0.05, 1.8, 0.7, 0.05).slab(1.7, 0.3, 0.022, "#8fce63", x, 1.53, z + s * 0.046).slab(0.07, 1.2, 0.05, "#fff6e6", x, 1.95, z + s * 0.05).slab(1.72, 0.07, 0.05, "#fff6e6", x, 1.95, z + s * 0.05));
    }
    const flat = this.flat = new THREE.Mesh(k.done(), mat);
    this.whole = flat.geometry.attributes.position.array.slice();
    flat.castShadow = flat.receiveShadow = true;
    this.scene.add(flat);

    // The garden. Nobody sees it until somebody removes the walls.
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(46, 40), new THREE.MeshLambertMaterial({ color: "#8fce63" }));
    lawn.rotation.x = -Math.PI / 2; lawn.position.y = -0.04; lawn.receiveShadow = true;
    const g = new Kit();
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2, r = 21 + (i * 7 % 5) * 2.4, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1 + (i * 3 % 4) * 0.22;
      g.cyl(0.22 * h, 0.3 * h, 1.6 * h, "#8a5a34", x, 0.8 * h, z, 0, 0, 0, 7).ball(1.25 * h, i % 3 ? "#4fa04a" : "#6bb84f", x, 2.4 * h, z);
    }
    for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; g.slab(0.9, 1, 0.1, "#fff6e6", Math.cos(a) * 18, 0.5, Math.sin(a) * 18, 0, Math.PI / 2 - a); }
    this.scene.add(lawn, new THREE.Mesh(g.done(), mat));

    // The front door swings, because of who is behind it.
    this.door = new THREE.Group();
    const leaf = new THREE.Mesh(new Kit().box(0.1, 2.9, 1.5, "#e4574a", 0, 1.45, 0.75).box(0.12, 1, 1.05, "#c9443a", 0, 2.05, 0.75).box(0.12, 0.9, 1.05, "#c9443a", 0, 0.8, 0.75).ball(0.07, "#ffd23f", 0.1, 1.35, 1.3).cyl(0.17, 0.17, 0.05, "#ffd23f", 0, 0.24, 0.75, 0, 0, Math.PI / 2).done(), mat);
    leaf.castShadow = true;
    this.door.add(leaf); this.door.position.set(DOOR[0] + 0.06, 0, DOOR[2] - 0.75);
    this.outside = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.9), new THREE.MeshBasicMaterial({ color: "#fff3b8" }));
    this.outside.rotation.y = Math.PI / 2; this.outside.position.set(DOOR[0] + 0.01, 1.45, DOOR[2]);
    this.scene.add(this.door, this.outside);
    this.doorOpen = 0;
  }

  // Take a piece out of the building by squashing its triangles to nothing.
  remove(i) {
    if (this.gone.has(i)) return;
    this.gone.add(i);
    const p = this.flat.geometry.attributes.position;
    for (const [from, to] of this.spans[i]) p.array.fill(0, from * 3, to * 3);
    p.needsUpdate = true;
  }
  rebuild(gone = []) {
    if (this.gone.size) { const p = this.flat.geometry.attributes.position; p.array.set(this.whole); p.needsUpdate = true; this.gone.clear(); }
    for (const i of gone) this.remove(i);
  }
  crumble(i) {
    const [x, y, z, a, b, c, look] = STATIC[i], col = { wall: ["#2f9d97", "#257f7a", "#fff6e6", "#c9bfae"], inner: ["#f7c95c", "#d9ab42", "#fff6e6", "#c9bfae"], counter: ["#fff1d6", "#7a4a2b", "#ffe3b0"], tub: ["#fffdf8", "#7fd3ee"], toilet: ["#fffdf8", "#49a9d8"], carpet: ["#8b6fd1"] }[look] ?? ["#7a4a2b", "#6e3f22"];
    const n = Math.min(this.small ? 26 : 48, 8 + Math.round(a * b * c * 60 + Math.max(a, c) * b * 14));
    for (let j = 0; j < n; j++) this.shard([x + rand(-a, a), y + rand(-b, b), z + rand(-c, c)], [rand(-4, 4), rand(1, 7), rand(-4, 4)], col[j % col.length], b > 1 ? 0.3 : 0.16);
    for (let j = 0; j < 7; j++) this.puff([x + rand(-a, a), y + rand(-b, b), z + rand(-c, c)], [rand(-2, 2), rand(0.3, 2), rand(-2, 2)], "#f1e6d2", rand(0.4, 0.8), rand(0.5, 1));
  }

  // ---- things you can break ---------------------------------------------------

  pool(k) {
    let t = this.types.get(k);
    if (t) return t;
    const mesh = new THREE.InstancedMesh(propGeometry(k), mat, 40);
    mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
    this.types.set(k, t = { mesh, ids: [] });
    return t;
  }
  addProp({ id, k, p, q }) {
    const t = this.pool(k);
    if (t.ids.length >= 40) return;
    const o = { id, k, a: p, qa: q, b: p, qb: q, slot: t.ids.length, moving: true };
    t.ids.push(id); t.mesh.count = t.ids.length;
    this.props.set(id, o);
    if (k === "book") t.mesh.setColorAt(o.slot, C.set(["#ff8a7a", "#8fb8ff", "#ffe08a", "#9fe0a8", "#d9b0ff"][id % 5])), (t.mesh.instanceColor.needsUpdate = true);
    this.place(o, 1);
  }
  dropProp(id) {
    const o = this.props.get(id);
    if (!o) return null;
    const t = this.types.get(o.k), last = t.ids.pop();
    if (last !== id) { t.ids[o.slot] = last; const l = this.props.get(last); l.slot = o.slot; this.place(l, 1); }
    t.mesh.count = t.ids.length;
    this.props.delete(id);
    return o;
  }
  clearProps() { for (const t of this.types.values()) { t.ids.length = 0; t.mesh.count = 0; } this.props.clear(); }
  place(o, t) {
    P.set(mix(o.a[0], o.b[0], t), mix(o.a[1], o.b[1], t), mix(o.a[2], o.b[2], t));
    QU.fromArray(o.qa); if (o.qa !== o.qb) QU.slerp(Q2.fromArray(o.qb), t);
    const m = this.types.get(o.k).mesh;
    if (o.k === "hamster" && o.a !== o.b && t < 1) P.y += Math.abs(Math.sin(this.time * 24 + o.id)) * 0.07;      // boing
    m.setMatrixAt(o.slot, M.compose(P, QU, ONE)); m.instanceMatrix.needsUpdate = true;
  }

  // ---- shards, smoke, tracers ----------------------------------------------------

  effects() {
    const make = (g, n, m) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.setColorAt(0, C.set("#fff")); this.scene.add(o); return { o, list: [], max: n }; };
    this.bits = make(new THREE.BoxGeometry(1, 1, 1), this.small ? 260 : 700, new THREE.MeshLambertMaterial());
    this.bits.o.castShadow = true;
    this.puffs = make(new THREE.IcosahedronGeometry(1, 1), 160, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.85 }));
    this.lines = make(new THREE.BoxGeometry(0.03, 0.03, 1), 40, new THREE.MeshBasicMaterial());
  }
  shard(p, v, col, s) {
    if (this.bits.list.length >= this.bits.max) this.bits.list.splice(0, 20);
    this.bits.list.push({ p: [...p], v, c: col, s: [s * rand(0.5, 1.5), s * rand(0.15, 0.7), s * rand(0.4, 1.2)], r: new THREE.Quaternion().random(), w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), t: rand(9, 22), rest: false });
  }
  puff(p, v, col, s, life = 0.7) { if (this.puffs.list.length < this.puffs.max) this.puffs.list.push({ p: [...p], v, c: col, s, t: 0, life }); }
  smash(k, p, v) {
    const t = TYPES[k], size = Math.min(1, lowest(t) + 0.12), n = Math.min(34, 9 + Math.round(size * 26)), pal = BITS[k] ?? ["#fff"];
    const [w, d] = t.box ? [t.box[0], t.box[2]] : t.parts ? [0.7, 0.5] : [0.12, 0.12];
    for (let i = 0; i < n; i++) this.shard([p[0] + rand(-w, w), p[1] + rand(-0.5, 0.5) * size, p[2] + rand(-d, d)], [v[0] * 0.35 + rand(-3, 3), rand(1, 5.5), v[2] * 0.35 + rand(-3, 3)], pal[i % pal.length], 0.07 + size * 0.11);
    for (let i = 0; i < 4; i++) this.puff(p, [rand(-1, 1), rand(0.3, 1.2), rand(-1, 1)], "#fff6e6", 0.14 + size * 0.2, 0.5);
  }

  stepEffects(dt) {
    const B = this.bits, U = this.puffs, L = this.lines;
    let n = 0;
    B.list = B.list.filter(b => (b.t -= dt) > 0);
    for (const b of B.list) {
      if (!b.rest) {
        b.v[1] -= 18 * dt;
        for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
        b.p[0] = Math.max(-11.9, Math.min(11.9, b.p[0])); b.p[2] = Math.max(-7.9, Math.min(7.9, b.p[2]));
        const w = b.w; b.r.premultiply(Q2.set(w.x * dt / 2, w.y * dt / 2, w.z * dt / 2, 1).normalize());
        if (b.p[1] < 0.03) { b.p[1] = 0.03; if (b.v[1] < -2) { b.v[1] *= -0.32; b.v[0] *= 0.6; b.v[2] *= 0.6; w.multiplyScalar(0.5); } else b.rest = true; }
      }
      const s = Math.min(1, b.t);
      B.o.setMatrixAt(n, M.compose(P.fromArray(b.p), b.r, SC.set(b.s[0] * s, b.s[1] * s, b.s[2] * s))); B.o.setColorAt(n++, C.set(b.c));
    }
    B.o.count = n; B.o.instanceMatrix.needsUpdate = B.o.instanceColor.needsUpdate = true;
    n = 0; QU.identity();
    U.list = U.list.filter(b => (b.t += dt) < b.life);
    for (const b of U.list) {
      for (let i = 0; i < 3; i++) { b.p[i] += b.v[i] * dt; b.v[i] *= 1 - 2.5 * dt; }
      const f = b.t / b.life, s = b.s * Math.sin(Math.min(1, f * 1.4 + 0.15) * Math.PI * 0.72);
      U.o.setMatrixAt(n, M.compose(P.fromArray(b.p), QU, SC.setScalar(Math.max(0.001, s * (1 - f * 0.55))))); U.o.setColorAt(n++, C.set(b.c));
    }
    U.o.count = n; U.o.instanceMatrix.needsUpdate = U.o.instanceColor.needsUpdate = true;
    n = 0;
    L.list = L.list.filter(b => (b.t -= dt) > 0);
    for (const b of L.list) if (n < L.max) { L.o.setMatrixAt(n, b.m); L.o.setColorAt(n++, C.set(b.c ?? "#fff2a8")); }
    L.o.count = n; L.o.instanceMatrix.needsUpdate = L.o.instanceColor.needsUpdate = true;
    for (const [id, r] of this.rockets) {
      r.t += dt; r.g.position.addScaledVector(r.a, 21 * dt);
      this.puff(r.g.position.toArray(), [rand(-0.4, 0.4), rand(-0.2, 0.6), rand(-0.4, 0.4)], "#fff6e6", 0.13, 0.6);
      if (r.t > 3.2) { this.scene.remove(r.g); this.rockets.delete(id); }
    }
    this.junk = this.junk.filter(j => {
      j.v.y -= 18 * dt; j.g.position.addScaledVector(j.v, dt); j.g.rotation.x += 6 * dt; j.g.rotation.z += 4 * dt;
      if (j.g.position.y < 0.12) { j.g.position.y = 0.12; j.v.set(j.v.x * 0.5, Math.abs(j.v.y) * 0.3, j.v.z * 0.5); }
      if ((j.t -= dt) > 0) return true;
      this.scene.remove(j.g); j.g.geometry.dispose(); return false;
    });
  }

  // ---- what the server tells us -----------------------------------------------------

  setRoster(r) {
    this.roster = new Map(r.c.map(c => [c.id, c]));
    for (const [id, c] of this.cats) if (this.roster.get(id)?.coat !== c.m.coat) { this.scene.remove(c.m.g); this.cats.delete(id); }
    for (const c of r.c) if (!this.cats.has(c.id)) {
      const m = makeCat(c.coat);
      this.scene.add(m.g);
      this.cats.set(c.id, { m, walk: Math.random() * 9, sit: 0, ow: 0, meow: 0, swat: 0, kick: 0, lean: 0, y: 0, pos: new THREE.Vector3(0, -9, 0), blink: 2 });
    }
  }
  clock(n, now) {
    const at = n * TICK * 1000, off = at - now;
    // Follow the quickest deliveries; a late one barely moves the clock.
    if (this.est === null || Math.abs(off - this.est) > 500) { this.est = off; this.lag = 0; }
    else this.est += (off - this.est) * (off > this.est ? 0.25 : 0.02);
    // Stay one frame plus the worst recent lateness behind: about 45 ms on a good line, more on a bad one.
    this.late = Math.max(this.late * 0.985, Math.min(150, this.est - off));
    return at;
  }
  push(f, now = performance.now()) {
    f.at = this.clock(f.n, now);
    if (this.frames.length && f.at < this.frames.at(-1).at) { this.frames = []; this.cur = null; }
    this.frames.push(f);
    // Half a second behind means nobody has been watching: a hidden tab draws nothing but still gets every frame.
    // Catch up without the bangs, or they would all go off at once on return.
    if (this.frames.length > 15) { this.quiet = true; this.advance(Infinity); this.quiet = false; }
  }
  tell(n, list) { for (const e of list) this.events.push({ ...e, at: n * TICK * 1000 }); }
  reset() { this.frames = []; this.events = []; this.cur = this.next = null; this.est = null; this.clearProps(); this.me = null; this.now = null; }

  // Move to the newest frame we should already be showing.
  advance(rt) {
    if (!this.cur) { const f = this.frames.shift(); if (!f) return false; this.load(f); this.cur = this.next = f; }
    while (this.next.at <= rt && this.frames.length) {
      this.cur = this.next; this.next = this.frames.shift();
      for (const o of this.active ?? []) { o.a = o.b; o.qa = o.qb; this.place(o, 1); }
      this.fire(this.cur.at);
      this.load(this.next);
    }
    this.fire(Math.min(rt, this.next.at));
    return true;
  }
  load(f) {
    this.active = [];
    if (f.full) { this.rebuild(f.gone); this.clearProps(); for (const p of f.props) this.addProp(p); return; }
    for (const p of f.props) {
      const o = this.props.get(p.id);
      if (!o) { if (!this.gone?.has(p.id)) this.addProp(p); continue; }
      o.b = p.p; o.qb = p.q; this.active.push(o);
    }
  }
  fire(at) { while (this.events.length && this.events[0].at <= at + 1) this.happen(this.events.shift()); }

  happen(e) {
    if (e.e === "wall") { if (!this.quiet && !this.gone.has(e.i)) this.crumble(e.i); this.remove(e.i); }
    if (this.quiet) {
      if (e.e === "break" || e.e === "unbox") { const o = this.dropProp(e.id); this.active = this.active?.filter(x => x !== o); }
      const r = e.e === "boom" && this.rockets.get(e.id);
      if (r) { this.scene.remove(r.g); this.rockets.delete(e.id); }
      return this.onEvent?.(e, true);
    }
    const cat = this.cats.get(e.c), mine = e.c === this.me, near = p => { const m = this.cats.get(this.me)?.pos ?? this.camera.position; return Math.hypot(p[0] - m.x, p[1] - m.y, p[2] - m.z); };
    if (e.e === "break") {
      const o = this.dropProp(e.id);
      if (o) this.active = this.active?.filter(x => x !== o);
      this.smash(e.k, e.p, e.v);
      const big = Math.min(1, TYPES[e.k].cost / 900);
      this.shake = Math.max(this.shake, (0.05 + big * 0.22) * Math.max(0, 1 - near(e.p) / 10));
      if (mine) this.hold = Math.max(this.hold, 25 + 60 * big);
      if (e.k === "tank") for (let i = 0; i < 18; i++) this.shard(e.p, [rand(-4, 4), rand(2, 6), rand(-4, 4)], "#7fd3ee", 0.13);
    }
    if (e.e === "unbox") { const o = this.dropProp(e.id); if (o) { this.active = this.active?.filter(x => x !== o); this.smash("parcel", o.b, [0, 0, 0]); } }
    if (e.e === "ph" && e.ph === "intro") { this.bits.list = []; }
    if (e.e === "wall") this.shake = Math.max(this.shake, 0.4 * Math.max(0.2, 1 - near(STATIC[e.i].slice(0, 3)) / 12));
    if (e.e === "god" && cat) { this.shake = 0.6; this.hold = 120; for (let i = 0; i < 26; i++) { V.randomDirection(); this.puff(cat.pos.toArray(), [V.x * 9, Math.abs(V.y) * 8, V.z * 9], ["#ffe45c", "#ffffff", "#ffb52e"][i % 3], rand(0.3, 0.7), rand(0.5, 1.1)); } }
    if (e.e === "smite" && cat) {
      // Lasers, from the eyes, obviously.
      const to = new THREE.Vector3(...e.p);
      for (const s of [0, 1]) {
        const o = cat.m.eyes[s].pupil.getWorldPosition(new THREE.Vector3()), l = o.distanceTo(to), m = new THREE.Matrix4().lookAt(to, o, new THREE.Vector3(0, 1, 0.01));
        m.scale(SC.set(3.2, 3.2, Math.max(0.1, l))).setPosition(P.lerpVectors(o, to, 0.5));
        this.lines.list.push({ m, t: 0.14, c: "#ff3b2f" });
      }
      for (let i = 0; i < 10; i++) { V.randomDirection(); this.puff(e.p, [V.x * 6, Math.abs(V.y) * 6, V.z * 6], ["#ff5a3c", "#ffd23f", "#fff6e6"][i % 3], rand(0.35, 0.8), rand(0.3, 0.7)); }
      this.shake = Math.max(this.shake, 0.3 * Math.max(0.15, 1 - near(e.p) / 14));
    }
    if (e.e === "squeak") for (let i = 0; i < 4; i++) this.puff(e.p, [rand(-1.5, 1.5), rand(1, 2.5), rand(-1.5, 1.5)], "#fff1d8", 0.08, 0.4);
    if (e.e === "boom") {
      const r = this.rockets.get(e.id); if (r) { this.scene.remove(r.g); this.rockets.delete(e.id); }
      for (let i = 0; i < 16; i++) { V.randomDirection(); this.puff(e.p, [V.x * 7, Math.abs(V.y) * 6, V.z * 7], ["#ffd23f", "#ff7a1a", "#fff6e6", "#5a5060"][i % 4], rand(0.5, 1.05), rand(0.4, 0.9)); }
      this.shake = Math.max(this.shake, 0.55 * Math.max(0.15, 1 - near(e.p) / 14));
      this.hold = 50;
    }
    if (e.e === "rocket") { const g = new THREE.Mesh(new Kit().cyl(0.09, 0.09, 0.4, "#5d7a3a", 0, 0, 0, Math.PI / 2).cone(0.1, 0.2, "#e4002b", 0, 0, 0.28, Math.PI / 2).done(), mat); g.position.fromArray(e.p); g.rotation.set(0, 0, 0); const a = new THREE.Vector3().fromArray(e.a); g.quaternion.setFromUnitVectors(V.set(0, 0, 1), a); this.scene.add(g); this.rockets.set(e.id, { g, a, t: 0 }); if (cat) cat.kick = 1; }
    if (e.e === "shot" && cat) {
      cat.kick = 1;
      if (mine) this.shake = Math.max(this.shake, 0.25);
      const o = cat.m.mount.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < e.to.length; i += 3) {
        const to = V.set(e.to[i], e.to[i + 1], e.to[i + 2]), l = o.distanceTo(to), m = new THREE.Matrix4().lookAt(to, o, new THREE.Vector3(0, 1, 0.01));
        m.scale(SC.set(1, 1, Math.max(0.1, l - 0.6))).setPosition(P.lerpVectors(o, to, 0.55));
        this.lines.list.push({ m, t: 0.07 });
        this.puff(to.toArray(), [0, 0.5, 0], "#fff6e6", 0.09, 0.3);
      }
      const a = this.gaze(e.c); this.puff([o.x + a.x * 0.9, o.y + a.y * 0.9, o.z + a.z * 0.9], [a.x, a.y, a.z], "#ffd23f", 0.4, 0.22);
    }
    if ((e.e === "drop" || e.e === "empty") && cat) { const g = gunMesh(e.g); g.position.copy(cat.pos).y += 0.6; this.scene.add(g); this.junk.push({ g, v: new THREE.Vector3(rand(-2, 2), 4, rand(-2, 2)), t: 5 }); }
    if (cat) {
      if (e.e === "ow") cat.ow = 0.9;
      if (e.e === "meow" || e.e === "cuke") cat.meow = e.e === "cuke" ? 1.4 : 0.55;
      if (e.e === "swat" || e.e === "toss") { cat.swat = 1; cat.side = !cat.side; }
      if (e.e === "stab") for (let i = 0; i < 8; i++) this.puff(cat.pos.toArray(), [rand(-3, 3), rand(1, 4), rand(-3, 3)], "#fff6e6", 0.16, 0.5);
    }
    this.onEvent?.(e, false);
  }

  // ---- one picture ------------------------------------------------------------------

  gaze(id) { const c = this.now?.cats.find(c => c.id === id); return aim(c?.yaw ?? 0, c?.pitch ?? 0); }

  frame(now, dt) {
    if (!this.w) return;
    this.time += dt;
    if (this.demo) { this.showcase(dt); this.stepEffects(dt); this.r.render(this.scene, this.camera); return; }
    if (this.hold > 0) { this.hold -= dt * 1000; this.lag = Math.min(160, this.lag + dt * 1000); } else this.lag = Math.max(0, this.lag - dt * 500);
    if (this.est === null) { this.r.render(this.scene, this.camera); return; }
    this.wait += (38 + this.late - this.wait) * Math.min(1, dt * 3);
    const rt = now + this.est - this.wait - this.lag;
    if (!this.advance(rt)) return;
    const a = this.cur, b = this.next, t = b === a ? 1 : Math.min(1, Math.max(0, (rt - a.at) / (b.at - a.at)));
    for (const o of this.active ?? []) if (this.props.has(o.id)) this.place(o, t);
    this.now = { ...b, cats: b.cats.map(c => { const p = a.cats.find(x => x.id === c.id) ?? c; return { ...c, p: c.p.map((v, i) => mix(p.p[i], v, t)), yaw: angle(p.yaw, c.yaw, t), pitch: mix(p.pitch, c.pitch, t), qa: p.q, v: c.p.map((v, i) => (v - p.p[i]) / TICK) }; }) };
    for (const c of this.now.cats) this.poseCat(c, t, dt);
    const r = this.robot;
    r.position.fromArray(a.robot.p).lerp(P.fromArray(b.robot.p), t);
    r.quaternion.fromArray(a.robot.q).slerp(Q2.fromArray(b.robot.q), t).multiply(Q2.setFromAxisAngle(V.set(0, 1, 0), angle(a.robot.yaw, b.robot.yaw, t)));
    r.position.y -= 0.02;
    this.callOwner(b.ph, b.left, dt);
    this.stepEffects(dt);
    this.film(dt);
    this.r.render(this.scene, this.camera);
  }

  callOwner(ph, left, dt) {
    const here = ph === "watch" || ph === "verdict", o = this.owner;
    this.doorOpen = mix(this.doorOpen, here ? 1 : 0, 1 - Math.exp(-dt * 7));
    this.door.rotation.y = this.doorOpen * 1.9 + (ph === "keys" ? Math.sin(this.time * 45) * 0.012 : 0);
    this.outside.visible = this.doorOpen > 0.02;
    o.visible = here;
    if (!here) { this.arrive = 0; return; }
    this.arrive = Math.min(1, (this.arrive ?? 0) + dt * 1.3);
    o.position.set(DOOR[0] + 0.3 + this.arrive * 1.5, Math.abs(Math.sin(this.arrive * 9)) * 0.08 * (1 - this.arrive), DOOR[2]);
    o.rotation.y = Math.PI / 2 + Math.sin(this.time * 1.1) * 0.75 * this.arrive;
  }

  poseCat(c, t, dt) {
    const s = this.cats.get(c.id);
    if (!s) return;
    const { m } = s, flop = c.fl & FLAG.flop, sp = Math.hypot(c.v[0], c.v[2]), ground = c.fl & FLAG.ground, mine = c.id === this.me;
    s.pos.fromArray(c.p); s.v = c.v; s.data = c;
    // Gods are bigger, and glow. Feet stay on the floor.
    const god = (c.fl & FLAG.god) > 0;
    s.big = mix(s.big ?? 1, god ? 2.2 + Math.sin(this.time * 9) * 0.05 : 1, 1 - Math.exp(-dt * 7));
    if (god !== !!s.god) { s.god = god; m.g.traverse(o => { if (o.isMesh) { o.userData.mat ??= o.material; o.material = god ? HOLY : o.userData.mat; } }); }
    m.g.scale.setScalar(1.08 * s.big);
    m.g.position.copy(s.pos).y += 0.3 * (s.big - 1);
    if (god && Math.random() < dt * 30) this.puff([s.pos.x + rand(-0.7, 0.7), s.pos.y + rand(0, 1.6), s.pos.z + rand(-0.7, 0.7)], [0, rand(1, 3), 0], ["#ffe45c", "#ffffff"][Math.random() * 2 | 0], 0.1, 0.6);
    // Is there a hamster? The eyes know before you do.
    s.lust = mix(s.lust ?? 0, this.now.ph === "play" && this.hamsterNear(s.pos) ? 1 : 0, 1 - Math.exp(-dt * 9));
    for (const k of ["ow", "meow"]) s[k] = Math.max(0, s[k] - dt);
    s.swat = Math.max(0, s.swat - dt * 5); s.kick = Math.max(0, s.kick - dt * 5);
    const yaw = mine && !flop ? this.look.yaw : c.yaw, turn = angle(s.y, yaw, 1) - s.y;
    s.y = angle(s.y, yaw, 1 - Math.exp(-dt * 18));
    QU.fromArray(c.qa).slerp(Q2.fromArray(c.q), t);
    m.g.quaternion.copy(QU).multiply(Q2.setFromAxisAngle(V.set(0, 1, 0), s.y));

    const still = !flop && ground && sp < 0.3;
    s.sit = mix(s.sit, still && (this.now.ph === "watch" || this.now.ph === "keys" || (s.idle = (s.idle ?? 0) + dt) > 2.5) ? 1 : 0, 1 - Math.exp(-dt * 8));
    if (!still) s.idle = 0;
    s.walk += dt * (flop ? 22 : sp * 3.3);
    const T = this.time, w = Math.min(1, sp / 3), air = !ground && !flop;
    m.legs.forEach((l, i) => {
      const front = i < 2, ph = s.walk + (i === 0 || i === 3 ? 0 : Math.PI);
      l.rotation.x = flop ? Math.sin(s.walk + i * 1.9) * 1.4 : air ? (front ? -1.1 : 1.1) : Math.sin(ph) * 0.95 * w + (front ? 0 : -1.25 * s.sit);
      l.rotation.z = flop ? Math.cos(s.walk * 0.8 + i) * 0.8 : 0;
    });
    if (s.swat > 0) m.legs[s.side ? 0 : 1].rotation.x = -2.1 + (1 - s.swat) * 1.4;
    m.inner.position.y = still ? 0 : Math.abs(Math.sin(s.walk)) * 0.05 * w;
    m.inner.rotation.set(air ? -c.v[1] * 0.045 : 0, 0, -turn * 1.6 + Math.sin(s.walk) * 0.05 * w);
    m.torso.rotation.x = -0.62 * s.sit; m.torso.position.y = 0.04 - 0.04 * s.sit;
    m.face.position.set(0, 0.25 + 0.1 * s.sit, 0.33 - 0.12 * s.sit);
    m.face.rotation.set(flop ? Math.sin(s.walk) * 0.5 : -c.pitch * 0.55, Math.sin(T * 0.7 + c.id) * 0.12, s.meow ? Math.sin(T * 40) * 0.05 : 0);
    m.mouth.visible = s.meow > 0 || s.ow > 0 || (c.fl & FLAG.held) > 0;
    m.mouth.scale.setScalar(s.ow || s.meow > 0.6 ? 1.6 : 1);
    m.tail.forEach((k, i) => { k.rotation.x = i ? 0.16 + Math.sin(T * 2.4 + c.id - i * 0.6) * 0.1 - (s.ow || s.meow > 0.6 ? 0.22 : 0) : -0.75 - 0.3 * s.sit; k.rotation.z = Math.sin(T * (still ? 1.7 : 5) + c.id - i * 0.55) * (0.1 + i * 0.035); });
    // The pupils are loose. They lag behind the head and wobble.
    m.eyes.forEach((e, i) => {
      const k = 130 + i * 45;
      e.vx += (-turn * 2.2 - e.x) * k * dt + rand(-1, 1) * (flop ? 6 : 0) * dt * 30; e.vy += (-c.v[1] * 0.006 - e.y) * k * dt;
      e.vx *= Math.exp(-6 * dt); e.vy *= Math.exp(-6 * dt);
      e.x = Math.max(-0.035, Math.min(0.035, e.x + e.vx * dt)); e.y = Math.max(-0.035, Math.min(0.035, e.y + e.vy * dt));
      e.pupil.position.set(e.x, e.y, 0.058);
      e.pupil.scale.setScalar(s.ow || s.meow > 0.6 ? 0.55 : this.now.ph === "watch" ? 1.35 : 1 + s.lust * 0.75);
    });
    m.mount.rotation.x = -c.pitch; m.mount.position.z = -0.02 - s.kick * 0.22;
    m.guns.forEach((g, i) => (g.visible = c.gun === i + 1));
    m.halo.visible = god || (this.now.ph === "watch" && !(c.fl & FLAG.caught)); m.horns.visible = (c.fl & FLAG.caught) > 0;
    m.halo.position.y = 0.42 + Math.sin(T * 3) * 0.02;
    if (c.fl & FLAG.firing) { const a = aim(mine ? this.look.yaw : c.yaw, c.pitch); if (Math.random() < dt * 45) this.puff([s.pos.x + a.x * 1.1, s.pos.y + 0.45 + a.y * 1.1, s.pos.z + a.z * 1.1], [a.x * 13 + rand(-1, 1), a.y * 13 + rand(-1, 1), a.z * 13 + rand(-1, 1)], "#ffffff", 0.12, 0.35); }
    if (c.fl & FLAG.run && ground && Math.random() < dt * 14) this.puff([s.pos.x, 0.08, s.pos.z], [rand(-0.5, 0.5), 0.5, rand(-0.5, 0.5)], "#fff6e6", 0.11, 0.4);
  }

  hamsterNear(p) {
    for (const id of this.types.get("hamster")?.ids ?? []) { const q = this.props.get(id).b; if (Math.hypot(q[0] - p.x, q[2] - p.z) < 3.5 && Math.abs(q[1] - p.y) < 1.2) return true; }
    return false;
  }

  film(dt) {
    const me = this.cats.get(this.me), cam = this.camera;
    if (!me || !me.data) return;
    const eye = this.eye ??= me.pos.clone();
    if (eye.distanceTo(me.pos) > 4) eye.copy(me.pos);
    eye.lerp(me.pos, 1 - Math.exp(-dt * 22));
    const god = me.data.fl & FLAG.god;
    this.tall = mix(this.tall ?? PIVOT, god ? GOD_PIVOT : PIVOT, 1 - Math.exp(-dt * 7));
    const a = aim(this.look.yaw, this.look.pitch), o = [eye.x, eye.y + this.tall, eye.z], back = [-a.x, -a.y, -a.z];
    const want = Math.max(0.5, this.clear(o, back, god ? 6 : 3.5) - 0.25);
    this.dist = want < this.dist ? want : mix(this.dist, want, 1 - Math.exp(-dt * 6));
    this.shake = Math.max(0, this.shake - dt * 1.1);
    const k = calm.matches ? 0 : this.shake;
    cam.position.set(o[0] + back[0] * this.dist + rand(-k, k) * 0.35, Math.max(0.15, o[1] + back[1] * this.dist + rand(-k, k) * 0.35), o[2] + back[2] * this.dist + rand(-k, k) * 0.35);
    cam.lookAt(o[0] + a.x * 12, o[1] + a.y * 12, o[2] + a.z * 12);
    me.m.g.visible = this.dist > 0.95;
  }
  // How far a ray gets before it meets a wall or a counter.
  clear(o, d, max) {
    let best = max;
    for (let i = 0; i < STATIC.length; i++) {
      if (this.gone.has(i)) continue;
      const [x, y, z, a, b, c, look] = STATIC[i];
      if (look === "post" || look === "carpet" || look === "board") continue;
      let lo = 0, hi = best;
      const top = look === "wall" || look === "inner" ? 20 : b;       // never film from outside, looking over a wall
      for (const [p, v, m, h] of [[o[0], d[0], x, a], [o[1], d[1], y, top], [o[2], d[2], z, c]]) {
        if (Math.abs(v) < 1e-6) { if (Math.abs(p - m) > h) { hi = -1; break; } continue; }
        const t1 = (m - h - p) / v, t2 = (m + h - p) / v;
        lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      }
      if (lo <= hi && lo < best) best = lo;
    }
    return best;
  }
  screen(x, y, z) { V.set(x, y, z).project(this.camera); return V.z > 1 ? null : [(V.x + 1) / 2 * this.w, (1 - V.y) / 2 * this.h]; }

  // ---- title screen: the flat, before you get to it ----------------------------------------

  startShow() {
    this.reset();
    this.demo = true;
    this.setRoster({ c: [0, 9, 5, 8].map((coat, i) => ({ id: 9000 + i, name: "", coat })) });
    PROPS.forEach(([k, x, y, z, yaw], i) => this.addProp({ id: i + 1, k, p: [x, y + lowest(TYPES[k]), z], q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] }));
    this.rebuild();
    this.owner.visible = false;
    this.now = { ph: "play" };
    [[-3.1, 1.6, 2.6], [-2.2, 0.2, 1.2]].forEach(([x, z, yaw], i) => this.addProp({ id: 900 + i, k: "hamster", p: [x, 0.15, z], q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] }));
  }
  stopShow() { this.demo = false; this.reset(); this.eye = null; this.setRoster({ c: [] }); }
  showcase(dt) {
    const T = this.time, spots = [[-4.4, 1.2, 3.75, 2.9, 2], [-6.1, 1.06, -7.35, 0.1, 0], [-7.1, 0.86, -1.85, 2.7, 0], [-4.3, 0.32, -0.6, 0.35, 3]];
    [...this.cats.values()].forEach((s, i) => {
      const [x, y, z, yaw, gun] = spots[i];
      if (i === 0 && Math.floor(T / 2.2) !== s.beat) { s.beat = Math.floor(T / 2.2); s.swat = 1; }
      if (i === 3 && Math.floor(T / 5) !== s.beat) { s.beat = Math.floor(T / 5); s.meow = 0.8; }
      this.poseCat({ id: 9000 + i, p: [x, y, z], v: [0, 0, 0], yaw: yaw + Math.sin(T * 0.8 + i) * 0.25, pitch: 0.1, q: [0, 0, 0, 1], qa: [0, 0, 0, 1], fl: FLAG.ground, gun }, 1, dt);
    });
    this.robot.position.set(-1.2 + Math.cos(T * 0.7) * 1.4, 0.13, 3.4 + Math.sin(T * 0.7) * 1.4); this.robot.rotation.set(0, -T * 0.7, 0);
    const wide = this.w > this.h, a = 0.62 + Math.sin(T * 0.13) * 0.16;
    const cx = wide ? -4.6 : -3.2, r = wide ? 7.6 : 9.5;
    this.camera.position.set(cx + Math.sin(a) * r, wide ? 3.7 : 5, 0.8 + Math.cos(a) * r);
    this.camera.lookAt(wide ? -7.5 : -3.4, wide ? 0.7 : -1.6, 0.8);
  }
}
