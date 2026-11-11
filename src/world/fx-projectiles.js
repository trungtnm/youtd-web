// Projectiles in flight: every glowing head in one instanced mesh and every trail
// in one ribbon mesh, so a field full of towers firing costs two draw calls. The
// trail is the head's recent path drawn as a camera-facing strip that tapers and
// fades toward its tail; when a shot lands its trail lingers a moment and fades.
// Tower shots draw their head from a per-kind instanced mesh (fx-shots.js) instead.

import * as THREE from 'three';
import { SHOTS } from './fx-shots.js';

const NODES = 10; // trail samples per projectile
const FADE = 0.18; // seconds a landed shot's trail lingers

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _side = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _c = new THREE.Color();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _axis = new THREE.Vector3();

// Per-shot random numbers from its uid, so every shot tumbles and wanders differently.
function seedOf(uid) {
  let h = 2166136261;
  for (const ch of String(uid)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

// Lit heads that glow in their own colour: the instance colour carries the glow strength.
function glowMaterial(flat) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1, flatShading: flat });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * 0.7;');
  };
  m.customProgramCacheKey = () => `shot${flat ? 'f' : ''}`;
  return m;
}

export class ProjectileBatch {
  constructor(scene, camera, max) {
    this.camera = camera;
    this.max = max;
    this.live = new Map(); // uid -> { pts: Float32Array(NODES*3), n, style, dead }

    const head = new THREE.IcosahedronGeometry(1, 2);
    const headMat = glowMaterial(false);
    this.heads = new THREE.InstancedMesh(head, headMat, max);
    this.heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.heads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.heads.frustumCulled = false;
    this.heads.count = 0;
    scene.add(this.heads);

    // One instanced mesh per shot kind, made the first time a tower fires it. They share
    // a material (one shader program), and each is hidden while nothing of its kind flies.
    this.scene = scene;
    this.shotMat = glowMaterial(true);
    this.kindHeads = new Map(); // kind name -> { mesh, n }

    const verts = max * NODES * 2;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(verts * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    const index = new Uint32Array(max * (NODES - 1) * 6);
    for (let t = 0, o = 0; t < max; t++) for (let i = 0; i < NODES - 1; i++) {
      const a = (t * NODES + i) * 2;
      index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], o);
      o += 6;
    }
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.trails = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    this.trails.frustumCulled = false;
    scene.add(this.trails);
  }

  // list: [{ uid, x, y, z, style }] for every projectile alive this frame.
  // style: { color, trail, size, glow, stretch }.
  sync(list, dt) {
    const seen = new Set();
    for (const p of list) {
      seen.add(p.uid);
      let e = this.live.get(p.uid);
      if (!e) {
        if (this.live.size >= this.max) continue;
        e = { pts: new Float32Array(NODES * 3), n: 0, style: p.style, dead: -1, age: 0, seed: seedOf(p.uid), dir: new THREE.Vector3(0, 0, 1) };
        this.live.set(p.uid, e);
      }
      // Newest sample first; older ones shift toward the tail.
      e.pts.copyWithin(3, 0, (NODES - 1) * 3);
      e.pts[0] = p.x; e.pts[1] = p.y; e.pts[2] = p.z;
      e.n = Math.min(NODES, e.n + 1);
      e.age += dt;
    }
    for (const [uid, e] of this.live) {
      if (seen.has(uid)) continue;
      if (e.dead < 0) e.dead = 0;
      e.dead += dt;
      if (e.dead >= FADE) this.live.delete(uid);
    }
    this._draw();
  }

  _kindHead(name) {
    let k = this.kindHeads.get(name);
    if (k) return k;
    const mesh = new THREE.InstancedMesh(SHOTS[name].geo(), this.shotMat, this.max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    this.scene.add(mesh);
    k = { mesh, n: 0 };
    this.kindHeads.set(name, k);
    return k;
  }

  // A tower shot's head: turned by its kind's motion from the newest path samples.
  _drawShot(e, st) {
    const S = st.shot, pts = e.pts, k = this._kindHead(st.name);
    _p.fromArray(pts, 0);
    if (e.n > 1) {
      _d.fromArray(pts, 0).sub(_side.fromArray(pts, 3));
      if (_d.lengthSq() > 1e-8) e.dir.copy(_d.normalize());
    }
    const a = e.age * S.spin + e.seed * 6.283;
    if (S.motion === 'tumble') {
      if (S.axis) _axis.set(S.axis[0], S.axis[1], S.axis[2]);
      else _axis.set(Math.sin(e.seed * 91.7), Math.cos(e.seed * 57.3), Math.sin(e.seed * 13.1 + 1)).addScalar(1e-3);
      _q.setFromAxisAngle(_axis.normalize(), a);
    } else {
      _q.setFromUnitVectors(_z, e.dir);
      if (S.motion === 'flutter') {
        // Rocks on its stem and yaws: a leaf riding the air rather than cutting it.
        _q.multiply(_q2.setFromEuler(_e.set(Math.sin(a * 0.7) * 0.5, 0, Math.sin(a) * 1.1)));
      } else if (S.spin) _q.multiply(_q2.setFromAxisAngle(_z, a)); // roll about its own axis
    }
    const sc = st.size * (1 + (S.pulse || 0) * Math.sin(e.age * 18 + e.seed * 40));
    k.mesh.setMatrixAt(k.n, _m.compose(_p, _q, _s.setScalar(sc)));
    _c.set(st.color).multiplyScalar(0.4 + st.glow * 0.45);
    k.mesh.setColorAt(k.n, _c);
    k.n++;
  }

  _draw() {
    _toCam.copy(this.camera.position);
    const P = this.pos.array, C = this.col.array;
    let h = 0, t = 0;
    for (const k of this.kindHeads.values()) k.n = 0;
    for (const e of this.live.values()) {
      const st = e.style, pts = e.pts;
      const fade = e.dead < 0 ? 1 : 1 - e.dead / FADE;
      if (e.dead < 0 && e.n > 0 && st.shot) this._drawShot(e, st);
      else if (e.dead < 0 && e.n > 0) {
        // Head: a bright blob, stretched along the flight path for darts and bolts.
        _p.fromArray(pts, 0);
        const s = st.size * 1.5;
        if (st.stretch && e.n > 1) {
          _d.fromArray(pts, 3).sub(_p).negate();
          if (_d.lengthSq() > 1e-8) _q.setFromUnitVectors(_z, _d.normalize()); else _q.identity();
          _s.set(s, s, s * st.stretch);
        } else { _q.identity(); _s.setScalar(s); }
        this.heads.setMatrixAt(h, _m.compose(_p, _q, _s));
        _c.set(st.color).multiplyScalar(0.4 + st.glow * 0.45);
        this.heads.setColorAt(h, _c);
        h++;
      }
      if (e.n < 2) continue;
      // Trail: a camera-facing strip through the samples, tapering to the tail.
      _c.set(st.trail).multiplyScalar(1.6);
      const width = st.trailW ?? st.size * (st.stretch ? 1.4 : 2.0);
      const strength = st.trailA ?? 1;
      const base = t * NODES * 2;
      for (let i = 0; i < NODES; i++) {
        const j = Math.min(i, e.n - 1);
        _p.fromArray(pts, j * 3);
        const a = Math.max(0, j - 1), b = Math.min(e.n - 1, j + 1);
        _d.fromArray(pts, a * 3).sub(_side.fromArray(pts, b * 3));
        if (_d.lengthSq() < 1e-10) _d.set(1, 0, 0);
        _side.subVectors(_toCam, _p).cross(_d).normalize();
        const u = j / (NODES - 1);
        const w = width * (1 - u) * (0.6 + 0.4 * fade);
        const alpha = Math.pow(1 - u, 1.2) * fade * strength;
        const v = (base + i * 2) * 3;
        P[v] = _p.x + _side.x * w; P[v + 1] = _p.y + _side.y * w; P[v + 2] = _p.z + _side.z * w;
        P[v + 3] = _p.x - _side.x * w; P[v + 4] = _p.y - _side.y * w; P[v + 5] = _p.z - _side.z * w;
        const c = (base + i * 2) * 4;
        C[c] = C[c + 4] = _c.r; C[c + 1] = C[c + 5] = _c.g; C[c + 2] = C[c + 6] = _c.b; C[c + 3] = C[c + 7] = alpha;
      }
      t++;
    }
    for (const k of this.kindHeads.values()) {
      k.mesh.count = k.n;
      k.mesh.visible = k.n > 0;
      if (k.n) { k.mesh.instanceMatrix.needsUpdate = true; k.mesh.instanceColor.needsUpdate = true; }
    }
    this.heads.count = h;
    this.heads.visible = h > 0;
    if (h) { this.heads.instanceMatrix.needsUpdate = true; this.heads.instanceColor.needsUpdate = true; }
    this.trails.visible = t > 0;
    this.trails.geometry.setDrawRange(0, t * (NODES - 1) * 6);
    if (t) {
      for (const a of [this.pos, this.col]) { a.clearUpdateRanges(); a.addUpdateRange(0, t * NODES * 2 * a.itemSize); a.needsUpdate = true; }
    }
  }
}
