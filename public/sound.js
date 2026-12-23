// Every sound is made up on the spot. Nothing to download, nothing to license.
let ac, out, muted = false, blower;
try { muted = localStorage.getItem("dog.muted") === "1"; } catch { /* storage is optional */ }
export function unlock() {
  if (!ac) {
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    ac = new AC(); out = ac.createGain();
    out.connect(ac.createDynamicsCompressor()).connect(ac.destination);
    out.gain.value = muted ? 0 : 0.55;
  }
  if (ac.state !== "running") ac.resume();       // iPhones also say "interrupted"
}
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  if (out) out.gain.value = m ? 0 : 0.55;
  try { localStorage.setItem("dog.muted", m ? "1" : "0"); } catch { /* storage is optional */ }
}
let gain = 1;
const R = (a, b) => a + Math.random() * (b - a);
function tone({ type = "sine", from, to = from, t = 0, len = 0.15, vol = 0.4 }) {
  const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(from, at);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * gain), at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}
let buf;
const hiss = () => {
  if (!buf) { buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(); s.buffer = buf; return s;
};
function noise({ t = 0, len = 0.1, vol = 0.3, freq = 1500, to = freq, q = 1, type = "bandpass" }) {
  const s = hiss(), f = ac.createBiquadFilter(), g = ac.createGain(), at = ac.currentTime + t;
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, at); f.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(Math.max(0.0002, vol * gain), at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.5); s.stop(at + len + 0.02);
}
// A cat is a buzzy throat behind a mouth that opens and closes.
function voice({ pitch = 1, len = 0.55, top = 1.35, vol = 0.32, scream = false }) {
  const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), at = ac.currentTime, b = 420 * pitch;
  o.type = "sawtooth"; f.type = "bandpass"; f.Q.value = 3.5;
  o.frequency.setValueAtTime(b, at); o.frequency.linearRampToValueAtTime(b * top, at + len * 0.3); o.frequency.linearRampToValueAtTime(b * (scream ? 1.7 : 0.72), at + len);
  f.frequency.setValueAtTime(700, at); f.frequency.linearRampToValueAtTime(scream ? 2600 : 1900, at + len * 0.35); f.frequency.linearRampToValueAtTime(600, at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol * gain, at + 0.05); g.gain.setValueAtTime(vol * gain, at + len * 0.6); g.gain.linearRampToValueAtTime(0.0001, at + len);
  if (scream) { const l = ac.createOscillator(), a = ac.createGain(); l.frequency.value = 27; a.gain.value = 60; l.connect(a).connect(o.frequency); l.start(at); l.stop(at + len); }
  o.connect(f).connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}
