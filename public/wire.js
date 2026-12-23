// The binary frame sent 30 times a second. Only things that moved are in it,
// so a quiet flat costs almost nothing and a rocket costs a few kilobytes.
import { TYPE_IDS } from "./level.js";
import { PHASES, FLAG, GOD } from "./sim.js";

const HEAD = 34, CAT = 28, PROP = 13, SCALE = 1500, Q = 1023 / Math.SQRT2;
const TYPE_INDEX = Object.fromEntries(TYPE_IDS.map((k, i) => [k, i]));

// A rotation in 32 bits: drop the largest part, it can be worked out from the rest.
export function packQuat(q) {
  const v = [q.x, q.y, q.z, q.w];
  let m = 0;
  for (let i = 1; i < 4; i++) if (Math.abs(v[i]) > Math.abs(v[m])) m = i;
  const s = v[m] < 0 ? -1 : 1;
  let out = m;
  for (let i = 0; i < 4; i++) if (i !== m) out = out * 1024 + Math.max(0, Math.min(1023, Math.round((v[i] * s + Math.SQRT1_2) * Q)));
  return out;
}
export function unpackQuat(n) {
  const v = [0, 0, 0, 0], p = [n % 1024, Math.floor(n / 1024) % 1024, Math.floor(n / 1048576) % 1024], m = Math.floor(n / 1073741824);
  let sum = 0;
  for (let i = 3; i >= 0; i--) if (i !== m) { v[i] = p.shift() / Q - Math.SQRT1_2; sum += v[i] * v[i]; }
  v[m] = Math.sqrt(Math.max(0, 1 - sum));
  return v;
}

const i16 = n => Math.max(-32768, Math.min(32767, Math.round(n)));
function putPos(d, o, p) { d.setInt16(o, i16(p.x * SCALE)); d.setInt16(o + 2, i16(p.y * SCALE)); d.setInt16(o + 4, i16(p.z * SCALE)); }
const getPos = (d, o) => [d.getInt16(o) / SCALE, d.getInt16(o + 2) / SCALE, d.getInt16(o + 4) / SCALE];

// `sent` remembers what everyone has already been told about each object.
export function encode(flat, sent, full) {
  const list = [];
  for (const p of flat.props.values()) {
    const old = sent.get(p.id);
    if (!full && old?.still && p.body.isSleeping()) continue;
    const t = p.body.translation(), q = packQuat(p.body.rotation());
    const x = i16(t.x * SCALE), y = i16(t.y * SCALE), z = i16(t.z * SCALE), still = p.body.isSleeping();
    if (!full && old && old.x === x && old.y === y && old.z === z && old.q === q) { old.still = still; continue; }
    if (!full || !old) sent.set(p.id, { x, y, z, q, still });
    list.push([p, t, q]);
  }
  for (const id of sent.keys()) if (!flat.props.has(id)) sent.delete(id);

  const cats = [...flat.cats.values()], r = flat.robot, buf = new ArrayBuffer(HEAD + cats.length * CAT + list.length * PROP + (full ? flat.gone.size : 0)), d = new DataView(buf);
  d.setUint8(0, full ? 2 : 1);
  d.setUint32(1, flat.ticks);
  d.setUint8(5, PHASES.indexOf(flat.phase));
  d.setUint16(6, Math.max(0, Math.round(flat.left * 100)));
  d.setUint32(8, flat.total);
  putPos(d, 12, r.body.translation());
  d.setUint32(18, packQuat(r.body.rotation()));
  d.setInt16(22, i16(Math.atan2(Math.sin(r.yaw), Math.cos(r.yaw)) * 10000));
  d.setUint8(24, r.flip > 0 ? 1 : 0);
  d.setUint8(25, cats.length);
  d.setUint16(26, list.length);
  let o = HEAD;
  for (const c of cats) {
    const v = c.body.linvel();
    d.setUint16(o, c.id);
    putPos(d, o + 2, c.body.translation());
    d.setUint32(o + 8, packQuat(c.body.rotation()));
    d.setInt16(o + 12, i16(Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw)) * 10000));
    d.setInt16(o + 14, i16(c.pitch * 10000));
    d.setUint8(o + 16, (c.flop > 0 ? FLAG.flop : 0) | (c.ground ? FLAG.ground : 0) | (c.held ? FLAG.held : 0) | (c.caught ? FLAG.caught : 0) | (c.firing ? FLAG.firing : 0) | (c.away ? FLAG.away : 0) | (Math.hypot(v.x, v.z) > 5 ? FLAG.run : 0) | (c.god ? FLAG.god : 0));
    d.setUint8(o + 17, c.gun);
    d.setUint8(o + 18, Math.ceil(c.ammo));
    d.setUint8(o + 19, Math.min(255, c.broke));
    d.setUint32(o + 20, c.cash);
    d.setUint8(o + 24, Math.round((c.god ? c.god / GOD : c.zoom) * 250));
    o += CAT;
  }
  for (const [p, t, q] of list) {
    d.setUint16(o, p.id);
    d.setUint8(o + 2, TYPE_INDEX[p.k]);
    putPos(d, o + 3, t);
    d.setUint32(o + 9, q);
    o += PROP;
  }
  if (full) for (const i of flat.gone) d.setUint8(o++, i);       // which bits of the building are missing
  return buf;
}

export function decode(buf) {
  const d = new DataView(buf), f = {
    full: d.getUint8(0) === 2, n: d.getUint32(1), ph: PHASES[d.getUint8(5)], left: d.getUint16(6) / 100, total: d.getUint32(8),
    robot: { p: getPos(d, 12), q: unpackQuat(d.getUint32(18)), yaw: d.getInt16(22) / 10000, flip: d.getUint8(24) === 1 }, cats: [], props: [],
  };
  const cats = d.getUint8(25), props = d.getUint16(26);
  let o = HEAD;
  for (let i = 0; i < cats; i++, o += CAT) f.cats.push({
    id: d.getUint16(o), p: getPos(d, o + 2), q: unpackQuat(d.getUint32(o + 8)), yaw: d.getInt16(o + 12) / 10000, pitch: d.getInt16(o + 14) / 10000,
    fl: d.getUint8(o + 16), gun: d.getUint8(o + 17), ammo: d.getUint8(o + 18), broke: d.getUint8(o + 19), cash: d.getUint32(o + 20), zoom: d.getUint8(o + 24) / 250,
  });
  for (let i = 0; i < props; i++, o += PROP) f.props.push({ id: d.getUint16(o), k: TYPE_IDS[d.getUint8(o + 2)], p: getPos(d, o + 3), q: unpackQuat(d.getUint32(o + 9)) });
  f.gone = [];
  while (o < buf.byteLength) f.gone.push(d.getUint8(o++));
  return f;
}
