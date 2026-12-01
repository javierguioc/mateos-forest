// Construcción del mundo: habitaciones, puertas, luces y objetos interactivos.
import * as THREE from '../vendor/three.module.js';
import { CONFIG } from './config.js';
import { rng, sstep, lerp, clamp, ease, boxGeo } from './util.js';
import { createSky, createParticles, createRays, Storm } from './fx.js';
import { groundHeight, buildForest } from './forest.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

class Door {
  constructor(id, def, apply, closedBox, openBoxes = []) {
    Object.assign(this, { id, def, apply, closedBox, openBoxes, open: false, t: 0, duration: 2.8 });
    this.sync(0);
  }
  set(open, instant = false) {
    this.open = open;
    if (instant) { this.t = open ? 1 : 0; this.sync(0); }
  }
  update(dt, time) {
    const target = this.open ? 1 : 0;
    if (this.t === target) return;
    this.t = clamp(this.t + (Math.sign(target - this.t) * dt) / this.duration, 0, 1);
    this.sync(time);
  }
  sync(time) {
    this.apply(ease(this.t), this.t, time);
    this.closedBox.active = this.t < 0.8;
    this.openBoxes.forEach((b) => (b.active = this.t > 0.5));
  }
}

export class World {
  constructor(T) {
    this.T = T;
    this.scene = new THREE.Scene();
    this.uniforms = { uTime: { value: 0 }, uScale: { value: 600 }, uFogDensity: { value: 0.04 } };
    this.boxes = []; this.circles = []; this.interactables = []; this.updaters = [];
    this.topHide = []; this.candles = []; this.doors = {}; this.particles = [];
    this.runes = {}; this.pedestals = {}; this.lanterns = []; this.rayItems = [];
    const E = CONFIG.environment;
    this.moonDir = V3(E.moonDirection.x, E.moonDirection.y, E.moonDirection.z).normalize();
    this.colors = {
      moon: new THREE.Color(E.moonColor), warm: new THREE.Color(E.warmColor),
      fogF: new THREE.Color(E.fogColorForest), fogS: new THREE.Color(E.fogColorSanctuary), fogV: new THREE.Color(E.fogColorVestibule),
      shaft: new THREE.Color(0x9fc0ff),
    };
    this.height = groundHeight;
    this.sanctuarySolved = false;
  }

  // Etapas de construcción (se ejecutan una por fotograma para animar la carga).
  stages() {
    return [
      () => { this.makeMaterials(); this.makeLights(); },
      () => this.buildVestibule(),
      ...buildForest(this),
      () => this.buildSanctuary(),
      () => this.finalize(),
    ];
  }

  // ── Materiales compartidos ────────────────────────────────────────────────
  makeMaterials() {
    const T = this.T, S = (o) => new THREE.MeshStandardMaterial(o);
    this.mats = {
      ground: S({ map: T.ground, normalMap: T.groundN, roughness: 1 }),
      bark: S({ map: T.bark, normalMap: T.barkN, roughness: 1 }),
      wall: S({ map: T.wall, normalMap: T.wallN, roughness: 0.95 }),
      floor: S({ map: T.floor, normalMap: T.floorN, roughness: 0.88 }),
      rock: S({ map: T.rock, normalMap: T.rockN, roughness: 0.95 }),
      wood: S({ map: T.wood, normalMap: T.woodN, roughness: 0.85 }),
      woodDark: S({ map: T.wood, normalMap: T.woodN, roughness: 0.9, color: 0x7a7066 }),
      iron: S({ color: 0x2a2c30, roughness: 0.5, metalness: 0.35 }),
      bronze: S({ color: 0xa87f42, roughness: 0.4, metalness: 0.4 }),
      wax: S({ color: 0xe8dcc0, roughness: 0.6, emissive: 0x6a300a, emissiveIntensity: 0.7 }),
      dark: new THREE.MeshBasicMaterial({ color: 0x020303 }),
    };
  }

