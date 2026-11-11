// A lighter bloom than three's UnrealBloomPass, for tile-based GPUs where each render
// pass costs a full load and store of its target: the bright parts are blurred at
// two small sizes (quarter and eighth of the bloom buffer) in six small passes, and
// the result is not blended back here. The grade pass samples `textureA` and
// `textureB` and adds them, which saves the full-screen additive blend.
//
// Same knobs as UnrealBloomPass (strength, threshold, radius, enabled), so map
// settings and the bloom toggle keep working.

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Bright pass and 4-tap downsample in one: keeps what is brighter than the threshold.
const BRIGHT = `
  uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
  vec3 bright(vec2 uv) {
    vec3 c = texture2D(tDiffuse, uv).rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    return c * smoothstep(uThreshold, uThreshold + 0.01, l);
  }
  void main() {
    vec2 o = uTexel * 0.5;
    vec3 c = bright(vUv + vec2(-o.x, -o.y)) + bright(vUv + vec2(o.x, -o.y)) + bright(vUv + vec2(-o.x, o.y)) + bright(vUv + vec2(o.x, o.y));
    gl_FragColor = vec4(c * 0.25, 1.0);
  }`;

// 9-tap separable Gaussian using bilinear taps (5 fetches).
const BLUR = `
  uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
    vec2 o1 = uDir * 1.3846154, o2 = uDir * 3.2307692;
    c += (texture2D(tDiffuse, vUv + o1).rgb + texture2D(tDiffuse, vUv - o1).rgb) * 0.3162162;
    c += (texture2D(tDiffuse, vUv + o2).rgb + texture2D(tDiffuse, vUv - o2).rgb) * 0.0702703;
    gl_FragColor = vec4(c, 1.0);
  }`;

const COPY = `uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0); }`;

const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

export class LiteBloomPass extends Pass {
  constructor(strength = 0.75, radius = 0.55, threshold = 0.82) {
    super();
    this.strength = strength;
    this.radius = radius;
    this.threshold = threshold;
    this.needsSwap = false;
    this.a = target(); this.b = target(); this.tmpA = target(); this.tmpB = target();
    this.bright = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: threshold } }, vertexShader, fragmentShader: BRIGHT, depthTest: false, depthWrite: false });
    this.blur = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader, fragmentShader: BLUR, depthTest: false, depthWrite: false });
    this.copy = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader, fragmentShader: COPY, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.copy);
  }

  get textureA() { return this.a.texture; }
  get textureB() { return this.b.texture; }

  // Weights of the two levels, as UnrealBloomPass mixes its mip levels by radius.
  get weights() {
    const f = (x) => x + (1.2 - 2 * x) * this.radius;
    return [this.strength * f(1.0), this.strength * (f(0.8) + f(0.6))];
  }

  // width and height are the bloom buffer size (the world scales them down).
  setSize(width, height) {
    const w = Math.max(1, Math.round(width / 2)), h = Math.max(1, Math.round(height / 2));
    this.a.setSize(w, h); this.tmpA.setSize(w, h);
    const w2 = Math.max(1, Math.round(w / 2)), h2 = Math.max(1, Math.round(h / 2));
    this.b.setSize(w2, h2); this.tmpB.setSize(w2, h2);
  }

  _draw(renderer, material, target) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }

  render(renderer, writeBuffer, readBuffer) {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const src = readBuffer.texture;
    this.bright.uniforms.tDiffuse.value = src;
    this.bright.uniforms.uTexel.value.set(1 / src.image.width, 1 / src.image.height);
    this.bright.uniforms.uThreshold.value = this.threshold;
    this._draw(renderer, this.bright, this.a);
    const blur = (rt, tmp, spread) => {
      const u = this.blur.uniforms;
      u.tDiffuse.value = rt.texture; u.uDir.value.set(spread / rt.width, 0); this._draw(renderer, this.blur, tmp);
      u.tDiffuse.value = tmp.texture; u.uDir.value.set(0, spread / rt.height); this._draw(renderer, this.blur, rt);
    };
    blur(this.a, this.tmpA, 1.0);
    this.copy.uniforms.tDiffuse.value = this.a.texture;
    this._draw(renderer, this.copy, this.b);
    blur(this.b, this.tmpB, 1.6);
    renderer.autoClear = autoClear;
  }

  dispose() {
    for (const t of [this.a, this.b, this.tmpA, this.tmpB]) t.dispose();
    for (const m of [this.bright, this.blur, this.copy]) m.dispose();
    this.quad.dispose();
  }
}
