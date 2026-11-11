// Shot kinds: what a tower's projectile looks like in flight (a small procedural head,
// how it moves, what it sheds) and what it does on landing. Which family fires which
// kind is shot-kinds.js. fx-projectiles.js draws the heads, one instanced mesh per
// kind, and fx.js asks here for the style of a shot and for its impact.
//
// Head geometries point along +Z (the flight direction) and are about two units long,
// so `size` is roughly the half length in world units. Instance colour is the head
// colour scaled by its glow; the material adds the same colour as emission.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shotKindOf } from './shot-kinds.js';

const tmpC = new THREE.Color();
const rnd = () => Math.random();
const spread = (s) => (rnd() - 0.5) * s;

// ------------------------------------------------------------------ geometry helpers

const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _vec = new THREE.Vector3();
const _scl = new THREE.Vector3();

// A geometry moved, turned (euler, radians) and scaled in place.
function part(geo, at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  _quat.setFromEuler(_euler.set(rot[0], rot[1], rot[2]));
  geo.applyMatrix4(_mat.compose(_vec.set(at[0], at[1], at[2]), _quat, _scl.set(scale[0], scale[1], scale[2])));
  return geo;
}

// Flat-shaded parts merged into one geometry (position and normal only).
function merge(parts) {
  const list = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    return n;
  });
  return mergeGeometries(list);
}

const hash = (a) => { const s = Math.sin(a * 12.9898) * 43758.5453; return s - Math.floor(s) - 0.5; };

// Pushes every vertex in or out by a hash of its position, so shared corners move together.
function lumpy(geo, amount) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amount * hash(x * 7.1 + y * 3.3 + z * 5.7 + 1.3);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

const ALONG_Z = [Math.PI / 2, 0, 0]; // cylinders and cones are built along Y

// A flat star lying in the XZ plane.
export function flatStar(points, outer, inner, depth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer, a = (i / (points * 2)) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.center();
  return part(geo, [0, 0, 0], [-Math.PI / 2, 0, 0]);
}

// A round head with a tapering tail behind it (a droplet, a wisp).
const teardrop = (r, tail) => merge([
  part(new THREE.IcosahedronGeometry(r, 1)),
  part(new THREE.ConeGeometry(r * 0.9, tail, 6, 1, true), [0, 0, -tail * 0.5 - r * 0.3], [-Math.PI / 2, 0, 0]),
]);

const arrowHead = (len, headLen, headR) => merge([
  part(new THREE.CylinderGeometry(0.05, 0.05, len, 5), [0, 0, 0], ALONG_Z),
  part(new THREE.ConeGeometry(headR, headLen, 5), [0, 0, len * 0.5 + headLen * 0.5 - 0.05], ALONG_Z),
  // Two crossed fletching vanes at the tail.
  part(new THREE.BoxGeometry(0.02, 0.34, 0.4), [0, 0, -len * 0.5 + 0.2]),
  part(new THREE.BoxGeometry(0.34, 0.02, 0.4), [0, 0, -len * 0.5 + 0.2]),
]);

// ------------------------------------------------------------------ kinds