  // ── Luces: 1 hemisférica + luna + 6 puntuales (número fijo: sin recompilar) ─
  makeLights() {
    const E = CONFIG.environment, c = this.colors;
    const hemi = new THREE.HemisphereLight(0x3a5a86, 0x0c1a12, E.ambientIntensity);
    const moon = new THREE.DirectionalLight(c.moon, E.moonIntensity);
    moon.position.copy(this.moonDir).multiplyScalar(70).add(V3(0, 0, -2));
    moon.target.position.set(0, 0, -2);
    const s = moon.shadow;
    s.camera.left = -26; s.camera.right = 26; s.camera.top = 28; s.camera.bottom = -28; s.camera.near = 5; s.camera.far = 150;
    s.bias = -0.0006; s.normalBias = 0.06; s.mapSize.set(1024, 1024);
    s.autoUpdate = false; s.needsUpdate = true; // sombra estática: se calcula una sola vez
    this.scene.add(hemi, moon, moon.target);
    const P = (color, intensity, dist, x, y, z) => {
      const l = new THREE.PointLight(color, intensity, dist, 2);
      l.position.set(x, y, z); l.userData.base = intensity; l.userData.gain = 1; l.userData.ph = Math.random() * 10;
      this.scene.add(l); return l;
    };
    const R = CONFIG.puzzles.runes, A = CONFIG.puzzles.sequence.altar;
    this.lights = {
      hemi, moon,
      torch: P(c.warm, 20, 12, 1.6, 2.35, 15.4),
      lanterns: R.lanterns.map((p) => P(c.warm, 26, 13, p.x, 2.1, p.z)),
      mech: P(0x58ffd6, 16, 12, R.mechanism.x, 2.5, R.mechanism.z + 2.3),
      sanctA: P(c.warm, 34, 17, -1.6, 2.5, A.z + 2.4),
      sanctB: P(c.warm, 30, 17, 1.6, 2.6, A.z - 2.8),
    };
    this.lights.mech.userData.gain = 0.12;
    this.warmLights = [this.lights.torch, ...this.lights.lanterns, this.lights.sanctA, this.lights.sanctB];
    this.sky = createSky(this.uniforms, this.moonDir);
    this.scene.add(this.sky);
    this.scene.fog = new THREE.FogExp2(c.fogF.getHex(), E.fogDensity);
    this.storm = new Storm(CONFIG.storm, this.T);
    this.scene.add(this.storm.bolt);
  }

