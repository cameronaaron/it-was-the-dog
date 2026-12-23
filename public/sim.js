// The rules. Runs on the server (and in tests), never in the browser.
// The physics engine is passed in, so this file has no idea where it is running.
import { TYPES, STATIC, BOUNDS, PROPS, SPAWNS, PARCELS, TOILET, HIDES, BURROWS, roomOf, lowest } from "./level.js";

export const TICK = 1 / 30;
export const MAX_PLAYERS = 8;
export const PHASES = ["intro", "play", "keys", "watch", "verdict"];
export const LEN = { intro: 4, play: 120, keys: 6, watch: 7, verdict: 15 };
export const COATS = 10;
export const PETS = [{ pet: "mushu", name: "Mushu", coat: 8 }, { pet: "bean", name: "Bean", coat: 9 }];   // they live here
export const GOD = 15;              // seconds
export const GUNS = ["paw", "blower", "shotgun", "bazooka"];
export const BTN = { jump: 1, fire: 2, grab: 4, drop: 8, meow: 16, run: 32 };
export const FLAG = { flop: 1, ground: 2, held: 4, caught: 8, firing: 16, away: 32, run: 64, god: 128 };
export const PIVOT = 0.75;          // eye line above the cat; the camera and every shot share it
export const GOD_PIVOT = 1.6;       // gods are taller
export const CAT_R = 0.3;

const G = 20, AMMO = { paw: 0, blower: 100, shotgun: 6, bazooka: 3 };
const GROUP = { fixed: 1, prop: 2, cat: 4, robot: 8, held: 16 };
const groups = (is, hits) => (is << 16) | hits;
const G_PROP = groups(2, 1 | 2 | 4 | 8 | 16), G_CAT = groups(4, 1 | 2 | 4 | 8), G_HELD = groups(16, 1 | 2 | 8), G_BOT = groups(8, 0xffff);
const MERCY = 2.5, HEADSTART = 10;   // seconds: after a knockdown, and before the robot and the bots get going
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = v => (Number.isFinite(v) ? v : 0);
const len = v => Math.hypot(v.x, v.y, v.z);
const BOT_NAMES = ["Mr Business", "Tax Fraud", "Kevin", "Meowth Guard", "Beans", "Large Marge", "Subpoena", "Crouton", "Toe Beans", "Sir Hiss", "Loaf", "Garbage"];
export function cleanName(raw) {
  const s = String(raw ?? "").normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, 14).join("").trim() || "Cat";
}
export const aim = (yaw, pitch) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });

export class Flat {
  constructor(R, { rng = Math.random, fill = 4 } = {}) {
    this.R = R;
    this.rng = rng;
    this.fill = fill;
    this.cats = new Map();
    this.nextCat = 1;
    this.ticks = 0;
    this.round = 0;
    this.out = [];
    this.dirty = true;
    this.build();
  }

  free() { this.world?.free(); this.queue?.free(); this.world = this.queue = null; }

  // ---- building the flat ----------------------------------------------