// color/glow: head colour and glow strength. size: head scale. motion: how it turns
// (tumble about an axis, point along its path, flutter, round = does not turn).
// spin: turn rate (rad/s). arc: extra lob as a share of the flight length. weave: sideways
// wander { amp, freq (waves per flight), lift }. pulse: scale breathing. trail: ribbon
// colour, width and strength. puff: particles shed in flight, see trailPuff.
export const SHOTS = {
  stone: {
    color: 0xa89880, glow: 0.3, size: 0.5, motion: 'tumble', spin: 9, arc: 0.5,
    trail: { color: 0x9a8a72, width: 0.2, alpha: 0.35 },
    puff: { pool: 'smoke', color: 0xb8a890, p: 0.3, size: 0.45, life: 0.585, v: 0.4 },
    geo: () => lumpy(new THREE.DodecahedronGeometry(1, 0), 0.28),
  },
  magma: {
    color: 0xff5a14, glow: 2.2, size: 0.5, motion: 'tumble', spin: 6, arc: 0.55,
    trail: { color: 0xff3a00, width: 0.32, alpha: 0.8 },
    puff: { pool: 'smoke', color: 0x4a403a, p: 0.4, size: 0.75, life: 0.78, v: 0.3, up: 0.5 },
    geo: () => lumpy(new THREE.IcosahedronGeometry(1, 0), 0.3),
  },
  bomb: {
    color: 0x4a4a52, glow: 0.4, size: 0.46, motion: 'tumble', spin: 5, arc: 0.8,
    trail: { color: 0xff9a30, width: 0.128, alpha: 0.5 },
    puff: { pool: 'smoke', color: 0x6a605a, p: 0.45, size: 0.675, life: 0.78, v: 0.3, up: 0.5 },
    geo: () => merge([part(new THREE.IcosahedronGeometry(0.85, 1)), part(new THREE.CylinderGeometry(0.14, 0.14, 0.5, 5), [0, 0.95, 0])]),
  },
  missile: {
    color: 0xd8d8e0, glow: 0.6, size: 0.42, motion: 'point', spin: 6, arc: 0.12,
    trail: { color: 0xffa040, width: 0.256, alpha: 0.9 },
    puff: { pool: 'smoke', color: 0x8a8480, p: 0.7, size: 0.6, life: 0.91, v: 0.3, up: 0.3 },
    geo: () => merge([
      part(new THREE.CylinderGeometry(0.3, 0.3, 1.5, 6), [0, 0, -0.1], ALONG_Z),
      part(new THREE.ConeGeometry(0.3, 0.7, 6), [0, 0, 1.0], ALONG_Z),
      part(new THREE.BoxGeometry(0.04, 0.9, 0.5), [0, 0, -0.75]),
      part(new THREE.BoxGeometry(0.9, 0.04, 0.5), [0, 0, -0.75]),
    ]),
  },
  bullet: {
    color: 0xffd8a0, glow: 2, size: 0.17, motion: 'point', spin: 0, arc: 0,
    trail: { color: 0xffb060, width: 0.112, alpha: 0.9 },
    puff: null,
    geo: () => merge([
      part(new THREE.CylinderGeometry(0.4, 0.4, 1.4, 6), [0, 0, -0.2], ALONG_Z),
      part(new THREE.ConeGeometry(0.4, 0.8, 6), [0, 0, 0.9], ALONG_Z),
    ]),
  },
  arrow: {
    color: 0xd8b078, glow: 0.7, size: 0.46, motion: 'point', spin: 0, arc: 0.1,
    trail: { color: 0xe8d8b0, width: 0.08, alpha: 0.45 },
    puff: null,
    geo: () => arrowHead(2.4, 0.7, 0.2),
  },
  spear: {
    color: 0xe0d8b8, glow: 0.7, size: 0.52, motion: 'point', spin: 7, arc: 0.12,
    trail: { color: 0xf0e8c8, width: 0.096, alpha: 0.5 },
    puff: null,
    geo: () => merge([
      part(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), [0, 0, -0.2], ALONG_Z),
      part(new THREE.ConeGeometry(0.2, 0.9, 4), [0, 0, 1.55], ALONG_Z),
    ]),
  },
  blade: {
    color: 0xdce8ff, glow: 1.3, size: 0.46, motion: 'tumble', spin: 22, arc: 0.05, axis: [0.12, 1, 0.1],
    trail: { color: 0xc8d8ff, width: 0.16, alpha: 0.7 },
    puff: null,
    geo: () => flatStar(4, 1, 0.3, 0.12),
  },
  coin: {
    color: 0xffd040, glow: 1.1, size: 0.32, motion: 'tumble', spin: 14, arc: 0.3, axis: [1, 0.1, 0.2],
    trail: { color: 0xffc020, width: 0.16, alpha: 0.7 },
    puff: { pool: 'add', color: 0xffe080, p: 0.3, size: 0.2, life: 0.4, v: 0.6 },
    geo: () => new THREE.CylinderGeometry(1, 1, 0.22, 10),
  },
  soul: {
    color: 0xc0b0ff, glow: 2.6, size: 0.42, motion: 'point', spin: 3, arc: 0.15, weave: { amp: 0.8, freq: 2.2, lift: 0.5 }, pulse: 0.2,
    trail: { color: 0x8a50e0, width: 0.48, alpha: 1 },
    puff: { pool: 'add', color: 0xa890ff, p: 0.7, size: 0.75, life: 0.91, v: 0.6, up: 0.5, g: -1 },
    geo: () => teardrop(0.7, 2.2),
  },
  bone: {
    color: 0xe8e0c8, glow: 0.6, size: 0.4, motion: 'tumble', spin: 11, arc: 0.4,
    trail: { color: 0xd8d0b8, width: 0.096, alpha: 0.3 },
    puff: null,
    geo: () => merge([
      part(new THREE.CylinderGeometry(0.16, 0.16, 2, 5), [0, 0, 0], ALONG_Z),
      part(new THREE.IcosahedronGeometry(0.36, 0), [0.14, 0, 1]),
      part(new THREE.IcosahedronGeometry(0.36, 0), [-0.14, 0, 1]),
      part(new THREE.IcosahedronGeometry(0.36, 0), [0.14, 0, -1]),
      part(new THREE.IcosahedronGeometry(0.36, 0), [-0.14, 0, -1]),
    ]),
  },
  shard: {
    color: 0xaee8ff, glow: 1.7, size: 0.42, motion: 'tumble', spin: 16, arc: 0.05,
    trail: { color: 0x7fd8ff, width: 0.16, alpha: 0.8 },
    puff: { pool: 'add', color: 0xdff6ff, p: 0.4, size: 0.18, life: 0.4, v: 0.7 },
    geo: () => part(new THREE.OctahedronGeometry(1, 0), [0, 0, 0], [0, 0, 0], [0.38, 0.38, 1.3]),
  },
  snowball: {
    color: 0xf4fbff, glow: 0.8, size: 0.46, motion: 'tumble', spin: 6, arc: 0.4,
    trail: { color: 0xbfe8ff, width: 0.16, alpha: 0.4 },
    puff: { pool: 'smoke', color: 0xe8f4ff, p: 0.4, size: 0.45, life: 0.65, v: 0.4 },
    geo: () => lumpy(new THREE.IcosahedronGeometry(1, 1), 0.12),
  },
  water: {
    color: 0x5ab4ff, glow: 1.1, size: 0.38, motion: 'point', spin: 0, arc: 0.5,
    trail: { color: 0x8fd0ff, width: 0.192, alpha: 0.6 },
    puff: { pool: 'add', color: 0x9fd8ff, p: 0.4, size: 0.3, life: 0.65, v: 0.5, g: 8 },
    geo: () => teardrop(0.8, 1.2),
  },
  leaf: {
    color: 0x8fe05a, glow: 1.0, size: 0.4, motion: 'flutter', spin: 13, arc: 0.1, weave: { amp: 0.5, freq: 3, lift: 0.4 },
    trail: { color: 0x5fbf3a, width: 0.128, alpha: 0.45 },
    puff: { pool: 'add', color: 0xa8f070, p: 0.3, size: 0.18, life: 0.5, v: 0.6, g: 1 },
    geo: () => part(new THREE.IcosahedronGeometry(1, 1), [0, 0, 0], [0, 0, 0], [0.62, 0.07, 1.25]),
  },
  thorn: {
    color: 0xc8f080, glow: 1.2, size: 0.4, motion: 'point', spin: 0, arc: 0.05,
    trail: { color: 0x6fdc4a, width: 0.096, alpha: 0.6 },
    puff: null,
    geo: () => part(new THREE.ConeGeometry(0.3, 2.2, 5), [0, 0, 0], ALONG_Z),
  },
  venom: {
    color: 0x9ad63a, glow: 1.5, size: 0.42, motion: 'round', spin: 5, arc: 0.55, pulse: 0.16,
    trail: { color: 0x6fb02a, width: 0.224, alpha: 0.6 },
    puff: { pool: 'add', color: 0x9ae04a, p: 0.45, size: 0.45, life: 0.78, v: 0.5, g: 6 },
    geo: () => lumpy(new THREE.IcosahedronGeometry(1, 1), 0.22),
  },
  fireball: {
    color: 0xff7a1a, glow: 2.6, size: 0.46, motion: 'round', spin: 4, arc: 0.1, pulse: 0.12,
    trail: { color: 0xff5a10, width: 0.352, alpha: 1 },
    puff: { pool: 'smoke', color: 0x3a3330, p: 0.35, size: 0.75, life: 0.78, v: 0.3, up: 0.5 },
    geo: () => lumpy(new THREE.IcosahedronGeometry(1, 1), 0.18),
  },
  holy: {
    color: 0xfff2b0, glow: 2.8, size: 0.3, motion: 'point', spin: 0, arc: 0,
    trail: { color: 0xffe36b, width: 0.288, alpha: 1 },
    puff: { pool: 'add', color: 0xfff6c0, p: 0.4, size: 0.2, life: 0.35, v: 0.5 },
    geo: () => part(new THREE.IcosahedronGeometry(1, 1), [0, 0, 0], [0, 0, 0], [0.4, 0.4, 2.6]),
  },
  orb: {
    color: 0x8fb8ff, glow: 1.6, size: 0.38, motion: 'tumble', spin: 3, arc: 0.1, pulse: 0.18,
    trail: { color: 0x6a98ff, width: 0.32, alpha: 0.9 },
    puff: { pool: 'add', color: 0xb8d0ff, p: 0.35, size: 0.2, life: 0.45, v: 0.6 },
    geo: () => new THREE.IcosahedronGeometry(1, 0),
  },
  spark: {
    color: 0xe0d0ff, glow: 2.6, size: 0.26, motion: 'tumble', spin: 26, arc: 0, weave: { amp: 0.22, freq: 9, lift: 0.3 }, pulse: 0.3,
    trail: { color: 0xa080ff, width: 0.192, alpha: 1 },
    puff: { pool: 'add', color: 0xd8c0ff, p: 0.5, size: 0.16, life: 0.25, v: 1 },
    geo: () => lumpy(new THREE.OctahedronGeometry(1, 0), 0.35),
  },
  star: {
    color: 0xfff2a0, glow: 2.2, size: 0.42, motion: 'tumble', spin: 12, arc: 0.1, axis: [0.08, 1, 0.08], pulse: 0.12,
    trail: { color: 0xffe36b, width: 0.256, alpha: 0.9 },
    puff: { pool: 'add', color: 0xfff2a0, p: 0.45, size: 0.2, life: 0.4, v: 0.6 },
    geo: () => flatStar(5, 1, 0.45, 0.25),
  },
};

