// Loads the AI tower and creep models (public/models/ai/, see ai-models.js and
// ai-creep-models.js), fits them to the space a procedural model would take, and
// drives their clips.
// Towers stand on the pedestal, face their target, idle and swing on attack.
// Creeps walk (or fly) with a clip that speeds up and slows with the creep.
// Files load on first use; until then the procedural model stands in.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const pending = new Map(); // id -> Promise<gltf | null>
const ready = new Map();   // id -> gltf, once loaded

export function loadGlb(id) {
  if (!pending.has(id)) {
    pending.set(id, loader.loadAsync(`/models/${id}.glb`)
      .then((gltf) => { smoothNormals(gltf.scene); fixDefaultMetal(gltf.scene); ready.set(id, gltf); return gltf; })
      .catch((err) => { console.warn(`model ${id} failed to load`, err); return null; }));
  }
  return pending.get(id);
}

// glTF defaults metallic and roughness to 1 when a material leaves them out, as the
// TRELLIS models do: a fully metallic surface takes no diffuse light, so the sun and
// fills barely touch it and only the dim environment reflection shows, leaving the
// model dark (most of all on its shaded side). Without a metal map nothing says the
// surface is metal, so treat it as a matte painted one.
function fixDefaultMetal(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m.isMeshStandardMaterial || m.metalnessMap || m.metalness < 1) continue;
      m.metalness = 0;
      if (!m.roughnessMap) m.roughness = 0.8;
      m.needsUpdate = true;
    }
  });
}

// TRELLIS models ship without normals, which GLTFLoader draws flat-shaded (and the
// creep crowd would light as facing up). Give such meshes smooth normals, averaged
// over every vertex at the same position so UV seams do not show as creases.
function smoothNormals(scene) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || o.geometry.attributes.normal) return;
    const geo = o.geometry, P = geo.attributes.position, n = P.count;
    const idx = geo.index ? geo.index.array : null;
    const keyOf = new Int32Array(n), sums = [], keys = new Map();
    for (let v = 0; v < n; v++) {
      const k = `${Math.round(P.getX(v) * 1e4)},${Math.round(P.getY(v) * 1e4)},${Math.round(P.getZ(v) * 1e4)}`;
      let i = keys.get(k);
      if (i === undefined) { i = sums.length / 3; keys.set(k, i); sums.push(0, 0, 0); }
      keyOf[v] = i;
    }
    const tris = idx ? idx.length : n;
    for (let t = 0; t < tris; t += 3) {
      const i0 = idx ? idx[t] : t, i1 = idx ? idx[t + 1] : t + 1, i2 = idx ? idx[t + 2] : t + 2;
      a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2);
      c.sub(b); a.sub(b); c.cross(a); // area-weighted face normal
      for (const v of [i0, i1, i2]) { const s = keyOf[v] * 3; sums[s] += c.x; sums[s + 1] += c.y; sums[s + 2] += c.z; }
    }
    const out = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const s = keyOf[v] * 3;
      a.set(sums[s], sums[s + 1], sums[s + 2]).normalize();
      out[v * 3] = a.x; out[v * 3 + 1] = a.y; out[v * 3 + 2] = a.z;
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.flatShading) { m.flatShading = false; m.needsUpdate = true; }
    }
  });
}

const clip = (clips, ...tests) => {
  for (const t of tests) { const c = clips.find(t); if (c) return c; }
  return null;
};
const named = (re, not = /hit|react|back|left|right/i) => (c) => re.test(c.name) && !not.test(c.name);
// Exactly "Idle" first, then any idle that is not a hit reaction, then a standing
// pose, then the only clip a model has.
const pickIdle = (clips) => clip(clips, (c) => /(^|[|_])idle$/i.test(c.name), named(/idle/i), named(/stand/i))
  || (clips.length === 1 ? clips[0] : null);
const pickAttack = (clips) => clip(clips, named(/attack|punch|shoot|slash|sword|cast|bite|headbutt/i));
const pickMove = (clips, air) => (air
  ? clip(clips, (c) => /(^|[|_])(fast_)?fly(ing)?$/i.test(c.name), named(/fly/i))
  : clip(clips, (c) => /(^|[|_])walk$/i.test(c.name), named(/walk/i), named(/run/i), named(/gallop/i)));

