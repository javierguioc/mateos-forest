// Controles: joystick táctil + arrastre para mirar (móvil), WASD + ratón (escritorio).
import { CONFIG } from './config.js';
import { clamp } from './util.js';

export class Controls {
  constructor(layer, joy, knob) {
    this.layer = layer; this.joy = joy; this.knob = knob;
    this.move = { x: 0, y: 0 }; this.keyMove = { x: 0, y: 0 };
    this.lookX = 0; this.lookY = 0; this.run = false; this.enabled = false;
    this.joyId = null; this.lookId = null; this.joyC = { x: 0, y: 0 }; this.last = { x: 0, y: 0 };
    this.keys = new Set();
    this.onInteract = () => {}; this.onPause = () => {}; this.onHint = () => {};
    const R = 58;

    layer.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      try { layer.setPointerCapture(e.pointerId); } catch (_) { /* sin captura */ }
      const touch = e.pointerType !== 'mouse';
      if (touch && this.joyId === null && e.clientX < window.innerWidth * 0.45) {
        this.joyId = e.pointerId; this.joyC = { x: e.clientX, y: e.clientY };
        joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('on');
        knob.style.transform = 'translate(-50%,-50%)';
      } else if (this.lookId === null) {
        this.lookId = e.pointerId; this.last = { x: e.clientX, y: e.clientY };
      }
    });
    layer.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.joyId) {
        let dx = e.clientX - this.joyC.x, dy = e.clientY - this.joyC.y;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.move.x = dx / R; this.move.y = -dy / R;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (e.pointerId === this.lookId) {
        const k = e.pointerType === 'mouse' ? CONFIG.player.mouseLook : CONFIG.player.touchLook;
        this.lookX += (e.clientX - this.last.x) * k; this.lookY += (e.clientY - this.last.y) * k;
        this.last = { x: e.clientX, y: e.clientY };
      }
    });
    const up = (e) => {
      if (e.pointerId === this.joyId) { this.joyId = null; this.move.x = this.move.y = 0; joy.classList.remove('on'); }
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('contextmenu', (e) => e.preventDefault());

    const map = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
    const refresh = () => {
      let x = 0, y = 0;
      for (const k of this.keys) if (map[k]) { x += map[k][0]; y += map[k][1]; }
      const l = Math.hypot(x, y) || 1;
      this.keyMove.x = x / l; this.keyMove.y = y / l;
      this.run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    };
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'Escape') { this.onPause(); return; }
      if (!this.enabled) return;
      if (map[e.code] || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code); refresh();
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF') this.onInteract();
      if (e.code === 'KeyH') this.onHint();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); refresh(); });
    window.addEventListener('blur', () => { this.keys.clear(); refresh(); });
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) { this.joyId = this.lookId = null; this.move.x = this.move.y = 0; this.keys.clear(); this.keyMove.x = this.keyMove.y = 0; this.joy.classList.remove('on'); }
  }
  // Vector de movimiento combinado (x = lateral, y = avance), longitud ≤ 1.
  axis() {
    const x = clamp(this.move.x + this.keyMove.x, -1, 1), y = clamp(this.move.y + this.keyMove.y, -1, 1);
    return { x, y };
  }
  consumeLook() { const l = { x: this.lookX, y: this.lookY }; this.lookX = this.lookY = 0; return l; }
}