// ------------------------------------------------------------------ style lookup

const styles = new Map();
const HEAD_SCALE = 1.4; // the game camera is far away: heads and ribbons are drawn larger than their model units
// Head sizes are set so a shot reads at the game camera next to a creep (about 1.3 tall):
// heavy throws about the size of a creep's head, darts and bullets thinner but long.

// The draw style of a tower's shots: the shape passed to the projectile batch plus the
// flight settings fx.js reads (arc, weave, puff). Null when the tower fires no projectile.
export function shotStyleOf(def) {
  const name = shotKindOf(def);
  if (!name) return null;
  let st = styles.get(name);
  if (!st) {
    const k = SHOTS[name];
    st = { name, shot: k, color: k.color, trail: k.trail.color, trailW: k.trail.width * HEAD_SCALE, trailA: k.trail.alpha, size: k.size * HEAD_SCALE, glow: k.glow };
    styles.set(name, st);
  }
  return st;
}

// Sheds the kind's in-flight particles (dust off a stone, sparks off a coin...).
export function trailPuff(fx, cfg, x, y, z) {
  if (!cfg || rnd() > cfg.p) return;
  const pool = cfg.pool === 'smoke' ? fx.smoke : fx.add;
  const v = cfg.v ?? 0.5;
  pool.emit(fx.time, x, y, z, spread(v), spread(v) + (cfg.up ?? 0), spread(v), tmpC.set(cfg.color), cfg.life, cfg.size, cfg.g ?? 0);
}

