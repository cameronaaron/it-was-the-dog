import test from "node:test";
import assert from "node:assert/strict";
import RAPIER from "@dimforge/rapier3d-compat";
import { Flat, TICK, LEN, BTN, GUNS, aim, cleanName } from "../public/sim.js";
import { TYPES, PROPS, TOILET, STATIC, HIDES } from "../public/level.js";
import { encode, decode, packQuat, unpackQuat } from "../public/wire.js";
await RAPIER.init();

const seeded = a => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// One cat in the empty middle of the living room, robot parked, no post.
function solo(t, more = 0) {
  const g = new Flat(RAPIER, { rng: seeded(1), fill: 1 });
  t.after(() => g.free());
  const cats = Array.from({ length: 1 + more }, (_, i) => g.addCat({ name: "c" + i }));
  while (g.phase !== "play") g.step();
  g.parcelIn = 1e9;
  g.robot.flip = 1e9;
  for (const p of [...g.props.values()]) if (["parcel", "cuke", "hamster"].includes(p.k)) g.removeProp(p);
  cats.forEach((c, i) => c.body.setTranslation({ x: i * 1, y: 0.31, z: 2.6 }, true));
  g.drain();
  const run = s => { const out = []; for (let i = 0; i < s / TICK; i++) { g.step(); out.push(...g.drain()); } return out; };
  const press = (c, b, yaw = 0, pitch = 0) => { g.setInput(c.id, { x: 0, y: 0, a: yaw, p: pitch, b }); g.setInput(c.id, { x: 0, y: 0, a: yaw, p: pitch, b: 0 }); };
  return { g, c: cats[0], d: cats[1], run, press };
}

test("a flat left alone stays in one piece", t => {
  const g = new Flat(RAPIER, { rng: seeded(2), fill: 1 });
  t.after(() => g.free());
  for (let i = 0; i < 20 / TICK; i++) { g.step(); assert.ok(!g.drain().some(e => e.e === "break")); }
  assert.ok(g.props.size >= PROPS.length);
});

test("a swatted vase on a shelf breaks when it lands, and you pay for it", t => {
  const { g, c, run, press } = solo(t);
  const v = g.addProp("vase", 0, 1.6, 3.4);
  g.step();
  c.body.setTranslation({ x: 0, y: 1.5, z: 2.6 }, true);
  press(c, BTN.fire);
  const e = run(1.5).find(e => e.e === "break" && e.id === v.id);
  assert.equal(e?.c, c.id);
  assert.equal(c.cash, TYPES.vase.cost);
});

test("dominoes: what your throw knocks over is yours too", t => {
  const { g, c, run, press } = solo(t);
  const a = g.addProp("bin", 0, 0.33, 3.4);
  run(0.3);
  press(c, BTN.grab); run(0.3);
  assert.equal(c.held, a);
  const cup = g.addProp("glass", 0, 0.21, 5.2);
  press(c, BTN.fire, 0, -0.3);
  const e = run(1.5).find(e => e.e === "break" && e.id === cup.id);
  assert.equal(e?.c, c.id);
});

test("recoil is a means of transport", t => {
  const { c, run, press } = solo(t);
  Object.assign(c, { gun: 2, ammo: 6 });
  press(c, BTN.fire, 0, -1.5);
  let top = 0;
  for (let i = 0; i < 30; i++) { run(TICK); top = Math.max(top, c.body.translation().y); }
  assert.ok(top > 2, `only reached ${top.toFixed(2)}`);
});

test("guns run out", t => {
  const { c, run, press } = solo(t);
  Object.assign(c, { gun: 3, ammo: 1 });
  press(c, BTN.fire, 0, 0.4);
  const e = run(2);
  assert.ok(e.some(e => e.e === "rocket") && e.some(e => e.e === "boom") && e.some(e => e.e === "empty"));
  assert.equal(c.gun, 0);
});

test("cucumbers launch cats", t => {
  const { g, c, run } = solo(t);
  const p = c.body.translation();
  g.addProp("cuke", p.x + 0.5, 0.1, p.z);
  let top = 0;
  for (let i = 0; i < 40; i++) { run(TICK); top = Math.max(top, c.body.translation().y); }
  assert.ok(top > 2.5);
});

test("the toilet is a cannon", t => {
  const { c, run } = solo(t);
  c.body.setTranslation({ x: TOILET[0], y: 0.95, z: TOILET[2] }, true);
  const e = run(1.6);
  assert.ok(e.some(e => e.e === "flush"));
  assert.ok(Math.abs(c.body.translation().x - TOILET[0]) > 1.5);
});

