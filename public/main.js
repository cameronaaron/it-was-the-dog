import { View } from "./view.js";
import { decode } from "./wire.js";
import { TYPES, STATIC } from "./level.js";
import { BTN, FLAG, LEN, GOD } from "./sim.js";
import { COAT } from "./models.js";
import { play, blow, unlock, isMuted, setMuted } from "./sound.js";

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem("dog." + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem("dog." + k, v); } catch { /* storage is optional */ } },
};
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";   // no vowels, so no accidental words
const random = (n, set) => [...crypto.getRandomValues(new Uint32Array(n))].map(x => set[x % set.length]).join("");
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const money = n => "$" + n.toLocaleString("en-US");
const GUN_NAME = ["Paw", "Leaf blower", "Shotgun", "Bazooka"];

let ws, room = null, me = null, tok = null, lan = null, roster = null, tries = 0, heard = 0, asleep = false, retry = 0, fill = 4, caught = false;
const view = new View($("stage"), onEvent);
if (new URLSearchParams(location.search).has("debug")) globalThis.view = view;

// ---- things that get said -------------------------------------------------------

let capTimer;
function caption(big, small = "", ms = 1700) {
  const c = $("cap");
  clearTimeout(capTimer);
  c.children[0].textContent = big; c.children[1].textContent = small;
  c.classList.remove("pop"); void c.offsetWidth; if (big) c.classList.add("pop");
  if (ms) capTimer = setTimeout(() => caption("", "", 0), ms);
}
function feed(text) {
  const p = el("p", text), f = $("feed");
  f.append(p);
  while (f.children.length > 4) f.firstChild.remove();
  setTimeout(() => p.remove(), 5000);
}
const nm = id => (id === me ? "You" : view.roster.get(id)?.name ?? "Someone");
const pitchOf = id => 0.8 + ((view.roster.get(id)?.coat ?? 0) * 0.37 % 1) * 0.7;
function loud(p) {
  const m = view.cats.get(me)?.pos;
  return m ? Math.max(0, 1 - Math.hypot(p[0] - m.x, p[2] - m.z) / 17) ** 1.4 : 0.5;
}
const at = id => { const p = view.cats.get(id)?.pos; return p ? loud([p.x, p.y, p.z]) : 0.4; };
let combo = 0, comboAt = 0, thuds = 0;
function pop(p, amount, name, big) {
  const s = view.screen(...p) ?? [view.w / 2, view.h / 2], n = el("p", "+" + money(amount), big ? "big" : "");
  n.append(el("small", name));
  n.style.translate = `${Math.max(10, Math.min(view.w - 210, s[0] - 40))}px ${Math.max(90, Math.min(view.h - 90, s[1] - 20))}px`;
  $("pops").append(n);
  setTimeout(() => n.remove(), 1300);
  while ($("pops").children.length > 9) $("pops").firstChild.remove();
}