// A clone of the model scaled to fit within `maxH` tall and `maxR` from the
// centre, standing on y = 0 and facing +Z. With `mass`, the model is sized by its
// visual mass instead (the geometric mean of height and width), so tall thin and
// wide flat models of the same class read as the same size; the box still caps it.
function fitted(gltf, { maxH, maxR, yaw, mass }) {
  const model = cloneSkinned(gltf.scene);
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  if (yaw) model.rotation.y = yaw;
  // Skinned bounds come from the bone matrices, which are only filled in by a
  // render; update them first or the measured size is meaningless.
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.update(); o.boundingBox = null; } });
  const box = new THREE.Box3().setFromObject(model, true);
  const size = box.getSize(new THREE.Vector3());
  const width = Math.max(size.x, size.z) || 1;
  const fit = Math.min(maxH / (size.y || 1), (maxR * 2) / width);
  const k = mass ? Math.min(fit, mass / Math.sqrt((size.y || 1) * width)) : fit;
  model.scale.multiplyScalar(k);
  const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(k);
  model.position.set(-centre.x, -box.min.y * k, -centre.z);
  const root = new THREE.Group();
  root.add(model);
  return { root, model, height: size.y * k };
}

// Drops the animation hooks of parts inside `root` (the procedural model being
// replaced), keeping hooks on anything else such as the dais or boss rings.
function clearHooks(anim, root, lists, keys) {
  const inside = (o) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
  for (const key of lists) {
    if (!anim[key]) continue;
    const kept = anim[key].filter((h) => !inside(h.obj || h.l || h));
    anim[key].length = 0;
    anim[key].push(...kept);
  }
  for (const key of keys) delete anim[key];
}

// ---------------------------------------------------------------- towers

const TOWER_H = 2.6;    // tallest a model may stand on the dais before the tower's rarity scale
const TOWER_R = 1.4;    // widest it may reach from the centre; long models (lizards, boats) overhang the dais
const TOWER_MASS = 1.75; // target visual mass (see fitted), the same for every model

// A rim light (Fresnel glow on the silhouette) marks rare and unique towers. The
// rim copies of a material are shared per material and rim, so towers of a model
// still draw as one instanced mesh.
const rimCache = new Map();
function rimMaterial(material, rim) {
  const key = `${material.uuid}|${rim.color}|${rim.strength}`;
  let m = rimCache.get(key);
  if (!m) {
    m = material.clone();
    const color = new THREE.Color(rim.color).multiplyScalar(rim.strength);
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uRim = { value: color };
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uRim;\nvoid main() {')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  totalEmissiveRadiance += uRim * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);`);
    };
    // Colour and strength are uniforms, so every rim shares one shader program; a key
    // per colour would compile a new program (a visible hitch) for each new element.
    m.customProgramCacheKey = () => 'rim';
    rimCache.set(key, m);
  }
  return m;
}

function towerInstance(gltf, spec) {
  // `staticR` widens the limit for unanimated models (buildings, rocks), which
  // would otherwise be squashed flat; animated ones (often long animals) keep it.
  const maxR = (gltf.animations.length ? null : spec.staticR) ?? TOWER_R;
  const inst = fitted(gltf, spec.h ? { maxH: spec.h, maxR, yaw: spec.yaw } : { maxH: TOWER_H, maxR, yaw: spec.yaw, mass: TOWER_MASS });
  inst.mixer = null; inst.playAttack = null;
  if (spec.rim) {
    inst.model.traverse((o) => {
      if (o.isMesh && !Array.isArray(o.material) && o.material.isMeshStandardMaterial) o.material = rimMaterial(o.material, spec.rim);
    });
  }
  if (gltf.animations.length) {
    const mixer = new THREE.AnimationMixer(inst.model);
    const idleClip = pickIdle(gltf.animations), attackClip = pickAttack(gltf.animations);
    const idle = idleClip && mixer.clipAction(idleClip).play();
    if (idle) idle.time = Math.random() * idleClip.duration; // towers built together should not move in lockstep
    if (attackClip) {
      const attack = mixer.clipAction(attackClip);
      attack.setLoop(THREE.LoopOnce, 1);
      // The mixer runs on game time, so the swing follows game speed and pauses.
      mixer.addEventListener('finished', (e) => { if (e.action === attack) idle?.reset().fadeIn(0.15).play(); });
      inst.playAttack = () => {
        if (attack.isRunning()) return;
        attack.reset().fadeIn(0.08).play();
        idle?.fadeOut(0.08);
      };
    }
    inst.mixer = mixer;
  }
  return inst;
}

