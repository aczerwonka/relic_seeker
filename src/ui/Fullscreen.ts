// Full screen where the browser allows it. Safari on iPhone has no such API for pages: there the only way is the icon on the home screen.
import { el } from './dom';

/** older Safari (iPad) knows only the prefixed names */
type Doc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type Root = HTMLElement & { webkitRequestFullscreen?: () => void };

export class Fullscreen {
  readonly supported: boolean;
  /** started from the home screen icon: the browser bars are already gone */
  readonly installed = (navigator as { standalone?: boolean }).standalone === true;
  onChange: () => void = () => undefined;
  private readonly win: Window;
  private readonly doc: Doc;
  /** switched off by hand: PLAY must not bring it back */
  private declined = false;
  private help: HTMLElement | null = null;

  constructor(private ui: HTMLElement, private embedded: boolean, private sideways: () => boolean) {
    let win: Window = window;
    try { if (embedded && window.top!.document) win = window.top!; } catch { /* foreign parent page: only our own frame is left */ }
    this.win = win; this.doc = win.document;
    const root = this.doc.documentElement as Root;
    this.supported = !!(this.doc.fullscreenEnabled || this.doc.webkitFullscreenEnabled) && !!(root.requestFullscreen ?? root.webkitRequestFullscreen);
    for (const t of ['fullscreenchange', 'webkitfullscreenchange']) this.doc.addEventListener(t, () => this.onChange());
  }
  get on(): boolean { return !!(this.doc.fullscreenElement ?? this.doc.webkitFullscreenElement); }
  /** PLAY on a phone or with a pad */
  auto(): void { if (!this.declined) this.enter(); }
  /** the switch in the menus */
  toggle(): void {
    if (!this.supported) { if (this.help) this.closeHelp(); else this.showHelp(); return; }
    this.declined = this.on;
    if (!this.on) { this.enter(); return; }
    try { if (this.doc.exitFullscreen) void this.doc.exitFullscreen().catch(() => undefined); else this.doc.webkitExitFullscreen?.(); } catch { /* already out */ }
  }
  private enter(): void {
    if (!this.supported || this.on) return;
    const root = this.doc.documentElement as Root;
    try { void Promise.resolve(root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen!()).then(() => this.turn()).catch(() => undefined); } catch { /* window mode */ }
  }
  private turn(): void {
    if (this.sideways()) void (this.win.screen.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('landscape')?.catch(() => undefined);
  }
  closeHelp(): void { this.help?.remove(); this.help = null; }
  private showHelp(): void {
    const box = (this.help = el('div', 'screen help', `<h1>Pełny ekran</h1><p>Ta przeglądarka nie pozwala stronie ukryć pasków. Na iPhonie działa to z ikony na ekranie początkowym:</p>
<ol>${this.embedded ? '<li>Otwórz grę samą, przyciskiem poniżej.</li>' : ''}<li>W Safari stuknij <b>Udostępnij</b> (kwadrat ze strzałką w górę, czasem ukryty pod <b>⋯</b>).</li><li>Wybierz <b>Do ekranu początkowego</b> i stuknij <b>Dodaj</b>.</li><li>Uruchom grę z nowej ikony.</li></ol>
<p>Gra z ikony ma osobny zapis, więc zaczyna się od początku.</p>`));
    const row = el('div', 'row'), button = (label: string, act: () => void) => { const b = el('button', '', label); b.type = 'button'; b.addEventListener('click', act); row.append(b); };
    if (this.embedded) button('Otwórz grę samą', () => { try { window.top!.location.href = location.href; } catch { /* the parent forbids it */ } });
    button('Rozumiem', () => this.closeHelp());
    box.append(row);
    this.ui.append(box);
  }
}
