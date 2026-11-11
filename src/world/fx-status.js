// Status looks that last as long as the status does. A creep under slow, poison, burn or
// curse wears a tinted rim glow and sheds matching particles; a stunned one has stars
// circling its head. A tower inside an aura or under a timed buff stands in a glowing ring
// with sparkles rising, and a tower that casts one pulses.
//
// Everything is drawn from shared pools: one instanced shell mesh for every tinted creep,
// one instanced mesh for every stun star, one for every buff ring, plus the FX particle
// pools. Nothing is created per creep or per tower.

import * as THREE from 'three';
import { flatStar } from './fx-shots.js';

const SHELL_MAX = 256;
const STAR_MAX = 384;
const RING_MAX = 256;
const STARS_PER_CREEP = 3;

// Rim colours per status; a creep with several shows their average.
const SLOW = new THREE.Color(0x6fc8ff);
const POISON = new THREE.Color(0x6fdc3a);
const BURN = new THREE.Color(0xff7a1a);
const CURSE = new THREE.Color(0xb050ff);
const AURA_GOLD = new THREE.Color(0xffd34a);
const BUFF_CYAN = new THREE.Color(0x6ad8ff);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

// A glowing rim around a creep: faint across the body, bright at the silhouette, so the
// colour reads as a frost crust or a poison sheen without hiding the model.
function shellMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec4 aTint; // rgb, strength
      varying vec4 vTint; varying float vRim; varying float vSeed;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
        vTint = aTint;
        vSeed = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec4 vTint; varying float vRim; varying float vSeed;
      void main() {
        float shimmer = 0.88 + 0.12 * sin(uTime * 4.0 + vSeed);
        float a = (0.07 + 0.42 * pow(vRim, 2.5)) * vTint.a * shimmer;
        gl_FragColor = vec4(vTint.rgb, a);
      }`,
  });
}

export class StatusFx {
  constructor(fx) {
    this.fx = fx;
    const scene = fx.scene;

    this.shellGeo = new THREE.SphereGeometry(1, 12, 8);
    this.shellTint = new THREE.InstancedBufferAttribute(new Float32Array(SHELL_MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.shellGeo.setAttribute('aTint', this.shellTint);
    this.shellMat = shellMaterial();
    this.shells = new THREE.InstancedMesh(this.shellGeo, this.shellMat, SHELL_MAX);
    this.stars = new THREE.InstancedMesh(flatStar(4, 1, 0.38, 0.3), new THREE.MeshBasicMaterial({ color: 0xffd23a, toneMapped: false }), STAR_MAX);
    this.rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }),
      RING_MAX);
    for (const mesh of [this.shells, this.stars, this.rings]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
    }
    this.rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RING_MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nShell = this.nStar = this.nRing = 0;
    this.t = 0;
  }

  // Call once per frame before the creeps and towers are visited.
  begin(dt) {
    this.nShell = this.nStar = this.nRing = 0;
    this.t += dt;
    this.shellMat.uniforms.uTime.value = this.t;
  }

  // Draws one creep's status looks. v is the creep's view (barY, blobR, air), cx/cz its
  // drawn position.
  creep(c, v, dt, cx, cz) {
    const slow = Math.max(c.slow, c.auraSlow) > 0;
    const stun = c.stun > 0;
    const curse = c.curse > 0 || c.auraCurse > 0;
    let dots = 0, burn = false;
    for (const d of c.dots) { dots++; if (d.src?.def?.element === 'fire') burn = true; }
    const poison = dots > 0 && !(burn && dots === 1);
    if (!slow && !stun && !curse && !dots) return;

    const fx = this.fx, T = this.t;
    const rw = Math.max(0.4, v.blobR * 0.9);
    const h = v.air ? 1.6 : Math.max(0.9, v.barY - 0.5);
    const cy = v.air ? 2.6 : h * 0.5, ry = v.air ? 0.85 : h * 0.55;

    // Rim glow in the average colour of the statuses on it.
    let n = 0;
    _c.setRGB(0, 0, 0);
    if (slow) { _c.add(SLOW); n++; }
    if (poison) { _c.add(POISON); n++; }
    if (burn) { _c.add(BURN); n++; }
    if (curse) { _c.add(CURSE); n++; }
    if (n && this.nShell < SHELL_MAX) {
      const i = this.nShell++;
      this.shells.setMatrixAt(i, _m.compose(_p.set(cx, cy, cz), _q.identity(), _s.set(rw, ry * 0.95, rw)));
      _c.multiplyScalar(1 / n);
      this.shellTint.setXYZW(i, _c.r, _c.g, _c.b, n > 1 ? 0.8 : 1);
    }

    // Particles: icy motes sink off a slowed creep, bubbles rise off a poisoned one, flames
    // lick up from a burning one, a curse winds a purple swirl up the body.
    const r = Math.random;
    if (slow && r() < dt * 6) {
      fx.add.emit(fx.time, cx + (r() - 0.5) * rw * 2, cy + ry * (0.3 + r() * 0.7), cz + (r() - 0.5) * rw * 2, 0, -0.3, 0, _c.set(0xcff2ff), 0.9, 0.16, 0.2);
    }
    if (poison && r() < dt * 7) {
      fx.add.emit(fx.time, cx + (r() - 0.5) * rw * 1.6, cy - ry * 0.4 + r() * ry, cz + (r() - 0.5) * rw * 1.6, 0, 1.0 + r() * 0.6, 0, _c.set(0x8fe84a), 0.9, 0.26, -0.4);
    }
    if (burn && r() < dt * 11) {
      fx.add.emit(fx.time, cx + (r() - 0.5) * rw * 1.4, cy - ry * 0.2 + r() * ry * 0.8, cz + (r() - 0.5) * rw * 1.4, 0, 1.8 + r(), 0, _c.set(r() < 0.5 ? 0xff8a2a : 0xffc040), 0.45, 0.3, -2);
    }
    if (curse && r() < dt * 9) {
      const a = T * 4 + c.uid;
      const rr = rw * 1.05;
      fx.add.emit(fx.time, cx + Math.cos(a) * rr, cy - ry * 0.6 + r() * ry * 1.3, cz + Math.sin(a) * rr, -Math.sin(a) * 0.9, 0.9, Math.cos(a) * 0.9, _c.set(0xc060ff), 0.7, 0.22, -0.3);
    }

    if (stun) {
      // Three stars circling above the health bar, spinning as they go.
      const top = v.barY + 0.4, orbit = rw * 0.9 + 0.2, size = 0.22 + 0.1 * rw;
      for (let k = 0; k < STARS_PER_CREEP && this.nStar < STAR_MAX; k++) {
        const a = T * 5 + (k / STARS_PER_CREEP) * Math.PI * 2 + c.uid;
        _q.setFromAxisAngle(_up, T * 9 + k);
        this.stars.setMatrixAt(this.nStar++, _m.compose(_p.set(cx + Math.cos(a) * orbit, top + Math.sin(a * 2) * 0.05, cz + Math.sin(a) * orbit), _q, _s.setScalar(size)));
      }
    }
  }

  // A tower under an aura or a timed buff: a pulsing ground ring and rising sparkles.
  // `aura` and `buff` say which of the two it has.
  tower(t, dt, aura, buff) {
    if (!aura && !buff) return;
    const fx = this.fx, T = this.t;
    const ring = (radius, color) => {
      if (this.nRing >= RING_MAX) return;
      const i = this.nRing++;
      const pulse = 1 + Math.sin(T * 3 + t.uid) * 0.06;
      this.rings.setMatrixAt(i, _m.compose(_p.set(t.x, 0.18, t.z), _q.identity(), _s.set(radius * pulse, 1, radius * pulse)));
      this.rings.setColorAt(i, _c.copy(color).multiplyScalar(0.8));
      if (Math.random() < dt * 3) {
        const a = Math.random() * Math.PI * 2;
        fx.add.emit(fx.time, t.x + Math.cos(a) * radius * 0.85, 0.3, t.z + Math.sin(a) * radius * 0.85, 0, 1.6 + Math.random(), 0, color, 1.0, 0.18, 0);
      }
    };
    // Wider than the tower's own rarity ring, so the two never read as one.
    if (aura) ring(2.2, AURA_GOLD);
    if (buff) ring(aura ? 2.6 : 2.2, BUFF_CYAN);
  }

  // The tower that casts an aura or an autocast gives one short outward pulse.
  pulse(t, color) {
    const fx = this.fx;
    fx.ring(t.x, t.z, 1.9, color, 0.55, 0.22, 0.8);
    _c.set(color);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      fx.add.emit(fx.time, t.x + Math.cos(a) * 0.8, 0.5, t.z + Math.sin(a) * 0.8, Math.cos(a) * 0.5, 2.2 + Math.random(), Math.sin(a) * 0.5, _c, 0.7, 0.2, 0);
    }
  }

  // Call once per frame after everything was added; uploads and hides empty meshes.
  end() {
    for (const [mesh, n, color] of [[this.shells, this.nShell, false], [this.stars, this.nStar, false], [this.rings, this.nRing, true]]) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (color) mesh.instanceColor.needsUpdate = true;
    }
    if (this.nShell) this.shellTint.needsUpdate = true;
  }
}

export { AURA_GOLD, BUFF_CYAN };