// Puts the model into `top` (replacing the procedural parts when it loads late)
// and updates the tower's animation hooks. Returns the muzzle height, or null
// while loading; `onSwap(muzzleY)` runs after a late swap.
export function attachTowerGlb(top, spec, anim, baseY, onSwap) {
  const apply = (gltf) => {
    if (!gltf) return null;
    const inst = towerInstance(gltf, spec);
    inst.root.position.y = baseY;
    clearHooks(anim, top, ['spin', 'bob', 'orbit', 'flicker', 'flap', 'pulse'], ['barrels', 'press', 'hammer', 'scythe']);
    top.clear();
    top.add(inst.root);
    anim.head = inst.root;
    anim.headYaw = true;
    anim.mixer = inst.mixer;
    anim.playAttack = inst.playAttack;
    // Models without clips (golems that are rocks, crystals, buildings) breathe and
    // squash on attack instead (see the tower loop in world.js).
    anim.life = !gltf.animations.length;
    return baseY + inst.height;
  };
  const gltf = ready.get(spec.id);
  if (gltf) return apply(gltf);
  loadGlb(spec.id).then((g) => { const muzzle = apply(g); if (muzzle != null) onSwap?.(muzzle); });
  return null;
}

// ---------------------------------------------------------------- creeps

const CREEP_H = 1.9;     // ground creep height before the size scale
const CREEP_AIR_H = 1.3; // flyer body height; it hovers at FLY_Y
const CREEP_R = 1.1;     // long-bodied creeps (wolves, dinosaurs) need room along their walk direction
const FLY_Y = 2.6;

// When set (by the game world), curated creeps are drawn by this CreepCrowd instead
// of a cloned model per creep. The gallery leaves it unset and clones as before.
let crowd = null;
export function setCreepCrowd(c) { crowd = c; }

// Replaces the procedural body in `body` (the creep's inner group) with the
// model. Returns the model height, or null while loading.
const crowdKey = (spec, air) => `${spec.id}|${air ? 'air' : 'ground'}|${spec.h ?? ''}|${spec.yaw ?? ''}`;
const fitCreep = (gltf, spec, air) => fitted(gltf, { maxH: spec.h ?? (air ? CREEP_AIR_H : CREEP_H), maxR: CREEP_R, yaw: spec.yaw });
const crowdModel = (gltf, spec, air) => crowd.get(crowdKey(spec, air))
  || crowd.add(crowdKey(spec, air), fitCreep(gltf, spec, air), gltf.animations.length ? pickMove(gltf.animations, air) || pickIdle(gltf.animations) : null);

// Loads a creep model and bakes it for the crowd ahead of the first spawn.
export function prepareCreepGlb(spec, air) {
  return loadGlb(spec.id).then((gltf) => { if (gltf && crowd) crowdModel(gltf, spec, air); });
}

// Models without clips (the AI creep set) move as rigid bodies: `spec.gait` picks
// the motion and `spec.cat` its tempo (see poseRigid). The model hangs from a pivot
// that the pose moves: at the feet for walkers, at the body centre for flyers so
// banking does not swing the body like a pendulum.
function rigidPivot(body, anim, spec, air, height, child) {
  const pivot = new THREE.Group();
  if (air) { pivot.position.y = FLY_Y; child.position.y = -height / 2; anim.body = pivot; anim.bodyY = FLY_Y; }
  pivot.add(child);
  body.add(pivot);
  anim.rigid = { gait: spec.gait, cat: spec.cat || 'normal', beat: spec.beat || 9, pivot, air, half: height / 2 };
}

export function attachCreepGlb(body, spec, anim, air, onSwap) {
  const apply = (gltf) => {
    if (!gltf) return null;
    const fit = () => fitCreep(gltf, spec, air);
    const rigid = !!spec.gait && !gltf.animations.length;
    clearHooks(anim, body, ['legs', 'arms', 'orbit'], ['flap', 'head', 'body']);
    anim.float = false;
    for (const part of [...body.children]) if (!part.userData.keep) body.remove(part);
    if (crowd) {
      // The crowd draws the model at an empty anchor that animations move like the model.
      const model = crowdModel(gltf, spec, air);
      const anchor = new THREE.Group();
      if (rigid) rigidPivot(body, anim, spec, air, model.height, anchor);
      else {
        if (air) { anchor.position.y = FLY_Y - model.height / 2; anim.body = anchor; anim.bodyY = anchor.position.y; }
        body.add(anchor);
      }
      anim.crowd = { model, anchor, time: Math.random() * model.dur, gold: false };
      return air ? FLY_Y + model.height / 2 : model.height;
    }
    const inst = fit();
    if (rigid) rigidPivot(body, anim, spec, air, inst.height, inst.root);
    else {
      if (air) { inst.root.position.y = FLY_Y - inst.height / 2; anim.body = inst.root; anim.bodyY = inst.root.position.y; }
      body.add(inst.root);
    }
    if (gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(inst.model);
      const moveClip = pickMove(gltf.animations, air) || pickIdle(gltf.animations);
      if (moveClip) {
        const move = mixer.clipAction(moveClip).play();
        move.time = Math.random() * moveClip.duration;
      }
      anim.mixer = mixer;
    }
    return air ? FLY_Y + inst.height / 2 : inst.height;
  };
  const gltf = ready.get(spec.id);
  if (gltf) return apply(gltf);
  loadGlb(spec.id).then((g) => { const h = apply(g); if (h != null) onSwap?.(h); });
  return null;
}