const GLASSY = ["mug", "plate", "glass", "bottle", "vase", "urn", "photo", "mirror", "tank", "perfume", "tv", "blender", "microwave"];
const SFX = {
  break(k) {
    if (GLASSY.includes(k)) { noise({ len: 0.28, vol: 0.45, freq: 5200, to: 2600, q: 0.8 }); for (let i = 0; i < 6; i++) tone({ from: R(1900, 5200), t: R(0, 0.2), len: R(0.06, 0.2), vol: 0.09 }); }
    else if (k === "piano") for (const [i, f] of [98, 104, 139, 147, 208, 220, 311, 330, 466].entries()) tone({ type: "triangle", from: f, t: i * 0.018, len: 2.2, vol: 0.17 });
    else if (k === "guitar") for (const [i, f] of [82, 110, 147, 196, 233].entries()) tone({ type: "sawtooth", from: f, to: f * 0.9, t: i * 0.03, len: 0.9, vol: 0.1 });
    else if (k === "melon" || k === "cake") { noise({ len: 0.2, vol: 0.6, freq: 420, to: 160, q: 0.7 }); tone({ from: 190, to: 60, len: 0.16, vol: 0.4 }); }
    else { noise({ len: 0.24, vol: 0.55, freq: 900, to: 300, q: 0.7 }); tone({ type: "triangle", from: 170, to: 55, len: 0.2, vol: 0.45 }); for (let i = 0; i < 3; i++) noise({ t: 0.06 + R(0, 0.2), len: 0.05, vol: 0.25, freq: R(700, 1700) }); }
  },
  thud(k) { if (k === "duck") tone({ type: "square", from: 900, to: 1500, len: 0.09, vol: 0.1 }); else { tone({ from: 140, to: 60, len: 0.09, vol: 0.28 }); noise({ len: 0.04, vol: 0.14, freq: 900 }); } },
  cash(n) { [1319, 1760].forEach((f, i) => tone({ type: "square", from: f * n, t: 0.05 + i * 0.06, len: 0.11, vol: 0.05 })); },
  swat() { noise({ len: 0.1, vol: 0.2, freq: 700, to: 2600, q: 2 }); },
  toss() { noise({ len: 0.18, vol: 0.2, freq: 400, to: 1800, q: 2 }); },
  jump() { tone({ from: 260, to: 520, len: 0.1, vol: 0.09 }); },
  shot() { noise({ len: 0.3, vol: 1, freq: 1500, to: 160, q: 0.4, type: "lowpass" }); tone({ from: 160, to: 38, len: 0.25, vol: 0.8 }); tone({ type: "square", from: 500, to: 320, t: 0.32, len: 0.03, vol: 0.07 }); tone({ type: "square", from: 420, to: 600, t: 0.42, len: 0.03, vol: 0.07 }); },
  rocket() { noise({ len: 0.7, vol: 0.5, freq: 380, to: 2200, q: 0.6 }); },
  boom() { tone({ from: 105, to: 26, len: 1, vol: 1 }); noise({ len: 0.8, vol: 1, freq: 900, to: 70, q: 0.4, type: "lowpass" }); },
  meow(p) { voice({ pitch: p, len: R(0.4, 0.7) }); },
  ow(p) { voice({ pitch: p * 1.3, len: 0.3, top: 1.6, vol: 0.26 }); },
  cuke(p) { voice({ pitch: p * 1.5, len: 1.1, scream: true, vol: 0.4 }); tone({ from: 300, to: 1900, len: 0.4, vol: 0.12 }); },
  stab() { noise({ len: 0.12, vol: 0.4, freq: 6000, to: 3000, q: 5 }); tone({ from: 2600, to: 3300, len: 0.28, vol: 0.1 }); },
  flip() { tone({ type: "square", from: 700, to: 180, len: 0.5, vol: 0.09 }); },
  unbox() { noise({ len: 0.16, vol: 0.35, freq: 2400, to: 900 }); [523, 784, 1047].forEach((f, i) => tone({ type: "square", from: f, t: 0.08 + i * 0.07, len: 0.12, vol: 0.09 })); },
  squeak() { tone({ type: "sine", from: R(1900, 2400), to: R(3000, 3600), len: 0.07, vol: 0.16 }); tone({ type: "sine", from: 3300, to: 2300, t: 0.08, len: 0.06, vol: 0.12 }); },
  god() { [131, 196, 262, 330, 392, 523, 659, 784].forEach((f, i) => { tone({ type: "sawtooth", from: f, t: i * 0.05, len: 1.6 - i * 0.05, vol: 0.06 }); tone({ from: f * 2, t: 0.4, len: 1.4, vol: 0.05 }); }); noise({ len: 0.9, vol: 0.5, freq: 200, to: 3000, q: 0.5 }); },
  ungod() { tone({ type: "sawtooth", from: 700, to: 90, len: 0.8, vol: 0.1 }); },
  smite() { tone({ type: "sawtooth", from: 2400, to: 140, len: 0.22, vol: 0.2 }); tone({ from: 90, to: 30, t: 0.05, len: 0.5, vol: 0.7 }); noise({ t: 0.05, len: 0.4, vol: 0.6, freq: 1100, to: 90, q: 0.4, type: "lowpass" }); },
  wall() { tone({ from: 80, to: 24, len: 0.9, vol: 0.9 }); noise({ len: 0.7, vol: 0.9, freq: 700, to: 80, q: 0.4, type: "lowpass" }); for (let i = 0; i < 7; i++) noise({ t: 0.1 + R(0, 0.6), len: 0.07, vol: 0.3, freq: R(300, 1300) }); },
  empty() { tone({ type: "square", from: 220, len: 0.04, vol: 0.12 }); tone({ type: "square", from: 180, t: 0.08, len: 0.05, vol: 0.12 }); },
  flush() { noise({ len: 1, vol: 0.55, freq: 1300, to: 240, q: 0.8 }); tone({ from: 260, to: 70, t: 0.3, len: 0.6, vol: 0.15 }); },
  keys() { for (let i = 0; i < 9; i++) tone({ from: R(3200, 5400), t: i * 0.09 + R(0, 0.05), len: 0.09, vol: 0.13 }); tone({ type: "square", from: 150, to: 90, t: 0.95, len: 0.09, vol: 0.35 }); },
  door() { tone({ type: "sawtooth", from: 190, to: 330, len: 0.9, vol: 0.06 }); tone({ from: 120, to: 60, t: 0.1, len: 0.2, vol: 0.4 }); },
  caught() { [392, 370, 349, 262].forEach((f, i) => tone({ type: "sawtooth", from: f, t: i * 0.17, len: i === 3 ? 0.7 : 0.16, vol: 0.12 })); },
  go() { [392, 523, 659, 784].forEach((f, i) => tone({ type: "square", from: f, t: i * 0.08, len: 0.14, vol: 0.09 })); },
  win() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone({ type: "square", from: f, t: i * 0.12, len: i === 5 ? 0.6 : 0.13, vol: 0.1 })); },
};
export function play(name, arg, vol = 1) {
  if (!ac || muted || ac.state !== "running" || document.hidden || vol < 0.03) return;
  gain = vol; SFX[name](arg); gain = 1;
}
export function blow(on) {
  if (!ac || on === !!blower) return;
  if (on) {
    const s = hiss(), f = ac.createBiquadFilter(), g = ac.createGain(), o = ac.createOscillator(), og = ac.createGain();
    s.loop = true; f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 0.7; g.gain.value = 0.3; o.type = "sawtooth"; o.frequency.value = 128; og.gain.value = 0.09;
    s.connect(f).connect(g).connect(out); o.connect(og).connect(g); s.start(); o.start(); blower = [s, o];
  } else { for (const n of blower) n.stop(); blower = null; }
}
