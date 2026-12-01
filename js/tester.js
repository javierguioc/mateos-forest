// Modo tester / diseñador: mapa superior en vivo, estado de acertijos y ambiente ajustable.
import { CONFIG } from './config.js';
import { fmtTime } from './util.js';

const hex = (c) => '#' + c.getHexString();

export class Tester {
  constructor(game, el) {
    this.game = game; this.el = el; this.visible = false; this.mapT = 0; this.stateT = 0;
    el.innerHTML = `
      <button class="t-head" id="t-toggle">Panel de diseño <i id="t-arrow">▾</i></button>
      <div class="t-body">
        <details open><summary>Mapa en vivo</summary>
          <canvas id="t-map" width="640" height="300"></canvas>
          <div class="t-legend">
            <span><i style="background:#ffd27a"></i>Jugador</span><span><i style="background:#58ffd6"></i>Símbolos</span>
            <span><i style="background:#ff6b5a"></i>Puerta cerrada</span><span><i style="background:#7dffa0"></i>Puerta abierta</span>
          </div>
          <div class="t-row">
            <button class="t-btn" id="t-view">Vista superior</button>
            <button class="t-btn" id="t-cleartrail">Limpiar recorrido</button>
          </div>
        </details>
        <details open><summary>Acertijos</summary>
          <ul class="t-state" id="t-state"></ul>
          <div class="t-row">
            <button class="t-btn" data-reset="runes">Reiniciar símbolos</button>
            <button class="t-btn" data-reset="sequence">Reiniciar llamas</button>
          </div>
        </details>
        <details open><summary>Teletransporte y puertas</summary>
          <div class="t-row">
            <button class="t-btn" data-tp="vestibule">Umbral</button>
            <button class="t-btn" data-tp="forest">Bosque</button>
            <button class="t-btn" data-tp="sanctuary">Santuario</button>
          </div>
          <div class="t-row">
            <button class="t-btn" data-door="entrance">Entrada</button>
            <button class="t-btn" data-door="secret">Secreta</button>
            <button class="t-btn" data-door="exit">Salida</button>
          </div>
        </details>
        <details open><summary>Ambiente</summary>
          <div class="t-row">
            <label><span>Niebla</span><input type="range" id="t-fog" min="0" max="3" step="0.05"></label>
            <label><span>Iluminación</span><input type="range" id="t-light" min="0.2" max="3" step="0.05"></label>
            <label><span>Luz de luna</span><input type="color" id="t-moon"></label>
            <label><span>Luces cálidas</span><input type="color" id="t-warm"></label>
            <label><span>Volumen</span><input type="range" id="t-vol" min="0" max="1" step="0.05"></label>
          </div>
          <div class="t-row">
            <button class="t-btn" id="t-storm">Tormenta</button>
            <button class="t-btn" id="t-strike">Lanzar relámpago</button>
            <button class="t-btn" id="t-envreset">Restablecer</button>
          </div>
        </details>
        <details open><summary>Sesión</summary>
          <ul class="t-state" id="t-session"></ul>
          <ul id="t-log"></ul>
        </details>
      </div>`;
    const q = (s) => el.querySelector(s), g = game;
    this.map = q('#t-map'); this.ctx = this.map.getContext('2d');
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    q('#t-toggle').onclick = () => { el.classList.toggle('collapsed'); q('#t-arrow').textContent = el.classList.contains('collapsed') ? '▸' : '▾'; };
    q('#t-view').onclick = () => { g.setTopView(!g.topView); g.log(g.topView ? 'Vista superior' : 'Vista en primera persona'); this.syncEnv(); };
    q('#t-cleartrail').onclick = () => { g.trail.length = 0; };
    el.querySelectorAll('[data-reset]').forEach((b) => (b.onclick = () => g.resetPuzzle(b.dataset.reset)));
    el.querySelectorAll('[data-tp]').forEach((b) => (b.onclick = () => g.teleport(b.dataset.tp)));
    el.querySelectorAll('[data-door]').forEach((b) => (b.onclick = () => g.toggleDoor(b.dataset.door)));
    q('#t-fog').oninput = (e) => (g.env.fogMul = +e.target.value);
    q('#t-light').oninput = (e) => (g.env.lightMul = +e.target.value);
    q('#t-moon').oninput = (e) => g.world.colors.moon.set(e.target.value);
    q('#t-warm').oninput = (e) => g.world.colors.warm.set(e.target.value);
    q('#t-vol').oninput = (e) => g.setVolume(+e.target.value);
    q('#t-storm').onclick = () => { g.env.storm = !g.env.storm; g.log(g.env.storm ? 'Tormenta activada' : 'Tormenta desactivada'); this.syncEnv(); };
    q('#t-strike').onclick = () => { g.world.storm.strike(); g.log('Relámpago manual'); };
    q('#t-envreset').onclick = () => {
      g.env.fogMul = 1; g.env.lightMul = 1; g.env.storm = CONFIG.storm.enabled;
      g.world.colors.moon.set(CONFIG.environment.moonColor); g.world.colors.warm.set(CONFIG.environment.warmColor);
      g.log('Ambiente restablecido'); this.syncEnv();
    };
    this.syncEnv();
  }