// Stride rate and amplitude per category: small creeps scurry, big ones stomp.
const TEMPO = { mass: [1.35, 1.2], normal: [1, 1], champion: [0.85, 0.8], boss: [0.6, 0.6], air: [1, 1] };
export const rigidStride = (R, phase) => TEMPO[R.cat][0] * phase;

// Sets a rigid creep's pivot for this frame. `phase` is the walk phase (it follows
// slows and stops when stunned), `T` the time, `uid` a per-creep offset, `yawRate`
// the turn rate (flyers bank into turns). `raid` ({ k, lunge }) adds the melee
// wind-up, blow and, for flyers, the dive while attacking the crystal. Angles are
// radians, offsets world units before the creep's size scale.
export function poseRigid(R, phase, T, uid, yawRate = 0, raid = null) {
  const P = R.pivot, a = TEMPO[R.cat][1];
  P.rotation.set(0, 0, 0);
  P.scale.set(1, 1, 1);
  P.position.set(0, 0, 0);
  if (!R.air) {
    const s = rigidStride(R, phase), sn = Math.sin(s);
    if (R.gait === 'quad') {
      P.rotation.x = 0.10 * a * sn;
      P.rotation.z = 0.03 * a * sn;
      P.position.y = 0.06 * a * Math.abs(sn);
      P.scale.set(1, 1 - 0.02 * a * sn, 1 + 0.04 * a * sn);
    } else {
      P.rotation.z = 0.09 * a * sn;
      P.rotation.x = 0.05 + 0.03 * a * Math.sin(2 * s);
      P.rotation.y = 0.05 * a * sn;
      P.position.y = 0.08 * a * Math.abs(sn);
      const f = Math.max(0, Math.cos(2 * s)); // footfall squash
      P.scale.set(1 + 0.02 * a * f, 1 - 0.04 * a * f, 1 + 0.02 * a * f);
    }
  } else {
    const t = 3 * T + uid;
    P.position.y = FLY_Y + (R.gait === 'hover' ? 0.2 : 0.15) * Math.sin(t);
    P.rotation.z = Math.max(-0.35, Math.min(0.35, -yawRate * 0.12)) + 0.06 * Math.sin(1.6 * T + uid);
    P.rotation.x = 0.10 + 0.03 * Math.sin(t);
    if (R.gait === 'flap') {
      const w = R.beat * T + uid;
      P.scale.set(1 + 0.07 * Math.sin(w), 1 - 0.04 * Math.sin(w), 1);
      P.position.y += 0.06 * Math.cos(w);
    } else if (R.gait === 'buzz') {
      const w = 30 * T + uid;
      P.scale.x = 1 + 0.025 * Math.sin(w);
      P.position.y += 0.02 * Math.sin(0.7 * w);
      P.position.x = 0.08 * Math.sin(1.3 * T + uid);
    } else {
      P.scale.setScalar(1 + 0.03 * Math.sin(2 * T + uid));
      P.rotation.y = 0.08 * Math.sin(0.9 * T + uid);
    }
  }
  if (raid) {
    // Rear back, snap forward into the blow (at k = 0.5) with a small scale punch.
    const { k, lunge } = raid;
    P.rotation.x += k < 0.35 ? -0.2 * (k / 0.35) : k < 0.5 ? -0.2 * (1 - (k - 0.35) / 0.15) : 0;
    P.scale.multiplyScalar(1 + 0.06 * Math.max(0, 1 - Math.abs(k - 0.5) / 0.1));
    if (R.air) P.position.y -= 0.6 * lunge;
  }
}