function onEvent(e, quiet) {
  if (!room) return;
  const mine = e.c === me;
  if (quiet) {          // catching up: keep the facts, skip the show
    if (e.e === "caught" && mine) caught = true;
    if (e.e === "ph" && e.ph === "intro") caught = false;
    if (e.e === "ph" && e.ph === "verdict") verdict(e);
    return;
  }
  switch (e.e) {
    case "break": {
      const t = TYPES[e.k];
      play("break", e.k, loud(e.p));
      if (mine && t.cost) {
        combo = performance.now() - comboAt < 1500 ? combo + 1 : 0; comboAt = performance.now();
        play("cash", 1 + Math.min(combo, 8) * 0.06, 0.8);
        pop(e.p, t.cost, t.name, t.cost >= 900);
      }
      if (e.k === "urn") caption(mine ? "You touched Uncle Dave" : "Uncle Dave is everywhere", mine ? "The note was very clear" : "", 2200);
      else if (t.cost >= 1400) feed(`${e.c ? nm(e.c) : "Physics"} destroyed: ${t.name}, ${money(t.cost)}`);
      break;
    }
    case "thud": if (performance.now() - thuds > 45) { thuds = performance.now(); play("thud", e.k, loud(e.p) * Math.min(1, e.f / 9)); } break;
    case "swat": case "jump": case "toss": play(e.e, 0, at(e.c)); break;
    case "shot": case "rocket": case "stab": case "flush": play(e.e, 0, Math.max(0.25, at(e.c))); break;
    case "empty": if (mine) { play("empty"); caption("", `Out of ${GUN_NAME[e.g].toLowerCase()}`, 1000); } break;
    case "boom": play("boom", 0, Math.max(0.35, loud(e.p))); break;
    case "meow": play("meow", pitchOf(e.c), Math.max(0.2, at(e.c))); break;
    case "ow": play("ow", pitchOf(e.c), at(e.c)); if (mine) navigator.vibrate?.(60); break;
    case "cuke": play("cuke", pitchOf(e.c), Math.max(0.3, at(e.c))); if (mine) caption("CUCUMBER", "", 1300); else feed(`${nm(e.c)} saw a cucumber`); break;
    case "flip": play("flip", 0, 0.7); break;
    case "deposit": caption("There goes the deposit", "", 2000); break;
    case "unbox":
      play("unbox", 0, at(e.c));
      if (mine) caption(e.g === 9 ? "It was a bomb" : GUN_NAME[e.g] + "!", e.g === 9 ? "Read the label next time" : ["", "Hold to blow. Aim down to fly", "Aim down to leave", "For the piano"][e.g] + (e.g ? touch ? ". It's on your back: press FIRE" : ". It's on your back: click to fire" : ""), 2600);
      else if (e.g === 3) feed(`${nm(e.c)} has a bazooka`);
      else if (e.g === 9) feed(`${nm(e.c)} opened the wrong parcel`);
      break;
    case "caught": {
      const why = { gun: `holding a ${GUN_NAME[e.g].toLowerCase()}`, held: "with something in its mouth", moved: e.by && view.roster.has(e.by) ? `moving (framed by ${e.by === me ? "you" : nm(e.by)})` : "moving" }[e.why];
      play("caught", 0, mine ? 1 : 0.4);
      if (mine) { caught = true; caption("BUSTED", `Caught ${why}. ${e.fine ? money(e.fine) + " fine." : ""} You may as well take someone down with you.`, 3200); } else feed(`${nm(e.c)} was caught ${why}`);
      break;
    }
    case "squeak": play("squeak", 0, loud(e.p)); break;
    case "god": play("god", 0, mine ? 1 : 0.7); if (mine) caption("YOU ARE GOD", touch ? "Hold FIRE to smite. Walls count." : "Click to smite. Walls count.", 2800); else caption(`${nm(e.c)} is god now`, "Run", 2200); break;
    case "ungod": play("ungod", 0, mine ? 1 : 0.4); if (mine) caption("", "You are a cat again", 1500); break;
    case "smite": play("smite", 0, Math.max(0.35, loud(e.p))); break;
    case "wall": {
      const s = STATIC[e.i];
      if (performance.now() - thuds > 60) { thuds = performance.now(); play("wall", 0, Math.max(0.3, loud(s))); }
      if (mine) pop([s[0], s[1], s[2]], TYPES[e.k].cost, TYPES[e.k].name, TYPES[e.k].cost >= 900);
      break;
    }
    case "heard": if (mine) caption("", "Bean heard you", 1500); break;
    case "found": if (mine) feed("You found Bean. Bean is moving."); break;
    case "ph": phase(e); break;
  }
  if (e.e === "stab") { if (mine) caption("STABBED", e.fee ? `Vet bill: ${money(e.fee)}` : "By a vacuum cleaner", 1500); else feed(`The robot got ${nm(e.c)}`); }
}
function phase(e) {
  if (e.ph === "intro") { caught = false; $("bill").hidden = true; caption("", "", 0); }
  if (e.ph === "play") { play("go"); caption("Break everything", "", 1600); }
  if (e.ph === "keys") { play("keys"); setTimeout(() => play("keys"), 1900); setTimeout(() => play("keys"), 3800); caption("KEYS IN THE DOOR", touch ? "DROP the weapon. Sit still." : "Drop the weapon (Q). Sit still.", 4500); }
  if (e.ph === "watch") { play("door"); caption("ACT NATURAL", "", 2200); }
  if (e.ph === "verdict") { verdict(e); play(e.rows[0]?.id === me ? "win" : "caught", 0, 0.8); }
}