  build() {
    this.free();
    const { R } = this;
    this.world = new R.World({ x: 0, y: -G, z: 0 });
    this.world.timestep = TICK;
    this.queue = new R.EventQueue(true);
    this.props = new Map();
    this.owner = new Map();              // collider handle -> { prop } | { cat } | { robot }
    this.rockets = [];
    this.gone = new Set();              // pieces of the building that no longer exist
    this.nextProp = 1;
    this.total = 0;
    this.round++;
    this.phase = "intro";
    this.left = LEN.intro;
    this.parcelIn = 9;
    this.deposit = false;
    this.statics = [...STATIC, ...BOUNDS].map(([x, y, z, a, b, c]) =>
      this.world.createCollider(R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z).setFriction(0.8).setCollisionGroups(groups(1, 0xffff))));
    for (const [k, x, y, z, yaw] of PROPS) this.addProp(k, x, y + lowest(TYPES[k]) + 0.005, z, yaw);
    this.addRobot();
    let i = Math.floor(this.rng() * SPAWNS.length);
    for (const c of this.cats.values()) this.putCat(c, SPAWNS[i++ % SPAWNS.length]);
    for (let n = 0, at = Math.floor(this.rng() * 6); n < 4; n++) this.addHamster(BURROWS[(at + n) % BURROWS.length]);
    // Something stupid within reach from the first second.
    this.dropParcel(1, 0.4); this.dropParcel(2, 0.4); this.dropParcel(1, 0.4);
    // Let the furniture settle so nothing breaks by itself.
    for (let n = 0; n < 45; n++) this.world.step(this.queue);
    this.queue.clear();
    for (const p of this.props.values()) if (!p.t.hung) p.body.sleep();
    this.full = true;
    this.dirty = true;
  }

  addProp(k, x, y, z, yaw = 0, more = {}) {
    const { R } = this, t = TYPES[k];
    const desc = (t.hung ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setLinearDamping(0.12).setAngularDamping(0.5);
    const body = this.world.createRigidBody(desc);
    const shapes = t.parts ? t.parts.map(([a, b, c, px, py, pz]) => R.ColliderDesc.cuboid(a, b, c).setTranslation(px, py, pz))
      : [t.box ? R.ColliderDesc.cuboid(...t.box) : t.cyl ? R.ColliderDesc.cylinder(t.cyl[1], t.cyl[0]) : R.ColliderDesc.ball(t.ball)];
    const p = { id: this.nextProp++, k, t, body, cols: [], v: { x: 0, y: 0, z: 0 }, wear: 0, by: null, byT: 0, holder: null, ...more };
    for (const s of shapes) {
      const c = this.world.createCollider(s.setMass(t.m / shapes.length).setFriction(t.ball ? 0.5 : 0.7).setRestitution(k === "duck" ? 0.7 : 0.08)
        .setCollisionGroups(G_PROP).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
      p.cols.push(c);
      this.owner.set(c.handle, { prop: p });
    }
    this.props.set(p.id, p);
    return p;
  }

  removeProp(p) {
    if (p.holder) p.holder.held = null;
    for (const c of p.cols) this.owner.delete(c.handle);
    this.world.removeRigidBody(p.body);
    this.props.delete(p.id);
  }

  addRobot() {
    const { R } = this;
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(9.5, 0.2, -1.6).lockRotations());
    const col = this.world.createCollider(R.ColliderDesc.cylinder(0.13, 0.42).setMass(9).setFriction(0.1).setCollisionGroups(G_BOT), body);
    this.robot = { body, yaw: 0, flip: 0, cd: 2, detour: 0, slow: 0, target: 0 };
    this.owner.set(col.handle, { robot: this.robot });
  }

  // ---- hamsters ---------------------------------------------------------

  addHamster([x, z]) {
    const p = this.addProp("hamster", x, 0.16, z, 0, { yaw: this.rng() * 6, think: 0, fear: null, puff: 0, sp: 0, caughtT: 0 });
    p.body.lockRotations(true, true);
    return p;
  }

  // Potter about; when a cat comes near, leave. Fast at first, then out of breath.
  scurry(p) {
    if (p.holder) {
      if ((p.caughtT += TICK) > 1.5) { const q = p.body.translation(); this.letGo(p.holder); p.think = 0; this.emit({ e: "squeak", c: 0, p: [q.x, q.y, q.z].map(n => +n.toFixed(1)) }); }
      return;
    }
    p.caughtT = 0;
    const q = p.body.translation(), v = p.body.linvel();
    if (this.phase !== "play") { if (p.sp) { p.sp = 0; p.body.setLinvel({ x: 0, y: v.y, z: 0 }, true); } p.fear = null; return; }
    let cat = null, bd = 4;
    for (const c of this.cats.values()) { const o = c.body.translation(), d = Math.hypot(o.x - q.x, o.z - q.z); if (d < bd && Math.abs(o.y - q.y) < 2) { bd = d; cat = c; } }
    p.fear = cat;
    p.puff = cat ? Math.min(4, p.puff + TICK) : Math.max(0, p.puff - TICK * 2);
    if ((p.think -= TICK) <= 0 || (cat && !p.sp)) {
      p.think = cat ? 0.2 : 0.8 + this.rng() * 1.8;
      if (!cat && this.rng() < 0.55) p.sp = 0;
      else {
        const o = cat?.body.translation(), away = o ? Math.atan2(q.x - o.x, q.z - o.z) : p.yaw + (this.rng() - 0.5) * 3;
        let best = -9;
        for (let i = -4; i < 5; i++) {
          const a = away + i * 0.7, h = this.ray(q, { x: Math.sin(a), y: 0, z: Math.cos(a) }, 2.2, p.body);
          const s = (h ? h.t / 2.2 : 1) * 1.6 + Math.cos(i * 0.7) + this.rng() * 0.3;
          if (s > best) { best = s; p.yaw = a; }
        }
        p.sp = cat ? (p.puff < 2.2 ? 5.4 : 3.5) : 1.3;
      }
    }
    if (p.sp && q.y < 0.6) {
      p.body.setLinvel({ x: Math.sin(p.yaw) * p.sp, y: v.y, z: Math.cos(p.yaw) * p.sp }, true);
      p.body.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    }
  }

  // Cats and hamsters: the paw has its own opinions, and chasing goes to your head.
  temptation(c) {
    c.itch = Math.max(0, c.itch - TICK);
    c.lure = null;
    if (this.phase !== "play" || c.god || c.flop) return;
    const o = c.body.translation(), v = c.body.linvel();
    let near = null, bd = 4;
    for (const p of this.props.values()) if (p.k === "hamster" && !p.holder) {
      const q = p.body.translation(), d = Math.hypot(q.x - o.x, q.z - o.z);
      if (d < bd && Math.abs(q.y - o.y) < 1.2) { bd = d; near = { p, q, d }; }
    }
    c.lure = near;
    if (near && near.p.fear && Math.hypot(v.x, v.z) > 2) this.zoom(c, TICK / 10); else c.zoom = Math.max(0, c.zoom - TICK / 25);
    if (near && near.d < 1.45 && !c.itch && !c.held && !(c.b & BTN.fire)) { c.itch = 0.9 + this.rng() * 0.5; this.swat(c, Math.atan2(near.q.x - o.x, near.q.z - o.z)); }
  }
  zoom(c, n) {
    if (c.god || c.spent || this.phase !== "play") return;
    if ((c.zoom += n * (c.bot ? 0.25 : 1)) < 1) return;
    c.zoom = 0;
    c.god = GOD;
    this.letGo(c);
    c.gun = c.ammo = 0;
    this.emit({ e: "god", c: c.id });
  }
  bonk(p, by) {
    const c = this.cats.get(by), q = p.body.translation();
    if (this.ticks < (p.sore ?? 0)) return;
    p.sore = this.ticks + 15;
    p.think = 0.5; p.sp = 0;
    this.emit({ e: "squeak", c: by ?? 0, p: [q.x, q.y, q.z].map(n => +n.toFixed(1)) });
    if (c) this.zoom(c, 0.1);
  }

  // ---- god ---------------------------------------------------------------

  // Everything within reach of a god stops existing.
  divine(c, press) {
    c.god -= TICK;
    if (c.god <= 0 || this.phase !== "play") { c.god = 0; c.safe = MERCY; c.spent = 15; this.emit({ e: "ungod", c: c.id }); return; }
    const o = c.body.translation();
    this.ruin({ x: o.x, y: o.y + 0.5, z: o.z }, 1.5, 0.75, c.id);
    for (const n of this.bodiesNear(o, 1.7, c)) {
      const v = { x: n.x / (n.d || 1) * 9, y: 7, z: n.z / (n.d || 1) * 9 };
      if (n.robot) this.bump(n.robot, v, true); else if (!n.c.flop) this.fling(n.c, v, 1.2, c.id);
    }
    if (!(press & BTN.fire) && !(c.b & BTN.fire && !c.cd) || c.cd) return;
    c.cd = 0.35;
    const e = this.eye(c), a = aim(c.yaw, c.pitch), h = this.ray(e, a, 24, c.body), p = h?.p ?? { x: e.x + a.x * 24, y: e.y + a.y * 24, z: e.z + a.z * 24 };
    this.emit({ e: "smite", c: c.id, p: [p.x, p.y, p.z].map(n => +n.toFixed(2)) });
    this.ruin(p, 2.6, 1.3, c.id);
    for (const n of this.bodiesNear(p, 2.2, c)) {
      const v = { x: n.x / (n.d || 1) * 8, y: 8, z: n.z / (n.d || 1) * 8 };
      if (n.robot) this.bump(n.robot, v, true); else this.fling(n.c, v, 1.2, c.id);
    }
  }
  ruin(p, r, wallReach, by) {
    for (const o of this.near(p, r)) {
      if (o.p.k === "dog" || o.p.k === "parcel" || o.p.holder) continue;
      if (o.p.t.tough < 99) this.strike(o.p, 99, by);
      else this.kick(o.p, { x: o.x * 3, y: 4, z: o.z * 3 }, by);
    }
    STATIC.forEach(([x, y, z, a, b, c, look], i) => {
      if (look === "floor" || this.gone.has(i)) return;
      if (Math.hypot(Math.max(0, Math.abs(p.x - x) - a), Math.max(0, Math.abs(p.y - y) - b), Math.max(0, Math.abs(p.z - z) - c)) < wallReach) this.demolish(i, by);
    });
  }
  demolish(i, by) {
    const [x, y, z, a, b, d, k] = STATIC[i], c = this.cats.get(by), cost = TYPES[k].cost;
    this.gone.add(i);
    this.world.removeCollider(this.statics[i], true);
    this.total += cost;
    if (c) { c.cash += cost; c.broke++; c.bill[k] = (c.bill[k] ?? 0) + 1; }
    this.emit({ e: "wall", i, k, c: by ?? 0 });
    // Pictures need something to hang on.
    for (const p of this.props.values()) if (p.t.hung) {
      const q = p.body.translation();
      if (Math.abs(q.x - x) < a + 0.4 && Math.abs(q.y - y) < b + 0.4 && Math.abs(q.z - z) < d + 0.4) this.wake(p);
    }
  }

  // ---- cats -------------------------------------------------------------

  addCat({ id, name, coat, bot = false, pet = null }) {
    id ??= this.nextCat;
    this.nextCat = Math.max(this.nextCat, id + 1);
    // Anyone can be Mushu or Bean. Then the one who lives here takes the round off.
    if (!bot) for (const c of [...this.cats.values()]) if (c.pet && c.coat === coat) this.removeCat(c.id);
    const used = new Set([...this.cats.values()].map(c => c.coat)), plain = COATS - PETS.length;
    coat = Number.isInteger(coat) && coat >= 0 && coat < COATS ? coat : Math.floor(this.rng() * plain);
    for (let n = 0; used.has(coat) && n < COATS; n++) coat = (coat + 1) % plain;   // no twins
    const c = { id, name: cleanName(name), coat, bot, pet, away: false, mx: 0, my: 0, yaw: 0, pitch: 0, b: 0, hit: 0, ai: { t: 0 } };
    this.cats.set(id, c);
    this.putCat(c, SPAWNS[Math.floor(this.rng() * SPAWNS.length)]);
    this.dirty = true;
    return c;
  }

  putCat(c, [x, z]) {
    const { R } = this;
    if (c.body && this.owner.get(c.col?.handle)?.cat === c) this.world.removeRigidBody(c.body);
    c.body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, 0.5, z).lockRotations().setCanSleep(false).setCcdEnabled(true));
    c.col = this.world.createCollider(R.ColliderDesc.ball(CAT_R).setMass(4).setFriction(0).setRestitution(0.1).setCollisionGroups(G_CAT)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), c.body);
    this.owner.set(c.col.handle, { cat: c });
    Object.assign(c, { cash: 0, broke: 0, bill: {}, gun: 0, ammo: 0, cd: 0, flop: 0, cuke: 0, safe: 0, zoom: 0, god: 0, spent: 0, itch: 0, lure: null, boss: 0, flush: 0, held: null, stuckHold: 0, ground: false, coyote: 0, caught: false, last: 0 });
    c.yaw = Math.atan2(-x, -z);
  }

  removeCat(id) {
    const c = this.cats.get(id);
    if (!c) return;
    this.letGo(c);
    this.owner.delete(c.col.handle);
    this.world.removeRigidBody(c.body);
    this.cats.delete(id);
    this.dirty = true;
  }

  humans() { return [...this.cats.values()].filter(c => !c.bot); }
  setFill(n) { n = clamp(Math.round(num(n)), 1, MAX_PLAYERS); if (n !== this.fill) { this.fill = n; this.dirty = true; this.syncBots(); } }
  syncBots() {
    const bots = [...this.cats.values()].filter(c => c.bot), want = clamp(this.fill - (this.cats.size - bots.length), 0, MAX_PLAYERS);
    bots.sort((a, b) => !!b.pet - !!a.pet);                    // visitors leave before residents
    while (bots.length > want) this.removeCat(bots.pop().id);
    for (const p of PETS) {
      if ([...this.cats.values()].some(c => c.coat === p.coat) || !want) continue;
      if (bots.length >= want) { const i = bots.findIndex(b => !b.pet); if (i < 0) continue; this.removeCat(bots.splice(i, 1)[0].id); }
      bots.push(this.addCat({ bot: true, ...p }));
    }
    for (let n = bots.length; n < want; n++) {
      const free = BOT_NAMES.filter(x => ![...this.cats.values()].some(c => c.name === x));
      this.addCat({ bot: true, name: this.pick(free) });
    }
  }
  setAway(id, away) {
    const c = this.cats.get(id);
    if (!c || c.away === away) return;
    c.away = away; c.mx = c.my = c.b = 0;
    this.dirty = true;
  }

  // Presses are latched, so a tap shorter than one tick still counts.
  setInput(id, m) {
    const c = this.cats.get(id);
    if (!c) return;
    let x = clamp(num(m.x), -1, 1), y = clamp(num(m.y), -1, 1);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    c.mx = x; c.my = y;
    c.yaw = num(m.a) % (Math.PI * 2);
    c.pitch = clamp(num(m.p), -1.5, 1.5);
    const b = Number.isInteger(m.b) ? m.b & 63 : 0;
    c.hit |= b & ~c.b;
    c.b = b;
  }

  pick(list) { return list[Math.floor(this.rng() * list.length)]; }
  emit(e) { this.out.push(e); }
  drain() { const o = this.out; this.out = []; return o; }

  // ---- one tick -----------------------------------------------------------

  step() {
    this.ticks++;
    this.left -= TICK;
    if (this.left <= 0) this.nextPhase();
    if (this.phase === "play") this.director();
    for (const c of this.cats.values()) {
      if (c.bot || c.away) this.think(c);
      this.act(c);
    }
    for (const p of [...this.props.values()]) if (p.k === "hamster") this.scurry(p);
    this.driveRobot();
    this.flyRockets();
    this.world.step(this.queue);
    this.contacts();
    this.damage();
    this.traps();
    if (this.phase === "watch") this.judge();
  }

  nextPhase() {
    const next = { intro: "play", play: "keys", keys: "watch", watch: "verdict" }[this.phase];
    if (!next) { this.syncBots(); this.build(); this.emit({ e: "ph", ph: "intro" }); return; }
    this.phase = next;
    this.left = LEN[next];
    this.emit({ e: "ph", ph: next, ...(next === "verdict" ? this.verdict() : {}) });
  }

  director() {
    // Nothing left to break? Then somebody heard it.
    if (this.left > 1 && ![...this.cats.values()].some(c => c.god) && ![...this.props.values()].some(p => p.t.tough < 99 && p.k !== "roll" && p.k !== "book")) { this.left = 0; return; }
    if ((this.parcelIn -= TICK) > 0) return;
    this.parcelIn = 6 + this.rng() * 4;
    if ([...this.props.values()].filter(p => p.k === "parcel").length > 4) return;
    // The post gets less responsible as the round goes on.
    const late = 1 - this.left / LEN.play, r = this.rng();
    this.dropParcel(r < 0.1 && late > 0.25 ? 9 : r < 0.14 + 0.5 * late ? 3 : r < 0.62 ? 2 : 1, 7);
  }

  dropParcel(gun, y) {
    const [x, z] = this.pick(PARCELS);
    this.addProp("parcel", x + this.rng() - 0.5, y, z + this.rng() - 0.5, this.rng() * 6, { gun });
  }

  act(c) {
    const { body } = c, v = body.linvel(), pos = body.translation(), dt = TICK;
    const press = c.hit;
    c.hit = 0;
    for (const k of ["cd", "cuke", "safe", "spent"]) c[k] = Math.max(0, c[k] - dt);
    c.firing = false;
    if (this.phase === "intro") { body.setLinvel({ x: 0, y: v.y, z: 0 }, true); return; }

    c.ground = !!this.world.castRay(new this.R.Ray(pos, { x: 0, y: -1, z: 0 }), CAT_R + 0.14, true, undefined, G_CAT, undefined, body);
    c.coyote = c.ground ? 0.12 : Math.max(0, c.coyote - dt);
    if (press & BTN.meow) { this.emit({ e: "meow", c: c.id }); if (!c.bot) this.callBean(c); }
    this.temptation(c);
    if (press & BTN.drop && c.gun) { this.emit({ e: "drop", c: c.id, g: c.gun }); c.gun = c.ammo = 0; }

    if (c.flop > 0) {
      if ((c.flop -= dt) <= 0) {
        c.flop = 0;
        c.safe = MERCY;
        body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        body.lockRotations(true, true);
        c.col.setFriction(0);
      }
      return;
    }

    // Running is fast and has no brakes. Cats on laminate.
    const run = c.b & BTN.run, sp = c.god ? 8.5 : run ? 7.6 : 4.3, acc = (c.god ? 45 : c.ground ? (run ? 22 : 40) : 11) * dt;
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
    let tx = (s * c.my - k * c.mx) * sp, tz = (k * c.my + s * c.mx) * sp;
    // Your paws drift towards the hamster. You are not in charge here.
    if (c.lure && c.ground) { const o = c.lure, u = 1.1 / (o.d || 1); tx += (o.q.x - pos.x) * u; tz += (o.q.z - pos.z) * u; }
    let dx = tx - v.x, dz = tz - v.z;
    const d = Math.hypot(dx, dz);
    // In the air with no keys held you keep your momentum, so recoil can carry you.
    if (!c.ground && !c.mx && !c.my) dx = dz = 0;
    else if (d > acc) { dx *= acc / d; dz *= acc / d; }
    const nv = { x: v.x + dx, y: v.y, z: v.z + dz };
    if (press & BTN.jump && c.coyote > 0) { nv.y = c.god ? 11 : 8.4; c.coyote = 0; this.emit({ e: "jump", c: c.id }); }
    body.setLinvel(nv, true);

    if (c.god) return this.divine(c, press);
    if (press & BTN.grab) { if (c.held) this.toss(c); else this.grab(c); }
    if (c.held) this.carry(c);
    if (c.held && press & BTN.fire) this.toss(c);
    else if (!c.held) this.useGun(c, press);
  }

  eye(c) { const p = c.body.translation(); return { x: p.x, y: p.y + (c.god ? GOD_PIVOT : PIVOT), z: p.z }; }

  useGun(c, press) {
    const gun = GUNS[c.gun], a = aim(c.yaw, c.pitch), v = c.body.linvel();
    const push = n => c.body.setLinvel({ x: v.x - a.x * n, y: v.y - a.y * n, z: v.z - a.z * n }, true);
    if (gun === "blower") {
      if (!(c.b & BTN.fire)) return;
      c.firing = true;
      push(27 * TICK);
      this.blow(c, a);
      c.ammo -= 100 / 7 * TICK;
    } else {
      if (!(press & BTN.fire) || c.cd) return;
      if (gun === "paw") {
        c.cd = 0.3;
        const box = this.boxNear(c);
        if (box) this.unbox(c, box, box.body.translation()); else this.swat(c);
        return;
      }
      if (gun === "shotgun") { c.cd = 0.7; push(10); this.shoot(c, a); }
      if (gun === "bazooka") {
        c.cd = 1.1; push(6);
        const o = this.eye(c), id = this.nextProp++;
        this.rockets.push({ id, by: c.id, p: o, a, t: 3 });
        this.emit({ e: "rocket", id, c: c.id, p: [o.x, o.y, o.z].map(n => +n.toFixed(2)), a: [a.x, a.y, a.z].map(n => +n.toFixed(3)) });
      }
      c.ammo--;
    }
    if (c.ammo <= 0) { this.emit({ e: "empty", c: c.id, g: c.gun }); c.gun = c.ammo = 0; }
  }

  // Everything loose within reach of a point, nearest first.
  near(pos, r) {
    const out = [];
    for (const p of this.props.values()) {
      const q = p.body.translation(), big = p.t.box ? Math.min(p.t.box[0], p.t.box[2]) * 0.8 : p.t.parts ? 0.5 : 0;
      const x = q.x - pos.x, y = q.y - pos.y, z = q.z - pos.z, d = Math.max(0, Math.hypot(x, y, z) - big);
      if (d < r) out.push({ p, x, y, z, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  bodiesNear(pos, r, not) {
    const list = [...this.cats.values()].filter(c => c !== not).map(c => ({ c, q: c.body.translation() }));
    list.push({ robot: this.robot, q: this.robot.body.translation() });
    return list.map(o => ({ ...o, x: o.q.x - pos.x, y: o.q.y - pos.y, z: o.q.z - pos.z })).map(o => ({ ...o, d: Math.hypot(o.x, o.y, o.z) })).filter(o => o.d < r);
  }

  swat(c, yaw = c.yaw) {
    const by = c.boss || c.id;          // what Bean breaks for you is yours
    const a = aim(yaw, clamp(c.pitch, -0.5, 0.6)), pos = c.body.translation();
    this.emit({ e: "swat", c: c.id });
    const ahead = o => (o.x * a.x + o.z * a.z) / (Math.hypot(o.x, o.z) || 1) > 0.25 || o.d < 0.4;
    let n = 0;
    for (const o of this.near(pos, 1.6)) {
      if (!ahead(o) || ++n > 5) continue;
      const f = Math.min(6.5, 24 / o.p.t.m);
      this.kick(o.p, { x: a.x * f, y: 1.2 + a.y * f + f * 0.2, z: a.z * f }, by);
      if (o.p.k === "hamster") this.bonk(o.p, c.id);
      if (o.p.t.m < 10) this.strike(o.p, 3 + f * 0.25, by);
    }
    for (const o of this.bodiesNear(pos, 1.3, c)) {
      if (!ahead(o)) continue;
      if (o.c) this.fling(o.c, { x: a.x * 6, y: 4, z: a.z * 6 }, 0.7, c.id); else this.bump(o.robot, { x: a.x * 7, y: 3, z: a.z * 7 }, false);
    }
  }

  blow(c, a) {
    const o = this.eye(c);
    for (const n of this.near(o, 5.5)) {
      const dot = (n.x * a.x + n.y * a.y + n.z * a.z) / (Math.hypot(n.x, n.y, n.z) || 1);
      if (dot < 0.72) continue;
      const f = Math.min(1.5, 5 / n.p.t.m) * (1 - n.d / 7);
      this.kick(n.p, { x: a.x * f, y: a.y * f + f * 0.25, z: a.z * f }, c.id);
    }
    for (const n of this.bodiesNear(o, 5, c)) {
      if ((n.x * a.x + n.y * a.y + n.z * a.z) / (n.d || 1) < 0.75) continue;
      const b = (n.c ?? n.robot).body, v = b.linvel();
      b.setLinvel({ x: v.x + a.x * 1.2, y: v.y + a.y * 1.2 + 0.4, z: v.z + a.z * 1.2 }, true);
      if (n.c) n.c.last = c.id;
    }
  }

  ray(o, a, max, not) {
    const hit = this.world.castRay(new this.R.Ray(o, a), max, true, undefined, undefined, undefined, not);
    if (!hit) return null;
    const t = hit.timeOfImpact ?? hit.toi;
    return { t, who: this.owner.get(hit.collider.handle), p: { x: o.x + a.x * t, y: o.y + a.y * t, z: o.z + a.z * t } };
  }

  shoot(c, a) {
    const o = this.eye(c), ends = [];
    const hits = [];
    for (let i = 0; i < 8; i++) {
      const s = i ? 0.075 : 0, d = { x: a.x + (this.rng() - 0.5) * 2 * s, y: a.y + (this.rng() - 0.5) * 2 * s, z: a.z + (this.rng() - 0.5) * 2 * s }, l = len(d);
      d.x /= l; d.y /= l; d.z /= l;
      const h = this.ray(o, d, 18, c.body);
      const e = h?.p ?? { x: o.x + d.x * 18, y: o.y + d.y * 18, z: o.z + d.z * 18 };
      ends.push(+e.x.toFixed(1), +e.y.toFixed(1), +e.z.toFixed(1));
      if (h?.who) hits.push([h.who, d]);
    }
    this.emit({ e: "shot", c: c.id, to: ends });
    for (const [who, d] of hits) {
      if (who.prop && this.props.has(who.prop.id)) {
        const f = Math.min(5, 16 / who.prop.t.m);
        this.kick(who.prop, { x: d.x * f, y: d.y * f + 0.6, z: d.z * f }, c.id);
        if (who.prop.k === "hamster") this.bonk(who.prop, c.id);
        this.strike(who.prop, 7, c.id);
      } else if (who.cat) this.fling(who.cat, { x: d.x * 4, y: 2.2, z: d.z * 4 }, 1.1, c.id);
      else if (who.robot) this.bump(who.robot, { x: d.x * 2.5, y: 1.6, z: d.z * 2.5 }, true);
    }
  }

  flyRockets() {
    this.rockets = this.rockets.filter(r => {
      const d = 21 * TICK, by = this.cats.get(r.by);
      const h = this.ray(r.p, r.a, d, by?.body);
      r.p = { x: r.p.x + r.a.x * d, y: r.p.y + r.a.y * d, z: r.p.z + r.a.z * d };
      r.t -= TICK;
      if (!h && r.t > 0) return true;
      this.boom(h ? h.p : r.p, 3.4, r.by, r.id);
      return false;
    });
  }

  boom(p, r, by, id) {
    this.emit({ e: "boom", id, p: [p.x, p.y, p.z].map(n => +n.toFixed(2)), r });
    for (const o of this.near(p, r)) {
      const f = 1 - o.d / r, l = Math.hypot(o.x, o.y, o.z) || 1, dv = (3 + 13 * f) / Math.max(1, Math.sqrt(o.p.t.m / 3));
      this.kick(o.p, { x: o.x / l * dv, y: Math.max(0.35, o.y / l + 0.45) * dv, z: o.z / l * dv }, by);
      this.strike(o.p, 4 + 14 * f, by);
    }
    for (const o of this.bodiesNear(p, r + 0.4)) {
      const f = 1 - o.d / (r + 0.4), l = o.d || 1, v = { x: o.x / l * (3 + 9 * f), y: 4 + 8 * f, z: o.z / l * (3 + 9 * f) };
      if (o.c) this.fling(o.c, v, 1.3, by); else this.bump(o.robot, v, true);
    }
  }

  // ---- hitting things -------------------------------------------------------

  wake(p) { if (p.t.hung && p.body.isFixed()) p.body.setBodyType(this.R.RigidBodyType.Dynamic, true); }
  blame(p, by) { if (by) { p.by = by; p.byT = this.ticks; } }

  // Shoves on purpose; the change is hidden from the crash detector below.
  kick(p, dv, by) {
    this.wake(p);
    const v = p.body.linvel(), n = { x: v.x + dv.x, y: v.y + dv.y, z: v.z + dv.z }, l = len(n);
    if (l > 26) { n.x *= 26 / l; n.y *= 26 / l; n.z *= 26 / l; }
    p.body.setLinvel(n, true);
    const w = Math.min(9, l) / Math.max(1, p.t.m / 2), a = p.body.angvel();
    p.body.setAngvel({ x: a.x + (this.rng() - 0.5) * w, y: a.y + (this.rng() - 0.5) * w, z: a.z + (this.rng() - 0.5) * w }, true);
    p.v = n;
    this.blame(p, by);
  }

  strike(p, force, by) {
    if (p.t.tough >= 99 || !this.props.has(p.id) || (this.phase !== "play" && this.phase !== "keys" && this.phase !== "watch")) return;
    if (by) this.blame(p, by);
    if (force < p.t.tough) { p.wear += force; if (p.wear < p.t.tough * (p.t.m >= 10 ? 9 : 3)) return; }
    const c = this.cats.get(p.by), q = p.body.translation(), v = p.v;
    this.emit({ e: "break", id: p.id, k: p.k, c: c?.id ?? 0, p: [q.x, q.y, q.z].map(n => +n.toFixed(2)), v: [v.x, v.y, v.z].map(n => +n.toFixed(1)) });
    this.total += p.t.cost;
    if (c) {
      c.cash += p.t.cost;
      c.broke++;
      c.bill[p.k] = (c.bill[p.k] ?? 0) + 1;
    }
    this.removeProp(p);
    if (!this.deposit && this.total >= 2000) { this.deposit = true; this.emit({ e: "deposit" }); }
  }

  fling(c, v, t, by) {
    if (c.god) return;
    // Just got up: nobody else can knock you straight back down. Your own bazooka still can.
    if (c.safe && by && by !== c.id && this.phase === "play") return;
    const u = c.body.linvel();
    this.letGo(c);
    c.body.lockRotations(false, true);
    c.col.setFriction(0.5);
    c.body.setLinvel({ x: u.x * 0.3 + v.x, y: Math.max(u.y, 0) * 0.3 + v.y, z: u.z * 0.3 + v.z }, true);
    c.body.setAngvel({ x: (this.rng() - 0.5) * 24, y: (this.rng() - 0.5) * 14, z: (this.rng() - 0.5) * 24 }, true);
    c.flop = Math.max(c.flop, t);
    if (by && by !== c.id) c.last = by;
    this.emit({ e: "ow", c: c.id, by: by ?? 0 });
  }

  bump(r, v, flip) {
    const u = r.body.linvel();
    r.body.setLinvel({ x: u.x + v.x, y: u.y + v.y, z: u.z + v.z }, true);
    r.cd = Math.max(r.cd, 0.8);
    if (flip && !r.flip) {
      r.flip = 4.5;
      r.body.lockRotations(false, true);
      r.body.setAngvel({ x: 9 * (this.rng() < 0.5 ? -1 : 1), y: 3, z: 5 }, true);
      this.emit({ e: "flip" });
    }
  }

  contacts() {
    const pairs = [];
    this.queue.drainCollisionEvents((a, b, on) => { if (on) pairs.push([this.owner.get(a), this.owner.get(b)]); });
    for (const [a, b] of pairs) for (const [s, o] of [[a, b], [b, a]]) {
      const p = s?.prop;
      if (!p) continue;
      if (o && p.t.hung) this.wake(p);
      if (o?.cat) this.blame(p, o.cat.flop && o.cat.last ? o.cat.last : o.cat.id);
      // Dominoes: whoever threw the first thing pays for the second.
      else if (o?.prop?.by && this.ticks - o.prop.byT < 150 && this.ticks - p.byT > 30) this.blame(p, o.prop.by);
    }
  }

  // A crash is any sudden change of speed that gravity can't explain.
  damage() {
    const crashed = [];
    for (const p of this.props.values()) {
      if (p.body.isSleeping() || p.body.isFixed()) { p.v = { x: 0, y: 0, z: 0 }; continue; }
      const v = p.body.linvel(), d = Math.hypot(v.x - p.v.x, v.y - p.v.y + G * TICK, v.z - p.v.z), q = p.body.translation();
      p.v = { x: v.x, y: v.y, z: v.z };
      if (q.y < -2 || q.y > 12 || Math.abs(q.x) > 13 || Math.abs(q.z) > 9) { p.body.setTranslation({ x: 0, y: 3, z: 2 }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.v = { x: 0, y: 0, z: 0 }; continue; }
      if (p.holder || d < 2.2 || p.k === "hamster") continue;
      if (d > 3.2) this.emit({ e: "thud", k: p.k, f: Math.round(d), p: [q.x, q.y, q.z].map(n => +n.toFixed(1)) });
      if (d > p.t.tough * 0.6) crashed.push([p, d]);
    }
    for (const [p, d] of crashed) this.strike(p, d);
    for (const c of this.cats.values()) {
      const q = c.body.translation();
      if (q.y < -2 || q.y > 12 || Math.abs(q.x) > 13 || Math.abs(q.z) > 9) { c.body.setTranslation({ x: -3, y: 2, z: 2 }, true); c.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
    }
  }

  // ---- carrying ----------------------------------------------------------------

  // Whatever you try on a box opens it: walking into it, biting it, or swatting it.
  boxNear(c) {
    const a = aim(c.yaw, 0);
    return this.phase === "play" && this.near(c.body.translation(), 1.9).find(o => o.p.k === "parcel" && (o.x * a.x + o.z * a.z) / (Math.hypot(o.x, o.z) || 1) > 0.5)?.p;
  }

  grab(c) {
    const box = this.boxNear(c);
    if (box) return this.unbox(c, box, box.body.translation());
    const a = aim(c.yaw, 0);
    const o = this.near(c.body.translation(), 1.5).find(o => o.p.t.m <= 17 && !o.p.holder && o.p.k !== "parcel" && ((o.x * a.x + o.z * a.z) / (Math.hypot(o.x, o.z) || 1) > 0.1 || o.d < 0.4));
    if (!o) return;
    this.wake(o.p);
    if (o.p.k === "hamster") { this.bonk(o.p, c.id); this.zoom(c, 0.08); if (c.god) return; }
    c.held = o.p;
    o.p.holder = c;
    c.stuckHold = 0;
    this.blame(o.p, c.id);
    for (const k of o.p.cols) k.setCollisionGroups(G_HELD);
    this.emit({ e: "grab", c: c.id, k: o.p.k });
  }
  letGo(c) {
    const p = c.held;
    if (!p) return;
    c.held = p.holder = null;
    if (this.props.has(p.id)) for (const k of p.cols) k.setCollisionGroups(G_PROP);
    return p;
  }
  carry(c) {
    const p = c.held, q = p.body.translation(), o = c.body.translation(), a = aim(c.yaw, clamp(c.pitch, -0.3, 0.9));
    const reach = 0.6 + Math.min(0.9, p.t.box ? p.t.box[2] + 0.1 : p.t.cyl ? p.t.cyl[0] : 0.4);
    const dx = o.x + a.x * reach - q.x, dy = o.y + 0.3 + a.y * reach + lowest(p.t) * 0.4 - q.y, dz = o.z + a.z * reach - q.z, d = Math.hypot(dx, dy, dz);
    c.stuckHold = d > 1.1 ? c.stuckHold + TICK : 0;
    if (c.stuckHold > 0.5) { this.letGo(c); return; }
    const k = Math.min(15, 14 / (d || 1));
    p.body.setLinvel({ x: dx * k, y: dy * k + G * TICK, z: dz * k }, true);
    const w = p.body.angvel();
    p.body.setAngvel({ x: w.x * 0.7, y: w.y * 0.7, z: w.z * 0.7 }, true);
    p.v = p.body.linvel();
    this.blame(p, c.id);
  }
  toss(c) {
    const p = this.letGo(c), a = aim(c.yaw, c.pitch), v = c.body.linvel(), f = clamp(17 - p.t.m * 0.6, 7, 15);
    const n = { x: a.x * f + v.x * 0.5, y: a.y * f + 1.8, z: a.z * f + v.z * 0.5 };
    p.body.setLinvel(n, true);
    p.body.enableCcd(true);
    p.body.setAngvel({ x: (this.rng() - 0.5) * 14, y: (this.rng() - 0.5) * 8, z: (this.rng() - 0.5) * 14 }, true);
    p.v = n;
    this.blame(p, c.id);
    this.emit({ e: "toss", c: c.id });
  }

  // ---- traps, robot, owner ---------------------------------------------------------

  traps() {
    for (const p of [...this.props.values()]) {
      if (p.k !== "cuke" && p.k !== "parcel") continue;
      const q = p.body.translation();
      for (const c of this.cats.values()) {
        const o = c.body.translation(), d = Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z);
        if (p.k === "parcel" && d < 0.78 && this.phase === "play" && !c.flop && !c.god) { this.unbox(c, p, q); break; }
        // Cats and cucumbers. Nobody knows why.
        if (p.k === "cuke" && d < 0.75 && !c.cuke && p.holder !== c) {
          c.cuke = 5;
          this.fling(c, { x: (o.x - q.x) * 4, y: 12.5, z: (o.z - q.z) * 4 }, 1.5, p.by);
          this.emit({ e: "cuke", c: c.id });
        }
      }
    }
    for (const c of this.cats.values()) {
      const o = c.body.translation();
      if (c.flush > 0) {
        c.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        if ((c.flush -= TICK) <= 0) { c.flush = 0; c.cuke = 1; this.fling(c, { x: -9 - this.rng() * 3, y: 11, z: (this.rng() - 0.5) * 6 }, 1.6); }
      } else if (!c.flop && !c.cuke && !c.god && !this.gone.has(STATIC.length - 2) && o.y > 0.7 && o.y < 1.15 && Math.hypot(o.x - TOILET[0], o.z - TOILET[2]) < 0.36) { c.flush = 0.9; this.emit({ e: "flush", c: c.id }); }
    }
  }

  unbox(c, p, q) {
    this.removeProp(p);
    if (p.gun === 9) {
      this.emit({ e: "unbox", c: c.id, g: 9, id: p.id });
      this.boom({ x: q.x, y: q.y - 0.2, z: q.z }, 2.4, c.id);
      return;
    }
    c.gun = p.gun;
    c.ammo = AMMO[GUNS[p.gun]];
    this.emit({ e: "unbox", c: c.id, g: p.gun, id: p.id });
  }

  waypoint(from, to) {
    const a = roomOf(from.x, from.z), b = roomOf(to.x, to.z);
    if (a === b) return to;
    const door = { kitchen: { x: 4.3, z: -0.9 }, bath: { x: 6, z: 4.3 } }[a === "living" ? b : a];
    const d = Math.hypot(from.x - door.x, from.z - door.z);
    if (d > 0.9) return door;
    return a === "living" ? to : { x: a === "bath" ? 4.6 : 3, z: a === "bath" ? 4 : 1 };
  }

  driveRobot() {
    const r = this.robot, pos = r.body.translation(), v = r.body.linvel();
    r.cd = Math.max(0, r.cd - TICK);
    if (pos.y < -2 || Math.abs(pos.x) > 13 || Math.abs(pos.z) > 9) { r.body.setTranslation({ x: 0, y: 1, z: 2 }, true); return; }
    if (r.flip > 0) {
      if ((r.flip -= TICK) > 0) return;
      r.flip = 0;
      r.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      r.body.lockRotations(true, true);
      this.emit({ e: "unflip" });
    }
    if (this.phase !== "play" && this.phase !== "keys") { r.body.setLinvel({ x: v.x * 0.8, y: v.y, z: v.z * 0.8 }, true); return; }
    let best = null, bd = 1e9;
    for (const c of this.cats.values()) {
      const q = c.body.translation(), d = Math.hypot(q.x - pos.x, q.z - pos.z) + (q.y > 0.8 ? 6 : 0) + (c.flop || c.safe ? 6 : 0) + (c.god ? 99 : 0);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return;
    const q = best.body.translation(), to = this.waypoint(pos, q);
    let want = Math.atan2(to.x - pos.x, to.z - pos.z);
    if (r.detour > 0) { r.detour -= TICK; want = r.away; }
    let turn = want - r.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    r.yaw += clamp(turn, -5 * TICK, 5 * TICK);
    const gone = LEN.play - this.left;
    // Always slower than a walking cat (4.3), so moving is enough to escape it.
    const sp = this.phase === "play" && gone < HEADSTART ? 0.6 : (r.cd ? 0.45 : 1) * (2.4 + 1.5 * gone / LEN.play);
    if (Math.hypot(v.x, v.z) < sp * 0.3) r.slow += TICK; else r.slow = Math.max(0, r.slow - TICK);
    if (r.slow > 0.7) { r.slow = 0; r.detour = 0.8; r.away = r.yaw + 1.6 + this.rng() * 2; }
    r.body.setLinvel({ x: Math.sin(r.yaw) * sp, y: v.y, z: Math.cos(r.yaw) * sp }, true);
    if (r.cd) return;
    for (const c of this.cats.values()) {
      const o = c.body.translation(), dx = o.x - pos.x, dz = o.z - pos.z, d = Math.hypot(dx, dz);
      if (d > 0.85 || o.y - pos.y > 0.55 || c.flop || c.safe || c.god) continue;
      r.cd = 6;                         // and it needs a moment to enjoy it
      const fee = Math.round(c.cash * 0.08);
      c.cash -= fee;
      this.fling(c, { x: dx / (d || 1) * 6, y: 7.5, z: dz / (d || 1) * 6 }, 1.4);
      this.emit({ e: "stab", c: c.id, fee });
      break;
    }
  }

  // The owner is looking. Sit still, look innocent, and don't be holding a bazooka.
  judge() {
    if (LEN.watch - this.left < 0.8) return;
    for (const c of this.cats.values()) {
      if (c.caught) continue;
      const v = c.body.linvel(), moved = Math.hypot(v.x, v.z) > 0.7 || Math.abs(v.y) > 1.6;
      const why = c.gun ? "gun" : c.held ? "held" : moved || c.flop ? "moved" : null;
      if (!why) continue;
      c.caught = true;
      const fine = Math.round(c.cash / 2);
      c.cash -= fine;
      this.emit({ e: "caught", c: c.id, why, g: c.gun, fine, by: why === "moved" && c.last !== c.id ? c.last : 0 });
    }
  }

  verdict() {
    const rows = [...this.cats.values()].map(c => ({
      id: c.id, cash: c.cash, n: c.broke, caught: c.caught,
      top: Object.entries(c.bill).map(([k, n]) => [k, n, n * TYPES[k].cost]).sort((a, b) => b[2] - a[2]).slice(0, 4),
    })).sort((a, b) => b.cash - a.cash);
    const guilty = rows.filter(r => r.caught).sort((a, b) => b.n - a.n)[0];
    return { rows, blamed: guilty?.id ?? 0, total: this.total, house: +(this.gone.size / (STATIC.length - 1)).toFixed(2) };
  }

  // ---- bots, and stand-ins for people who wandered off -------------------------------

  think(c) {
    const a = c.ai, pos = c.body.translation();
    if ((a.t -= TICK) > 0) return;
    a.t = 0.1 + this.rng() * 0.08;
    const send = (yaw, pitch, y, b, x = 0) => this.setInput(c.id, { x, y, a: yaw, p: pitch, b });
    if (this.phase === "keys" || this.phase === "watch") {
      a.nerve ??= this.rng();
      const crack = this.phase === "watch" && c.pet !== "bean" && !a.done && a.nerve < 0.22 && this.left < 4;   // some cats cannot cope
      if (crack) a.done = true;
      return send(c.yaw, 0, 0, c.gun && !(c.b & BTN.drop) && this.left < 5 ? BTN.drop : crack ? BTN.jump : 0);
    }
    a.nerve = undefined; a.done = false; a.rest ??= 0;
    if (this.phase !== "play") return send(c.yaw, 0, 0, 0);

    if (c.god) {                                          // a small god, with a short attention span
      if (!a.spin || this.rng() < 0.08) a.spin = (this.rng() - 0.5) * 1.6;
      return send(c.yaw + a.spin * 0.14, -0.05, 1, this.rng() < 0.3 ? BTN.fire : 0);
    }
    if (c.pet === "bean" && this.beBean(c, a, pos)) return;
    // Every so often a hamster wins the argument.
    if (c.lure && !a.chase && this.rng() < 0.05) a.chase = 5;
    if (a.chase > 0) {
      a.chase = Math.max(0, a.chase - 0.14);
      if (c.lure) return this.walk(c, c.lure.q, { run: c.lure.d > 2.5 });
    }
    const pal = c.pet === "mushu" ? this.friend(c) : null;
    if (pal) {                                            // Mushu has never met a stranger
      const o = pal.body.translation(), d = Math.hypot(o.x - pos.x, o.z - pos.z);
      a.hello = Math.max(0, (a.hello ?? 0) - 0.14);
      if (d < 1.9 && !a.hello) { a.hello = 7 + this.rng() * 6; return send(Math.atan2(o.x - pos.x, o.z - pos.z), 0.1, 0, BTN.meow); }
      if (d > 4.5) return this.walk(c, o, { run: d > 6 });
    }
    if (a.broke !== c.broke) { a.broke = c.broke; a.rest = 1.4 + this.rng() * 3.4; }     // admire your work
    if ((a.rest -= 0.14) > 0) return send(c.yaw, 0, 0, this.rng() < 0.02 ? BTN.meow : 0);
    a.age = (a.age ?? 0) + 0.14;
    if (!this.props.has(a.id) || a.age > 6) {
      a.age = 0;
      let best = 0;
      for (const p of this.props.values()) {
        const q = p.body.translation(), from = pal ? pal.body.translation() : pos, d = Math.hypot(q.x - from.x, q.z - from.z);
        if ((p.t.tough >= 99 && p.k !== "parcel") || (p.k === "parcel" && (c.gun || LEN.play - this.left < HEADSTART)) || (q.y > 2.2 && !c.gun)) continue;
        const s = (p.k === "parcel" ? 250 : 30 + Math.min(p.t.cost, 900) / (p.t.m > 15 && c.gun < 2 ? 8 : 1.5)) / (d + 1.5) * (0.3 + this.rng());
        if (s > best) { best = s; a.id = p.id; }
      }
    }
    const p = this.props.get(a.id);
    if (!p) return send(c.yaw + 0.3, 0, 0.6, 0);
    const q = p.body.translation(), dx = q.x - pos.x, dz = q.z - pos.z, dy = q.y - pos.y, d = Math.hypot(dx, dz);
    const to = this.waypoint(pos, q), same = to === q;
    let yaw = Math.atan2(to.x - pos.x, to.z - pos.z), b = 0, fwd = 1, side = 0;
    const v = c.body.linvel();
    if (Math.hypot(v.x, v.z) < 0.8 && c.ground) a.stuck = (a.stuck ?? 0) + 0.14; else a.stuck = 0;
    if (c.gun && same && d < 7 && p.k !== "parcel") {
      const pitch = Math.atan2(dy - PIVOT, d);
      yaw += (this.rng() - 0.5) * 0.12;
      const hold = c.gun === 1 ? BTN.fire : this.rng() < 0.35 && !(c.b & BTN.fire) ? BTN.fire : 0;
      return send(yaw, pitch, d > 3 ? 0.7 : -0.4, hold);
    }
    if (same && d < 1.25) {
      fwd = d < 0.7 ? 0 : 0.6;
      if (dy > 0.5 && c.ground && this.rng() < 0.5) b |= BTN.jump;
      if (p.k !== "parcel" && !(c.b & BTN.fire) && this.rng() < 0.6) b |= BTN.fire;
    } else {
      if (d > 5 && this.rng() < 0.4) b |= BTN.run;
      if (same && d < 2.2 && dy > 0.5) b |= BTN.jump;
    }
    if (a.stuck > 0.5) { b |= BTN.jump; side = this.rng() < 0.5 ? -1 : 1; if (a.stuck > 1.6) { a.stuck = 0; a.age = 9; } }
    const r = this.robot.body.translation();
    if (!this.robot.flip && Math.hypot(r.x - pos.x, r.z - pos.z) < 1.5 && this.rng() < 0.3) b |= BTN.jump;
    if (this.rng() < 0.006) b |= BTN.meow;
    send(yaw, 0.1, fwd, b, side);
  }

  // ---- Mushu and Bean ----------------------------------------------------------------

  // Walk to a point like a cat: round the doorframes, and over whatever is in the way.
  walk(c, to, { run = false, stop = 0, b = 0 } = {}) {
    const a = c.ai, pos = c.body.translation(), v = c.body.linvel(), w = this.waypoint(pos, to), d = Math.hypot(to.x - pos.x, to.z - pos.z);
    if (w === to && d < stop) { a.stuck = 0; this.setInput(c.id, { x: 0, y: 0, a: c.yaw, p: 0, b }); return true; }
    a.stuck = Math.hypot(v.x, v.z) < 0.8 && c.ground ? (a.stuck ?? 0) + 0.14 : 0;
    let x = 0;
    if (a.stuck > 0.4) { b |= BTN.jump; x = this.rng() < 0.5 ? -1 : 1; if (a.stuck > 1.6) a.stuck = 0; }
    this.setInput(c.id, { x, y: 1, a: Math.atan2(w.x - pos.x, w.z - pos.z), p: 0, b: b | (run ? BTN.run : 0) });
    return false;
  }
  friend(c) {
    const pos = c.body.translation(), all = [...this.cats.values()].filter(o => o !== c && o.pet !== "bean"), people = all.filter(o => !o.bot && !o.away);
    const d = o => { const q = o.body.translation(); return Math.hypot(q.x - pos.x, q.z - pos.z); };
    return (people.length ? people : all).sort((p, q) => d(p) - d(q))[0] ?? null;
  }
  // She was listening the whole time.
  callBean(c) {
    const bean = [...this.cats.values()].find(o => o.pet === "bean");
    if (!bean || this.phase !== "play" || bean.ai.call?.t > 10) return;
    bean.ai.call = { id: c.id, t: 14, here: false };
    this.emit({ e: "heard", c: c.id, b: bean.id });
  }
  beBean(c, a, pos) {
    const dt = 0.14, call = a.call, boss = call && this.cats.get(call.id);
    c.boss = 0;
    if (boss && (call.t -= dt) > 0) {
      const q = boss.body.translation(), d = Math.hypot(q.x - pos.x, q.z - pos.z);
      a.spot = null;
      if (!call.here) {
        if (d > 1.8) { this.walk(c, q, { run: d > 3 }); return true; }
        call.here = true;
        this.setInput(c.id, { x: 0, y: 0, a: Math.atan2(q.x - pos.x, q.z - pos.z), p: 0.2, b: BTN.meow });
        return true;
      }
      c.boss = call.id;
      if (d > 4) { this.walk(c, q, { run: true }); return true; }
      a.rest = 0;
      return false;                                       // out in the open, helping, like anybody else
    }
    a.call = null;
    // Hide. If someone gets close enough to find her, hide somewhere better.
    const crowd = p => Math.min(...[...this.cats.values()].filter(o => o !== c).map(o => { const q = o.body.translation(); return Math.hypot(q.x - p[0], q.z - p[1]); }), 9);
    const home = a.spot && Math.hypot(pos.x - a.spot[0], pos.z - a.spot[1]) < 0.7;
    if (home) {
      const seen = [...this.cats.values()].find(o => { const q = o.body.translation(); return o !== c && Math.hypot(q.x - pos.x, q.z - pos.z) < 1.7; });
      a.nervous = seen ? (a.nervous ?? 0) + dt : 0;
      if (a.nervous > 1.1) { if (!seen.bot) this.emit({ e: "found", c: seen.id, b: c.id }); a.spot = null; a.nervous = 0; }
    }
    if (!a.spot || (a.spotAge = (a.spotAge ?? 0) + dt) > (home ? 45 : 9)) {
      const old = a.spot;
      a.spotAge = 0;
      a.spot = HIDES.filter(h => h !== old).map(h => [h, crowd(h) + this.rng() * 5 - Math.hypot(h[0] - pos.x, h[1] - pos.z) * 0.25]).sort((p, q) => q[1] - p[1])[0][0];
    }
    this.walk(c, { x: a.spot[0], z: a.spot[1] }, { run: true, stop: 0.35 });
    return true;
  }

  roster() {
    this.dirty = false;
    return { t: "r", fill: this.fill, round: this.round, c: [...this.cats.values()].map(c => ({ id: c.id, name: c.name, coat: c.coat, bot: c.bot, pet: c.pet ?? undefined, away: c.away })) };
  }
}
