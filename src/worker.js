import { DurableObject } from "cloudflare:workers";
import RAPIER from "@dimforge/rapier3d";
import * as glue from "@dimforge/rapier3d/rapier_wasm3d_bg.js";
import wasm from "@dimforge/rapier3d/rapier_wasm3d_bg.wasm";
import { Flat, TICK, MAX_PLAYERS,  } from "../public/sim.js";
import { encode } from "../public/wire.js";

// Workers hand over compiled WASM, not a running instance, so the physics engine is
// started by hand. Rooms in one isolate share it, which is why worlds must be freed.
const engine = new WebAssembly.Instance(wasm, { "./rapier_wasm3d_bg.js": glue });
glue.__wbg_set_wasm(engine.exports);
engine.exports.__wbindgen_start?.();

const GRACE = 8_000;         // a reload keeps your crowns if you are back within this
const AFK = 20_000;          // a bot takes over from someone who stops playing
const SLEEP = 180_000;       // nobody has touched anything: stop the clock, let the room hibernate
const STALE = 100_000;       // hidden tabs may only ping once a minute, so be patient
const JOIN_BY = 10_000;      // the page joins as soon as it connects; anything slower is not a player
const MAX_SOCKETS = 24, MAX_MSG = 256, MSGS_PER_SEC = 90;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/ws") return new Response("Not found", { status: 404 });
    const room = url.searchParams.get("r") ?? "";
    if (!/^[A-Z]{4}$/.test(room)) return new Response("Bad room code", { status: 400 });
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    return env.ROOM.getByName(room).fetch(req);
  },
};