  setVisible(v) {
    this.visible = v; this.el.hidden = !v;
    if (v) { this.el.classList.toggle('collapsed', innerWidth < 900 || innerHeight < 560); this.el.querySelector('#t-arrow').textContent = this.el.classList.contains('collapsed') ? '▸' : '▾'; this.syncEnv(); this.onLog(); }
  }
  syncEnv() {
    const g = this.game, q = (s) => this.el.querySelector(s);
    if (!g.world || !q('#t-fog')) return;
    q('#t-fog').value = g.env.fogMul; q('#t-light').value = g.env.lightMul; q('#t-vol').value = g.settings.volume;
    q('#t-moon').value = hex(g.world.colors.moon); q('#t-warm').value = hex(g.world.colors.warm);
    q('#t-storm').classList.toggle('on', g.env.storm); q('#t-storm').textContent = g.env.storm ? 'Tormenta: sí' : 'Tormenta: no';
    q('#t-view').classList.toggle('on', g.topView); q('#t-view').textContent = g.topView ? 'Primera persona' : 'Vista superior';
  }
  onLog() {
    if (!this.visible) return;
    const ul = this.el.querySelector('#t-log');
    ul.innerHTML = this.game.events.slice(-40).reverse().map((e) => `<li><time>${fmtTime(e.t)}</time>${e.text}</li>`).join('');
  }

  update(dt) {
    if ((this.mapT -= dt) <= 0) { this.mapT = 0.1; this.drawMap(); }
    if ((this.stateT -= dt) <= 0) { this.stateT = 0.4; this.drawState(); }
  }

  drawState() {
    const g = this.game, d = g.world.doors, Q = CONFIG.puzzles;
    const yes = (v, a = 'abierta', b = 'cerrada') => `<b class="${v ? 'ok' : ''}">${v ? a : b}</b>`;
    this.el.querySelector('#t-state').innerHTML = `
      <li>Puerta de entrada ${yes(d.entrance.open)}</li>
      <li>Símbolos encontrados <b>${g.found.size + g.placed.size} / 3</b></li>
      <li>Símbolos en el monolito <b>${g.placed.size} / 3</b></li>
      <li>${Q.runes.name} ${yes(g.solved.runes, 'resuelto', 'pendiente')}</li>
      <li>Puerta secreta ${yes(d.secret.open)}</li>
      <li>Llamas en orden <b>${g.seq.length} / ${Q.sequence.order.length}</b></li>
      <li>${Q.sequence.name} ${yes(g.solved.sequence, 'resuelto', 'pendiente')}</li>
      <li>Puerta de salida ${yes(d.exit.open)}</li>`;
    this.el.querySelector('#t-session').innerHTML = `
      <li>Tiempo de recorrido <b>${fmtTime(g.time)}</b></li>
      <li>Distancia caminada <b>${g.distance.toFixed(0)} m</b></li>
      <li>Habitación actual <b>${CONFIG.rooms[g.room].name}</b></li>
      <li>Interacciones registradas <b>${g.events.length}</b></li>
      <li>Calidad gráfica <b>${CONFIG.quality[g.level].label} · ${Math.round(g.resScale * 100)}%</b></li>`;
    for (const b of this.el.querySelectorAll('[data-door]')) b.classList.toggle('on', d[b.dataset.door].open);
  }