test("a box opens however you go at it", t => {
  for (const how of ["walk", "grab", "swat"]) {
    const { g, c, run, press } = solo(t);
    g.addProp("parcel", 0, 0.27, 3.9, 0.7, { gun: 2 });
    if (how === "walk") g.setInput(c.id, { x: 0, y: 1, a: 0, p: 0, b: 0 }); else press(c, how === "grab" ? BTN.grab : BTN.fire);
    const e = run(how === "walk" ? 1 : 0.1);
    assert.equal(c.gun, 2, how);
    assert.ok(e.some(e => e.e === "unbox"), how);
  }
});
test("after a knockdown nobody can knock you straight back down", t => {
  const { g, c, d, run } = solo(t, 1);
  const hit = () => { g.drain(); g.fling(c, { x: 0, y: 3, z: 0 }, 0.5, d.id); return g.drain().some(e => e.e === "ow"); };
  assert.ok(hit());
  run(0.7);
  assert.equal(c.flop, 0);
  assert.ok(!hit());
  run(2.7);
  assert.ok(hit());
});
test("a walking cat outruns the robot, even at its fastest", t => {
  const { g, c, run } = solo(t);
  g.robot.flip = 0; g.robot.cd = 0; g.left = 3;
  g.robot.body.setTranslation({ x: -6, y: 0.14, z: 1 }, true);
  c.body.setTranslation({ x: 1, y: 0.31, z: 1 }, true);
  run(1);
  const v = g.robot.body.linvel(), sp = Math.hypot(v.x, v.z);
  assert.ok(sp > 3 && sp < 4.3, String(sp));
});
test("the robot stabs and takes a cut, but you keep your weapon", t => {
  const { g, c, run } = solo(t);
  Object.assign(c, { gun: 2, ammo: 6, cash: 1000 });
  Object.assign(g.robot, { flip: 0, cd: 0 });
  g.robot.body.setTranslation({ x: 0, y: 0.14, z: 3.2 }, true);
  assert.ok(run(1).some(e => e.e === "stab"));
  assert.deepEqual([c.cash, c.gun], [920, 2]);
});

test("the owner fines the armed and the restless, not the innocent", t => {
  const { g, c, d, run } = solo(t, 1);
  const e = g.addCat({ name: "still" });
  e.body.setTranslation({ x: -2, y: 0.31, z: 2.6 }, true);
  c.cash = d.cash = e.cash = 1000;
  c.gun = 2; c.ammo = 6;
  g.phase = "keys"; g.left = 0.5;
  run(1);
  g.setInput(d.id, { x: 0, y: 1, a: 0, p: 0, b: 0 });
  run(LEN.watch - 1.5);
  assert.deepEqual([c.caught, d.caught, e.caught], [true, true, false]);
  assert.deepEqual([c.cash, d.cash, e.cash], [500, 500, 1000]);
  const v = run(2).find(e => e.ph === "verdict");
  assert.equal(v.rows[0].id, e.id);
  assert.notEqual(v.blamed, 0);
});

