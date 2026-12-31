/** Per-frame input snapshot. Everything in gameplay reads this, so tests and the walkthrough bot can feed it directly. */
export interface InputFrame {
  moveX: number; moveY: number; // -1..1, y = forward
  lookX: number; lookY: number; // radians this frame
  jump: boolean; jumpHeld: boolean;
  crouch: boolean;
  sprint: boolean;
  interact: boolean;
  /** put down what she carries */
  drop: boolean;
  /** the last input came from a pad */
  pad: boolean;
  torch: boolean;
  aim: boolean;
  shoot: boolean;
  pause: boolean;
  navX: number; navY: number; confirm: boolean; back: boolean;
}
export const emptyInput = (): InputFrame => ({
  moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, jumpHeld: false, crouch: false, sprint: false, interact: false, drop: false, pad: false,
  torch: false, aim: false, shoot: false, pause: false, navX: 0, navY: 0, confirm: false, back: false,
});

export const DEADZONE = 0.15;
/** radial dead zone with rescale: no jump at the edge, full deflection stays 1 */
export function deadzone(x: number, y: number, dz = DEADZONE): [number, number] {
  const l = Math.hypot(x, y);
  if (l < dz) return [0, 0];
  const k = Math.min(1, (l - dz) / (1 - dz)) / l;
  return [x * k, y * k];
}

export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

type Hit = 'jump' | 'crouch' | 'interact' | 'drop' | 'torch' | 'shoot' | 'pause' | 'confirm' | 'back';
const KEY_HITS: Record<string, Hit[]> = {
  Space: ['jump', 'confirm'], Enter: ['confirm'], KeyC: ['crouch'], ControlLeft: ['crouch'], KeyE: ['interact'], KeyX: ['drop'], KeyF: ['torch'],
  Escape: ['pause', 'back'], KeyP: ['pause'], Backspace: ['back'],
};
const PAD_HITS: [number, Hit[]][] = [
  [PAD.A, ['jump', 'confirm']], [PAD.B, ['crouch', 'back']], [PAD.X, ['interact']], [PAD.Y, ['torch']], [PAD.RT, ['shoot']], [PAD.MENU, ['pause']],
];
const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace', 'Escape']);

interface PadLike { connected: boolean; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[]; vibrationActuator?: unknown; id?: string }
interface Host {
  win: Pick<Window, 'addEventListener'>;
  getPads: () => readonly (PadLike | null)[];
  /** pointer lock currently on the canvas */
  locked: () => boolean;
}

export class InputManager {
  frame: InputFrame = emptyInput();
  lastDevice: 'keyboard' | 'pad' = 'keyboard';
  padConnected = false;
  onPad: ((connected: boolean) => void) | null = null;
  mouseSensitivity = 0.0023;
  stickSpeed = 2.6;
  invertY = false;
  private keys = new Set<string>();
  private hits = new Set<Hit>();
  private mouse = new Set<number>();
  private dx = 0;
  private dy = 0;
  private padDown: boolean[] = [];
  private navHeld = '';
  private navRepeat = 0;