  // Mapa superior: el recorrido avanza de izquierda (entrada) a derecha (salida).
  drawMap() {
    const g = this.game, w = g.world, c = this.ctx, W = this.map.width, H = this.map.height;
    const zMax = 20.2, zMin = -23.6, xMin = -10.4, k = W / (zMax - zMin), oy = (H - 20.8 * k) / 2;
    const X = (z) => (zMax - z) * k, Y = (x) => (x - xMin) * k + oy;
    c.clearRect(0, 0, W, H);
    const rect = (b, fill) => { c.fillStyle = fill; c.fillRect(X(b.maxZ), Y(b.minX), (b.maxZ - b.minZ) * k, (b.maxX - b.minX) * k); c.strokeStyle = 'rgba(230,191,120,0.55)'; c.lineWidth = 2; c.strokeRect(X(b.maxZ), Y(b.minX), (b.maxZ - b.minZ) * k, (b.maxX - b.minX) * k); };
    rect(CONFIG.rooms.vestibule.bounds, '#15171a'); rect(CONFIG.rooms.forest.bounds, '#0e2019'); rect(CONFIG.rooms.sanctuary.bounds, '#241a10');
    c.fillStyle = 'rgba(120,170,130,0.35)';
    for (const o of w.circles) { c.beginPath(); c.arc(X(o.z), Y(o.x), Math.max(2, o.r * k), 0, 6.283); c.fill(); }
    for (const id in w.doors) {
      const d = w.doors[id], D = d.def;
      c.strokeStyle = d.open ? '#7dffa0' : '#ff6b5a'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(X(D.z), Y(D.x - D.width / 2)); c.lineTo(X(D.z), Y(D.x + D.width / 2)); c.stroke();
    }
    for (const it of w.interactables) {
      const live = !!it.label();
      c.globalAlpha = live ? 1 : 0.3; c.fillStyle = it.mapColor;
      c.beginPath(); c.arc(X(it.pos.z), Y(it.pos.x), it.kind === 'rune' || it.kind === 'pedestal' ? 5.5 : 4, 0, 6.283); c.fill();
    }
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,210,122,0.75)'; c.lineWidth = 2; c.beginPath();
    let pen = false;
    for (const p of g.trail) { if (!p) { pen = false; continue; } pen ? c.lineTo(X(p.z), Y(p.x)) : c.moveTo(X(p.z), Y(p.x)); pen = true; }
    c.stroke();
    const p = g.player, px = X(p.z), py = Y(p.x), a = Math.atan2(-Math.sin(p.yaw), Math.cos(p.yaw));
    c.save(); c.translate(px, py); c.rotate(a);
    c.fillStyle = 'rgba(255,210,122,0.16)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 46, -0.6, 0.6); c.closePath(); c.fill();
    c.fillStyle = '#ffd27a'; c.beginPath(); c.moveTo(12, 0); c.lineTo(-7, 7); c.lineTo(-3, 0); c.lineTo(-7, -7); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = 'rgba(233,226,208,0.7)'; c.font = '600 15px system-ui, sans-serif'; c.textAlign = 'center';
    for (const id in CONFIG.rooms) { const b = CONFIG.rooms[id].bounds; c.fillText(CONFIG.rooms[id].name.toUpperCase(), X((b.minZ + b.maxZ) / 2), Y(b.minX) - 6 < 14 ? Y(b.maxX) + 18 : Y(b.minX) - 6); }
  }
}