test("Mushu and Bean live here, unless a person is playing them", t => {
  const g = new Flat(RAPIER, { rng: seeded(3), fill: 4 });
  t.after(() => g.free());
  const pets = () => [...g.cats.values()].filter(c => c.pet).map(c => c.name).sort().join();
  const me = g.addCat({ name: "Ann", coat: 0 }); g.syncBots();
  assert.equal(pets(), "Bean,Mushu"); assert.equal(g.cats.size, 4);
  g.setFill(3); assert.equal(pets(), "Bean,Mushu");           // visitors leave first
  const b = g.addCat({ name: "Bean", coat: 9 }); g.syncBots();
  assert.equal(b.coat, 9); assert.equal(pets(), "Mushu"); assert.equal(g.cats.size, 3);
  g.removeCat(b.id); g.syncBots(); assert.equal(pets(), "Bean,Mushu");
  assert.equal(new Set([...g.cats.values()].map(c => c.coat)).size, g.cats.size);
  assert.ok(me);
});
test("Bean hides, but she listens", t => {
  const g = new Flat(RAPIER, { rng: seeded(5), fill: 3 });
  t.after(() => g.free());
  const c = g.addCat({ name: "Ann", coat: 0 }); g.syncBots();
  while (g.phase !== "play") g.step();
  const bean = [...g.cats.values()].find(o => o.pet === "bean"), at = o => o.body.translation();
  let hid = 0, n = 0;
  for (let i = 0; i < 30 * 40; i++) { g.step(); if (i > 300) { n++; if (HIDES.some(([x, z]) => Math.hypot(at(bean).x - x, at(bean).z - z) < 0.9)) hid++; } }
  assert.ok(hid / n > 0.6, `hidden ${(hid / n).toFixed(2)} of the time`);
  g.drain();
  g.setInput(c.id, { x: 0, y: 0, a: 0, p: 0, b: BTN.meow });
  let best = 99;
  for (let i = 0; i < 30 * 12; i++) { g.step(); best = Math.min(best, Math.hypot(at(bean).x - at(c).x, at(bean).z - at(c).z)); }
  assert.ok(g.drain().some(e => e.e === "heard" && e.c === c.id));
  assert.ok(best < 2, `came within ${best.toFixed(1)}`);
});
test("a hamster runs from you, and your paw goes for it by itself", t => {
  const { g, c, run } = solo(t);
  const h = g.addHamster([0, 4]);
  g.setInput(c.id, { x: 0, y: 1, a: 0, p: 0, b: 0 });
  const e = run(1.5);
  const q = h.body.translation();
  assert.ok(Math.hypot(q.x, q.z - 4) > 1.5);
  assert.ok(e.some(e => e.e === "swat" && e.c === c.id));
  assert.ok(g.props.has(h.id));                              // hamsters are always fine
});
test("gods knock down walls, and the round after has walls again", t => {
  const { g, c, run } = solo(t);
  g.zoom(c, 1);
  assert.ok(c.god > 11);
  assert.ok(g.drain().some(e => e.e === "god"));
  g.fling(c, { x: 0, y: 9, z: 0 }, 1); assert.equal(c.flop, 0);
  g.setInput(c.id, { x: 0, y: 1, a: 0, p: 0, b: BTN.fire });
  const e = run(4), walls = e.filter(e => e.e === "wall");
  assert.ok(walls.length > 2, `${walls.length} walls`);
  assert.equal(c.cash >= walls.length * TYPES.wall.cost, true);
  const f = decode(encode(g, new Map(), true));
  assert.deepEqual(f.gone.sort((a, b) => a - b), [...g.gone].sort((a, b) => a - b));
  assert.ok(f.cats[0].fl & 128);
  assert.ok(!walls.some(w => STATIC[w.i][6] === "floor"));
  run(12); assert.equal(c.god, 0);
  const p = c.body.translation(); assert.ok(p.y > 0 && Math.abs(p.x) < 13 && Math.abs(p.z) < 9);
  g.build(); assert.equal(g.gone.size, 0);
});
test("bot rounds finish, reset, and never go out of bounds", t => {
  const g = new Flat(RAPIER, { rng: seeded(9), fill: 6 });
  t.after(() => g.free());
  g.syncBots();
  let broke = 0, n = 0;
  while (g.round < 2) {
    g.step(); n++;
    assert.ok(n * TICK < 160, "round never ended");
    for (const e of g.drain()) if (e.e === "break") broke++;
    for (const c of g.cats.values()) { const p = c.body.translation(); assert.ok(Math.abs(p.x) < 13.2 && Math.abs(p.z) < 9.2 && p.y > -2.2 && p.y < 12.2, JSON.stringify(p)); }
  }
  assert.ok(broke > 40, `only ${broke} things broke`);
  assert.ok(g.props.size >= PROPS.length);
  assert.ok([...g.cats.values()].every(c => c.cash === 0));
});

test("hostile input is clamped", t => {
  const { g, c, run } = solo(t);
  for (const v of [1e308, NaN, "9", null, {}, [], Infinity, undefined]) { g.setInput(c.id, { x: v, y: v, a: v, p: v, b: v }); run(0.1); }
  const p = c.body.translation();
  assert.ok([p.x, p.y, p.z, c.yaw, c.pitch].every(Number.isFinite));
  g.setFill("lots"); assert.equal(g.fill, 1);
  assert.equal(cleanName("  a\u202Eb\u0000\n c  "), "ab c");
  assert.equal(cleanName("\u200B"), "Cat");
});

test("frames survive the wire, and a quiet flat costs almost nothing", t => {
  const { g, c, run } = solo(t);
  for (let i = 0; i < 300; i++) {
    const r = seeded(i), q = [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...q), u = q.map(v => v / l);
    const w = unpackQuat(packQuat({ x: u[0], y: u[1], z: u[2], w: u[3] }));
    assert.ok(Math.abs(u.reduce((s, v, k) => s + v * w[k], 0)) > 0.9999);
  }
  Object.assign(c, { gun: 1, ammo: 55.2, cash: 123456 });
  c.yaw = 2; c.pitch = -0.7;
  const sent = new Map(), f = decode(encode(g, sent, true));
  assert.equal(f.props.length, g.props.size);
  assert.deepEqual([f.ph, f.cats[0].cash, f.cats[0].ammo, GUNS[f.cats[0].gun]], ["play", 123456, 56, "blower"]);
  assert.ok(Math.abs(f.cats[0].yaw - 2) < 1e-3 && Math.abs(f.cats[0].pitch + 0.7) < 1e-3);
  for (const p of f.props) { const o = g.props.get(p.id); assert.equal(p.k, o.k); assert.ok(Math.abs(p.p[0] - o.body.translation().x) < 1e-3); }
  run(3); encode(g, sent, false); run(TICK);
  assert.ok(encode(g, sent, false).byteLength < 120);
  assert.ok(Math.abs(Math.hypot(...Object.values(aim(1, 0.5))) - 1) < 1e-9);
});
