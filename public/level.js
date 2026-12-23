// The flat. Shared by the server (what you can hit) and the browser (what you can see).
// Units are roughly metres, if you are a cat. x is east, z is south, y is up.

// shape: "box" [half x, half y, half z], "cyl" [radius, half height], or parts: boxes [hx,hy,hz, x,y,z].
// tough: the speed change, in m/s, that destroys it in one go. 99 means never.
const box = (x, y, z) => ({ box: [x, y, z] }), cyl = (r, h) => ({ cyl: [r, h] });
const T = (name, cost, m, tough, shape, more = {}) => ({ name, cost, m, tough, ...shape, ...more });

export const TYPES = {
  mug: T("Mug", 12, 0.4, 5.4, cyl(0.11, 0.12)),
  plate: T("Plate", 18, 0.4, 5.2, cyl(0.22, 0.03)),
  glass: T("Wine glass", 22, 0.25, 4.8, cyl(0.09, 0.2)),
  bottle: T("Vintage wine", 85, 0.8, 5.4, cyl(0.1, 0.28)),
  vase: T("Vase", 240, 1.6, 5.2, cyl(0.17, 0.3)),
  urn: T("Uncle Dave (urn)", 2500, 1.8, 5.4, cyl(0.18, 0.24)),
  cactus: T("Cactus", 30, 1.2, 5.6, cyl(0.15, 0.25)),
  book: T("Book, unread", 9, 0.6, 9, box(0.06, 0.19, 0.14)),
  photo: T("Family photo", 40, 0.5, 5.2, box(0.17, 0.2, 0.03)),
  laptop: T("Laptop (work)", 1100, 1.4, 6, box(0.3, 0.04, 0.22)),
  console: T("Game console", 500, 1.8, 6.5, box(0.28, 0.08, 0.2)),
  tv: T("Television", 1400, 7, 6, box(1.05, 0.62, 0.07)),
  speaker: T("Speaker", 180, 3, 7, box(0.17, 0.36, 0.17)),
  tank: T("Fish tank (fish is fine)", 650, 9, 6, box(0.62, 0.36, 0.3)),
  lamp: T("Floor lamp", 90, 2.4, 6.5, cyl(0.2, 0.85)),
  guitar: T("Guitar, never learned", 400, 2.2, 6.5, box(0.24, 0.62, 0.08)),
  piano: T("Piano", 6000, 60, 11, box(0.42, 0.72, 0.95)),
  painting: T("Banana (oil on canvas)", 5000, 2, 6.5, box(0.75, 0.55, 0.04), { hung: true }),
  mirror: T("Mirror, 7 years' luck", 130, 2, 5, box(0.04, 0.6, 0.45), { hung: true }),
  toaster: T("Toaster", 45, 1.6, 7, box(0.22, 0.16, 0.13)),
  microwave: T("Microwave", 160, 5, 7, box(0.36, 0.22, 0.25)),
  blender: T("Blender", 75, 1.4, 5.8, cyl(0.13, 0.28)),
  melon: T("Watermelon", 7, 2.4, 5.5, { ball: 0.24 }),
  cake: T("Birthday cake", 120, 1.6, 5, cyl(0.32, 0.2)),
  fridge: T("Fridge", 1800, 38, 9, box(0.55, 1.15, 0.5)),
  chair: T("Chair", 120, 4, 9, { parts: [[0.26, 0.04, 0.26, 0, 0, 0], [0.26, 0.34, 0.04, 0, 0.38, -0.22], [0.04, 0.24, 0.04, 0.21, -0.27, 0.21], [0.04, 0.24, 0.04, -0.21, -0.27, 0.21], [0.04, 0.24, 0.04, 0.21, -0.27, -0.21], [0.04, 0.24, 0.04, -0.21, -0.27, -0.21]] }, { low: 0.51 }),
  table: T("Dining table", 700, 20, 10, { parts: [[1.35, 0.06, 0.75, 0, 0, 0], [0.07, 0.4, 0.07, 1.2, -0.46, 0.6], [0.07, 0.4, 0.07, -1.2, -0.46, 0.6], [0.07, 0.4, 0.07, 1.2, -0.46, -0.6], [0.07, 0.4, 0.07, -1.2, -0.46, -0.6]] }, { low: 0.86 }),
  coffee: T("Coffee table", 300, 11, 9, { parts: [[0.95, 0.05, 0.5, 0, 0, 0], [0.07, 0.21, 0.07, 0.82, -0.26, 0.38], [0.07, 0.21, 0.07, -0.82, -0.26, 0.38], [0.07, 0.21, 0.07, 0.82, -0.26, -0.38], [0.07, 0.21, 0.07, -0.82, -0.26, -0.38]] }, { low: 0.47 }),
  shelf: T("Bookshelf", 450, 22, 11, { parts: [[0.05, 1.2, 0.95, -0.2, 0, 0], [0.24, 1.2, 0.05, 0, 0, 0.92], [0.24, 1.2, 0.05, 0, 0, -0.92], ...[-1.16, -0.42, 0.34, 1.16].map(y => [0.24, 0.04, 0.9, 0, y, 0])] }, { low: 1.2 }),
  tvstand: T("TV unit", 350, 24, 12, box(1.5, 0.3, 0.3)),
  sofa: T("Sofa", 900, 34, 14, { parts: [[1.35, 0.25, 0.55, 0, -0.17, 0], [1.35, 0.3, 0.16, 0, 0.3, 0.42], [0.17, 0.2, 0.55, 1.25, 0.2, 0], [0.17, 0.2, 0.55, -1.25, 0.2, 0]] }, { low: 0.42 }),
  pillow: T("Pillow", 0, 0.4, 99, box(0.27, 0.12, 0.27)),
  roll: T("Toilet roll", 2, 0.15, 12, cyl(0.12, 0.11)),
  duck: T("Rubber duck", 0, 0.2, 99, { ball: 0.13 }),
  perfume: T("Fancy perfume", 140, 0.3, 5, box(0.08, 0.12, 0.05)),
  bin: T("Bin", 15, 1.2, 99, cyl(0.24, 0.32)),
  cuke: T("Cucumber", 0, 0.5, 99, { box: [0.24, 0.07, 0.07] }),
  dog: T("The dog", 0, 16, 99, box(0.62, 0.24, 0.42)),
  parcel: T("Parcel", 0, 1.5, 99, box(0.3, 0.26, 0.3)),
  hamster: T("Hamster (is fine)", 0, 0.5, 99, { ball: 0.15 }),
  // The building itself. Only a god can break these.
  wall: T("Load-bearing wall", 1500, 500, 99, box(1, 1.6, 0.2)),
  inner: T("Wall, also needed", 900, 400, 99, box(1, 1.6, 0.15)),
  counter: T("Kitchen counter", 1200, 200, 99, box(1, 0.5, 0.5)),
  board: T("Shelf", 60, 20, 99, box(1, 0.05, 0.25)),
  post: T("Cat tree (yours)", 40, 20, 99, box(0.1, 0.45, 0.1)),
  carpet: T("Cat tree (also yours)", 60, 20, 99, box(0.5, 0.06, 0.5)),
  wood: T("Fish tank stand", 80, 40, 99, box(0.75, 0.3, 0.4)),
  tub: T("Bathtub", 950, 200, 99, box(1.4, 0.35, 0.65)),
  toilet: T("Toilet", 400, 80, 99, box(0.3, 0.3, 0.3)),
};
export const TYPE_IDS = Object.keys(TYPES);

