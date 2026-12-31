import { el, Menu, screenItem, type Item } from './dom';
import type { Fullscreen } from './Fullscreen';
import { cycle } from '../core/Tiers';
import { key } from './HUD';
import { QUALITY_LABEL, QUALITY_NOTE, type Prefs } from './QualitySettings';

const ROWS: [string, string, string][] = [
  ['<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>', '<kbd>L</kbd> gałka', 'Ruch'],
  ['Mysz', '<kbd>R</kbd> gałka', 'Kamera'],
  ['<kbd>Space</kbd>', '<kbd class="a">A</kbd>', 'Skok, wejście na krawędź'],
  ['<kbd>Shift</kbd>', '<kbd>LB</kbd> <kbd>RB</kbd>', 'Sprint'],
  ['<kbd>C</kbd>', '<kbd class="b">B</kbd>', 'Kucanie, puszczenie krawędzi'],
  ['<kbd>E</kbd>', '<kbd class="x">X</kbd>', 'Użyj, podnieś, pchaj'],
  ['<kbd>X</kbd>', '<kbd class="x">X</kbd>', 'Odłóż niesione koło'],
  ['<kbd>F</kbd>', '<kbd class="y">Y</kbd>', 'Pochodnia'],
  ['<kbd>Q</kbd> / PPM', '<kbd>LT</kbd>', 'Celowanie'],
  ['LPM', '<kbd>RT</kbd>', 'Strzał'],
  ['<kbd>Q</kbd> + <kbd>Space</kbd>', '<kbd>LT</kbd> + <kbd class="a">A</kbd>', 'Unik w bok lub w tył'],
];

export class PauseMenu {
  readonly root = el('div', 'screen pause');
  readonly menu = new Menu();
  constructor(ui: HTMLElement, private p: Prefs, private on: { resume(): void; checkpoint(): void; title(): void; exit?: () => void; screen: Fullscreen; changed(p: Prefs): void }) {
    const left = el('div', '', '<h1>Pauza</h1>'), right = el('div', 'keys');
    for (const [k, g, t] of ROWS) right.innerHTML += `<span>${k}</span><span>${g}</span><b>${t}</b>`;
    left.append(this.menu.root);
    this.root.append(left, right);
    this.root.hidden = true;
    ui.append(this.root);
    void key;
  }
  show(on: boolean): void { this.root.hidden = !on; if (on) this.fill(false); }
  get open(): boolean { return !this.root.hidden; }
  refresh(): void { if (this.open) this.fill(true); }
  private fill(keep: boolean): void {
    const p = this.p, pc = (v: number) => `${Math.round(v * 100)}%`;
    const slide = (label: string, k: 'master' | 'music' | 'sensitivity', lo: number, hi: number): Item => {
      const step = (d: number) => { p[k] = Math.round(Math.max(lo, Math.min(hi, p[k] + d * 0.1)) * 10) / 10; done(); };
      return { label: `${label}: ${pc(p[k])}`, act: () => { if (p[k] >= hi) p[k] = lo; else step(1); done(); }, adjust: step };
    };
    const done = () => { this.on.changed(p); this.fill(true); };
    const flip = (k: 'invertY' | 'compass') => () => { p[k] = !p[k]; done(); };
    const q = (d = 1) => { p.quality = cycle(p.quality, d); done(); };
    this.menu.set([
      { label: 'Wróć do gry', act: this.on.resume },
      { label: `Grafika: ${QUALITY_LABEL[p.quality]}`, note: QUALITY_NOTE[p.quality], act: () => q(), adjust: q },
      ...screenItem(this.on.screen),
      slide('Dźwięk', 'master', 0, 1),
      slide('Muzyka', 'music', 0, 1),
      slide('Czułość kamery', 'sensitivity', 0.3, 3),
      { label: `Odwróć oś Y: ${p.invertY ? 'tak' : 'nie'}`, act: flip('invertY'), adjust: flip('invertY') },
      { label: `Kompas: ${p.compass ? 'włączony' : 'wyłączony'}`, act: flip('compass'), adjust: flip('compass') },
      { label: 'Wczytaj ostatni punkt zapisu', act: this.on.checkpoint },
      { label: 'Ekran tytułowy', act: this.on.title },
      ...(this.on.exit ? [{ label: 'Wyjdź do listy gier', act: this.on.exit }] : []),
    ], keep);
  }
}
