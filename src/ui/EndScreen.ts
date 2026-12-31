import type { ZoneId } from '../core/contracts';
import { formatTime, SECRETS_TOTAL, type SaveData } from '../core/GameState';
import { CHAPTERS } from '../core/Session';
import { el, Menu, screenItem } from './dom';
import type { Fullscreen } from './Fullscreen';

/** Title, victory and game-over screens share one layout: big text left, live scene behind. */
export class TitleScreen {
  readonly root = el('div', 'screen title', '<h1>RELIC <br>SEEKER</h1><h2>The Sunken Sanctuary</h2>');
  readonly menu = new Menu();
  private save: SaveData | null = null;
  private listing = false;
  constructor(ui: HTMLElement, private on: { play(): void; resume(): void; chapter(z: ZoneId): void; exit?: () => void; screen: Fullscreen }) {
    const hint = el('p', 'hint', '<kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd> lub pad <kbd class="a">A</kbd>');
    if (!window.isSecureContext && !navigator.getGamepads) {
      const a = el('a');
      a.href = 'https://' + location.host + location.pathname;
      a.textContent = 'Pad nie działa? Otwórz wersję https';
      hint.append(' · ', a);
    }
    this.root.append(this.menu.root, hint);
    this.root.hidden = true;
    ui.append(this.root);
  }
  show(on: boolean, save: SaveData | null = null): void {
    this.root.hidden = !on;
    if (!on) return;
    this.save = save; this.listing = false;
    this.fill(false);
  }
  refresh(): void { if (!this.root.hidden && !this.listing) this.fill(true); }
  private fill(keep: boolean): void {
    const save = this.save;
    const play = { label: 'PLAY', big: true, act: this.on.play, note: save ? 'Nowa gra' : undefined };
    const cont = save ? [{ label: 'Kontynuuj', act: this.on.resume, note: `Strefa ${save.zone}, ${formatTime(save.time)}, sekrety ${save.secrets.filter(Boolean).length}/${SECRETS_TOTAL}` }] : [];
    this.menu.set([play, ...cont, { label: 'Etapy', act: () => this.chapters(save) }, ...screenItem(this.on.screen), ...(this.on.exit ? [{ label: 'Wyjdź do listy gier', act: this.on.exit }] : [])], keep);
  }
  private chapters(save: SaveData | null): void {
    this.listing = true;
    this.menu.set([...CHAPTERS.map((label, i) => ({ label, note: `Etap ${i + 1}`, act: () => this.on.chapter((i + 1) as ZoneId) })), { label: 'Wróć', act: () => this.show(true, save) }]);
  }
}

export class EndScreen {
  readonly root = el('div', 'screen end');
  readonly menu = new Menu();
  constructor(ui: HTMLElement) { this.root.hidden = true; ui.append(this.root); }
  hide(): void { this.root.hidden = true; }
  victory(s: SaveData, secrets: number, again: () => void, title: () => void): void {
    this.root.replaceChildren(el('h1', '', 'Relikt Słońca wrócił na swoje miejsce'));
    this.root.append(el('dl', '', `<dt>Czas przejścia</dt><dd>${formatTime(s.time)}</dd><dt>Sekrety</dt><dd>${secrets}/${SECRETS_TOTAL}</dd><dt>Śmierci</dt><dd>${s.deaths}</dd>`));
    this.root.append(el('p', '', secrets === SECRETS_TOTAL ? 'Wszystkie skarby są w plecaku Niny.' : 'Ruiny wciąż kryją część swoich skarbów.'), this.menu.root);
    this.menu.set([{ label: 'Zagraj ponownie', big: true, act: again }, { label: 'Ekran tytułowy', act: title }]);
    this.root.hidden = false;
  }
  gameOver(retry: () => void, title: () => void): void {
    this.root.replaceChildren(el('h1', '', 'Sanktuarium zwyciężyło'), el('p', '', 'Nina wraca do ostatniego punktu zapisu z pełnym zdrowiem.'), this.menu.root);
    this.menu.set([{ label: 'Spróbuj ponownie', big: true, act: retry }, { label: 'Ekran tytułowy', act: title }]);
    this.root.hidden = false;
  }
}
