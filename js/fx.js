// Efectos atmosféricos: cielo, nubes, partículas, niebla, rayos de luna y tormenta.
import * as THREE from '../vendor/three.module.js';
import { rng, sstep } from './util.js';

// ── Cielo nocturno con nubes animadas, luna y estrellas (un solo shader) ─────
export function createSky(uniforms, moonDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: uniforms.uTime,
      uFog: { value: new THREE.Color(0x0d2228) },
      uMoonDir: { value: moonDir.clone() },
      uMoonColor: { value: new THREE.Color(0x9cb9ff) },
      uFlash: { value: 0 },
      uFlashDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
      uCover: { value: 0.3 },
      uSpeed: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      uniform float uTime, uFlash, uCover, uSpeed;
      uniform vec3 uFog, uMoonDir, uMoonColor, uFlashDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.7; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uFog * 1.15, vec3(0.012, 0.022, 0.05), pow(h, 0.45));
        // estrellas
        vec2 sp = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 46.0;
        vec2 cell = floor(sp), f = fract(sp) - 0.5;
        float hs = hash(cell);
        vec2 off = (vec2(hash(cell + 1.3), hash(cell + 7.1)) - 0.5) * 0.6;
        float star = step(0.9, hs) * smoothstep(0.1, 0.0, length(f - off));
        star *= 0.55 + 0.45 * sin(uTime * (1.0 + hs * 3.0) + hs * 40.0);
        col += vec3(0.8, 0.88, 1.0) * star * smoothstep(0.05, 0.4, d.y);
        // luna
        float md = max(dot(d, uMoonDir), 0.0);
        float disc = smoothstep(0.9982, 0.9989, md);
        col += uMoonColor * (pow(md, 500.0) * 0.9 + pow(md, 40.0) * 0.28 + pow(md, 6.0) * 0.1);
        col = mix(col, vec3(1.0, 0.98, 0.92) * 1.6, disc);
        // nubes
        vec2 cuv = d.xz / (d.y + 0.22);
        float t = uTime * uSpeed;
        float c = fbm(cuv * 1.1 + vec2(t * 0.016, t * 0.007));
        c = fbm(cuv * 2.3 + c * 1.6 - vec2(t * 0.022, 0.0)) * 0.6 + c * 0.4;
        float cov = smoothstep(uCover, uCover + 0.38, c);
        vec3 cc = mix(vec3(0.02, 0.035, 0.06), vec3(0.14, 0.18, 0.26), c * c * 1.6);
        cc += uMoonColor * pow(md, 10.0) * 0.55 * (1.0 - cov * 0.5);
        cc += vec3(0.75, 0.84, 1.0) * uFlash * (0.25 + 1.4 * pow(max(dot(d, uFlashDir), 0.0), 3.0)) * (0.4 + c);
        col = mix(col, cc, cov * 0.92 * smoothstep(-0.02, 0.2, d.y));
        // horizonte fundido con la niebla
        col = mix(uFog + vec3(0.5, 0.6, 0.8) * uFlash * 0.25, col, smoothstep(0.02, 0.34, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), mat);
  sky.renderOrder = 1000; // después de lo opaco: aprovecha el descarte por profundidad
  sky.frustumCulled = false;
  return sky;
}

// ── Partículas (luciérnagas, polen, polvo, llamas de vela) ───────────────────
export function createParticles(uniforms, { positions, map, color, size, amp = [0.5, 0.3, 0.5], speed = 1, twinkle = 0, opacity = 1, seed = 1, sizeJitter = 0.5 }) {
  const n = positions.length / 3, r = rng(seed);
  const seeds = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    seeds[i * 4] = r(); seeds[i * 4 + 1] = 0.6 + r() * 0.8;
    seeds[i * 4 + 2] = 1 - sizeJitter + r() * sizeJitter * 2; seeds[i * 4 + 3] = r();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: {
      uTime: uniforms.uTime, uScale: uniforms.uScale, uFogDensity: uniforms.uFogDensity,
      uMap: { value: map }, uColor: { value: new THREE.Color(color) }, uSize: { value: size },
      uAmp: { value: new THREE.Vector3(...amp) }, uSpeed: { value: speed }, uTwinkle: { value: twinkle }, uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uScale, uSize, uSpeed, uTwinkle, uOpacity, uFogDensity;
      uniform vec3 uAmp;
      attribute vec4 aSeed;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float t = uTime * uSpeed * aSeed.y;
        p.x += sin(t + aSeed.x * 6.283) * uAmp.x;
        p.y += sin(t * 1.31 + aSeed.x * 12.1) * uAmp.y;
        p.z += cos(t * 0.83 + aSeed.x * 9.7) * uAmp.z;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = max(-mv.z, 0.1);
        gl_PointSize = clamp(uSize * aSeed.z * uScale / dist, 0.0, 300.0);
        float tw = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * (1.5 + aSeed.w * 2.5) + aSeed.w * 40.0));
        vAlpha = tw * uOpacity * exp(-uFogDensity * uFogDensity * dist * dist * 0.6);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
        gl_FragColor = vec4(uColor * tex.rgb, tex.a * vAlpha);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.full = n;
  return pts;
}