export function lowest(t) { return t.low ?? (t.box ? t.box[1] : t.cyl ? t.cyl[1] : t.ball); }

// Things that never move: [x, y, z, half x, half y, half z, look]
export const STATIC = [
  [0, -0.5, 0, 12.4, 0.5, 8.4, "floor"],
  [0, 1.6, -8.2, 12.4, 1.6, 0.2, "wall"], [0, 1.6, 8.2, 12.4, 1.6, 0.2, "wall"],
  [-12.2, 1.6, 0, 0.2, 1.6, 8.4, "wall"], [12.2, 1.6, 0, 0.2, 1.6, 8.4, "wall"],
  [3.5, 1.6, -5.6, 0.15, 1.6, 2.4, "inner"],                          // living room | kitchen
  [8.75, 1.6, 0.75, 3.25, 1.6, 0.15, "inner"],                        // kitchen | bathroom
  [6, 1.6, 2.05, 0.15, 1.6, 1.15, "inner"], [6, 1.6, 6.7, 0.15, 1.6, 1.3, "inner"],
  [8.2, 0.5, -7.5, 3.1, 0.5, 0.5, "counter"], [11.5, 0.5, -4.2, 0.5, 0.5, 2.8, "counter"],
  [7.6, 0.5, -3.4, 1.4, 0.5, 0.6, "counter"],
  [8, 2.05, -7.75, 2.4, 0.05, 0.25, "board"], [-3.6, 2.35, -7.75, 0, 0, 0, "none"],
  [0.2, 2.3, -7.75, 1.5, 0.05, 0.25, "board"],
  [2.6, 0.45, -7.1, 0.1, 0.45, 0.1, "post"], [2.6, 0.95, -7.1, 0.5, 0.06, 0.5, "carpet"],   // cat tree
  [2.6, 1.45, -7.4, 0.1, 0.45, 0.1, "post"], [2.6, 1.95, -7.4, 0.45, 0.06, 0.4, "carpet"],
  [0.2, 0.3, -7.3, 0.75, 0.3, 0.4, "wood"],                           // fish tank stand
  [7, 0.5, 1.4, 0.7, 0.5, 0.45, "counter"],                           // bathroom sink
  [9.4, 0.35, 7.3, 1.4, 0.35, 0.65, "tub"],
  [11.5, 0.3, 4.6, 0.32, 0.3, 0.3, "toilet"], [11.85, 0.75, 4.6, 0.14, 0.45, 0.34, "toilet"],
].filter(s => s[6] !== "none").flatMap(panels);

