// MATEO ESCAPE ROOM · bucle principal, estado de partida, acertijos y HUD.
import * as THREE from '../vendor/three.module.js';
import { CONFIG, roomAt } from './config.js';
import { clamp, sstep, wait, fmtTime } from './util.js';
import { buildTextures, glyphCanvas } from './textures.js';
import { World } from './world.js';
import { Controls } from './controls.js';
import { AudioEngine } from './audio.js';
import { Tester } from './tester.js';

const $ = (id) => document.getElementById(id);
const show = (id, on) => $(id).classList.toggle('show', on);
const isTouch = () => matchMedia('(pointer: coarse)').matches;

class Game {
  constructor() {
    this.state = 'loading'; this.mode = 'player'; this.t = 0; this.last = performance.now();
    this.env = { fogMul: 1, lightMul: 1, storm: CONFIG.storm.enabled };
    this.settings = { quality: 'auto', reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, volume: 0.8 };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('mf-settings') || '{}')); } catch (_) { /* sin almacenamiento */ }
    this.player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0, step: 0 };
    this.audio = new AudioEngine(); this.audio.volume = this.settings.volume;
    this.busy = false; this.topView = false; this.target = null; this.fovKick = 0; this.perf = { acc: 0, n: 0, good: 0 }; this.resScale = 1;
    this.resetProgress();
  }

  resetProgress() {
    this.found = new Set(); this.placed = new Set(); this.seq = []; this.solved = { runes: false, sequence: false };
    this.hasScroll = false; this.hints = 0; this.hintIdx = {}; this.time = 0; this.events = []; this.trail = []; this.distance = 0;
    this.room = 'vestibule';
  }

  // ── Arranque ──────────────────────────────────────────────────────────────
  async boot() {
    const canvas = $('gl');
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      show('screen-loading', false); show('screen-nowebgl', true); return;
    }
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = CONFIG.environment.exposure;
    r.shadowMap.enabled = true;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.say('El contexto gráfico se perdió. Recarga la página para continuar.', 20); });
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.08, 420);
    this.camera.rotation.order = 'YXZ';
    this.topCam = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 120);
    this.topCam.up.set(0, 0, -1);

    const { T, stages: texStages } = buildTextures(CONFIG);
    this.T = T;
    this.world = new World(T);
    const stages = [...texStages, ...this.world.stages()];
    const msgs = ['Despertando el bosque…', 'Tallando la piedra…', 'Sembrando árboles…', 'Encendiendo las velas…', 'Soltando las luciérnagas…'];
    for (let i = 0; i < stages.length; i++) {
      stages[i]();
      $('load-bar').style.width = Math.round(((i + 1) / stages.length) * 100) + '%';
      $('load-text').textContent = msgs[Math.min(msgs.length - 1, Math.floor((i / stages.length) * msgs.length))];
      await wait(16);
    }
    this.scene = this.world.scene;
    this.world.storm.onStrike = (delay) => this.audio.thunder(delay);
    this.level = this.settings.quality === 'auto' ? (isTouch() || innerWidth < 820 ? 'medium' : 'high') : this.settings.quality;
    this.applyQuality();
    this.controls = new Controls($('touch-layer'), $('joystick'), $('joy-knob'));
    this.controls.onInteract = () => this.interact();
    this.controls.onPause = () => this.togglePause();
    this.controls.onHint = () => this.hint();
    this.tester = new Tester(this, $('tester'));
    this.bindUI();
    this.resetWorld();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    document.addEventListener('visibilitychange', () => (document.hidden ? this.audio.suspend() : this.state !== 'paused' && this.audio.resume()));
    this.resize();
    try { r.compile(this.scene, this.camera); } catch (_) { /* opcional */ }
    this.state = 'menu';
    show('screen-menu', true); show('screen-loading', false);
    this.last = performance.now();
    const loop = (now) => { requestAnimationFrame(loop); this.frame(now); };
    requestAnimationFrame(loop);
  }

  bindUI() {
    const on = (id, fn) => $(id).addEventListener('click', (e) => { e.stopPropagation(); this.audio.click(); fn(e); });
    on('btn-player', () => this.startGame('player'));
    on('btn-tester', () => this.startGame('tester'));
    on('btn-menu', () => this.togglePause());
    on('btn-hint', () => this.hint());
    on('btn-resume', () => this.togglePause());
    on('btn-restart', () => { show('screen-pause', false); this.startGame(this.mode); });
    on('btn-quit', () => this.toMenu());
    on('btn-again', () => this.startGame(this.mode));
    on('btn-home', () => this.toMenu());
    on('rotate-ok', () => { this.rotateDismissed = true; $('rotate-hint').hidden = true; });
    $('btn-interact').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.interact(); });
    const sync = () => {
      for (const id of ['opt-quality', 'opt-quality2']) $(id).value = this.settings.quality;
      for (const id of ['opt-reduced', 'opt-reduced2']) $(id).checked = this.settings.reduced;
      $('opt-volume').value = this.settings.volume;
      try { localStorage.setItem('mf-settings', JSON.stringify(this.settings)); } catch (_) { /* sin almacenamiento */ }
    };
    for (const id of ['opt-quality', 'opt-quality2']) $(id).addEventListener('change', (e) => {
      this.settings.quality = e.target.value;
      this.level = e.target.value === 'auto' ? (isTouch() || innerWidth < 820 ? 'medium' : 'high') : e.target.value;
      this.resScale = 1; this.applyQuality(); sync();
    });
    for (const id of ['opt-reduced', 'opt-reduced2']) $(id).addEventListener('change', (e) => { this.settings.reduced = e.target.checked; sync(); });
    $('opt-volume').addEventListener('input', (e) => { this.setVolume(+e.target.value); sync(); });
    sync();
  }

  setVolume(v) { this.settings.volume = v; this.audio.setVolume(v); if (this.tester) this.tester.syncEnv(); }

  // ── Calidad adaptable ─────────────────────────────────────────────────────
  applyQuality() {
    this.world.applyQuality(CONFIG.quality[this.level]);
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, q = CONFIG.quality[this.level], r = this.renderer;
    r.setPixelRatio(Math.max(0.6, Math.min(devicePixelRatio || 1, q.dpr) * this.resScale));
    r.setSize(w, h, false);
    const aspect = w / h, cam = this.camera;
    cam.aspect = aspect; this.baseFov = aspect < 1 ? 82 : 68; cam.fov = this.baseFov; cam.updateProjectionMatrix();
    this.world.uniforms.uScale.value = r.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    const hh = aspect >= 1 ? 13 : 11 / aspect, tc = this.topCam;
    tc.left = -hh * aspect; tc.right = hh * aspect; tc.top = hh; tc.bottom = -hh; tc.updateProjectionMatrix();
    $('rotate-hint').hidden = !(this.state === 'playing' && aspect < 1 && isTouch() && !this.rotateDismissed);
  }
  adapt(dt) {
    const p = this.perf; p.acc += dt; p.n++;
    if (p.acc < 2.5) return;
    const fps = p.n / p.acc; p.acc = 0; p.n = 0;
    if (this.settings.quality !== 'auto' || document.hidden) return;
    if (fps < 27) {
      p.good = 0;
      if (this.resScale > 0.62) { this.resScale *= 0.85; this.resize(); }
      else if (this.level !== 'low') { this.level = this.level === 'high' ? 'medium' : 'low'; this.resScale = 0.85; this.applyQuality(); }
    } else if (fps > 56 && this.resScale < 1 && ++p.good >= 3) { p.good = 0; this.resScale = Math.min(1, this.resScale * 1.12); this.resize(); }
  }

  // ── Flujo de partida ──────────────────────────────────────────────────────
  async fade(on) { $('fade').classList.toggle('on', on); await wait(900); }

  resetWorld() {
    const w = this.world;
    for (const id in w.doors) w.doors[id].set(false, true);
    for (const id in w.runes) w.runes[id].setCollected(false);
    w.mechanism.setPlaced(new Set()); w.facade.setLit(false);
    for (const id in w.pedestals) w.pedestals[id].setActive(false);
    w.sanctuarySolved = false; w.chest.open = false; w.decoyChest.open = false;
    w.lanterns.forEach((l) => l.setOn(true));
    this.setTopView(false);
    this.teleport('vestibule', true);
    this.renderInventory();
  }

  async startGame(mode) {
    if (this.busy) return;
    this.busy = true;
    this.audio.init();
    await this.fade(true);
    for (const s of ['screen-menu', 'screen-victory', 'screen-pause']) show(s, false);
    this.mode = mode; this.resetProgress(); this.resetWorld();
    this.state = 'playing';
    $('hud').hidden = false; $('room-name').textContent = CONFIG.rooms.vestibule.name;
    this.tester.setVisible(mode === 'tester');
    this.controls.setEnabled(true);
    this.resize();
    this.log(mode === 'tester' ? 'Sesión de prueba iniciada' : 'Partida iniciada');
    await this.fade(false);
    this.busy = false;
    this.titleCard(CONFIG.rooms.vestibule);
    const tip = $('controls-tip');
    tip.textContent = isTouch()
      ? 'Arrastra en la mitad izquierda para caminar · en la derecha para mirar'
      : 'WASD para caminar · arrastra con el ratón para mirar · E para interactuar';
    tip.classList.add('on'); setTimeout(() => tip.classList.remove('on'), 6500);
  }

  async toMenu() {
    if (this.busy) return;
    this.busy = true;
    await this.fade(true);
    for (const s of ['screen-victory', 'screen-pause']) show(s, false);
    $('hud').hidden = true; this.tester.setVisible(false); this.controls.setEnabled(false);
    this.resetProgress(); this.resetWorld(); this.state = 'menu';
    show('screen-menu', true); this.resize();
    await this.fade(false);
    this.busy = false;
  }

  togglePause() {
    if (this.state === 'playing') { this.state = 'paused'; this.controls.setEnabled(false); show('screen-pause', true); }
    else if (this.state === 'paused') { this.state = 'playing'; this.controls.setEnabled(true); show('screen-pause', false); }
  }

  async win() {
    if (this.state !== 'playing') return;
    this.state = 'victory'; this.controls.setEnabled(false);
    this.log('¡Escape completado!');
    this.audio.victory(); this.burst('warm', 1, 3200);
    await wait(1300);
    $('st-time').textContent = fmtTime(this.time);
    $('st-puzzles').textContent = (this.solved.runes ? 1 : 0) + (this.solved.sequence ? 1 : 0) + ' / 2';
    $('st-hints').textContent = this.hints;
    $('hud').hidden = true; this.tester.setVisible(false); this.setTopView(false);
    show('screen-victory', true);
  }

  // ── Mensajes, registro y efectos de pantalla ──────────────────────────────
  say(text, dur = 5.5) {
    const c = $('caption'); c.textContent = text; c.classList.add('on');
    clearTimeout(this.sayT); this.sayT = setTimeout(() => c.classList.remove('on'), dur * 1000);
  }
  log(text) { this.events.push({ t: this.time, text }); if (this.tester) this.tester.onLog(); }
  titleCard(room) {
    const el = $('title-card');
    el.querySelector('.tc-sub').textContent = room.subtitle; el.querySelector('.tc-name').textContent = room.name;
    el.classList.add('on'); clearTimeout(this.tcT); this.tcT = setTimeout(() => el.classList.remove('on'), 3600);
  }
  burst(kind, peak, dur = 2600) {
    const el = $('burst'); el.className = kind || '';
    if (el.animate) el.animate([{ opacity: 0 }, { opacity: peak, offset: 0.22 }, { opacity: 0 }], { duration: dur, easing: 'ease-out' });
  }

  // ── Inventario y pistas ───────────────────────────────────────────────────
  renderInventory() {
    const inv = $('inventory'); inv.innerHTML = '';
    if (!this.icons) { this.icons = {}; for (const s of CONFIG.puzzles.runes.symbols) this.icons[s.id] = glyphCanvas(s.glyph, 96, '#8dffe2').toDataURL(); }
    for (const s of CONFIG.puzzles.runes.symbols) {
      const d = document.createElement('div');
      d.className = 'slot' + (this.placed.has(s.id) ? ' has used' : this.found.has(s.id) ? ' has' : '');
      d.title = s.name; d.innerHTML = `<img alt="${s.name}" src="${this.icons[s.id]}">`;
      inv.appendChild(d);
    }
    if (this.hasScroll) {
      const b = document.createElement('button'); b.className = 'slot scroll'; b.title = 'Pergamino'; b.textContent = '✉';
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.say('«' + CONFIG.puzzles.sequence.scroll + '»', 12); });
      inv.appendChild(b);
    }
  }
  hintStage() {
    const d = this.world.doors;
    if (!d.entrance.open && this.room === 'vestibule') return 'door';
    if (!d.secret.open) return this.found.size + this.placed.size >= 3 ? 'mechanism' : 'runes';
    if (!d.exit.open) return 'sequence';
    return 'exit';
  }
  hint() {
    if (this.state !== 'playing') return;
    const stage = this.hintStage();
    let list = CONFIG.hints[stage].slice();
    if (stage === 'runes') {
      const missing = CONFIG.puzzles.runes.symbols.filter((s) => !this.found.has(s.id) && !this.placed.has(s.id));
      list = list.concat(missing.map((s) => `Te falta «${s.name}»: está ${s.where}.`));
    }
    const i = Math.min(this.hintIdx[stage] || 0, list.length - 1);
    this.hintIdx[stage] = stage === 'runes' && i === list.length - 1 ? 2 : i + 1;
    this.hints++; this.say('Pista · ' + list[i], 9); this.log('Pista solicitada (' + stage + ')');
  }

  // ── Interacciones ─────────────────────────────────────────────────────────
  interact() {
    if (this.state !== 'playing' || !this.target) return;
    const it = this.target, w = this.world, a = this.audio, Q = CONFIG.puzzles;
    switch (it.kind) {
      case 'entrance':
        this.openDoor('entrance');
        this.say('La puerta cede con un quejido. Al otro lado, el bosque respira.');
        break;
      case 'tablet':
        a.chime(660, 0.06);
        this.say('«Tres marcas guarda el bosque. Sigue a las que danzan y despierta al guardián.»', 8);
        this.log('Lee la piedra grabada');
        break;
      case 'lantern': {
        const l = w.lanterns[it.ref]; l.setOn(!l.on); a.click();
        this.log(l.on ? 'Farol encendido' : 'Farol apagado');
        break;
      }
      case 'rune': {
        const rune = w.runes[it.ref]; rune.setCollected(true); this.found.add(it.ref);
        a.pickup(); this.burst('', 0.22, 1200); this.renderInventory();
        const n = this.found.size + this.placed.size;
        this.say(n >= 3 ? `Símbolo «${rune.def.name}». Ya tienes los tres: el guardián espera.` : `Has encontrado el símbolo «${rune.def.name}» (${n} de 3).`);
        this.log('Símbolo encontrado: ' + rune.def.name);
        break;
      }
      case 'mechanism': {
        if (this.solved.runes) { this.say('El guardián ya despertó. El paso está abierto.'); break; }
        if (!this.found.size) {
          a.chime(220, 0.06);
          this.say(this.placed.size ? `Faltan ${3 - this.placed.size} símbolos por encontrar.` : 'Tres huecos vacíos, cada uno con una marca apagada. Algo falta en este bosque.', 7);
          this.log('Examina el monolito');
          break;
        }
        let i = this.placed.size;
        for (const id of this.found) { this.placed.add(id); a.place(i++); }
        this.found.clear(); w.mechanism.setPlaced(this.placed); this.renderInventory();
        this.log(`Símbolos colocados: ${this.placed.size} de 3`);
        if (this.placed.size >= 3) this.solveRunes();
        else this.say(`El monolito acepta la ofrenda. Faltan ${3 - this.placed.size}.`);
        break;
      }
      case 'pedestal': this.lightPedestal(it.ref); break;
      case 'chest':
        w.chest.open = true; this.hasScroll = true; a.doorCreak(); this.renderInventory();
        this.say('Un pergamino: «' + Q.sequence.scroll + '»', 13);
        this.log('Cofre abierto: pergamino obtenido');
        break;
      case 'decoy':
        w.decoyChest.open = true; a.doorCreak();
        this.say('Vacío. Solo polvo, telarañas y el eco de quien lo abrió antes.');
        this.log('Cofre viejo abierto (vacío)');
        break;
      case 'altar':
        a.chime(330, 0.06);
        this.say(this.solved.sequence ? 'El orbe arde con luz propia. La salida está abierta.' : 'Un orbe dormido bajo la luna. Cuatro llamas deben despertar en el orden que cuenta el mural.', 7);
        this.log('Examina el altar');
        break;
    }
  }

  openDoor(id, silent = false) {
    const d = this.world.doors[id];
    if (d.open) return;
    d.set(true);
    this.log(d.def.name + ' abierta');
    if (id === 'secret') { this.audio.stoneRumble(); this.world.facade.setLit(true); this.burst('', 0.35, 3000); }
    else { this.audio.doorCreak(); this.audio.whoosh(); }
    if (id === 'entrance') {
      this.burst('', 0.5, 3000); this.fovKick = 1;
      if (!this.settings.reduced && this.env.storm) setTimeout(() => this.world.storm.strike(), 1100);
    }
    if (id === 'exit') this.burst('warm', 0.5, 3000);
  }
  closeDoor(id) {
    const d = this.world.doors[id];
    if (!d.open) return;
    d.set(false); this.log(d.def.name + ' cerrada');
    if (id === 'secret') { this.audio.stoneRumble(); this.world.facade.setLit(false); } else this.audio.doorCreak();
  }

  solveRunes() {
    this.solved.runes = true;
    this.say('Las tres marcas arden. La piedra tiembla… y el muro se abre.', 7);
    this.log('Acertijo resuelto: ' + CONFIG.puzzles.runes.name);
    setTimeout(() => { if (this.solved.runes) this.openDoor('secret'); }, 1300);
  }

  lightPedestal(id) {
    const w = this.world, Q = CONFIG.puzzles.sequence, ped = w.pedestals[id];
    if (this.solved.sequence || ped.active || this.seqLock) return;
    ped.setActive(true); this.seq.push(id); this.audio.light(this.seq.length - 1);
    const ok = Q.order[this.seq.length - 1] === id;
    this.log(`Pedestal «${ped.def.name}» encendido (${ok ? 'correcto' : 'incorrecto'})`);
    if (!ok) {
      this.seqLock = true;
      setTimeout(() => {
        for (const k in w.pedestals) w.pedestals[k].setActive(false);
        this.seq = []; this.seqLock = false; this.audio.error();
        this.say('Las llamas se apagan de golpe. Ese no era el orden.');
      }, 750);
    } else if (this.seq.length === Q.order.length) {
      this.solved.sequence = true; w.sanctuarySolved = true;
      this.say('Las cuatro llamas responden. El orbe despierta y la salida se abre.', 7);
      this.log('Acertijo resuelto: ' + Q.name);
      setTimeout(() => { if (this.solved.sequence) this.openDoor('exit'); }, 1500);
    }
  }

  // ── API del modo tester ───────────────────────────────────────────────────
  teleport(room, silent = false) {
    const s = CONFIG.rooms[room].spawn, p = this.player;
    Object.assign(p, { x: s.x, z: s.z, yaw: s.yaw, pitch: 0, vx: 0, vz: 0 });
    this.trail.push(null); // corte en el recorrido
    if (!silent) { this.log('Teletransporte a ' + CONFIG.rooms[room].name); this.burst('', 0.25, 900); }
  }
  toggleDoor(id) { this.world.doors[id].open ? this.closeDoor(id) : this.openDoor(id); }
  resetPuzzle(which) {
    const w = this.world;
    if (which === 'runes') {
      this.found.clear(); this.placed.clear(); this.solved.runes = false;
      for (const id in w.runes) w.runes[id].setCollected(false);
      w.mechanism.setPlaced(this.placed); this.closeDoor('secret'); w.facade.setLit(false);
    } else {
      this.seq = []; this.solved.sequence = false; w.sanctuarySolved = false; this.seqLock = false;
      for (const id in w.pedestals) w.pedestals[id].setActive(false);
      this.closeDoor('exit');
    }
    this.renderInventory(); this.log('Acertijo reiniciado: ' + CONFIG.puzzles[which].name);
  }
  setTopView(on) { this.topView = on; this.world.setTopView(on); }

  // ── Simulación ────────────────────────────────────────────────────────────
  collide(p) {
    const R = CONFIG.player.radius, w = this.world;
    for (let pass = 0; pass < 2; pass++) {
      for (const b of w.boxes) {
        if (!b.active) continue;
        const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (R - d) / d; p.x += dx * k; p.z += dz * k; }
        else { // dentro de la caja: salir por el lado más cercano
          const l = p.x - b.minX, r = b.maxX - p.x, n = p.z - b.minZ, f = b.maxZ - p.z, m = Math.min(l, r, n, f);
          if (m === l) p.x = b.minX - R; else if (m === r) p.x = b.maxX + R; else if (m === n) p.z = b.minZ - R; else p.z = b.maxZ + R;
        }
      }
      for (const c of w.circles) {
        const dx = p.x - c.x, dz = p.z - c.z, rr = R + c.r, d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-9) { const d = Math.sqrt(d2), k = (rr - d) / d; p.x += dx * k; p.z += dz * k; }
      }
    }
  }

  updatePlayer(dt) {
    const p = this.player, c = this.controls, P = CONFIG.player;
    const look = c.consumeLook();
    p.yaw -= look.x; p.pitch = clamp(p.pitch - look.y, -1.25, 1.25);
    const a = c.axis(), speed = c.run ? P.runSpeed : P.walkSpeed, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const tx = (cos * a.x - sin * a.y) * speed, tz = (-sin * a.x - cos * a.y) * speed, k = Math.min(1, dt * 10);
    p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k;
    const ox = p.x, oz = p.z;
    p.x += p.vx * dt; p.z += p.vz * dt;
    this.collide(p);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    this.distance += moved; p.bob += moved; p.step += moved;
    if (p.step > 0.8) { p.step = 0; this.audio.footstep(this.room !== 'forest'); }
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.4) { this.trail.push({ x: p.x, z: p.z }); if (this.trail.length > 3000) this.trail.shift(); }
    // Cambio de habitación
    const room = roomAt(p.x, p.z);
    if (room !== this.room) {
      this.room = room; const R = CONFIG.rooms[room];
      $('room-name').textContent = R.name; this.titleCard(R); this.log('Entra en ' + R.name);
    }
    if (this.world.doors.exit.t > 0.8 && p.z < CONFIG.doors.exit.z - 0.55) this.win();
  }

  updateTarget() {
    const p = this.player, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    let best = null, bestLabel = null, bs = -9;
    for (const it of this.world.interactables) {
      const label = it.label(); if (!label) continue;
      const dx = it.pos.x - p.x, dz = it.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > it.range) continue;
      if (it.normal && (p.x - it.pos.x) * it.normal.x + (p.z - it.pos.z) * it.normal.z < 0.12) continue;
      const facing = (-dx * sin - dz * cos) / Math.max(d, 0.001);
      if (!this.topView && d > 0.7 && facing < 0.4) continue;
      const score = facing - d * 0.2;
      if (score > bs) { bs = score; best = it; bestLabel = label; }
    }
    if (best !== this.target || bestLabel !== this.targetLabel) {
      this.target = best; this.targetLabel = bestLabel;
      $('btn-interact').hidden = !best;
      if (best) $('interact-label').textContent = bestLabel;
    }
  }

  frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now; this.t += dt;
    const p = this.player, w = this.world, cam = this.camera;
    let vx = p.x, vz = p.z;
    if (this.state === 'playing') {
      this.time += dt; this.updatePlayer(dt); this.updateTarget();
      const tm = fmtTime(this.time); if (tm !== this.lastTm) { this.lastTm = tm; $('timer').textContent = tm; }
    }
    if (this.state === 'menu' || this.state === 'victory') {
      // Cámara cinematográfica: paneo lento dentro del claro
      const a = this.t * 0.05;
      vx = Math.sin(a * 0.7) * 1.3; vz = 3.6 + Math.cos(a * 0.7) * 1.2;
      cam.position.set(vx, w.height(vx, vz) + 1.85 + 0.12 * Math.sin(this.t * 0.3), vz);
      cam.rotation.set(0.1 + 0.04 * Math.sin(this.t * 0.17), -a + 0.25, 0);
    } else {
      vx = p.x; vz = p.z;
      const bob = Math.sin(p.bob * 6.4) * 0.028;
      cam.position.set(p.x, w.height(p.x, p.z) + CONFIG.player.eyeHeight + bob, p.z);
      cam.rotation.set(p.pitch, p.yaw, 0);
    }
    if (this.fovKick > 0.001 || cam.fov !== this.baseFov) {
      this.fovKick *= Math.exp(-dt * 1.4);
      cam.fov = this.baseFov + 9 * Math.sin(this.fovKick * Math.PI) * this.fovKick; cam.updateProjectionMatrix();
      if (this.fovKick < 0.001) { this.fovKick = 0; cam.fov = this.baseFov; cam.updateProjectionMatrix(); }
    }
    let active = cam;
    if (this.topView && (this.state === 'playing' || this.state === 'paused')) {
      active = this.topCam; active.position.set(p.x, 60, p.z); active.lookAt(p.x, 0, p.z);
      w.marker.position.set(p.x, 22, p.z); w.marker.rotation.y = p.yaw;
    }
    const view = { x: vx, z: vz, top: active === this.topCam, outdoorsActive: (this.state === 'playing' || this.state === 'menu') && !this.settings.reduced };
    w.update(dt, this.t, cam, this.env, view);
    this.audio.storm = this.env.storm;
    const wS = sstep(CONFIG.doors.secret.z + 1.2, CONFIG.doors.secret.z - 1.6, vz), wV = sstep(CONFIG.doors.entrance.z - 1.2, CONFIG.doors.entrance.z + 1.2, vz);
    this.audio.update(dt, wS, wV);
    this.renderer.render(this.scene, active);
    if (this.tester.visible) this.tester.update(dt);
    if (this.state === 'playing' || this.state === 'menu') this.adapt(dt);
  }
}

const game = new Game();
window.__game = game; // útil para depurar desde la consola
game.boot().catch((e) => {
  console.error(e);
  document.getElementById('load-text').textContent = 'Algo falló al despertar el bosque. Recarga la página.';
});
