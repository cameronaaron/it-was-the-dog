// Starts the real server and plays over real WebSockets.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decode } from "../public/wire.js";

let port, server, state;
const sleep = ms => new Promise(r => setTimeout(r, ms));

before(async () => {
  // Two free ports: copies of wrangler started together otherwise race for the same debugger port.
  const probes = [createServer(), createServer()].map(s => s.listen(0, "127.0.0.1"));
  await Promise.all(probes.map(p => p.listening || once(p, "listening")));
  const [web, debug] = probes.map(p => p.address().port);
  for (const p of probes) p.close();
  port = web;
  state = await mkdtemp(join(tmpdir(), "dog-"));
  server = spawn("wrangler", ["dev", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(debug), "--persist-to", state, "--show-interactive-dev-session=false"],
    { env: { ...process.env, WRANGLER_SEND_METRICS: "false" }, stdio: "pipe" });
  let log = "";
  server.stdout.on("data", d => (log += d));
  server.stderr.on("data", d => (log += d));
  for (let i = 0; i < 150; i++) {
    if (await fetch(`http://127.0.0.1:${port}/`).then(r => r.ok, () => false)) return;
    await sleep(200);
  }
  throw new Error("server did not start:\n" + log);
});
after(async () => {
  server.kill("SIGTERM");
  await once(server, "exit");
  await rm(state, { recursive: true, force: true });
});