// Walls come in pieces about two metres long, so they can be knocked down a piece at a time.
function panels([x, y, z, a, b, c, look]) {
  if (look !== "wall" && look !== "inner") return [[x, y, z, a, b, c, look]];
  const n = Math.max(1, Math.round(Math.max(a, c) / 1.1)), w = Math.max(a, c) / n;
  return Array.from({ length: n }, (_, i) => { const o = -Math.max(a, c) + w * (2 * i + 1); return a > c ? [x + o, y, z, w, b, c, look] : [x, y, z + o, a, b, w, look]; });
}

// Unseen: keeps airborne cats in the building.
export const BOUNDS = [
  [0, 9.5, 0, 13, 0.5, 9], [0, 6, -8.3, 13, 3, 0.3], [0, 6, 8.3, 13, 3, 0.3], [-12.3, 6, 0, 0.3, 3, 9], [12.3, 6, 0, 0.3, 3, 9],
  [0, 1.5, -8.75, 13, 1.5, 0.3], [0, 1.5, 8.75, 13, 1.5, 0.3], [-12.75, 1.5, 0, 0.3, 1.5, 9], [12.75, 1.5, 0, 0.3, 1.5, 9],   // for when the walls are gone
];

export const TOILET = [11.45, 0.6, 4.6];
export const DOOR = [-12, 0, 5.6];          // where the owner comes in
export const SPAWNS = [[-6, 5.5], [-9, 4], [-9, 0], [-3, 0.8], [1, 2], [4.6, 5.8], [5, -1.6], [8.8, 4]];
export const ROOMS = { living: [-4, 0], kitchen: [7, -5.2], bath: [8.6, 4.4] };
export const PARCELS = [[-3, 2], [-8.6, -4.6], [5.4, -3], [9.4, -5.4], [8.4, 4.4], [3, 5], [-10, 6.4], [-1, -4.6]];

// Where Bean is, if you were wondering. Under the table, behind the sofa, between the shelves...
export const HIDES = [[-4.4, 4.4], [-6, -0.65], [-11.4, -4], [-11.4, 3.1], [6.7, 7.4], [4.4, -5.6], [1.5, -6.6], [9.6, -6.2], [10.9, 6]];
export const BURROWS = [[-9, 6.6], [-1.8, -6.6], [2.4, 1.6], [6, -5.4], [8, 5.4], [-9.6, -0.4]];

export function roomOf(x, z) {
  if (x > 3.5 && z < 0.75) return "kitchen";
  if (x > 6 && z > 0.75) return "bath";
  return "living";
}

