// Habitación I · El Bosque: terreno, árboles, vegetación, objetos y acertijo de los símbolos.
import * as THREE from '../vendor/three.module.js';
import { CONFIG } from './config.js';
import { rng, sstep, lerp, mergeGeos, noise3 } from './util.js';
import { createParticles, createFog } from './fx.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const hyp = Math.hypot;

// Relieve suave del suelo (plano cerca de muros y puertas).
export function groundHeight(x, z) {
  const b = CONFIG.rooms.forest.bounds;
  const m = sstep(b.minX, b.minX + 2.5, x) * sstep(b.maxX, b.maxX - 2.5, x) * sstep(b.minZ, b.minZ + 3.5, z) * sstep(b.maxZ, b.maxZ - 3, z);
  if (m <= 0) return 0;
  const M = CONFIG.puzzles.runes.mechanism;
  const flat = sstep(1.2, 3, hyp(x - M.x, z - M.z));
  return m * flat * (0.16 * Math.sin(x * 0.6 + 1.0) * Math.cos(z * 0.5 + 0.4) + 0.08 * Math.sin(x * 1.5 + z * 1.1) + 0.05 * Math.cos(z * 1.9 - x * 0.7) + 0.1);
}

// Balanceo con el viento (se inyecta en el shader estándar).
function addSway(mat, uniforms, amt, speed) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float swPh = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      #else
        float swPh = 0.0;
      #endif
      transformed.x += sin(uTime * ${speed.toFixed(2)} + swPh + position.y * 2.0) * ${amt.toFixed(3)} * uv.y;
      transformed.z += cos(uTime * ${(speed * 0.8).toFixed(2)} + swPh * 1.3) * ${amt.toFixed(3)} * uv.y;`);
  };
}

function trunkGeo(seed, H = 13, radial = 12) {
  const r = rng(seed);
  const g = new THREE.CylinderGeometry(0.2, 0.5, H, radial, 16, true);
  g.translate(0, H / 2, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  const bendA = r() * 6.28, bendAmt = 0.4 + r() * 0.5, lobes = 3 + Math.floor(r() * 3), ph = r() * 6.28;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ang = uv.getX(i) * Math.PI * 2, t = y / H;
    const flare = 1 + 1.7 * Math.exp(-y * 1.5) * (0.55 + 0.45 * Math.sin(ang * lobes + ph));
    const wob = 1 + 0.07 * Math.sin(y * 2.1 + ang * 3 + ph);
    x *= flare * wob; z *= flare * wob;
    const off = Math.sin(t * 3 + bendA) * bendAmt * t;
    x += Math.cos(bendA) * off; z += Math.sin(bendA) * off;
    if (y < 0.01) y = -0.5;
    p.setXYZ(i, x, y, z);
    uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * (H / 3.2));
  }
  g.computeVertexNormals();
  const parts = [g];
  for (let i = 0; i < 4; i++) { // ramas
    const L = 2 + r() * 2.2, b = new THREE.CylinderGeometry(0.03, 0.11, L, 6, 2, true);
    b.translate(0, L / 2, 0); b.rotateZ(0.8 + r() * 0.5); b.rotateY(r() * 6.28);
    const y = H * (0.42 + r() * 0.4), t = y / H, off = Math.sin(t * 3 + bendA) * bendAmt * t;
    b.translate(Math.cos(bendA) * off, y, Math.sin(bendA) * off);
    parts.push(b);
  }
  return mergeGeos(parts);
}

function cardGeo(n, up) {
  const parts = [];
  for (let k = 0; k < n; k++) {
    const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0); q.rotateX(-0.18); q.rotateY((k * Math.PI) / n); parts.push(q);
  }
  const g = mergeGeos(parts);
  if (up) { const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); }
  return g;
}

export function buildForest(w) {
  const F = CONFIG.rooms.forest, b = F.bounds, Tk = CONFIG.wallThickness, R = CONFIG.puzzles.runes;
  const T = w.T, M = () => w.mats, gh = groundHeight;
  const symGreat = R.symbols.find((s) => s.host === 'greatTree'), symLog = R.symbols.find((s) => s.host === 'log'), symMen = R.symbols.find((s) => s.host === 'menhir');
  const logDir = V3(Math.cos(symLog.angle), 0, -Math.sin(symLog.angle));
  const logCap = V3(symLog.hostPos.x, 0, symLog.hostPos.z).addScaledVector(logDir, symLog.length / 2);
  const keep = [
    { x: 0, z: 3, r: 3.3 }, { x: R.mechanism.x, z: R.mechanism.z, r: 3.2 }, { x: 0, z: -7, r: 2.8 }, { x: 0, z: 10.6, r: 2.8 },
    { x: R.tablet.x, z: R.tablet.z, r: 1.6 }, ...R.lanterns.map((l) => ({ x: l.x, z: l.z, r: 1.4 })),
    { x: symGreat.hostPos.x, z: symGreat.hostPos.z, r: 3.2 }, { x: symLog.hostPos.x, z: symLog.hostPos.z, r: 3.1 },
    { x: logCap.x + logDir.x * 1.2, z: logCap.z + logDir.z * 1.2, r: 1.8 }, { x: symMen.hostPos.x, z: symMen.hostPos.z, r: 2.6 },
  ];
  const onPath = (x, z, hw = 1.5) => Math.abs(x) < hw && z > -5.5 && z < 12;
  const blocked = (x, z, pad = 0) => keep.some((k) => hyp(x - k.x, z - k.z) < k.r + pad);
  const trees = [];
  const dummy = new THREE.Object3D();
  const runeGlowColor = new THREE.Color(0.35, 1.0, 0.84);

  // Coloca un símbolo luminoso sobre una superficie y lo registra como interactivo.
  const placeRune = (sym, pos, normal) => {
    const dec = w.decal(T.glyph[sym.glyph], 0.56, 0.56, 0xffffff);
    dec.position.copy(pos).addScaledVector(normal, 0.05);
    dec.lookAt(dec.position.clone().add(normal));
    const gl = w.glow(1.3, 0x58ffd6, 0.22); gl.position.copy(dec.position).addScaledVector(normal, 0.1);
    const rune = { def: sym, collected: false, pos: dec.position.clone(), normal: normal.clone(), setCollected: (v) => { rune.collected = v; gl.visible = !v; } };
    w.updaters.push((dt, t) => {
      const k = rune.collected ? 0.07 : 0.75 + 0.35 * Math.sin(t * 1.8 + pos.x);
      dec.material.color.copy(runeGlowColor).multiplyScalar(k);
    });
    w.runes[sym.id] = rune;
    w.addInteractable({
      id: 'rune-' + sym.id, kind: 'rune', ref: sym.id, name: 'Símbolo · ' + sym.name, pos: dec.position.clone(), normal: normal.clone(), range: 2.5,
      label: () => (rune.collected ? null : 'Tomar el símbolo'), mapColor: '#58ffd6',
    });
  };

  return [
    // 1 · Terreno y muros
    () => {
      const g = new THREE.PlaneGeometry(96, 96, 120, 120); g.rotateX(-Math.PI / 2);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { p.setY(i, gh(p.getX(i), p.getZ(i))); uv.setXY(i, uv.getX(i) * 30, uv.getY(i) * 30); }
      g.computeVertexNormals();
      const ground = new THREE.Mesh(g, M().ground); ground.receiveShadow = true; w.scene.add(ground);
      const S = CONFIG.doors.secret, hw = S.width / 2, NH = 5.7;
      w.wall(b.minX - Tk, b.minZ - Tk, b.minX, b.maxZ + Tk, F.wallHeight);
      w.wall(b.maxX, b.minZ - Tk, b.maxX + Tk, b.maxZ + Tk, F.wallHeight);
      w.wall(b.minX, b.minZ - Tk, -hw, b.minZ, NH);
      w.wall(hw, b.minZ - Tk, b.maxX, b.minZ, NH);
      w.box(S.width, NH - S.height, Tk, M().wall, 0, (NH + S.height) / 2, S.z);
      // Fachada del santuario: arco tallado, losa secreta y braseros
      for (const sx of [-1, 1]) w.box(0.4, 3.3, 0.34, M().rock, sx * (hw + 0.25), 1.65, b.minZ + 0.12, { tile: 1.4, cast: false });
      w.box(S.width + 1.5, 0.5, 0.4, M().rock, 0, 3.4, b.minZ + 0.14, { tile: 1.4, cast: false });
      const slab = w.box(S.width, S.height + 0.1, Tk * 0.8, M().wall, 0, S.height / 2, S.z, { cast: false });
      const closed = { minX: -hw, maxX: hw, minZ: S.z - 0.5, maxZ: S.z + 0.5, active: true };
      w.boxes.push(closed);
      const dustPos = new Float32Array(40 * 3), rr = rng(4);
      for (let i = 0; i < 40; i++) { dustPos[i * 3] = (rr() - 0.5) * 2.4; dustPos[i * 3 + 1] = 0.1 + rr() * 1.2; dustPos[i * 3 + 2] = S.z + 0.5 + rr() * 0.9; }
      const dust = createParticles(w.uniforms, { positions: dustPos, map: T.puff, color: 0xb9a78c, size: 0.9, amp: [0.3, 0.25, 0.3], speed: 1.2, opacity: 0, seed: 4 });
      dust.userData.keep = true; w.scene.add(dust);
      // No importamos Door aquí: world.js la crea a partir de esta descripción.
      w.secretDoorDef = {
        def: S, closed,
        apply: (e, t, time) => {
          const moving = t > 0 && t < 1;
          slab.position.y = S.height / 2 - e * (S.height + 0.25);
          slab.position.x = moving ? Math.sin(time * 47) * 0.012 : 0;
          dust.material.uniforms.uOpacity.value = moving ? 0.16 * Math.sin(Math.PI * t) : 0;
        },
      };
      // Marcas sobre el dintel: se encienden al colocar cada símbolo
      const marks = R.symbols.map((s, i) => { const d = w.decal(T.glyph[s.glyph], 0.34, 0.34, 0x103028); d.position.set((i - 1) * 0.75, 3.4, b.minZ + 0.36); return d; });
      const braz = [-1, 1].map((sx) => {
        const x = sx * 2.15, z = b.minZ + 0.75;
        w.mesh(new THREE.CylinderGeometry(0.2, 0.32, 1.0, 8), M().rock, x, 0.5, z);
        w.mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.2, 32), M().bronze, x, 1.08, z);
        w.circles.push({ x, z, r: 0.42 });
        const fl = w.flame(0.9, 0xbffff0); fl.position.set(x, 1.14, z); fl.visible = false;
        const gl = w.glow(2.6, 0x58ffd6, 0.4); gl.position.set(x, 1.5, z); gl.visible = false;
        return [fl, gl];
      });
      w.facade = { marks, setLit: (v) => braz.flat().forEach((o) => (o.visible = v)) };
    },

    // 2 · Árboles (instanciados) y copas
    () => {
      const r = rng(2024);
      let tries = 0;
      while (trees.length < F.innerTrees && tries++ < 1500) {
        const x = lerp(b.minX + 1.1, b.maxX - 1.1, r()), z = lerp(b.minZ + 1.4, b.maxZ - 1.3, r());
        if (onPath(x, z) || blocked(x, z) || trees.some((t) => hyp(x - t.x, z - t.z) < 2.6)) continue;
        trees.push({ x, z, s: 0.8 + r() * 0.45, rot: r() * 6.28, v: Math.floor(r() * 3), inner: true });
      }
      const inRect = (x, z, x0, x1, z0, z1) => x > x0 && x < x1 && z > z0 && z < z1;
      let outer = 0; tries = 0;
      while (outer < F.outerTrees && tries++ < 3000) {
        const x = lerp(-27, 27, r()), z = lerp(-36, 31, r());
        if (inRect(x, z, b.minX - 1.6, b.maxX + 1.6, b.minZ - 1.4, b.maxZ + 1.6)) continue;
        if (inRect(x, z, -7, 7, -24.5, b.minZ) || inRect(x, z, -4, 4, b.maxZ, 21)) continue;
        if (trees.some((t) => hyp(x - t.x, z - t.z) < 2.7)) continue;
        trees.push({ x, z, s: 0.85 + r() * 0.6, rot: r() * 6.28, v: Math.floor(r() * 3), inner: false }); outer++;
      }
      for (let v = 0; v < 3; v++) {
        const list = trees.filter((t) => t.v === v);
        const im = new THREE.InstancedMesh(trunkGeo(100 + v * 7), M().bark, list.length);
        list.forEach((t, i) => {
          dummy.position.set(t.x, gh(t.x, t.z) - 0.05, t.z);
          dummy.rotation.set((r() - 0.5) * 0.08, t.rot, (r() - 0.5) * 0.08);
          dummy.scale.set(t.s, t.s * (0.9 + r() * 0.25), t.s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
          if (t.inner) w.circles.push({ x: t.x, z: t.z, r: 0.5 * t.s });
        });
        im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; w.scene.add(im);
      }
      // Árbol anciano (guarda el primer símbolo)
      const gp = symGreat.hostPos, gs = 1.8;
      const great = new THREE.Mesh(trunkGeo(777, 13, 18), M().bark);
      great.position.set(gp.x, gh(gp.x, gp.z) - 0.05, gp.z); great.scale.set(gs, 1.25, gs); great.castShadow = true; great.receiveShadow = true;
      w.scene.add(great); great.updateMatrixWorld(true);
      w.circles.push({ x: gp.x, z: gp.z, r: 1.0 });
      trees.push({ x: gp.x, z: gp.z, s: 1.5, inner: true, great: true });
      const face = V3(symGreat.face.x, 0, symGreat.face.z).normalize();
      const y = gh(gp.x, gp.z) + symGreat.height;
      const ray = new THREE.Raycaster(V3(gp.x, y, gp.z).addScaledVector(face, 5), face.clone().negate(), 0, 10);
      const hit = ray.intersectObject(great)[0];
      placeRune(symGreat, hit ? hit.point : V3(gp.x, y, gp.z).addScaledVector(face, 1.0), face);

      // Copas: tarjetas de hojas con transparencia recortada
      const cards = [];
      const push = (x, y, z, rx, ry, rz, s) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(s, s, s); dummy.updateMatrix(); cards.push(dummy.matrix.clone()); };
      for (const t of trees.slice().sort((a, c) => (c.inner ? 1 : 0) - (a.inner ? 1 : 0))) {
        const n = t.great ? 24 : t.inner ? 15 : 9;
        for (let i = 0; i < n; i++) {
          const a = r() * 6.28, rad = (0.4 + r() * 3.1) * t.s, yy = (5.6 + r() * 7.6) * t.s;
          push(t.x + Math.cos(a) * rad, yy, t.z + Math.sin(a) * rad, r() * 3.14, r() * 3.14, r() * 3.14, 3 + r() * 2.8);
        }
      }
      // Hiedra sobre los muros y arbustos junto a ellos
      for (let i = 0; i < 110; i++) {
        const side = Math.floor(r() * 4), u = r(), sc = 1.5 + r() * 1.5;
        if (side === 0) push(b.minX + 0.07, 1.3 + r() * 2.4, lerp(b.minZ, b.maxZ, u), 0, Math.PI / 2, r() * 6.28, sc);
        else if (side === 1) push(b.maxX - 0.07, 1.3 + r() * 2.4, lerp(b.minZ, b.maxZ, u), 0, -Math.PI / 2, r() * 6.28, sc);
        else if (side === 2) { const x = lerp(b.minX, b.maxX, u); if (Math.abs(x) > 2.8) push(x, 1.6 + r() * 4, b.minZ + 0.07, 0, 0, r() * 6.28, sc); }
        else { const x = lerp(b.minX, b.maxX, u); if (Math.abs(x) > 2) push(x, 1.5 + r() * 2.8, b.maxZ - 0.07, 0, Math.PI, r() * 6.28, sc); }
      }
      for (let i = 0; i < 46; i++) {
        const side = Math.floor(r() * 2), u = r();
        const x = side ? lerp(b.minX + 0.5, b.maxX - 0.5, u) : (r() < 0.5 ? b.minX + 0.6 : b.maxX - 0.6);
        const z = side ? (r() < 0.5 ? b.minZ + 0.7 : b.maxZ - 0.7) : lerp(b.minZ + 0.5, b.maxZ - 0.5, u);
        if (Math.abs(x) < 3.2 && (z < b.minZ + 2 || z > b.maxZ - 2)) continue;
        push(x, 0.5 + r() * 1.4, z, (r() - 0.5) * 0.8, r() * 6.28, (r() - 0.5) * 0.8, 1.8 + r() * 1.4);
      }
      const q = new THREE.PlaneGeometry(1, 1);
      const leafMat = new THREE.MeshLambertMaterial({ map: T.leaf, alphaTest: 0.42, side: THREE.DoubleSide, color: 0xa9bfa2 });
      addSway(leafMat, w.uniforms, 0.035, 1.1);
      const canopy = new THREE.InstancedMesh(q, leafMat, cards.length);
      cards.forEach((m, i) => canopy.setMatrixAt(i, m));
      canopy.castShadow = true; canopy.frustumCulled = false; canopy.userData.full = cards.length;
      canopy.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: T.leaf, alphaTest: 0.42 });
      w.scene.add(canopy); w.canopy = canopy; w.topHide.push(canopy);
    },

    // 3 · Raíces, rocas, helechos, hierba y hongos luminosos
    () => {
      const r = rng(31337);
      const roots = [];
      for (const t of trees.filter((t) => t.inner)) {
        const n = t.great ? 6 : 2 + Math.floor(r() * 2);
        for (let i = 0; i < n; i++) {
          const a = r() * 6.28, r0 = 0.5 * t.s, len = (1.4 + r() * 1.6) * (t.great ? 1.5 : 1), wig = (r() - 0.5) * 0.9;
          const pts = [0, 0.33, 0.66, 1].map((k) => {
            const d = r0 + len * k, aa = a + wig * k * k;
            const x = t.x + Math.cos(aa) * d, z = t.z + Math.sin(aa) * d;
            return V3(x, gh(x, z) + [0.32, 0.14, 0.07, -0.14][Math.round(k * 3)], z);
          });
          const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, (0.07 + r() * 0.05) * (t.great ? 1.6 : 1), 6);
          const uv = tube.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), uv.getX(k) * 2);
          roots.push(tube);
        }
      }
      const rm = new THREE.Mesh(mergeGeos(roots), M().bark); rm.castShadow = true; rm.receiveShadow = true; w.scene.add(rm);

      const rockG = new THREE.SphereGeometry(1, 18, 12), rp = rockG.attributes.position;
      for (let i = 0; i < rp.count; i++) {
        const v = V3(rp.getX(i), rp.getY(i), rp.getZ(i)).normalize();
        v.multiplyScalar(1 + 0.3 * noise3(v.x * 1.6, v.y * 1.6, v.z * 1.6)); v.y *= 0.72; rp.setXYZ(i, v.x, v.y, v.z);
      }
      rockG.computeVertexNormals();
      const rocks = new THREE.InstancedMesh(rockG, M().rock, F.rocks);
      const fixed = [[symMen.hostPos.x + 1.3, symMen.hostPos.z + 1.1, 0.5], [logCap.x - 0.6, logCap.z + 1.3, 0.45], [-1.9, 10.9, 0.4], [2.2, 3.6, 0.36]];
      for (let i = 0, tr = 0; i < F.rocks; i++) {
        let x, z, s;
        if (i < fixed.length) [x, z, s] = fixed[i];
        else do { x = lerp(b.minX + 0.8, b.maxX - 0.8, r()); z = lerp(b.minZ + 0.8, b.maxZ - 0.8, r()); s = 0.25 + r() * 0.65; } while ((onPath(x, z, 1.7) || blocked(x, z, -1.2) || trees.some((t) => t.inner && hyp(x - t.x, z - t.z) < 1.1)) && tr++ < 500);
        dummy.position.set(x, gh(x, z) + s * 0.12, z); dummy.rotation.set(r() * 0.5, r() * 6.28, r() * 0.5);
        dummy.scale.set(s * (0.8 + r() * 0.5), s * (0.7 + r() * 0.4), s * (0.8 + r() * 0.5)); dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
        if (s > 0.5) w.circles.push({ x, z, r: s * 0.8 });
      }
      rocks.castShadow = true; rocks.receiveShadow = true; rocks.frustumCulled = false; w.scene.add(rocks);

      const scatter = (count, tex, geo, smin, smax, clearPath, color, sway) => {
        const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.4, side: THREE.DoubleSide, color });
        addSway(mat, w.uniforms, sway, 1.5);
        const im = new THREE.InstancedMesh(geo, mat, count);
        for (let i = 0, tr = 0; i < count; i++) {
          let x, z;
          do { x = lerp(b.minX + 0.3, b.maxX - 0.3, r()); z = lerp(b.minZ + 0.3, b.maxZ - 0.3, r()); }
          while ((onPath(x, z, clearPath) || hyp(x - R.mechanism.x, z - R.mechanism.z) < 1.9 || (Math.abs(x) < 1.6 && z < b.minZ + 2.2)) && tr++ < 2000);
          const s = lerp(smin, smax, r());
          dummy.position.set(x, gh(x, z) - 0.03, z); dummy.rotation.set(0, r() * 6.28, 0); dummy.scale.set(s, s * (0.8 + r() * 0.4), s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
        }
        im.receiveShadow = true; im.frustumCulled = false; im.userData.full = count; w.scene.add(im);
        return im;
      };
      scatter(F.ferns, T.fern, cardGeo(3, true), 0.7, 1.5, 1.0, 0xd2e6cc, 0.05);
      scatter(F.grass, T.grass, cardGeo(2, true), 0.35, 0.75, 0, 0xdcefd2, 0.07);

      // Hongos luminosos: señalan (sutilmente) los escondites
      const stem = new THREE.CylinderGeometry(0.018, 0.028, 0.12, 6); stem.translate(0, 0.06, 0);
      const cap = new THREE.SphereGeometry(0.075, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); cap.scale(1, 0.75, 1); cap.translate(0, 0.11, 0);
      const spots = [];
      const cluster = (cx, cz, n, rad) => { for (let i = 0; i < n; i++) { const a = r() * 6.28, d = r() * rad; spots.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d, 0.7 + r() * 1.3]); } };
      const sg = w.runes[symGreat.id].pos; cluster(sg.x - 0.2, sg.z - 0.1, 6, 0.6); cluster(lerp(sg.x, 0, 0.45), lerp(sg.z, 3, 0.45) + 1.6, 3, 0.4);
      cluster(logCap.x + 0.3, logCap.z + 0.6, 6, 0.55); cluster(symLog.hostPos.x - 1.6, symLog.hostPos.z + 1.2, 3, 0.4);
      cluster(symMen.hostPos.x - 0.5, symMen.hostPos.z - 0.6, 6, 0.55); cluster(symMen.hostPos.x + 2.2, symMen.hostPos.z + 1.6, 3, 0.4);
      cluster(R.tablet.x + 0.5, R.tablet.z + 0.4, 4, 0.4);
      trees.filter((t) => t.inner && !t.great).slice(0, 5).forEach((t) => cluster(t.x + 0.6, t.z + 0.4, 3, 0.35));
      const mush = new THREE.InstancedMesh(mergeGeos([stem, cap]), new THREE.MeshStandardMaterial({ color: 0x9ffff0, emissive: 0x35ffd0, emissiveIntensity: 1.5, roughness: 0.5 }), spots.length);
      const hp = new Float32Array(spots.length * 3);
      spots.forEach(([x, z, s], i) => {
        const y = gh(x, z);
        dummy.position.set(x, y, z); dummy.rotation.set(0, r() * 6, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); mush.setMatrixAt(i, dummy.matrix);
        hp[i * 3] = x; hp[i * 3 + 1] = y + 0.12 * s; hp[i * 3 + 2] = z;
      });
      mush.frustumCulled = false; w.scene.add(mush);
      const halo = createParticles(w.uniforms, { positions: hp, map: T.puff, color: 0x2fe8c8, size: 0.55, amp: [0, 0, 0], twinkle: 0.35, opacity: 0.4, seed: 12 });
      halo.userData.keep = true; w.scene.add(halo);
    },

    // 4 · Objetos: piedra grabada, faroles, tronco caído, menhires y monolito
    () => {
      const r = rng(9);
      // Piedra grabada junto a la entrada (pista visual principal)
      const tb = R.tablet, tg = new THREE.Group();
      tg.position.set(tb.x, gh(tb.x, tb.z), tb.z); tg.rotation.set(-0.1, -0.42, 0.04); w.scene.add(tg);
      w.box(1.15, 1.5, 0.24, M().rock, 0, 0.7, 0, { tile: 1.3, parent: tg });
      w.decal(T.tablet, 1.0, 1.0, 0xd0fff2, tg).position.set(0, 0.86, 0.13);
      w.circles.push({ x: tb.x, z: tb.z, r: 0.55 });
      w.addInteractable({ id: 'tablet', kind: 'tablet', name: 'Piedra grabada', pos: V3(tb.x, 1.0, tb.z + 0.15), range: 2.6, label: () => 'Leer la piedra', mapColor: '#9ff5df' });

      // Faroles (se pueden apagar y encender)
      R.lanterns.forEach((p, i) => {
        const g = new THREE.Group(), sx = p.x < 0 ? 1 : -1;
        g.position.set(p.x - sx * 0.62, gh(p.x, p.z), p.z); w.scene.add(g);
        w.mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.9, 8), M().wood, 0, 1.4, 0, g);
        w.box(0.85, 0.07, 0.07, M().wood, sx * 0.36, 2.72, 0, { parent: g, cast: false });
        w.box(0.015, 0.36, 0.015, M().iron, sx * 0.62, 2.52, 0, { parent: g, cast: false });
        const glassMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.6, 0.7), fog: false });
        const lx = sx * 0.62, ly = 2.18;
        w.mesh(new THREE.BoxGeometry(0.17, 0.26, 0.17), glassMat, lx, ly, 0, g).castShadow = false;
        w.box(0.25, 0.04, 0.25, M().iron, lx, ly + 0.15, 0, { parent: g, cast: false });
        w.box(0.25, 0.04, 0.25, M().iron, lx, ly - 0.15, 0, { parent: g, cast: false });
        for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) w.box(0.02, 0.28, 0.02, M().iron, lx + a * 0.1, ly, c * 0.1, { parent: g, cast: false });
        const gl = w.glow(2.0, w.colors.warm, 0.4, g); gl.position.set(lx, ly, 0);
        const light = w.lights.lanterns[i]; light.position.set(p.x, ly + gh(p.x, p.z), p.z);
        w.circles.push({ x: p.x - sx * 0.62, z: p.z, r: 0.16 });
        const lan = { on: true, setOn: (v) => { lan.on = v; light.userData.gain = v ? 1 : 0; gl.visible = v; glassMat.color.setRGB(v ? 2.6 : 0.05, v ? 1.6 : 0.04, v ? 0.7 : 0.03); } };
        w.lanterns.push(lan);
        w.addInteractable({ id: 'lantern-' + i, kind: 'lantern', ref: i, name: 'Farol', pos: V3(p.x, 1.6, p.z), range: 2.0, label: () => (lan.on ? 'Apagar el farol' : 'Encender el farol'), mapColor: '#ffad5c' });
      });

      // Tronco caído y hueco (segundo símbolo en su extremo)
      const lp = symLog.hostPos, ly = gh(lp.x, lp.z) + 0.46, L = symLog.length;
      const lg = new THREE.CylinderGeometry(0.55, 0.5, L, 14, 4, true); lg.rotateZ(-Math.PI / 2);
      const uvl = lg.attributes.uv; for (let i = 0; i < uvl.count; i++) uvl.setXY(i, uvl.getX(i) * 2, uvl.getY(i) * 1.2);
      const barkDS = M().bark.clone(); barkDS.side = THREE.DoubleSide;
      const log = w.mesh(lg, barkDS, lp.x, ly, lp.z); log.rotation.y = symLog.angle;
      const capM = w.mesh(new THREE.CircleGeometry(0.54, 18), new THREE.MeshStandardMaterial({ map: T.rings, roughness: 0.9, side: THREE.DoubleSide }), 0, 0, 0);
      capM.position.copy(logCap).setY(ly).addScaledVector(logDir, -0.03); capM.lookAt(capM.position.clone().add(logDir));
      for (let k = -2; k <= 2; k++) w.circles.push({ x: lp.x + logDir.x * k * (L / 4.4), z: lp.z + logDir.z * k * (L / 4.4), r: 0.6 });
      placeRune(symLog, logCap.clone().setY(ly), logDir);

      // Menhires (tercer símbolo en la cara que mira al rincón)
      const mg = new THREE.CylinderGeometry(0.26, 0.42, 2.0, 7, 4); mg.translate(0, 1, 0);
      const mp = mg.attributes.position;
      for (let i = 0; i < mp.count; i++) { const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i), k = 1 + 0.16 * noise3(x * 2, y * 1.3, z * 2); mp.setXYZ(i, x * k, y, z * k); }
      mg.computeVertexNormals();
      const hp = symMen.hostPos;
      const stones = [[hp.x, hp.z, 1.3], [hp.x + 1.5, hp.z - 1.3, 0.75], [hp.x - 1.2, hp.z + 1.5, 0.9]].map(([x, z, s]) => {
        const m = w.mesh(mg, M().rock, x, gh(x, z) - 0.1, z); m.scale.set(s, s, s); m.rotation.set((r() - 0.5) * 0.14, r() * 6, (r() - 0.5) * 0.14);
        w.circles.push({ x, z, r: 0.42 * s }); return m;
      });
      stones[0].updateMatrixWorld(true);
      const face = V3(symMen.face.x, 0, symMen.face.z).normalize(), my = gh(hp.x, hp.z) + symMen.height;
      const hit = new THREE.Raycaster(V3(hp.x, my, hp.z).addScaledVector(face, 4), face.clone().negate(), 0, 8).intersectObject(stones[0])[0];
      placeRune(symMen, hit ? hit.point : V3(hp.x, my, hp.z).addScaledVector(face, 0.45), face);

      // Monolito guardián: tres huecos para los símbolos
      const mc = R.mechanism;
      w.mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.24, 28), M().rock, mc.x, 0.1, mc.z).castShadow = false;
      w.box(1.0, 2.1, 0.56, M().rock, mc.x, 1.27, mc.z, { tile: 1.5 });
      w.box(1.2, 0.2, 0.74, M().rock, mc.x, 2.42, mc.z, { tile: 1.5 });
      w.boxes.push({ minX: mc.x - 0.55, maxX: mc.x + 0.55, minZ: mc.z - 0.32, maxZ: mc.z + 0.32, active: true });
      const sockets = R.symbols.map((s, i) => {
        const y = 1.92 - i * 0.56;
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x050808 }));
        hole.position.set(mc.x, y, mc.z + 0.285); w.scene.add(hole);
        const d = w.decal(T.glyph[s.glyph], 0.36, 0.36, 0x0d241f); d.position.set(mc.x, y, mc.z + 0.3);
        return { id: s.id, decal: d, k: 0.1, target: 0.1 };
      });
      w.updaters.push((dt, t) => {
        sockets.forEach((s, i) => {
          s.k += (s.target - s.k) * Math.min(1, dt * 3);
          const kk = s.k * (s.target > 1 ? 1 + 0.15 * Math.sin(t * 3 + i) : 1);
          s.decal.material.color.copy(runeGlowColor).multiplyScalar(kk);
          w.facade.marks[i].material.color.copy(runeGlowColor).multiplyScalar(0.08 + kk * 0.55);
        });
      });
      w.mechanism = {
        setPlaced: (ids) => {
          sockets.forEach((s) => (s.target = ids.has(s.id) ? 2.4 : 0.1));
          w.lights.mech.userData.gain = 0.12 + 0.29 * ids.size;
        },
      };
      w.addInteractable({ id: 'mechanism', kind: 'mechanism', name: 'Monolito guardián', pos: V3(mc.x, 1.3, mc.z + 0.3), normal: V3(0, 0, 1), range: 2.5, label: () => 'Examinar el monolito', mapColor: '#58ffd6' });
    },

    // 5 · Vida del bosque: luciérnagas, polen, niebla y rayos de luna
    () => {
      const r = rng(4242);
      const ids = Object.keys(w.runes), n = F.fireflies + ids.length * 14, pos = new Float32Array(n * 3);
      let k = 0;
      for (const id of ids) { // grupos que delatan cada símbolo
        const p = w.runes[id].pos, nn = w.runes[id].normal;
        for (let i = 0; i < 14; i++) { pos[k++] = p.x + nn.x * 0.8 + (r() - 0.5) * 1.6; pos[k++] = 0.7 + r() * 2.2; pos[k++] = p.z + nn.z * 0.8 + (r() - 0.5) * 1.6; }
      }
      for (let i = 0; i < F.fireflies; i++) { pos[k++] = lerp(b.minX + 0.5, b.maxX - 0.5, r()); pos[k++] = 0.4 + r() * 3; pos[k++] = lerp(b.minZ + 0.5, b.maxZ - 0.5, r()); }
      const ff = createParticles(w.uniforms, { positions: pos, map: T.puff, color: 0xd9ff7a, size: 0.19, amp: [0.7, 0.35, 0.7], speed: 0.5, twinkle: 0.9, opacity: 1, seed: 21 });
      w.scene.add(ff); w.particles.push(ff);
      const pn = 280, pp = new Float32Array(pn * 3);
      for (let i = 0; i < pn; i++) { pp[i * 3] = lerp(b.minX, b.maxX, r()); pp[i * 3 + 1] = 0.2 + r() * 5; pp[i * 3 + 2] = lerp(b.minZ, b.maxZ, r()); }
      const pollen = createParticles(w.uniforms, { positions: pp, map: T.puff, color: 0xa9cfe0, size: 0.05, amp: [1.2, 0.5, 1.2], speed: 0.13, twinkle: 0.3, opacity: 0.55, seed: 22 });
      w.scene.add(pollen); w.particles.push(pollen);
      w.fog = createFog(T, b); w.scene.add(w.fog.group); w.topHide.push(w.fog.group);
      [[0, 3], [-3.2, 7.2], [3.6, 5.2], [-2.2, -1.8], [4.2, -5], [-5.2, -2.6], [1.2, 0.2], [-0.8, 9]].forEach(([x, z]) => {
        w.rayItems.push({ base: V3(x, 0, z), axis: w.moonDir, len: 15, width: 1.5 + r() * 1.7, color: w.colors.moon, opacity: 0.06 + r() * 0.07, sink: 0.6 });
      });
    },
  ];
}