// ── Niebla baja: dos capas horizontales que se deslizan + volutas flotantes ──
export function createFog(T, bounds) {
  const group = new THREE.Group();
  const layers = [];
  [[0.42, 0.26, 5], [1.05, 0.15, 3.2]].forEach(([y, op, rep], i) => {
    const tex = T.fog.clone(); tex.needsUpdate = true; tex.repeat.set(rep, rep);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: op, depthWrite: false, color: 0xa9cdd2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(0, y, 2); m.renderOrder = 5 + i;
    m.userData.base = op; m.userData.dir = i ? [-0.011, 0.006] : [0.014, 0.009];
    layers.push(m); group.add(m);
  });
  const r = rng(909), puffs = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.SpriteMaterial({ map: T.puff, color: 0x9fc4cc, transparent: true, opacity: 0.08, depthWrite: false });
    const s = new THREE.Sprite(mat);
    const sc = 6 + r() * 5;
    s.scale.set(sc * 1.5, sc * 0.75, 1);
    s.position.set(bounds.minX + r() * (bounds.maxX - bounds.minX), 0.9 + r() * 1.8, bounds.minZ + r() * (bounds.maxZ - bounds.minZ));
    s.userData.base = 0.05 + r() * 0.06; s.userData.v = 0.12 + r() * 0.2; s.renderOrder = 8;
    puffs.push(s); group.add(s);
  }
  const update = (dt, t, cam, fogMul, flash) => {
    for (const m of layers) {
      m.material.map.offset.x += m.userData.dir[0] * dt;
      m.material.map.offset.y += m.userData.dir[1] * dt;
      m.material.opacity = Math.min(0.75, m.userData.base * fogMul) * (1 + flash * 0.8);
    }
    for (const s of puffs) {
      if (!s.visible) continue;
      s.position.x += s.userData.v * dt;
      if (s.position.x > bounds.maxX + 5) s.position.x = bounds.minX - 5;
      const d = s.position.distanceTo(cam.position);
      s.material.opacity = Math.min(0.3, s.userData.base * fogMul) * sstep(1.5, 6, d) * (1 + flash * 1.2);
    }
  };
  return { group, layers, puffs, update };
}

// ── Haces de luz "volumétricos": cintas aditivas que giran hacia la cámara ───
// items: [{ base:Vector3, axis:Vector3, len, width, color:THREE.Color (compartido), opacity }]
export function createRays(T, items) {
  const group = new THREE.Group();
  const rays = [];
  const r = rng(55);
  for (const it of items) {
    const mat = new THREE.MeshBasicMaterial({ map: T.ray, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    mat.color = it.color;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(it.width, it.len), mat);
    const axis = it.axis.clone().normalize();
    m.position.copy(it.base).addScaledVector(axis, it.len * 0.5 - (it.sink || 0));
    m.matrixAutoUpdate = false; m.renderOrder = 9;
    m.userData = { axis, ph: r() * 6.28, base: it.opacity, gain: 1 };
    rays.push(m); group.add(m);
  }
  const X = new THREE.Vector3(), Z = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Matrix4();
  const update = (t, cam, mul) => {
    for (const m of rays) {
      const axis = m.userData.axis;
      C.copy(cam.position).sub(m.position);
      Z.copy(C).addScaledVector(axis, -C.dot(axis));
      if (Z.lengthSq() < 1e-6) Z.set(1, 0, 0);
      Z.normalize();
      X.crossVectors(axis, Z).normalize();
      M.makeBasis(X, axis, Z); M.setPosition(m.position);
      m.matrix.copy(M); m.matrixWorldNeedsUpdate = true;
      m.material.opacity = m.userData.base * m.userData.gain * (0.7 + 0.3 * Math.sin(t * 0.35 + m.userData.ph)) * Math.min(2, mul);
    }
  };
  return { group, rays, update };
}

// ── Tormenta: relámpagos ocasionales, suaves, sin estrobos ───────────────────
export class Storm {
  constructor(cfg, T) {
    this.cfg = cfg;
    this.enabled = cfg.enabled;
    this.flash = 0; this.t = 99; this.next = cfg.firstDelay;
    this.dir = new THREE.Vector3(0, 0.4, -1).normalize();
    this.onStrike = null;
    const mat = new THREE.MeshBasicMaterial({ map: T.bolt, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    this.bolt = new THREE.Mesh(new THREE.PlaneGeometry(26, 100), mat);
    this.bolt.visible = false; this.bolt.renderOrder = 1001;
  }
  strike() {
    this.t = 0;
    const a = Math.random() * Math.PI * 2;
    this.dir.set(Math.sin(a), 0.42, Math.cos(a)).normalize();
    this.bolt.userData.a = a;
    this.bolt.scale.x = Math.random() < 0.5 ? -1 : 1;
    this.next = this.cfg.minInterval + Math.random() * (this.cfg.maxInterval - this.cfg.minInterval);
    if (this.onStrike) this.onStrike(0.7 + Math.random() * 1.3);
  }
  update(dt, cam, active) {
    if (this.enabled && active) {
      this.next -= dt;
      if (this.next <= 0) this.strike();
    }
    this.t += dt;
    // Un único pulso: subida suave (0,16 s) y caída lenta. Nada de parpadeos.
    this.flash = this.t < 0.16 ? sstep(0, 0.16, this.t) : Math.exp(-(this.t - 0.16) / 0.6);
    if (this.flash < 0.004) this.flash = 0;
    const b = this.bolt;
    b.visible = this.flash > 0.05;
    if (b.visible) {
      const a = b.userData.a || 0;
      b.position.set(cam.position.x + Math.sin(a) * 150, 62, cam.position.z + Math.cos(a) * 150);
      b.rotation.y = a + Math.PI;
      b.material.opacity = Math.min(1, this.flash * this.flash * 1.1);
    }
  }
}