// [type, x, bottom y, z, yaw]
export const PROPS = [
  // Living room, TV wall
  ["tvstand", -6, 0, -7.5, 0], ["tv", -6, 0.6, -7.55, 0], ["console", -4.85, 0.6, -7.4, 0], ["speaker", -8, 0, -7.5, 0], ["speaker", -4, 0, -7.5, 0],
  ["vase", -7.3, 0.6, -7.5, 0], ["lamp", -9.6, 0, -7.3, 0], ["guitar", -2.6, 0, -7.7, 0],
  ["tank", 0.2, 0.6, -7.3, 0], ["vase", -0.9, 2.35, -7.75, 0], ["urn", -0.3, 2.35, -7.75, 0], ["photo", 0.3, 2.35, -7.75, 0], ["cactus", 0.8, 2.35, -7.75, 0], ["vase", 1.4, 2.35, -7.75, 0],
  ["sofa", -6, 0, -1.6, 0], ["pillow", -6.7, 0.52, -1.75, 0.2], ["pillow", -5.2, 0.52, -1.75, -0.2],
  ["coffee", -6, 0, -4.2, 0], ["laptop", -6.4, 0.52, -4.2, 0.2], ["mug", -5.7, 0.52, -4, 0], ["mug", -5.4, 0.52, -4.5, 0], ["photo", -5.25, 0.52, -4.05, 0.4],
  // Bookshelves and piano, west wall
  ["shelf", -11.7, 0, -5.4, 0], ["shelf", -11.7, 0, -2.6, 0], ["piano", -11.5, 0, 1.2, 0],
  ["painting", -11.94, 2.0, 1.2, Math.PI / 2],
  ["vase", -11.5, 1.44, 0.7, 0], ["bottle", -11.5, 1.44, 1.3, 0], ["glass", -11.4, 1.44, 1.6, 0], ["photo", -11.5, 1.44, 2, Math.PI / 2],
  ...[-5.4, -2.6].flatMap((z, s) => [0.08, 0.82, 1.58].flatMap((y, r) =>
    (r + s) % 3 === 2 ? [["cactus", -11.65, y, z - 0.55, 0], ["vase", -11.65, y, z, 0], ["photo", -11.6, y, z + 0.5, Math.PI / 2]]
      : [-0.7, -0.5, -0.3, 0.15, 0.4, 0.65].map(d => ["book", -11.62, y, z + d, Math.PI / 2]))),
  ["vase", -11.65, 2.4, -5.7, 0], ["bottle", -11.65, 2.4, -5.1, 0], ["photo", -11.65, 2.4, -2.6, Math.PI / 2],
  // Dining
  ["table", -4.4, 0, 4.4, 0], ["cake", -4.4, 0.92, 4.4, 0],
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([a, b]) => [["plate", -4.4 + a * 0.8, 0.92, 4.4 + b * 0.42, 0], ["glass", -4.4 + a * 0.45, 0.92, 4.4 + b * 0.5, 0], ["chair", -4.4 + a * 0.8, 0, 4.4 + b * 1.25, b > 0 ? Math.PI : 0]]),
  ["bottle", -5.5, 0.92, 4.4, 0],
  ["dog", 1.6, 0, 7.1, 0.3], ["lamp", 5.2, 0, 7.4, 0], ["cuke", -8.4, 0, 2.6, 0.8], ["bin", -0.2, 0, 7.5, 0],
  // Kitchen
  ["fridge", 4.4, 0, -7.4, 0], ["microwave", 5.7, 1, -7.5, 0], ["toaster", 6.6, 1, -7.45, 0], ["blender", 7.3, 1, -7.5, 0],
  ["bottle", 7.8, 1, -7.6, 0], ["bottle", 8.1, 1, -7.6, 0], ["mug", 8.5, 1, -7.4, 0], ["mug", 8.8, 1, -7.5, 0], ["mug", 9.1, 1, -7.4, 0],
  ...[0, 1, 2, 3, 4].map(i => ["plate", 10, 1 + i * 0.065, -7.45, 0]), ["melon", 10.7, 1, -7.45, 0],
  ...[0, 1, 2, 3].map(i => ["plate", 6.1, 2.1 + i * 0.065, -7.75, 0]), ...[6.7, 7.05, 7.4].map(x => ["mug", x, 2.1, -7.75, 0]), ...[7.9, 8.2, 8.5, 8.8].map(x => ["glass", x, 2.1, -7.75, 0]), ["vase", 9.4, 2.1, -7.75, 0], ["cactus", 10, 2.1, -7.75, 0],
  ["melon", 7, 1, -3.4, 0], ["cake", 7.7, 1, -3.4, 0], ["glass", 8.3, 1, -3.7, 0], ["glass", 8.6, 1, -3.4, 0], ["bottle", 8.3, 1, -3.1, 0],
  ["toaster", 11.5, 1, -6, Math.PI / 2], ["plate", 11.5, 1, -5.2, 0], ["plate", 11.5, 1.065, -5.2, 0], ["laptop", 11.4, 1, -4.4, 1.4], ["blender", 11.6, 1, -3.6, 0], ["mug", 11.4, 1, -3.1, 0], ["mug", 11.5, 1, -2.7, 0], ["vase", 11.5, 1, -2.1, 0],
  ["bin", 11.5, 0, -0.6, 0], ["cuke", 9.6, 0, -1.4, 1.9], ["chair", 6.8, 0, -2.2, Math.PI], ["chair", 8.3, 0, -2.2, Math.PI],
  // Bathroom
  ["mirror", 6.2, 1.3, 1.9, 0], ["perfume", 6.6, 1, 1.35, 0], ["perfume", 6.85, 1, 1.3, 0], ["perfume", 7.1, 1, 1.35, 0], ["cactus", 7.45, 1, 1.35, 0],
  ...[[0, 0], [1, 0], [2, 0], [3, 0], [0.5, 1], [1.5, 1], [2.5, 1], [1, 2], [2, 2], [1.5, 3]].map(([a, b]) => ["roll", 9.3 + a * 0.27, b * 0.225, 1.3, 0]),
  ...[8.4, 8.8, 9.2, 9.6, 10].map((x, i) => ["duck", x, 0.7, 7.1 + (i % 2) * 0.3, 0]), ["bin", 11.6, 0, 2, 0], ["cuke", 7.2, 0, 6.9, 0.4],
];