let n = 0;
async function player(room, { name = "p" + ++n, tok = `testtoken${String(++n).padStart(6, "0")}` } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?r=${room}`);
  ws.binaryType = "arraybuffer";
  const c = { ws, tok, last: {}, seen: [], props: new Map(), send: m => ws.send(typeof m === "string" ? m : JSON.stringify(m)) };
  ws.onmessage = e => { 
    if (e.data === "pong") return;
    if (typeof e.data === "string") { const m = JSON.parse(e.data); c.last[m.t] = m; c.seen.push(m); for (const x of m.e ?? []) if (x.e === "break" || x.e === "unbox") c.props.delete(x.id); return; }
    const f = c.last.s = decode(e.data);
    if (f.full) c.props.clear();
    for (const p of f.props) c.props.set(p.id, p);
  };
  ws.onclose = e => (c.closed = e.code);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  c.send({ t: "join", name, coat: 1, tok });
  return c;
}
async function until(what, fn, ms = 12000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) assert.fail("timed out waiting for: " + what);
    await sleep(15);
  }
}
const names = c => (c.last.r?.c ?? []).filter(p => !p.bot).map(p => p.name).sort();
const row = (c, id) => c.last.s?.cats.find(x => x.id === id);

const opts = { concurrency: true };
test("server", opts, async t => {
  await Promise.all([
    t.test("sockets that never join can't lock a room, and are closed", async () => {
      const silent = await Promise.all(Array.from({ length: 24 }, async () => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?r=MUTE`);
        await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
        return ws;
      }));
      // Only the server closes these. CLOSING counts: wrangler dev sends the close frame, but
      // leaves the connection itself open if the client never sent anything.
      const shut = () => silent.filter(ws => ws.readyState >= WebSocket.CLOSING).length;
      const a = await player("MUTE", { name: "ann" });
      await until("ann is in", () => names(a).join() === "ann");
      await until("one makes way", shut);
      assert.equal(shut(), 1, "only one makes way");
      await until("the rest are closed", () => shut() === 24, 20000);
      assert.equal(a.closed, undefined, "the player stays");
      a.ws.close();
    }),
    t.test("two players share a room, and each sees the other move", async () => {
      const a = await player("AAAA", { name: "ann" }), b = await player("AAAA", { name: "ben" });
      await until("both listed", () => names(a).join() === "ann,ben" && names(b).join() === "ann,ben");
      await until("play", () => b.last.s?.ph === "play");
      const id = a.last.w.id, [x0, , z0] = row(b, id).p;
      const t0 = Date.now();
      await until("ann to move on ben's screen", () => {
        // Furniture can block one direction, so take a quarter turn every 1.5 s.
        a.send({ t: "i", x: 0, y: 1, a: Math.atan2(-x0, -z0) + Math.floor((Date.now() - t0) / 1500) * Math.PI / 2, p: 0, b: 0 });
        return Math.hypot(row(b, id).p[0] - x0, row(b, id).p[2] - z0) > 1;
      });
      a.ws.close(); b.ws.close();
    }),
    t.test("rooms are separate", async () => {
      const a = await player("BBBB", { name: "ann" }), b = await player("CCCC", { name: "ben" });
      await until("rosters", () => a.last.r && b.last.r);
      await sleep(300);
      assert.deepEqual([names(a), names(b)], [["ann"], ["ben"]]);
      a.ws.close(); b.ws.close();
    }),
    t.test("everyone agrees on the wreckage, latecomers included", async () => {
      const a = await player("DDDD"), b = await player("DDDD");
      await until("the bots to break something", () => a.seen.flatMap(m => m.e ?? []).filter(e => e.e === "break").length > 2, 40000);
      const gone = a.seen.flatMap(m => m.e ?? []).filter(e => e.e === "break").map(e => e.id);
      const late = await player("DDDD");
      await until("the late frame", () => late.last.s?.n > 0 && late.props.size);
      const ids = c => [...c.props.keys()].sort((x, y) => x - y).join();
      await until("three identical flats", () => a.last.s.n === late.last.s.n && b.last.s.n === late.last.s.n && ids(a) === ids(late) && ids(b) === ids(late), 8000);
      assert.ok(gone.every(id => !late.props.has(id)));
      for (const [id, p] of late.props) assert.ok(Math.hypot(...p.p.map((v, i) => v - a.props.get(id).p[i])) < 0.02, p.k);
      for (const c of [a, b, late]) c.ws.close();
    }),
    t.test("leaving frees the seat; reloading keeps it", async () => {
      const a = await player("FFFF", { name: "ann" }), b = await player("FFFF", { name: "ben" });
      await until("both", () => names(a).length === 2);
      const id = b.last.w.id;
      b.ws.close();
      await sleep(500);
      const b2 = await player("FFFF", { name: "ben", tok: b.tok });
      await until("welcome back", () => b2.last.w);
      assert.equal(b2.last.w.id, id);
      b2.ws.close();
      await until("ben gone", () => names(a).join() === "ann", 14000);
      a.ws.close();
    }),
    t.test("the same seat opened twice keeps the newest", async () => {
      const a = await player("GGGG"), b = await player("GGGG", { tok: a.tok });
      await until("old one closed", () => a.closed);
      assert.equal(a.closed, 4001);
      await until("new one playing", () => b.last.s);
      assert.equal(names(b).length, 1);
      b.ws.close();
    }),
    t.test("the ninth player is told the room is full", async () => {
      const all = [];
      for (let i = 0; i < 8; i++) all.push(await player("HHHH"));
      await until("eight", () => names(all[0]).length === 8);
      const late = await player("HHHH");
      await until("refusal", () => late.closed);
      assert.equal(late.closed, 4002);
      for (const c of all) c.ws.close();
    }),
    t.test("junk does not hurt the room", async () => {
      const a = await player("JJJJ"), bad = await player("JJJJ");
      await until("start", () => a.last.s && bad.last.w);
      for (const m of ["", "null", "[]", "{", "7", '"x"', "x".repeat(5000), { t: "i" }, { t: "i", x: "1e999", y: {}, b: [] },
        { t: "fill", n: "lots" }, { t: "i", x: 1, y: 1, a: "NaN", p: 1e308, b: 1e9 }, { t: "join", tok: 1 }, { t: "nope" }]) bad.send(m);
      for (let i = 0; i < 400; i++) bad.send({ t: "i", x: 1, y: 0, a: 0, p: 0, b: 63 });
      bad.ws.send(new Uint8Array([1, 2, 3]));
      const at = a.last.s.n;
      await until("game still ticking", () => a.last.s.n > at + 30);
      assert.equal(a.closed, undefined);
      a.ws.close(); bad.ws.close();
    }),
    t.test("bad room codes and plain requests are refused", async () => {
      const get = p => fetch(`http://127.0.0.1:${port}${p}`).then(r => r.status);
      assert.deepEqual(await Promise.all([get("/ws"), get("/ws?r=abc"), get("/ws?r=AAAA")]), [400, 400, 426]);
    }),
  ]);
});
