// On-screen pad for phones and tablets. It poses as an ordinary gamepad, so InputManager needs no second set of rules.
import { PAD } from '../core/InputManager';
import { el } from './dom';

const RADIUS = 52; // px of travel for full deflection
const RUN = 1.45; // thumb this far past the rim = sprint
const SHOOT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>';
/** place, button, face, label */
const BUTTONS: readonly [string, number, string, string][] = [
  ['a', PAD.A, 'A', 'Skok'], ['b', PAD.B, 'B', 'Kucnij'], ['x', PAD.X, 'X', 'Użyj'], ['y', PAD.Y, 'Y', 'Ogień'],
  ['lt', PAD.LT, 'LT', 'Celuj'], ['rt', PAD.RT, SHOOT, 'Strzał'], ['menu', PAD.MENU, '☰', ''],
];

export class TouchPad {
  readonly root = el('div', 'pad');
  readonly axes = [0, 0, 0, 0];
  readonly buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  readonly pad = {
    connected: true, axes: this.axes, buttons: this.buttons, id: 'dotyk',
    vibrationActuator: { playEffect: (_: string, o: { duration: number }): undefined => { try { navigator.vibrate?.(o.duration); } catch { /* no motor */ } } },
  };
  /** the player uses fingers (not a mouse, keyboard or real pad) */
  on = false;
  onLook: (dx: number, dy: number) => void = () => undefined;
  private stick = el('div', 'stick', '<i></i>');
  private knob = this.stick.querySelector('i')!;
  private thumb = -1;
  private ox = 0;
  private oy = 0;
  /** a tap shorter than one frame is held until the game has seen it */
  private seen = new Set<number>();
  private late = new Set<number>();
  private keys = new Map<number, HTMLElement>();

  constructor(ui: HTMLElement) {
    const move = el('div', 'move'), look = el('div', 'look');
    this.root.append(look, move, this.stick);
    this.drag(look);
    for (const [cls, i, face, label] of BUTTONS) {
      const b = el('div', `key ${cls}`, `<b>${face}</b>${label ? `<small>${label}</small>` : ''}`);
      b.setAttribute('role', 'button'); b.setAttribute('aria-label', label || 'Pauza');
      this.keys.set(i, b); this.root.append(b);
      // aiming stays on until the next tap: the thumb is needed elsewhere
      this.drag(b, () => { if (i === PAD.LT && this.buttons[i].pressed) this.up(i); else this.down(i); }, () => { if (i !== PAD.LT) this.up(i); });
    }
    move.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.thumb >= 0) return;
      this.thumb = e.pointerId; move.setPointerCapture(e.pointerId);
      const r = this.root.getBoundingClientRect(), m = RADIUS + 12;
      this.ox = Math.max(r.left + m, e.clientX); this.oy = Math.min(r.bottom - m, Math.max(r.top + m, e.clientY));
      this.stick.style.left = `${this.ox - r.left}px`; this.stick.style.top = `${this.oy - r.top}px`; this.stick.style.bottom = 'auto';
      this.stick.classList.add('on');
      this.steer(e);
    });
    move.addEventListener('pointermove', (e) => { if (e.pointerId === this.thumb) this.steer(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) move.addEventListener(t, (e) => { if (e.pointerId === this.thumb) this.centre(); });
    ui.prepend(this.root);
    this.root.hidden = true;
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.use(true); else if (e.pointerType === 'mouse') this.use(false); }, true);
    addEventListener('keydown', () => this.use(false));
    addEventListener('blur', () => this.release());
  }

  use(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    document.documentElement.classList.toggle('touch', on);
  }
  /** once per frame, after the input was read */
  frame(playing: boolean): void {
    for (const i of this.late) this.set(i, false);
    this.late.clear();
    this.buttons.forEach((b, i) => { if (b.pressed) this.seen.add(i); });
    const show = this.on && playing;
    if (show === !this.root.hidden) return;
    this.root.hidden = !show;
    if (!show) this.release();
  }

  private set(i: number, on: boolean): void {
    this.buttons[i].pressed = on; this.buttons[i].value = +on;
    this.keys.get(i)?.classList.toggle('on', on);
  }
  private down(i: number): void { this.seen.delete(i); this.late.delete(i); this.set(i, true); }
  private up(i: number): void { if (this.seen.has(i)) this.set(i, false); else if (this.buttons[i].pressed) this.late.add(i); }
  private release(): void { this.buttons.forEach((_, i) => this.set(i, false)); this.late.clear(); this.centre(); }
  private centre(): void {
    this.thumb = -1; this.axes[0] = this.axes[1] = 0; this.set(PAD.LB, false);
    this.stick.classList.remove('on', 'run'); this.stick.removeAttribute('style'); this.knob.style.transform = '';
  }
  private steer(e: PointerEvent): void {
    const x = (e.clientX - this.ox) / RADIUS, y = (e.clientY - this.oy) / RADIUS, l = Math.hypot(x, y), k = l > 1 ? 1 / l : 1, run = l > RUN;
    this.axes[0] = x * k; this.axes[1] = y * k;
    if (run !== this.buttons[PAD.LB].pressed) { this.set(PAD.LB, run); this.stick.classList.toggle('run', run); }
    this.knob.style.transform = `translate(${x * k * RADIUS}px, ${y * k * RADIUS}px)`;
  }
  /** dragging turns the camera, also when the finger started on a button */
  private drag(e: HTMLElement, down?: () => void, up?: () => void): void {
    let id = -1, x = 0, y = 0;
    e.addEventListener('pointerdown', (p) => { p.preventDefault(); if (id >= 0) return; id = p.pointerId; x = p.clientX; y = p.clientY; e.setPointerCapture(id); down?.(); });
    e.addEventListener('pointermove', (p) => { if (p.pointerId !== id) return; this.onLook(p.clientX - x, p.clientY - y); x = p.clientX; y = p.clientY; });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) e.addEventListener(t, (p) => { if (p.pointerId === id) { id = -1; up?.(); } });
  }
}