function verdict(v) {
  const b = $("bill"), list = el("ol"), dog = !v.blamed;
  if (document.pointerLockElement) document.exitPointerLock();
  b.replaceChildren(el("h2", dog ? "It was the dog" : `It was ${view.roster.get(v.blamed)?.name ?? "someone"}`),
    el("p", v.house > 0.5 ? "There is no longer a flat to ground anyone in." : dog ? "Everyone looked so innocent. The dog, who was asleep, is grounded." : v.blamed === me ? "You had one job. Two jobs." : "Bad cat. The dog is acquitted on all charges."), list);
  v.rows.forEach((r, i) => {
    const li = el("li", undefined, r.id === me ? "me" : ""), name = el("span", `${i + 1}. ${view.roster.get(r.id)?.name ?? "Cat"}`);
    if (r.caught) name.append(el("mark", "busted, half off"));
    li.append(name, el("b", money(r.cash)), el("small", r.top.length ? r.top.map(([k, n, c]) => `${n > 1 ? n + " x " : ""}${TYPES[k].name} ${money(c)}`).join(", ") : "Broke nothing. Suspicious."));
    list.append(li);
  });
  b.append(Object.assign(el("p", "Total damage " + money(v.total) + ". "), { id: "tot" }));
  $("tot").append(Object.assign(el("span"), { id: "next" }));
  b.hidden = false;
}

// ---- network ----------------------------------------------------------------------