// ------------------------------------------------------------------ impacts

// Chips thrown up from the ground that bounce and shrink away (the gib pool).
function chips(fx, x, y, z, color, n, size, speed = 3.5, life = 1) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, s = speed * (0.4 + rnd() * 0.6);
    fx.gibs.spawn(x, y, z, Math.cos(a) * s, 2 + rnd() * speed, Math.sin(a) * s, size * (0.6 + rnd() * 0.8), color, life * (0.7 + rnd() * 0.5));
  }
}

// Soft particles that float up and fade (wisps, bubbles).
function floaters(pool, fx, x, y, z, color, n, size, life, rise = 1.5, spreadR = 0.5, g = -1) {
  tmpC.set(color);
  for (let i = 0; i < n; i++) pool.emit(fx.time, x + spread(spreadR), y, z + spread(spreadR), spread(1), rise * (0.6 + rnd() * 0.8), spread(1), tmpC, life * (0.7 + rnd() * 0.6), size * (0.7 + rnd() * 0.6), g);
}

const IMPACTS = {
  stone(fx, x, y, z) {
    // A thud: a dust cloud, pebbles bouncing off and a ground ring.
    fx.puff(x, 0.5, z, 0xc8b898, 7, 1.0, 1.1);
    chips(fx, x, y, z, 0x8a7a68, 9, 0.14, 4.5, 1.1);
    fx.ring(x, z, 1.6, 0xb8a890, 0.4, 0.15, 0.8);
    fx.flashDisc(x, z, 0.9, 0xd8c8a8, 0.18);
  },
  magma(fx, x, y, z) {
    fx.burst(x, y, z, 0xff6a1a, 18, 6, 0.55, 0.4, 8);
    chips(fx, x, y, z, 0xff5a14, 7, 0.15, 4.5, 0.9);
    fx.puff(x, 0.6, z, 0x4a403a, 5, 1.0, 1.1);
    fx.ring(x, z, 1.5, 0xff7a2a, 0.35, 0.15, 0.8);
    fx.scorch(x, z, 0.9);
  },
  bomb(fx, x, y, z) {
    fx.burst(x, y, z, 0xffffff, 3, 2, 0.15, 0.5, 0);
    fx.burst(x, y, z, 0xff9a30, 22, 7.5, 0.55, 0.4, 6);
    fx.puff(x, 0.6, z, 0x4a403a, 8, 1.1, 1.2);
    chips(fx, x, y, z, 0x5a524a, 6, 0.12, 5, 0.9);
    fx.ring(x, z, 2.2, 0xffa040, 0.4, 0.15, 1);
    fx.flashDisc(x, z, 1.6, 0xff8a2a, 0.22);
    fx.scorch(x, z, 1.0);
  },
  missile(fx, x, y, z) {
    fx.burst(x, y, z, 0xffb050, 14, 6, 0.4, 0.28, 6);
    fx.puff(x, 0.6, z, 0x5a504a, 4, 0.7, 0.9);
    fx.ring(x, z, 1.3, 0xffb050, 0.3, 0.15, 0.7);
    fx.flashDisc(x, z, 1.0, 0xff9a30, 0.18);
  },
  bullet(fx, x, y, z) {
    fx.burst(x, y, z, 0xffe0a0, 4, 4, 0.2, 0.13, 8);
  },
  arrow(fx, x, y, z) {
    fx.burst(x, y, z, 0xe8d8b0, 4, 3, 0.25, 0.14, 8);
    chips(fx, x, y, z, 0xb08850, 2, 0.05, 2.5, 0.7);
  },
  spear(fx, x, y, z) {
    fx.burst(x, y, z, 0xf0e8c8, 6, 4, 0.25, 0.16, 8);
    chips(fx, x, y, z, 0xb08850, 2, 0.05, 2.5, 0.7);
    fx.ring(x, z, 0.8, 0xf0e8c8, 0.25, 0.15, 0.5);
  },
  blade(fx, x, y, z) {
    // A slash: bright sparks thrown along a random line.
    const a = rnd() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    tmpC.set(0xe8f0ff);
    for (let i = 0; i < 7; i++) {
      const k = (rnd() - 0.5) * 10;
      fx.add.emit(fx.time, x, y, z, c * k, 1 + rnd() * 2, s * k, tmpC, 0.22, 0.14, 8);
    }
  },
  coin(fx, x, y, z) {
    fx.burst(x, y, z, 0xffd040, 8, 4, 0.4, 0.2, 8);
    chips(fx, x, y, z, 0xffd040, 2, 0.07, 3, 0.9);
  },
  soul(fx, x, y, z) {
    // The soul bursts into wisps that drift up and away.
    floaters(fx.add, fx, x, y, z, 0xb8a0ff, 8, 0.8, 1.1, 1.8, 0.6, -1.4);
    floaters(fx.add, fx, x, y, z, 0xe8e0ff, 4, 0.4, 0.8, 2.4, 0.4, -1);
    fx.puff(x, y, z, 0x4a2a6a, 3, 0.8, 0.9);
    fx.ring(x, z, 1.5, 0x9a70ff, 0.45, 0.2, 0.8);
  },
  bone(fx, x, y, z) {
    chips(fx, x, y, z, 0xe8e0c8, 4, 0.07, 3.5, 0.9);
    fx.puff(x, 0.4, z, 0xd8d0b8, 3, 0.5, 0.7);
  },
  shard(fx, x, y, z) {
    // Shatters into bouncing ice and a glitter of motes.
    chips(fx, x, y, z, 0x9fe0ff, 6, 0.09, 4.5, 0.9);
    fx.burst(x, y, z, 0xdff6ff, 8, 4, 0.45, 0.16, 5);
    fx.ring(x, z, 1.1, 0x9fe8ff, 0.3, 0.15, 0.6);
    fx.puff(x, 0.5, z, 0xeaf8ff, 3, 0.5, 0.7);
  },
  snowball(fx, x, y, z) {
    fx.puff(x, 0.6, z, 0xf4fbff, 8, 1.0, 1.0);
    chips(fx, x, y, z, 0xf4fbff, 7, 0.13, 3.5, 0.9);
    fx.burst(x, y, z, 0xcfeeff, 10, 3.5, 0.45, 0.2, 6);
    fx.ring(x, z, 1.3, 0xdff2ff, 0.35, 0.15, 0.6);
  },
  water(fx, x, y, z) {
    fx.ring(x, z, 1.6, 0x6ab8ff, 0.45, 0.15, 1);
    fx.burst(x, y, z, 0x8fd0ff, 16, 5, 0.6, 0.28, 14);
    fx.burst(x, y + 0.3, z, 0xffffff, 4, 2.5, 0.4, 0.14, 10);
  },
  venom(fx, x, y, z) {
    fx.burst(x, y, z, 0x9ae04a, 14, 4.5, 0.6, 0.3, 10);
    floaters(fx.smoke, fx, x, y, z, 0x7ac83a, 5, 0.6, 1.0, 1.4, 0.5, -0.6);
    fx.decals.add(fx.time, x, z, 0.9, 0x2a5a1a, 2.5, 0.5);
    fx.ring(x, z, 1.3, 0x7ac83a, 0.35, 0.15, 0.7);
  },
  leaf(fx, x, y, z) {
    // Leaves drift down slowly instead of flying off.
    tmpC.set(0x8fe05a);
    for (let i = 0; i < 6; i++) fx.add.emit(fx.time, x, y + 0.3, z, spread(3), 1 + rnd() * 1.5, spread(3), tmpC, 0.9 + rnd() * 0.4, 0.22, 1.6);
    chips(fx, x, y, z, 0x6fc04a, 2, 0.07, 2, 0.8);
  },
  thorn(fx, x, y, z) {
    fx.burst(x, y, z, 0xc8f080, 6, 3.5, 0.3, 0.14, 8);
    fx.ring(x, z, 0.7, 0x6fdc4a, 0.25, 0.15, 0.4);
  },
  fireball(fx, x, y, z) {
    fx.burst(x, y, z, 0xff7a1a, 18, 5.5, 0.5, 0.38, 6);
    fx.puff(x, 0.6, z, 0x4a403a, 4, 0.9, 1.0);
    fx.ring(x, z, 1.5, 0xff8a3a, 0.35, 0.15, 0.8);
    fx.flashDisc(x, z, 1.0, 0xff9a40, 0.18);
  },
  holy(fx, x, y, z) {
    fx.flashDisc(x, z, 1.3, 0xffe9a0, 0.3);
    fx.ring(x, z, 1.5, 0xfff2b0, 0.4, 0.2, 0.8);
    // A short column of motes rising off the target.
    tmpC.set(0xfff6c0);
    for (let i = 0; i < 8; i++) fx.add.emit(fx.time, x + spread(0.6), y - 0.4, z + spread(0.6), 0, 2.5 + rnd() * 2.5, 0, tmpC, 0.5, 0.2, 0);
  },
  orb(fx, x, y, z) {
    fx.ring(x, z, 1.2, 0x8fb8ff, 0.35, 0.15, 0.7);
    fx.burst(x, y, z, 0xa8c8ff, 10, 4, 0.4, 0.2, 2);
  },
  spark(fx, x, y, z) {
    const a = rnd() * Math.PI * 2;
    fx.lightning([{ x, y, z }, { x: x + Math.cos(a) * 1.2, y: 0.4, z: z + Math.sin(a) * 1.2 }], 0xc8b0ff, 0.04);
    fx.burst(x, y, z, 0xe0d0ff, 4, 4, 0.25, 0.15, 6);
  },
  star(fx, x, y, z) {
    fx.burst(x, y, z, 0xfff2a0, 12, 5, 0.5, 0.2, 2);
    fx.ring(x, z, 1.1, 0xffe36b, 0.3, 0.15, 0.6);
  },
};

// Plays the landing of a tower's shot. `style` comes from shotStyleOf.
export function shotImpact(fx, style, x, y, z) {
  IMPACTS[style.name](fx, x, y, z);
}