  // ── Ayudantes de construcción ─────────────────────────────────────────────
  box(w, h, d, mat, x, y, z, { tile = 2.5, cast = true, parent = this.scene } = {}) {
    const m = new THREE.Mesh(boxGeo(w, h, d, tile), mat);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
    parent.add(m); return m;
  }
  wall(x0, z0, x1, z1, h, { y0 = -0.5, collide = true, mat = this.mats.wall } = {}) {
    const m = this.box(x1 - x0, h - y0, z1 - z0, mat, (x0 + x1) / 2, (h + y0) / 2, (z0 + z1) / 2);
    if (collide) this.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, active: true });
    return m;
  }
  mesh(geo, mat, x, y, z, parent = this.scene) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  decal(tex, w, h, color, parent = this.scene) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    mat.color.set(color);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.renderOrder = 4; parent.add(m); return m;
  }
  flame(size, color = 0xffffff, parent = this.scene) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.flame, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color, fog: false }));
    s.scale.set(size * 0.5, size, 1); s.center.set(0.5, 0.28); s.userData.size = size; s.userData.ph = Math.random() * 10; s.renderOrder = 10;
    parent.add(s);
    this.updaters.push((dt, t) => {
      if (!s.visible) return;
      const k = 1 + 0.12 * Math.sin(t * 11 + s.userData.ph) + 0.08 * Math.sin(t * 23.7 + s.userData.ph * 2);
      s.scale.set(size * 0.5 * (2 - k), size * k, 1);
    });
    return s;
  }
  glow(size, color, opacity = 0.5, parent = this.scene) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.T.puff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color, opacity, fog: false }));
    s.scale.set(size, size, 1); s.renderOrder = 9; parent.add(s); return s;
  }
  addInteractable(o) {
    this.interactables.push(Object.assign({ range: CONFIG.player.interactRange, normal: null, mapColor: '#e6bf78' }, o));
    return o;
  }
  candle(x, y, z, h = 0.22) { this.candles.push({ x, y, z, h }); }

  // Puerta de madera con herrajes; el pivote queda en la bisagra.
  woodDoor(w, h) {
    const g = new THREE.Group();
    this.box(w, h, 0.12, this.mats.wood, w / 2, h / 2, 0, { tile: 1.3, cast: false, parent: g });
    for (const y of [0.4, h / 2, h - 0.4]) this.box(w * 0.97, 0.13, 0.16, this.mats.iron, w / 2, y, 0, { cast: false, parent: g });
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20), this.mats.bronze);
      ring.position.set(w - 0.26, h * 0.44, s * 0.095); g.add(ring);
    }
    return g;
  }

  // ── El Umbral (vestíbulo) ─────────────────────────────────────────────────
  buildVestibule() {
    const R = CONFIG.rooms.vestibule, b = R.bounds, Tk = CONFIG.wallThickness, H = R.height, M = this.mats;
    const D = CONFIG.doors.entrance, F = CONFIG.rooms.forest.bounds;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, w = b.maxX - b.minX, d = b.maxZ - b.minZ;
    const floor = this.mesh(new THREE.PlaneGeometry(w, d), M.floor, cx, 0.02, cz);
    floor.rotation.x = -Math.PI / 2; floor.geometry.attributes.uv.array.forEach((v, i, a) => (a[i] = v * (i % 2 ? d / 2.5 : w / 2.5)));
    floor.castShadow = false;
    this.wall(b.minX - Tk, b.minZ, b.minX, b.maxZ + Tk, H + 0.4);
    this.wall(b.maxX, b.minZ, b.maxX + Tk, b.maxZ + Tk, H + 0.4);
    this.wall(b.minX, b.maxZ, b.maxX, b.maxZ + Tk, H + 0.4);
    const ceil = this.box(w + Tk * 2, 0.3, d + Tk, M.woodDark, cx, H + 0.15, cz + Tk / 2, { tile: 1.6 });
    this.topHide.push(ceil);
    for (let i = 0; i < 4; i++) this.topHide.push(this.box(w, 0.24, 0.24, M.wood, cx, H - 0.12, b.minZ + 0.8 + i * 1.8, { tile: 1.2, cast: false }));

    // Muro sur del bosque con el hueco de la puerta + dintel
    const hw = D.width / 2, WH = 4.4;
    this.wall(F.minX - Tk, F.maxZ, -hw, F.maxZ + Tk, WH);
    this.wall(hw, F.maxZ, F.maxX + Tk, F.maxZ + Tk, WH);
    this.box(D.width, WH - D.height, Tk, M.wall, 0, (WH + D.height) / 2, D.z);
    // Marco de piedra a ambos lados del muro
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) this.box(0.3, D.height + 0.2, 0.2, M.rock, sx * (hw + 0.13), (D.height + 0.2) / 2, D.z + sz * (Tk / 2 + 0.06), { tile: 1.2, cast: false });
      this.box(D.width + 0.9, 0.34, 0.24, M.rock, 0, D.height + 0.3, D.z + sz * (Tk / 2 + 0.06), { tile: 1.2, cast: false });
    }
    // Hoja de la puerta
    const pivot = this.woodDoor(D.width, D.height);
    pivot.position.set(-hw, 0, D.z); this.scene.add(pivot);
    const rune = this.decal(this.T.glyph.branch, 0.62, 0.62, 0x58ffd6, pivot);
    rune.position.set(hw, 1.82, 0.075);
    const runeBack = this.decal(this.T.glyph.branch, 0.62, 0.62, 0x58ffd6, pivot);
    runeBack.position.set(hw, 1.82, -0.075);
    this.updaters.push((dt, t) => {
      const k = (0.55 + 0.25 * Math.sin(t * 1.6)) * (1 + this.doors.entrance.t * 2.5);
      rune.material.color.setRGB(0.35 * k, 1.0 * k, 0.84 * k); runeBack.material.color.copy(rune.material.color);
    });
    const closed = { minX: -hw, maxX: hw, minZ: D.z - 0.5, maxZ: D.z + 0.5, active: true };
    const leaf = { minX: -hw - 0.12, maxX: -hw + 0.1, minZ: D.z - D.width, maxZ: D.z, active: false };
    this.boxes.push(closed, leaf);
    this.doors.entrance = new Door('entrance', D, (e) => { pivot.rotation.y = e * 1.72; }, closed, [leaf]);
    this.addInteractable({
      id: 'entrance', kind: 'entrance', name: D.name, pos: V3(0, 1.4, D.z + 0.2), range: 2.7,
      label: () => (this.doors.entrance.open ? null : 'Abrir la puerta'), mapColor: '#e6bf78',
    });
    // Letrero y antorcha
    const sign = this.mesh(new THREE.PlaneGeometry(2.3, 0.58), new THREE.MeshStandardMaterial({ map: this.T.sign, roughness: 0.8, emissiveMap: this.T.sign, emissive: 0xffffff, emissiveIntensity: 0.22 }), 0, 3.14, D.z + Tk / 2 + 0.2);
    sign.castShadow = false;
    const tl = this.lights.torch.position;
    this.box(0.08, 0.5, 0.08, M.iron, b.maxX - 0.12, tl.y - 0.45, tl.z, { cast: false }).rotation.z = 0.35;
    this.mesh(new THREE.CylinderGeometry(0.09, 0.05, 0.22, 8), M.iron, b.maxX - 0.22, tl.y - 0.2, tl.z);
    this.flame(0.5, 0xffffff).position.set(b.maxX - 0.22, tl.y - 0.1, tl.z);
    this.glow(1.5, this.colors.warm, 0.35).position.set(b.maxX - 0.22, tl.y, tl.z);
    // Barriles y cajas (ambientación)
    const barrel = new THREE.CylinderGeometry(0.34, 0.3, 0.9, 12);
    [[b.minX + 0.5, b.maxZ - 0.55], [b.minX + 1.25, b.maxZ - 0.5]].forEach(([x, z]) => {
      this.mesh(barrel, M.wood, x, 0.45, z); this.circles.push({ x, z, r: 0.4 });
    });
    this.box(0.7, 0.7, 0.7, M.wood, b.maxX - 0.6, 0.35, b.maxZ - 0.6, { tile: 1 }).rotation.y = 0.3;
    this.circles.push({ x: b.maxX - 0.6, z: b.maxZ - 0.6, r: 0.55 });
  }

  // ── El Santuario Oculto ───────────────────────────────────────────────────
  buildSanctuary() {
    const R = CONFIG.rooms.sanctuary, b = R.bounds, Tk = CONFIG.wallThickness, H = R.height, M = this.mats, T = this.T;
    const D = CONFIG.doors.exit, Q = CONFIG.puzzles.sequence, r = rng(606);
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ, cz = (b.minZ + b.maxZ) / 2;
    const floor = this.mesh(new THREE.PlaneGeometry(w, d), M.floor, 0, 0.03, cz);
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    floor.geometry.attributes.uv.array.forEach((v, i, a) => (a[i] = v * (i % 2 ? d / 3 : w / 3)));
    this.wall(b.minX - Tk, b.minZ - Tk, b.minX, b.maxZ, H + 0.3);
    this.wall(b.maxX, b.minZ - Tk, b.maxX + Tk, b.maxZ, H + 0.3);
    const hw = D.width / 2;
    this.wall(b.minX, b.minZ - Tk, -hw, b.minZ, H + 0.3);
    this.wall(hw, b.minZ - Tk, b.maxX, b.minZ, H + 0.3);
    this.box(D.width, H + 0.3 - D.height, Tk, M.wall, 0, (H + 0.3 + D.height) / 2, D.z);
    this.topHide.push(this.box(w + Tk * 2, 0.3, d + Tk, M.woodDark, 0, H + 0.15, cz - Tk / 2, { tile: 1.6 }));
    // Vigas y pilares de madera
    for (let i = 0; i < 4; i++) {
      const z = b.maxZ - 1.2 - i * 3.1;
      this.topHide.push(this.box(w, 0.32, 0.3, M.wood, 0, H - 0.16, z, { tile: 1.2, cast: false }));
      for (const sx of [-1, 1]) this.box(0.3, H, 0.3, M.wood, sx * (b.maxX - 0.15), H / 2, z, { tile: 1.2, cast: false });
    }
    for (const sx of [-1, 1]) this.box(0.2, 0.2, d, M.wood, sx * (b.maxX - 0.1), 2.9, cz, { tile: 1.2, cast: false });

    // Altar central
    const A = Q.altar;
    this.mesh(new THREE.CylinderGeometry(2.1, 2.2, 0.1, 40), M.rock, A.x, 0.05, A.z).castShadow = false;
    this.box(1.5, 0.95, 0.85, M.rock, A.x, 0.52, A.z, { tile: 1.4 });
    this.box(1.75, 0.12, 1.05, M.rock, A.x, 1.05, A.z, { tile: 1.4 });
    this.boxes.push({ minX: A.x - 0.8, maxX: A.x + 0.8, minZ: A.z - 0.48, maxZ: A.z + 0.48, active: true });
    this.mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.16, 12), M.bronze, A.x, 1.19, A.z);
    const orbMat = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.15, emissive: 0x7fb0ff, emissiveIntensity: 0.25 });
    const orb = this.mesh(new THREE.SphereGeometry(0.2, 24, 16), orbMat, A.x, 1.46, A.z);
    const orbGlow = this.glow(1.4, 0x9fc0ff, 0.25); orbGlow.position.set(A.x, 1.46, A.z);
    for (const [dx, dz] of [[-0.6, 0.3], [0.62, 0.28], [-0.55, -0.3], [0.5, -0.34], [0.72, 0]]) this.candle(A.x + dx, 1.11, A.z + dz, 0.14 + r() * 0.16);
    // Óculo en el techo con haz de luna sobre el altar
    const ring = this.mesh(new THREE.TorusGeometry(0.8, 0.09, 8, 28), M.bronze, A.x, H - 0.02, A.z); ring.rotation.x = Math.PI / 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.78, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.7, 1.2), fog: false }));
    disc.rotation.x = Math.PI / 2; disc.position.set(A.x, H - 0.03, A.z); this.scene.add(disc);
    this.topHide.push(ring, disc);
    this.rayItems.push({ base: V3(A.x, 0.6, A.z), axis: V3(0, 1, 0), len: H - 0.5, width: 2.3, color: this.colors.shaft, opacity: 0.2, tag: 'shaft' });
    this.addInteractable({ id: 'altar', kind: 'altar', name: 'Altar', pos: V3(A.x, 1.2, A.z), range: 2.3, label: () => 'Examinar el altar', mapColor: '#9fc0ff' });
    this.updaters.push((dt, t) => {
      const target = this.sanctuarySolved ? 4.5 : 0.25 + 0.1 * Math.sin(t * 1.3);
      orbMat.emissiveIntensity += (target - orbMat.emissiveIntensity) * Math.min(1, dt * 2);
      orbGlow.material.opacity = Math.min(0.9, 0.18 + orbMat.emissiveIntensity * 0.16);
      orb.position.y = 1.46 + (this.sanctuarySolved ? 0.12 + 0.05 * Math.sin(t * 1.5) : 0);
      orbGlow.position.y = orb.position.y;
      if (this.shaft) this.shaft.userData.gain += ((this.sanctuarySolved ? 2.6 : 1) - this.shaft.userData.gain) * Math.min(1, dt * 1.5);
    });

    // Pedestales con brasero
    Q.pedestals.forEach((p) => {
      const order = Q.order.indexOf(p.id) + 1;
      this.mesh(new THREE.CylinderGeometry(0.3, 0.4, 1.05, 8), M.rock, p.x, 0.55, p.z);
      this.mesh(new THREE.CylinderGeometry(0.44, 0.28, 0.2, 32), M.bronze, p.x, 1.16, p.z);
      this.circles.push({ x: p.x, z: p.z, r: 0.48 });
      const dir = V3(A.x - p.x, 0, A.z - p.z).normalize();
      const dec = this.decal(T.glyph[p.glyph], 0.4, 0.4, 0xffffff);
      dec.position.set(p.x + dir.x * 0.37, 0.72, p.z + dir.z * 0.37); dec.rotation.y = Math.atan2(dir.x, dir.z); dec.rotation.x = -0.09;
      const col = new THREE.Color(p.color);
      const fl = this.flame(0.95, col.clone().lerp(new THREE.Color(0xffffff), 0.45)); fl.position.set(p.x, 1.22, p.z); fl.visible = false;
      const gl = this.glow(2.4, col, 0.45); gl.position.set(p.x, 1.5, p.z); gl.visible = false;
      // Pista: tantas velas como su turno en el orden
      const side = V3(-dir.z, 0, dir.x);
      for (let i = 0; i < order; i++) {
        const o = (i - (order - 1) / 2) * 0.2;
        this.candle(p.x + dir.x * 0.72 + side.x * o, 0.04, p.z + dir.z * 0.72 + side.z * o, 0.16 + r() * 0.12);
      }
      const ped = {
        def: p, active: false,
        setActive: (v) => { ped.active = v; fl.visible = gl.visible = v; },
      };
      this.updaters.push((dt, t) => {
        const k = ped.active ? 2.2 : 0.3 + 0.08 * Math.sin(t * 1.2 + order);
        dec.material.color.copy(col).multiplyScalar(k);
      });
      this.pedestals[p.id] = ped;
      this.addInteractable({
        id: 'ped-' + p.id, kind: 'pedestal', ref: p.id, name: 'Pedestal · ' + p.name, pos: V3(p.x, 1.1, p.z), range: 2.2,
        label: () => (this.sanctuarySolved ? null : ped.active ? null : 'Encender · ' + p.name), mapColor: p.color,
      });
    });

    // Cofres
    const mkChest = (c, facing, kind, name) => {
      const g = new THREE.Group(); g.position.set(c.x, 0.03, c.z); g.rotation.y = facing; this.scene.add(g);
      const cw = 0.95, ch = 0.5, cd = 0.6;
      this.box(cw, ch, cd, M.wood, 0, ch / 2, 0, { tile: 1, parent: g });
      for (const sx of [-0.3, 0.3]) this.box(0.07, ch + 0.02, cd + 0.03, M.iron, sx, ch / 2, 0, { parent: g, cast: false });
      const lid = new THREE.Group(); lid.position.set(0, ch, -cd / 2); g.add(lid);
      const lg = new THREE.CylinderGeometry(cd / 2, cd / 2, cw, 14, 1, false, 0, Math.PI); lg.rotateZ(Math.PI / 2);
      const lm = new THREE.Mesh(lg, M.wood); lm.position.set(0, 0, cd / 2); lm.castShadow = true; lid.add(lm);
      for (const sx of [-0.3, 0.3]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(cd / 2 + 0.012, cd / 2 + 0.012, 0.07, 14, 1, true, 0, Math.PI), M.iron);
        band.geometry.rotateZ(Math.PI / 2); band.position.set(sx, 0, cd / 2); lid.add(band);
      }
      this.box(0.1, 0.14, 0.05, M.bronze, 0, ch - 0.04, cd / 2 + 0.02, { parent: g, cast: false });
      const inner = this.glow(0.9, this.colors.warm, 0); inner.position.set(0, ch + 0.1, 0); g.add(inner);
      const chest = { open: false, t: 0, group: g };
      this.updaters.push((dt) => {
        const target = chest.open ? 1 : 0;
        if (chest.t !== target) { chest.t = clamp(chest.t + Math.sign(target - chest.t) * dt * 1.4, 0, 1); lid.rotation.x = -1.85 * ease(chest.t); inner.material.opacity = 0.5 * chest.t; }
      });
      this.boxes.push({ minX: c.x - 0.42, maxX: c.x + 0.42, minZ: c.z - 0.52, maxZ: c.z + 0.52, active: true });
      this.addInteractable({ id: kind, kind, name, pos: V3(c.x, 0.6, c.z), range: 2.1, label: () => (chest.open ? null : 'Abrir el cofre'), mapColor: '#c08a4a' });
      return chest;
    };
    this.chest = mkChest(Q.chest, Math.PI / 2, 'chest', 'Cofre del pergamino');
    this.decoyChest = mkChest(Q.decoyChest, -Math.PI / 2, 'decoy', 'Cofre viejo');

    // Mural del orden (sobre la puerta de salida) y engranajes
    const mz = b.minZ + 0.06;
    this.box(4.5, 1.7, 0.12, M.rock, 0, 3.9, mz, { tile: 2, cast: false });
    const mural = this.decal(T.mural, 4.3, 1.6, 0xffffff); mural.position.set(0, 3.9, mz + 0.07);
    this.updaters.push((dt, t) => mural.material.color.setScalar(0.8 + 0.15 * Math.sin(t * 0.9)));
    const gearGeo = (rad, teeth) => {
      const sh = new THREE.Shape(), n = teeth * 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, rr = i % 4 < 2 ? rad : rad * 0.82;
        i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      const hole = new THREE.Path(); hole.absarc(0, 0, rad * 0.28, 0, Math.PI * 2, true); sh.holes.push(hole);
      return new THREE.ExtrudeGeometry(sh, { depth: 0.09, bevelEnabled: false, curveSegments: 10 });
    };
    const gears = [[-3.35, 3.5, 0.62, 12, 1], [-3.35 + 0.98, 3.5 - 0.62, 0.42, 8, -1.5], [3.35, 3.5, 0.62, 12, -1], [3.35 - 0.98, 3.5 - 0.62, 0.42, 8, 1.5]].map(([x, y, rad, teeth, sp]) => {
      const g = this.mesh(gearGeo(rad, teeth), M.bronze, x, y, mz); g.castShadow = false; g.userData.sp = sp; return g;
    });
    let gearSpeed = 0.05;
    this.updaters.push((dt) => {
      gearSpeed += ((this.sanctuarySolved ? 1.1 : 0.05) - gearSpeed) * Math.min(1, dt);
      for (const g of gears) g.rotation.z += g.userData.sp * gearSpeed * dt;
    });

    // Objetos antiguos: estante, urnas, libros, velas
    const urnGeo = new THREE.LatheGeometry([[0.001, 0], [0.17, 0], [0.27, 0.2], [0.29, 0.42], [0.17, 0.62], [0.12, 0.7], [0.18, 0.77]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
    const urnMat = new THREE.MeshStandardMaterial({ color: 0x6d4a35, roughness: 0.7, side: THREE.DoubleSide });
    [[-4.3, -9.6, 1.2], [4.35, -9.7, 1.0], [-4.3, -19.2, 1.3], [4.3, -19.1, 1.1], [3.7, -19.3, 0.8], [-4.4, -17.2, 0.7]].forEach(([x, z, s]) => {
      this.mesh(urnGeo, urnMat, x, 0.03, z).scale.setScalar(s); this.circles.push({ x, z, r: 0.3 * s });
    });
    for (const [sx, z] of [[-1, -17.0], [1, -15.6], [-1, -11.6], [1, -10.4]]) {
      const x = sx * (b.maxX - 0.2);
      this.box(0.36, 0.06, 1.5, M.wood, x, 1.45, z, { tile: 1, cast: false });
      this.mesh(urnGeo, urnMat, x, 1.48, z - 0.5).scale.setScalar(0.42);
      const cols = [0x4a1f1c, 0x1f3a2c, 0x2a2f55, 0x5a4a22];
      for (let i = 0; i < 4; i++) this.box(0.22, 0.3 + r() * 0.08, 0.07, new THREE.MeshStandardMaterial({ color: cols[i], roughness: 0.8 }), x, 1.64, z + 0.1 + i * 0.09, { cast: false });
      this.candle(x, 1.48, z - 0.15, 0.2); this.candle(x, 1.48, z + 0.6, 0.14);
    }
    for (const [x, z] of [[-4.5, -8.95], [4.5, -8.95], [-4.5, -19.6], [4.5, -19.6], [-1.6, -19.6], [1.6, -19.6]]) {
      for (let i = 0; i < 3; i++) this.candle(x + (r() - 0.5) * 0.4, 0.04, z + (r() - 0.5) * 0.3, 0.14 + r() * 0.22);
    }
    // Candelabros de pie junto a la entrada
    for (const sx of [-1, 1]) {
      const x = sx * 1.9, z = b.maxZ - 0.75;
      this.mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.5, 8), M.iron, x, 0.78, z);
      this.mesh(new THREE.CylinderGeometry(0.2, 0.06, 0.08, 12), M.iron, x, 1.55, z);
      for (let i = 0; i < 3; i++) this.candle(x + Math.cos(i * 2.1) * 0.11, 1.59, z + Math.sin(i * 2.1) * 0.11, 0.16);
      this.circles.push({ x, z, r: 0.2 });
    }

    // Puerta de salida (dos hojas) + luz del exterior
    for (const sx of [-1, 1]) this.box(0.32, D.height + 0.2, 0.24, M.rock, sx * (hw + 0.14), (D.height + 0.2) / 2, b.minZ + 0.1, { tile: 1.2, cast: false });
    this.box(D.width + 1, 0.36, 0.26, M.rock, 0, D.height + 0.3, b.minZ + 0.1, { tile: 1.2, cast: false });
    const L = this.woodDoor(hw, D.height); L.position.set(-hw, 0, D.z); this.scene.add(L);
    const Rr = this.woodDoor(hw, D.height); Rr.scale.x = -1; Rr.position.set(hw, 0, D.z); this.scene.add(Rr);
    const closed = { minX: -hw, maxX: hw, minZ: D.z - 0.5, maxZ: D.z + 0.5, active: true };
    this.boxes.push(closed);
    const portalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 1.4), fog: false });
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(D.width + 0.4, D.height + 0.4), portalMat); portal.position.set(0, D.height / 2, D.z - 1.05); this.scene.add(portal);
    const pg = this.glow(6, 0xffe2b0, 0); pg.position.set(0, 1.5, D.z - 0.2);
    for (const sx of [-1, 1]) this.box(0.4, 4, 2.4, M.dark, sx * (hw + 0.2), 2, D.z - 1.2, { cast: false });
    this.box(D.width + 0.8, 0.4, 2.4, M.dark, 0, D.height + 0.2, D.z - 1.2, { cast: false });
    this.boxes.push({ minX: -hw - 0.6, maxX: -hw, minZ: D.z - 3, maxZ: D.z - 0.2, active: true }, { minX: hw, maxX: hw + 0.6, minZ: D.z - 3, maxZ: D.z - 0.2, active: true }, { minX: -3, maxX: 3, minZ: D.z - 3.4, maxZ: D.z - 2.6, active: true });
    this.doors.exit = new Door('exit', D, (e) => { L.rotation.y = e * 1.75; Rr.rotation.y = -e * 1.75; pg.material.opacity = e * 0.4; }, closed);

    // Polvo en suspensión a la luz de las velas
    const n = 150, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = lerp(b.minX, b.maxX, r()); pos[i * 3 + 1] = 0.3 + r() * 4; pos[i * 3 + 2] = lerp(b.minZ, b.maxZ, r()); }
    const dust = createParticles(this.uniforms, { positions: pos, map: T.puff, color: 0xffc98a, size: 0.05, amp: [0.5, 0.4, 0.5], speed: 0.16, twinkle: 0.4, opacity: 0.55, seed: 3 });
    this.scene.add(dust); this.particles.push(dust);
  }

  // ── Cierre: velas instanciadas, haces de luz, sombras ─────────────────────
  finalize() {
    const n = this.candles.length;
    const wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.04, 1, 8), this.mats.wax, n);
    const pos = new Float32Array(n * 3), m = new THREE.Matrix4();
    this.candles.forEach((c, i) => {
      m.makeScale(1, c.h, 1); m.setPosition(c.x, c.y + c.h / 2, c.z); wax.setMatrixAt(i, m);
      pos[i * 3] = c.x; pos[i * 3 + 1] = c.y + c.h + 0.05; pos[i * 3 + 2] = c.z;
    });
    wax.frustumCulled = false; this.scene.add(wax);
    const flames = createParticles(this.uniforms, { positions: pos, map: this.T.flame, color: 0xffffff, size: 0.2, amp: [0.004, 0.006, 0.004], speed: 9, twinkle: 0.25, opacity: 1, seed: 8, sizeJitter: 0.15 });
    flames.userData.keep = true; this.scene.add(flames);
    const halos = createParticles(this.uniforms, { positions: pos.slice(), map: this.T.puff, color: 0xff9a40, size: 0.55, amp: [0, 0, 0], speed: 1, twinkle: 0.3, opacity: 0.22, seed: 9, sizeJitter: 0.1 });
    halos.userData.keep = true; this.scene.add(halos);

    const sd = this.secretDoorDef;
    this.doors.secret = new Door('secret', sd.def, sd.apply, sd.closed);
    this.doors.secret.duration = 3.6;
    this.rays = createRays(this.T, this.rayItems);
    this.scene.add(this.rays.group); this.topHide.push(this.rays.group);
    this.shaft = this.rays.rays[this.rayItems.findIndex((i) => i.tag === 'shaft')];

    // Marcador del jugador para la vista superior
    const mk = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 3), new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false }));
    cone.rotation.x = -Math.PI / 2; cone.scale.z = 0.3; mk.add(cone);
    const halo = this.glow(3.2, 0xffd27a, 0.5, mk);
    halo.position.y = -0.2;
    mk.visible = false; this.scene.add(mk); this.marker = mk;
    this.scene.updateMatrixWorld(true);
  }

  setTopView(on) {
    this.topHide.forEach((o) => (o.visible = !on));
    this.marker.visible = on;
    this.sky.visible = !on;
  }

  // Calidad: sombras, cantidad de partículas, volutas y follaje.
  applyQuality(q) {
    const moon = this.lights.moon;
    if (q.shadows && q.shadowSize !== moon.shadow.mapSize.x) {
      moon.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; }
    }
    moon.castShadow = q.shadows; moon.shadow.needsUpdate = true;
    for (const p of this.particles) p.geometry.setDrawRange(0, Math.floor(p.userData.full * q.particles));
    if (this.fog) this.fog.puffs.forEach((s, i) => (s.visible = i < q.puffs));
    if (this.canopy) this.canopy.count = Math.floor(this.canopy.userData.full * q.canopy);
  }

  // ── Actualización por fotograma ───────────────────────────────────────────
  // env: { fogMul, lightMul, storm }, view: { x, z, top }
  update(dt, t, cam, env, view) {
    const E = CONFIG.environment, c = this.colors, L = this.lights;
    this.uniforms.uTime.value = t;
    this.storm.enabled = env.storm;
    this.storm.update(dt, cam, view.outdoorsActive);
    const flash = this.storm.flash;
    // Pesos por zona según dónde está el jugador (mezcla suave al cruzar puertas)
    let wS = sstep(CONFIG.doors.secret.z + 1.2, CONFIG.doors.secret.z - 1.6, view.z);
    let wV = sstep(CONFIG.doors.entrance.z - 1.2, CONFIG.doors.entrance.z + 1.2, view.z);
    if (view.top) { wS *= 0.5; wV *= 0.5; }
    const wF = 1 - wS - wV;
    const fog = this.scene.fog;
    fog.color.setRGB(
      c.fogF.r * wF + c.fogS.r * wS + c.fogV.r * wV,
      c.fogF.g * wF + c.fogS.g * wS + c.fogV.g * wV,
      c.fogF.b * wF + c.fogS.b * wS + c.fogV.b * wV);
    fog.color.r += flash * 0.09 * wF; fog.color.g += flash * 0.11 * wF; fog.color.b += flash * 0.15 * wF;
    fog.density = view.top ? 0.004 : E.fogDensity * env.fogMul * (wF + wS * 0.42 + wV * 0.6);
    this.uniforms.uFogDensity.value = fog.density;
    const su = this.sky.material.uniforms;
    su.uFog.value.copy(c.fogF); su.uFlash.value = flash; su.uFlashDir.value.copy(this.storm.dir);
    su.uMoonColor.value.copy(c.moon);
    su.uCover.value += ((env.storm ? 0.24 : 0.44) - su.uCover.value) * Math.min(1, dt * 0.3);
    su.uSpeed.value = env.storm ? 1.6 : 0.7;
    this.sky.position.copy(cam.position);
    L.hemi.intensity = env.lightMul * (E.ambientIntensity * (wF + wS * 0.42 + wV * 0.3) + flash * 2.2 * wF) + (view.top ? 3.6 : 0);
    L.hemi.color.copy(c.moon).multiplyScalar(0.55).lerp(c.warm, wS * 0.5);
    L.moon.intensity = env.lightMul * E.moonIntensity * (view.top ? 1 : wF + 0.15 * (1 - wF)) * (1 + flash * 1.2);
    L.moon.color.copy(c.moon);
    for (const l of this.warmLights) l.color.copy(c.warm);
    for (const k of ['torch', 'mech', 'sanctA', 'sanctB']) this.flicker(L[k], t, env.lightMul);
    L.lanterns.forEach((l) => this.flicker(l, t, env.lightMul));
    for (const u of this.updaters) u(dt, t);
    for (const id in this.doors) this.doors[id].update(dt, t);
    if (this.fog) this.fog.update(dt, t, cam, env.fogMul, flash);
    this.rays.update(t, cam, env.lightMul);
  }
  flicker(l, t, mul) {
    const f = 0.9 + 0.07 * Math.sin(t * 9.1 + l.userData.ph) + 0.05 * Math.sin(t * 17.3 + l.userData.ph * 1.7);
    l.intensity = l.userData.base * l.userData.gain * f * mul;
  }
}