function enter(code) {
  room = code;
  view.stopShow();
  tok ??= random(20, "abcdefghijklmnopqrstuvwxyz0123456789");
  history.replaceState(null, "", "/?r=" + code);
  document.body.classList.remove("home");
  document.activeElement?.blur();
  $("codeout").textContent = $("pcode").textContent = code;
  $("oops").textContent = "";
  caption("Breaking in", "", 0);
  connect();
}
function connect() {
  clearTimeout(retry);
  const s = ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?r=${room}`);
  s.binaryType = "arraybuffer";
  heard = performance.now();
  s.onopen = () => s.send(JSON.stringify({ t: "join", name: $("name").value.trim() || (coat > 7 ? COAT[coat][3] : $("name").placeholder), coat, tok }));
  s.onmessage = ({ data }) => {
    if (s !== ws) return;
    heard = performance.now();
    if (data === "pong") return;
    if (typeof data !== "string") { asleep = false; return view.push(decode(data)); }
    const m = JSON.parse(data);
    if (m.t === "e") view.tell(m.n, m.e);
    else if (m.t === "r") { roster = m; view.setRoster(m); fill = m.fill; $("fill").textContent = fill; }
    else if (m.t === "zzz") { asleep = true; caption("Cat nap", "Press anything to wake the flat", 0); }
    else if (m.t === "w") {
      me = m.id; lan = m.lan; tries = 0; last = "";
      view.reset(); view.me = me; view.fresh = true;
      $("bill").hidden = true;
      caption("", "", 0);
      linkUp();
      if (document.hidden) tell({ t: "away" });
    }
  };
  s.onclose = e => {
    if (s !== ws || !room) return;
    if (e.code === 4002) return home("That flat is full. Eight cats is plenty.");
    if (e.code === 4001) return home("This cat is being played in another tab.");
    if (tries >= 8) return home("Lost the server. It wasn't us. It was the dog.");
    caption("Lost connection", "Clawing our way back", 0);
    retry = setTimeout(connect, Math.min(8000, 300 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
  };
}
const tell = m => ws?.readyState === 1 && ws.send(typeof m === "string" ? m : JSON.stringify(m));
setInterval(() => {
  if (!room) return;
  tell("ping");
  if (ws?.readyState === 1 && !document.hidden && performance.now() - heard > 13000) { const s = ws; ws = null; s.close(); tries++; connect(); }
}, 5000);
function home(why = "") {
  room = null; me = null; roster = null;
  const s = ws; ws = null; s?.close();
  if ($("panel").open) $("panel").close();
  if (document.pointerLockElement) document.exitPointerLock();
  blow(false);
  history.replaceState(null, "", "/");
  document.body.classList.add("home"); document.body.classList.remove("over");
  $("oops").textContent = why; $("bill").hidden = true; $("labels").replaceChildren(); labels.clear(); arrows.clear();
  invited(null);
  view.startShow();
}

// ---- controls ------------------------------------------------------------------------

const keys = new Set(), stick = { id: null, x: 0, y: 0 }, drag = { id: null }, held = new Set();
let last = "", sentAt = 0, touch = matchMedia("(pointer: coarse)").matches, loose = false;
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const KEY = { Space: "jump", ShiftLeft: "run", ShiftRight: "run", KeyE: "grab", KeyQ: "drop", KeyF: "meow", KeyJ: "fire" };

function sendInput(force) {
  if (!me) return;
  let x = stick.x, y = -stick.y, b = 0;
  for (const k of keys) { if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; } if (KEY[k]) b |= BTN[KEY[k]]; }
  for (const k of held) b |= BTN[k];
  if (Math.hypot(stick.x, stick.y) > 0.97) b |= BTN.run;
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  const m = JSON.stringify({ t: "i", x: +x.toFixed(1), y: +y.toFixed(1), b, a: +view.look.yaw.toFixed(2), p: +view.look.pitch.toFixed(2) });
  const now = performance.now(), head = s => s.slice(0, s.indexOf(',"a"'));
  if (!force && (m === last || (head(m) === head(last) && now - sentAt < 45))) return;     // buttons go at once, aim waits its turn
  last = m; sentAt = now;
  tell(m);
}
function letGo() { keys.clear(); held.clear(); stick.id = drag.id = null; stick.x = stick.y = 0; knobTo(); sendInput(); }
function turn(dx, dy, k) {
  view.look.yaw = (view.look.yaw - dx * k) % (Math.PI * 2);
  view.look.pitch = Math.max(-1.45, Math.min(1.2, view.look.pitch - dy * k));
}
addEventListener("keydown", e => {
  unlock();
  if (!room || $("panel").open || e.metaKey || e.ctrlKey || e.altKey) return;
  if (!MOVE[e.code] && !KEY[e.code]) return;
  if (e.target.closest?.("button")) e.target.blur();
  e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code); sendInput(asleep);
});
addEventListener("keyup", e => { if (keys.delete(e.code)) sendInput(); });
addEventListener("blur", letGo);
document.addEventListener("visibilitychange", () => { if (!me) return; if (document.hidden) { letGo(); blow(false); tell({ t: "away" }); } else sendInput(true); });

const stage = $("stage");
async function lockOn() {
  if (touch || !room || document.pointerLockElement) return;
  try { await stage.requestPointerLock(); } catch { refused(); }
}
// Browsers refuse for about a second after Esc, so try again shortly. If the mouse was never
// captured on this page, this place doesn't allow it at all, and the mouse steers uncaptured.
let captured = false, again = 0, refusals = 0;
function refused() {
  clearTimeout(again);
  if (!captured) loose = true;
  else if (refusals++ < 5) again = setTimeout(() => $("panel").open || lockOn(), 350);
  else refusals = 0;
}
document.addEventListener("pointerlockerror", refused);
$("lock").onclick = () => { unlock(); lockOn(); };
document.addEventListener("pointerlockchange", () => { if (document.pointerLockElement) { captured = true; refusals = 0; } else letGo(); });
addEventListener("mousemove", e => { if (room && !touch && !$("panel").open && (document.pointerLockElement || loose)) turn(e.movementX, e.movementY, 0.0024); });
stage.addEventListener("pointerdown", e => {
  if (!me) return;
  e.preventDefault();
  if (e.pointerType === "mouse") {
    if (!document.pointerLockElement && !loose) return void lockOn();
    held.add(e.button === 2 ? "grab" : "fire"); return sendInput(asleep);
  }
  if (asleep) sendInput(true);
  stage.setPointerCapture(e.pointerId);
  if (e.clientX < innerWidth * 0.45 && stick.id === null) {
    Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY });
    Object.assign($("stick").style, { left: e.clientX + "px", bottom: innerHeight - e.clientY + "px" });
  } else if (drag.id === null) Object.assign(drag, { id: e.pointerId, x: e.clientX, y: e.clientY });
});
const knob = $("stick").firstElementChild, knobTo = () => (knob.style.transform = `translate(${stick.x * 42}px, ${stick.y * 42}px)`);
addEventListener("pointermove", e => {
  if (e.pointerId === stick.id) { const x = (e.clientX - stick.ox) / 52, y = (e.clientY - stick.oy) / 52, l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l; knobTo(); sendInput(); }
  else if (e.pointerId === drag.id) { turn(e.clientX - drag.x, e.clientY - drag.y, 0.0075); drag.x = e.clientX; drag.y = e.clientY; }
});
for (const t of ["pointerup", "pointercancel"]) addEventListener(t, e => {
  if (e.pointerType === "mouse") { held.delete("fire"); held.delete("grab"); sendInput(); }
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $("stick").removeAttribute("style"); knobTo(); sendInput(); }
  if (e.pointerId === drag.id) drag.id = null;
});
stage.addEventListener("contextmenu", e => e.preventDefault());
for (const k of ["fire", "jump", "grab", "drop", "meow"]) {
  const b = $("t" + k), set = on => { if (on) held.add(k); else held.delete(k); b.classList.toggle("on", on); sendInput(asleep && on); };
  // Dragging off a button also aims, so one thumb can steer and shoot.
  b.addEventListener("pointerdown", e => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); if (drag.id === null) Object.assign(drag, { id: e.pointerId, x: e.clientX, y: e.clientY }); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, () => held.has(k) && set(false));
  b.addEventListener("contextmenu", e => e.preventDefault());
}
addEventListener("pointerdown", e => { unlock(); if (e.pointerType === "touch" && !touch) { touch = true; how(); } }, true);
function how() {
  document.body.classList.toggle("touch", touch);
  $("how").replaceChildren(...(touch ? [["Left thumb", "Move. Push to the edge to run"], ["Right thumb", "Look around"], ["Buttons", "Swat or shoot, jump, grab and throw, drop the weapon, meow"]]
    : [["Mouse", "Look. Click to swat or shoot"], ["WASD, Space", "Move and jump. Shift to run, brakes not included"], ["E or right click", "Open a box, or pick something up in your teeth and throw it"], ["Q, F", "Drop the weapon. Meow"]]).flatMap(([a, b]) => [el("dt", a), el("dd", b)]));
}

// ---- menus -----------------------------------------------------------------------------

let coat = +(store.get("coat") ?? Math.floor(Math.random() * COAT.length));
if (!COAT[coat]) coat = 0;
function pickCoat(n) { coat = n; store.set("coat", n); $("coatname").textContent = COAT[n][3]; [...$("coats").children].forEach((b, i) => b.setAttribute("aria-pressed", i === n)); }
COAT.forEach(([a, , c, name], i) => { const b = el("button"); b.type = "button"; b.style.setProperty("--a", a); b.style.setProperty("--c", c === a ? COAT[i][1] : c); b.setAttribute("aria-label", name); b.onclick = () => pickCoat(i); $("coats").append(b); });
pickCoat(coat);
$("name").value = store.get("name") ?? "";
// Nobody who skips the box should end up in a flat with three other cats called Cat.
const NAMES = ["Biscuit", "Tax Evasion", "Soup", "Big Linda", "Croissant", "Dr Meow", "Regret", "Beans", "Sir Knocks", "Evidence", "Gravy", "Small Greg"];
$("name").placeholder = NAMES[Math.floor(Math.random() * NAMES.length)];
let invite = null;
function invited(code) { invite = code; $("play").textContent = code ? `Break into flat ${code}` : "Start a flat"; $("joinrow").hidden = !!code; $("newroom").hidden = !code; }
const newCode = () => random(4, LETTERS), ready = () => { store.set("name", $("name").value.trim()); unlock(); };
$("start").onsubmit = e => { e.preventDefault(); if (document.activeElement === $("code") && $("code").value) return $("join").click(); ready(); enter(invite ?? newCode()); };
$("newroom").onclick = () => { ready(); enter(newCode()); };
$("join").onclick = () => {
  const code = $("code").value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) { $("oops").textContent = "Codes are four letters."; return $("code").focus(); }
  ready(); enter(code);
};
function linkUp() { const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname); $("link").value = `${local && lan ? lan : location.origin}/?r=${room}`; }
const soundLabel = () => ($("sound").textContent = isMuted() ? "Sound is off" : "Sound is on");
$("menu").onclick = () => { letGo(); soundLabel(); $("copy").textContent = "Copy"; if (document.pointerLockElement) document.exitPointerLock(); $("panel").showModal(); };
$("close").onclick = () => { $("panel").close(); lockOn(); };
$("panel").addEventListener("click", e => { if (e.target === $("panel")) $("panel").close(); });
$("leave").onclick = () => { tok = null; home(); };
$("sound").onclick = () => { unlock(); setMuted(!isMuted()); soundLabel(); };
$("link").onfocus = () => $("link").select();
$("copy").onclick = async () => {
  $("link").select();
  // Browsers only allow the clipboard on https and localhost; on wifi play the link is selected instead.
  const ok = await (navigator.clipboard?.writeText($("link").value).then(() => true, () => false)) ?? false;
  $("copy").textContent = ok ? "Copied" : "Now copy it";
};
for (const [id, d] of [["less", -1], ["more", 1]]) $(id).onclick = () => tell({ t: "fill", n: Math.min(8, Math.max(1, fill + d)) });

// ---- the loop ------------------------------------------------------------------------------

const labels = new Map(), rows = new Map();
let before = performance.now(), hudAt = 0;
function nameTags(s) {
  for (const [id, l] of labels) if (!s.cats.some(c => c.id === id)) { l.remove(); labels.delete(id); }
  for (const c of s.cats) {
    if (c.id === me) continue;
    let l = labels.get(c.id);
    if (!l) { labels.set(c.id, l = el("b")); $("labels").append(l); }
    const r = view.roster.get(c.id), hidden = r?.pet === "bean" && Math.hypot(c.p[0] - view.eye?.x, c.p[2] - view.eye?.z) > 3.5, p = r && !hidden && view.screen(c.p[0], c.p[1] + (c.fl & FLAG.god ? 2 : 1.05), c.p[2]);   // a name tag would rather give Bean away
    l.hidden = !p;
    if (p) { const t = r.name + (r.away ? " (napping)" : ""); if (l.textContent !== t) l.textContent = t; l.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`; }
  }
}
// An arrow over every box, because a box looks like everything else.
const arrows = new Map();
function boxTags(s) {
  for (const [id, l] of arrows) if (s.ph !== "play" || !view.props.has(id)) { l.remove(); arrows.delete(id); }
  if (s.ph !== "play") return;
  for (const o of view.props.values()) if (o.k === "parcel") {
    let l = arrows.get(o.id);
    if (!l) { arrows.set(o.id, l = el("b", "Box \u25BC", "box")); $("labels").append(l); }
    const p = view.screen(o.b[0], o.b[1] + 0.55, o.b[2]);
    l.hidden = !p;
    if (p) l.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`;
  }
}
function hud(s) {
  const mine = s.cats.find(c => c.id === me), sec = Math.ceil(s.left);
  $("time").textContent = s.ph === "play" ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : s.ph === "keys" || s.ph === "watch" ? sec : "";
  $("what").textContent = s.ph === "play" ? "until the owner is back" : s.ph === "keys" ? "drop the weapon" : s.ph === "watch" ? "don't move" : "";
  $("clock").classList.toggle("hurry", s.ph === "keys" || s.ph === "watch" || (s.ph === "play" && s.left < 20));
  $("note").hidden = s.ph !== "intro";
  document.body.classList.toggle("over", s.ph === "verdict");
  if ($("next")) $("next").textContent = `New flat in ${sec}.`;
  if (s.ph !== "verdict") $("bill").hidden = true;
  const order = [...s.cats].sort((a, b) => b.cash - a.cash);
  $("board").replaceChildren(...order.map(c => {
    const r = view.roster.get(c.id);
    let li = rows.get(c.id);
    if (!li) { li = el("li"); li.append(el("span"), el("b")); rows.set(c.id, li); }
    li.className = c.id === me ? "me" : ""; li.style.setProperty("--a", COAT[r?.coat ?? 0][0]);
    li.children[0].textContent = r?.name ?? ""; li.children[1].textContent = money(c.cash);
    return li;
  }));
  for (const id of rows.keys()) if (!s.cats.some(c => c.id === id)) rows.delete(id);
  if (!mine) return;
  const gun = mine.gun, god = mine.fl & FLAG.god;
  $("gun").className = gun ? "" : "paw"; $("gun").children[0].textContent = god ? "Everything" : mine.fl & FLAG.held ? "Teeth" : GUN_NAME[gun];
  $("gun").querySelector("i").style.width = (gun ? mine.ammo / [1, 100, 6, 3][gun] * 100 : 0) + "%";
  $("zoom").hidden = !(god || (s.ph === "play" && mine.zoom > 0.02));
  $("zoom").className = god ? "god" : ""; $("zoom").children[0].textContent = god ? `GOD ${Math.ceil(mine.zoom * GOD)}` : "Hamster rage";
  $("zoom").querySelector("i").style.width = mine.zoom * 100 + "%";
  $("tfire").textContent = god ? "SMITE" : mine.fl & FLAG.held ? "THROW" : gun ? "FIRE" : "SWAT";
  $("lock").hidden = touch || loose || !!document.pointerLockElement || $("panel").open || s.ph === "verdict";
  const early = s.ph === "play" && LEN.play - s.left < 26;
  let box = 9;
  for (const o of view.props.values()) if (o.k === "parcel") box = Math.min(box, Math.hypot(o.b[0] - mine.p[0], o.b[1] - mine.p[1], o.b[2] - mine.p[2]));
  const rodent = s.ph === "play" && view.eye && view.hamsterNear(view.eye);
  $("hint").textContent = god ? "" : rodent ? "HAMSTER. Get it. Run!" : s.ph === "play" && box < 2.6 && !(mine.fl & FLAG.held) ? (touch ? "GRAB" : gun ? "E" : "E or click") + (gun ? " to swap weapons" : " to open the box") : mine.fl & FLAG.held ? (touch ? "THROW it" : "Click to throw") : s.ph === "watch" && caught ? "Go on, shove an innocent one" : s.ph === "keys" && gun ? (touch ? "DROP the weapon!" : "Press Q to drop the weapon!")
    : early && mine.broke === 0 ? (touch ? "Go to something nice. SWAT it onto the floor." : "WASD to move, Space to jump. Click to swat nice things onto the floor.")
    : early && !gun ? "Boxes have weapons in them. Follow the arrows." : early ? (touch ? "GRAB things to throw them" : "E picks things up. Shift runs.") : s.ph === "play" && s.left < 88 && s.left > 76 ? "Chase a hamster to become god" : s.ph === "play" && s.left < 62 && s.left > 52 ? (touch ? "MEOW and Bean comes to help" : "Press F to meow. Bean comes to help") : "";
  blow((mine.fl & FLAG.firing) > 0);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (room) sendInput();
  view.frame(now, dt);
  if (!room || !view.now?.cats) return;
  if (view.fresh) { const c = view.now.cats.find(c => c.id === me); if (c) { view.look.yaw = c.yaw; view.look.pitch = -0.15; view.fresh = false; } }
  nameTags(view.now);
  boxTags(view.now);
  if (now - hudAt > 90) { hudAt = now; hud(view.now); }
}

// A reload gets the same cat back. The key only touches storage while the page is
// closing, so a duplicated tab becomes a second player instead of stealing the seat.
const SEAT = "dog.seat";
addEventListener("pagehide", () => { if (room) try { sessionStorage.setItem(SEAT, JSON.stringify({ room, tok })); } catch { /* storage is optional */ } });
addEventListener("pageshow", e => { if (e.persisted) { try { sessionStorage.removeItem(SEAT); } catch { /* storage is optional */ } if (room) connect(); } });
const asked = new URLSearchParams(location.search).get("r")?.toUpperCase();
let seat = null;
try { seat = JSON.parse(sessionStorage.getItem(SEAT)); sessionStorage.removeItem(SEAT); } catch { /* storage is optional */ }
how();
view.startShow();
if (/^[A-Z]{4}$/.test(asked ?? "")) { if (seat?.room === asked) { tok = seat.tok; enter(asked); } else invited(asked); }
requestAnimationFrame(frame);