// One room, one match. Clients send intentions only; everything else is decided here.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.reset();
    // Waking from hibernation: sockets survive, memory does not. Seat everyone again.
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.id) this.seat(ws, a);
    }
  }

  reset() {
    this.game?.free();
    this.game = new Flat(RAPIER);
    this.sent = new Map();
    this.seats = new Map();      // player id -> { ws, tok, seen, gone }
    this.rate = new WeakMap();
    this.touched = Date.now();
  }

  seat(ws, a) {
    const p = this.game.addCat(a), now = Date.now();
    this.seats.set(p.id, { ws, tok: a.tok, born: now, seen: now, gone: 0 });
    return p.id;
  }

  async fetch() {
    // Silent sockets must never keep a player out, so when it's packed the longest-silent one goes.
    // There always is one: MAX_PLAYERS seats is well under MAX_SOCKETS.
    const open = this.ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN);
    if (open.length >= MAX_SOCKETS) this.silent()[0]?.ws.close(4004, "never joined");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ born: Date.now() });
    // An alarm, because the game clock isn't running if nobody has joined.
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + JOIN_BY);
    return new Response(null, { status: 101, webSocket: client });
  }

  // Connected but not joined, longest wait first.
  silent() {
    return this.ctx.getWebSockets()
      .filter(ws => ws.readyState === WebSocket.OPEN)
      .map(ws => ({ ws, ...ws.deserializeAttachment() }))
      .filter(a => !a.id)
      .sort((a, b) => a.born - b.born);
  }

  async alarm() {
    const now = Date.now(), waiting = this.silent();
    for (const a of waiting) if (now - a.born >= JOIN_BY) a.ws.close(4004, "never joined");
    const next = waiting.find(a => now - a.born < JOIN_BY);
    if (next) await this.ctx.storage.setAlarm(Math.max(next.born + JOIN_BY, now + 1000));   // in batches
  }

  webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MSG || this.flooding(ws)) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.t === "join") return this.join(ws, m);

    const id = ws.deserializeAttachment()?.id, seat = this.seats.get(id);
    if (!seat || seat.ws !== ws) return;
    const now = Date.now();
    if (m.t === "away") { seat.seen = 0; return this.game.setAway(id, true); }
    seat.seen = this.touched = now;
    this.game.setAway(id, false);
    if (m.t === "i") this.game.setInput(id, m);
    else if (m.t === "fill") this.game.setFill(m.n);
    this.start();
  }

  flooding(ws) {
    const s = Math.floor(Date.now() / 1000), r = this.rate.get(ws);
    if (r?.s === s) return ++r.n > MSGS_PER_SEC;
    this.rate.set(ws, { s, n: 1 });
    return false;
  }

  join(ws, m) {
    if (ws.deserializeAttachment()?.id) return;
    const tok = String(m.tok ?? "");
    if (!/^[a-z0-9]{12,32}$/.test(tok)) return ws.close(4000, "bad token");
    let id = [...this.seats].find(([, s]) => s.tok === tok)?.[0];
    if (id) {
      const s = this.seats.get(id), old = s.ws;
      Object.assign(s, { ws, gone: 0, born: Date.now(), seen: Date.now() });
      if (old !== ws) try { old.close(4001, "opened elsewhere"); } catch { /* already gone */ }
      this.game.setAway(id, false);
    } else {
      if (this.seats.size >= MAX_PLAYERS) return ws.close(4002, "room full");
      id = this.seat(ws, { name: m.name, coat: m.coat, tok });
    }
    this.game.syncBots();
    const c = this.game.cats.get(id);
    ws.serializeAttachment({ id, tok, name: c.name, coat: c.coat });
    this.send(ws, JSON.stringify({ t: "w", id, lan: this.env.LAN_URL ?? null }));
    this.send(ws, JSON.stringify(this.game.roster()));
    this.send(ws, encode(this.game, this.sent, true));      // latecomers see the mess as it is
    this.game.dirty = true;
    this.touched = Date.now();
    this.start();
  }

  webSocketClose(ws) {
    this.lost(ws);
    try { ws.close(); } catch { /* the runtime already answered */ }
  }
  webSocketError(ws) { this.lost(ws); }

  lost(ws) {
    for (const [id, s] of this.seats) if (s.ws === ws) {
      s.gone = Date.now();
      this.game.setAway(id, true);
    }
  }

  send(ws, data) {
    try { ws.send(data); } catch { this.lost(ws); }
  }

  start() {
    if (this.timer) return;
    this.last = Date.now();
    this.debt = 0;
    this.sweepAt = 0;
    this.timer = setInterval(() => this.beat(), TICK * 1000);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  beat() {
    const now = Date.now();
    this.debt = Math.min(this.debt + (now - this.last) / 1000, TICK * 5);
    this.last = now;
    if (now > this.sweepAt) {
      this.sweepAt = now + 1000;
      this.sweep(now);
      if (!this.timer) return;
    }
    let stepped = false;
    while (this.debt >= TICK) { this.debt -= TICK; this.game.step(); stepped = true; }
    if (!stepped) return;
    const g = this.game;
    if (g.dirty) this.broadcast(g.roster());
    const e = g.drain();
    if (e.length) this.broadcast({ t: "e", n: g.ticks, e });
    if (g.full) this.sent.clear();
    this.broadcast(encode(g, this.sent, g.full));
    g.full = false;
  }

  sweep(now) {
    for (const [id, s] of this.seats) {
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(s.ws)?.getTime() ?? 0;
      if (!s.gone && now - Math.max(heard, s.seen, s.born) > STALE) {
        this.lost(s.ws);
        try { s.ws.close(4003, "timed out"); } catch { /* already gone */ }
      }
      if (s.gone && now - s.gone > GRACE) { this.seats.delete(id); this.game.removeCat(id); this.game.syncBots(); }
      else if (!s.gone && now - s.seen > AFK) this.game.setAway(id, true);
    }
    if (!this.seats.size) { this.stop(); this.reset(); }
    else if (now - this.touched > SLEEP) { this.broadcast({ t: "zzz" }); this.stop(); }
  }

  broadcast(msg) {
    const text = msg instanceof ArrayBuffer ? msg : JSON.stringify(msg);
    for (const s of this.seats.values()) if (!s.gone) this.send(s.ws, text);
  }
}
