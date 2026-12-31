import { QUALITY_SHORT } from './QualitySettings';
import type { Quality } from '../core/contracts';
import type { Session } from '../core/Session';
import { el } from './dom';
import { SECRETS_TOTAL } from '../core/GameState';

const PAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" role="img" aria-label="Pad podłączony"><path d="M7 7h10c2.6 0 3.6 3 4.2 6.4.5 2.700-.1 4.600-1.700 4.600-1.800 0-2.700-2.600-4.500-2.600H9C7.200 15.400 6.300 18 4.500 18c-1.600 0-2.200-1.900-1.700-4.600C3.400 10 4.400 7 7 7Z"/><path d="M8 9.500v3M6.500 11h3M15.500 10h.01M17.500 12h.01" stroke-linecap="round"/></svg>';
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 4 5 5.500 5 10.500A5 5 0 0 1 12 19a5 5 0 0 1-5-5.500C7 11 9 10 9.500 7.500 11 8.500 11.700 6 12 3ZM12 19v3"/></svg>';
const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700"/></svg>';
export const key = (kb: string, pad: string) => `<kbd>${kb}</kbd> <kbd class="${pad.toLowerCase()}">${pad}</kbd>`;

export class HUD {
  readonly root = el('div', 'hud off');
  readonly extra: HTMLElement[] = [];
  compassOn = true;
  onQuality: () => void = () => undefined;
  private vital = el('div', 'vital', `<div class="bar"><i></i></div><div class="torch">${FLAME}<span>Pochodnia</span></div>`);
  private fill = this.vital.querySelector('i')!;
  private torch = this.vital.querySelector<HTMLElement>('.torch')!;
  private compass = el('div', 'compass');
  private marks: { e: HTMLElement; a: number }[] = [];
  private boss = el('div', 'boss', '<span></span><div class="bar"><i></i></div>');
  private goal = el('span', 'goal', '◆');
  private pad = el('span', '', PAD_ICON);
  private secrets = el('span', 'secrets', `${SUN}<b>0/${SECRETS_TOTAL}</b>`);
  private quality = el('button', 'quality');
  private prompt = el('div', 'prompt');
  private cross = el('div', 'cross');
  private toastBox = el('div', 'toast');
  private hurtBox = el('div', 'hurt');
  private fadeBox = el('div', 'fade');
  private bars = el('div', 'bars');
  private toastT = 0;
  private hurtV = 0;
  private lastPrompt = '';
  private lastSecrets = -1;

  constructor(ui: HTMLElement, private s: Session) {
    const corner = el('div', 'corner');
    corner.append(this.pad, this.secrets, this.quality);
    this.quality.type = 'button';
    this.quality.title = 'Jakość grafiki';
    this.quality.addEventListener('click', () => this.onQuality());
    ([['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const).forEach(([t, d]) => this.mark(t, d, ''));
    for (let d = 15; d < 360; d += 15) if (d % 90) this.mark('|', d, 't');
    this.compass.append(this.goal);
    this.prompt.hidden = this.cross.hidden = this.boss.hidden = true;
    this.toastBox.setAttribute('role', 'status');
    this.root.append(this.vital, this.compass, corner, this.boss, this.prompt, this.cross);
    ui.append(this.hurtBox, this.bars, this.root, this.fadeBox, this.toastBox);
    this.setPad(false);
    s.bus.on('toast', (t) => this.toast(t.text, t.seconds));
    s.bus.on('secret', (e) => this.toast(`Znaleziono artefakt ${e.total}/${SECRETS_TOTAL}`));
    s.bus.on('checkpoint', () => this.toast('Punkt zapisu', 1.6));
    s.bus.on('damage', () => { this.hurtV = 1; });
  }
  private mark(t: string, deg: number, cls: string): void {
    const e = el('span', cls, t);
    this.marks.push({ e, a: (deg * Math.PI) / 180 });
    this.compass.append(e);
  }
  toast(text: string, seconds = 3.2): void { this.toastBox.textContent = text; this.toastBox.classList.add('on'); this.toastT = seconds; }
  setPad(on: boolean): void { this.pad.hidden = !on; }
  setQuality(q: Quality): void { this.quality.textContent = QUALITY_SHORT[q]; }

  update(dt: number): void {
    const s = this.s, st = s.state.current;
    this.root.classList.toggle('off', st !== 'PLAYING' && st !== 'PAUSED');
    this.bars.classList.toggle('on', st === 'CUTSCENE');
    this.fadeBox.style.opacity = String(s.fade);
    this.fadeBox.hidden = s.fade <= 0.001;
    this.hurtV = Math.max(s.hp < 30 && st === 'PLAYING' ? 0.45 : 0, this.hurtV - dt * 1.6);
    this.hurtBox.style.opacity = String(this.hurtV);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastBox.classList.remove('on');
    if (st !== 'PLAYING') return;
    this.fill.style.transform = `scaleX(${(s.hp / 100).toFixed(3)})`;
    this.vital.classList.toggle('low', s.hp < 30);
    this.torch.classList.toggle('on', s.combat.torch);
    const n = s.world.secrets.filter(Boolean).length;
    if (n !== this.lastSecrets) { this.lastSecrets = n; this.secrets.querySelector('b')!.textContent = `${n}/${SECRETS_TOTAL}`; }
    this.cross.hidden = !s.player.aiming;
    this.cross.classList.toggle('lock', !!s.combat.lock);
    const b = s.world.boss;
    this.boss.hidden = !b;
    if (b) { this.boss.firstElementChild!.textContent = b.name; this.boss.querySelector('i')!.style.transform = `scaleX(${b.k.toFixed(3)})`; }
    this.drawPrompt();
    this.compass.hidden = !this.compassOn;
    if (this.compassOn) this.drawCompass();
  }
  private drawPrompt(): void {
    const p = this.s.player, c = this.s.combat.current;
    let h = '';
    if (p.mode === 'hang') h = `${key('Space', 'A')} Wejdź &nbsp; ${key('C', 'B')} Puść`;
    else if (p.mode === 'vine') h = `Ruch: wspinaj się &nbsp; ${key('Space', 'A')} Odskocz &nbsp; ${key('C', 'B')} Puść`;
    else if (p.mode === 'push') h = `Pchaj lub ciągnij ruchem &nbsp; ${key('C', 'B')} Puść`;
    else if (c) h = c.label === 'Zapal koksownik' && !this.s.combat.torch ? `${key('F', 'Y')} Zapal pochodnię` : `${key('E', 'X')} ${c.label}`;
    if (p.load && p.canAct) h += c ? `<span class="kb"> &nbsp; <kbd>X</kbd> ${p.load.label}</span>` : `${key('X', 'X')} ${p.load.label}`;
    if (h === this.lastPrompt) return;
    this.lastPrompt = h;
    this.prompt.innerHTML = h;
    this.prompt.hidden = !h;
  }
  private drawCompass(): void {
    const yaw = this.s.cam.yaw, w = this.compass.clientWidth || 260;
    const put = (e: HTMLElement, a: number, clamp: boolean) => {
      let d = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw));
      if (clamp) d = Math.max(-1.05, Math.min(1.05, d));
      e.style.visibility = Math.abs(d) > 1.3 ? 'hidden' : 'visible';
      e.style.transform = `translateX(${((d / 2.4) * w).toFixed(1)}px)`;
    };
    for (const m of this.marks) put(m.e, m.a, false);
    const g = this.s.world.objective(), f = this.s.player.feet;
    this.goal.hidden = !g;
    if (g) put(this.goal, Math.atan2(g.x - f.x, g.z - f.z), true);
  }
}
