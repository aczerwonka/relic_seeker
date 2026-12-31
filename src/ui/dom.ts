export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
/** the full screen switch, the same in the title and pause menus; nothing to switch when the game runs from the home screen icon */
export const screenItem = (s: { supported: boolean; installed: boolean; on: boolean; toggle(): void }): Item[] => {
  if (s.installed) return [];
  const act = () => s.toggle();
  return [s.supported ? { label: `Pełny ekran: ${s.on ? 'włączony' : 'wyłączony'}`, act, adjust: act } : { label: 'Pełny ekran', note: 'Jak włączyć na iPhonie', act }];
};
export interface Item { label: string; note?: string; big?: boolean; act: () => void; adjust?: (d: number) => void }

/** Vertical list driven by mouse, keyboard and pad alike. */
export class Menu {
  readonly root = el('div', 'menu');
  private items: Item[] = [];
  private buttons: HTMLButtonElement[] = [];
  private sel = 0;
  onMove: () => void = () => undefined;
  onPick: () => void = () => undefined;
  set(items: Item[], keep = false): void {
    this.items = items;
    this.root.replaceChildren();
    this.buttons = items.map((it, i) => {
      const b = el('button', it.big ? 'big' : '');
      b.type = 'button';
      b.append(it.label);
      if (it.note) { const s = el('small'); s.textContent = it.note; b.append(s); }
      b.addEventListener('pointermove', () => { if (this.sel !== i) this.select(i); });
      b.addEventListener('click', () => { this.sel = i; this.onPick(); it.act(); });
      this.root.append(b);
      return b;
    });
    this.select(keep ? Math.min(this.sel, items.length - 1) : 0, true);
  }
  private select(i: number, quiet = false): void {
    this.sel = i;
    this.buttons.forEach((b, k) => b.classList.toggle('sel', k === i));
    if (!quiet) this.onMove();
  }
  input(navX: number, navY: number, confirm: boolean): void {
    const n = this.items.length;
    if (!n) return;
    if (navY) this.select((this.sel + navY + n) % n);
    if (navX) { const a = this.items[this.sel].adjust; if (a) { a(navX); this.onMove(); } }
    if (confirm) { this.onPick(); this.items[this.sel].act(); }
  }
}