  constructor(private host: Host) {
    const w = host.win;
    w.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.ctrlKey && e.code !== 'ControlLeft') return;
      this.lastDevice = 'keyboard';
      if (!e.repeat && !this.keys.has(e.code)) KEY_HITS[e.code]?.forEach((h) => this.hits.add(h));
      this.keys.add(e.code);
    });
    w.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    w.addEventListener('blur', () => { this.keys.clear(); this.mouse.clear(); });
    w.addEventListener('mousemove', (e) => { if (host.locked()) { this.dx += e.movementX; this.dy += e.movementY; } });
    w.addEventListener('mousedown', (e) => {
      this.lastDevice = 'keyboard';
      this.mouse.add(e.button);
      if (e.button === 0 && host.locked()) this.hits.add('shoot');
    });
    w.addEventListener('mouseup', (e) => { this.mouse.delete(e.button); });
    w.addEventListener('contextmenu', (e) => e.preventDefault());
    w.addEventListener('gamepadconnected', () => this.setPad(true));
    w.addEventListener('gamepaddisconnected', () => this.setPad(this.pad() !== null));
  }

  /** camera dragged by a finger, px */
  drag(dx: number, dy: number): void { this.dx += dx * 2.6; this.dy += dy * 2.2; }

  /** a tap on the picture: skips a cutscene */
  tap(): void { this.hits.add('confirm'); }

  private pad(): PadLike | null {
    let pads: readonly (PadLike | null)[] = [];
    try { pads = this.host.getPads(); } catch { /* blocked by permissions policy */ }
    let first: PadLike | null = null;
    for (const p of pads) {
      if (!p?.connected) continue;
      first ??= p;
      if (p.buttons.some((b) => b.pressed)) return p; // the pad actually being used
    }
    return first;
  }
  private setPad(on: boolean): void {
    if (on === this.padConnected) return;
    this.padConnected = on;
    this.onPad?.(on);
  }

  poll(dt: number): InputFrame {
    const f = emptyInput(), k = this.keys;
    const has = (...c: string[]) => c.some((x) => k.has(x));
    let x = +has('KeyD', 'ArrowRight') - +has('KeyA', 'ArrowLeft'), y = +has('KeyW', 'ArrowUp') - +has('KeyS', 'ArrowDown');
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    f.jumpHeld = k.has('Space');
    f.sprint = has('ShiftLeft', 'ShiftRight');
    f.aim = k.has('KeyQ') || this.mouse.has(2);
    f.lookX = this.dx * this.mouseSensitivity;
    f.lookY = this.dy * this.mouseSensitivity;
    this.dx = this.dy = 0;
    let nx = Math.sign(+has('KeyD', 'ArrowRight') - +has('KeyA', 'ArrowLeft')), ny = Math.sign(+has('KeyS', 'ArrowDown') - +has('KeyW', 'ArrowUp'));

    const p = this.pad();
    this.setPad(p !== null);
    if (p) {
      const v = (i: number) => p.buttons[i]?.value || (p.buttons[i]?.pressed ? 1 : 0);
      const [lx, ly] = deadzone(p.axes[0] ?? 0, p.axes[1] ?? 0), [rx, ry] = deadzone(p.axes[2] ?? 0, p.axes[3] ?? 0);
      if (lx || ly) { x = lx; y = -ly; }
      const curve = (a: number) => a * (0.45 + 0.55 * Math.abs(a)); // finer aim near the centre
      f.lookX += curve(rx) * this.stickSpeed * dt;
      f.lookY += curve(ry) * this.stickSpeed * 0.75 * dt;
      f.jumpHeld ||= v(PAD.A) > 0.5;
      f.sprint ||= v(PAD.LB) > 0.5 || v(PAD.RB) > 0.5;
      f.aim ||= v(PAD.LT) > 0.35;
      for (const [i, hits] of PAD_HITS) {
        const down = v(i) > (i >= 6 && i <= 7 ? 0.35 : 0.5);
        if (down && !this.padDown[i]) hits.forEach((h) => this.hits.add(h));
        this.padDown[i] = down;
      }
      if (lx || ly || rx || ry || p.buttons.some((b) => b.pressed)) this.lastDevice = 'pad';
      if (Math.abs(lx) > 0.55 || Math.abs(ly) > 0.55) { if (Math.abs(lx) > Math.abs(ly)) nx = Math.sign(lx); else ny = Math.sign(ly); }
      if (v(PAD.LEFT) || v(PAD.RIGHT)) nx = v(PAD.RIGHT) ? 1 : -1;
      if (v(PAD.UP) || v(PAD.DOWN)) ny = v(PAD.DOWN) ? 1 : -1;
    } else this.padDown.length = 0;
    if (this.invertY) f.lookY = -f.lookY;
    f.moveX = x; f.moveY = y;

    // menu navigation: one step, then auto-repeat
    const id = `${nx},${ny}`;
    if (id !== this.navHeld) { this.navHeld = id; this.navRepeat = 0.4; f.navX = nx; f.navY = ny; }
    else if ((nx || ny) && (this.navRepeat -= dt) <= 0) { this.navRepeat = 0.14; f.navX = nx; f.navY = ny; }

    f.pad = this.lastDevice === 'pad';
    for (const h of this.hits) f[h] = true;
    this.hits.clear();
    this.frame = f;
    return f;
  }

  rumble(ms: number, strong = 0.3, weak = 0.4): void {
    if (this.lastDevice !== 'pad') return;
    try {
      const a = this.pad()?.vibrationActuator as { playEffect?: (t: string, o: object) => Promise<unknown> } | undefined;
      a?.playEffect?.('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => undefined);
    } catch { /* no haptics */ }
  }
}
