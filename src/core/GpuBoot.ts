/** Opens WebGL2 patiently and explains what went wrong when it cannot. Edge on Xbox can lose its GPU process after sleep. */

type Contexts = Pick<HTMLCanvasElement, 'getContext' | 'addEventListener' | 'removeEventListener'>;
export type Failure = 'gpu' | 'old' | 'wasm' | 'lost' | 'other';

export class BootError extends Error {
  constructor(readonly kind: Failure, detail: string) { super(detail); this.name = 'BootError'; }
}

/** From what the game wants to what any WebGL2 device must accept. Babylon later receives the same context. */
export const ATTEMPTS: readonly WebGLContextAttributes[] = [
  { antialias: false, stencil: true, powerPreference: 'high-performance' },
  { antialias: false, stencil: true, powerPreference: 'default' },
  { antialias: false, stencil: true, powerPreference: 'low-power' },
  {},
];

export async function openWebGL2(canvas: Contexts, o: { extra?: WebGLContextAttributes; patience?: number; onWait?: (seconds: number) => void; now?: () => number; wait?: (ms: number) => Promise<void>; known?: boolean } = {}): Promise<{ gl: WebGL2RenderingContext; attempt: number; round: number }> {
  const { extra = {}, patience = 300_000, onWait, now = () => performance.now(), wait = (ms) => new Promise<void>((r) => setTimeout(r, ms)), known = typeof WebGL2RenderingContext !== 'undefined' } = o;
  if (!known) throw new BootError('old', 'no WebGL2RenderingContext');
  let why = '';
  const note = (e: Event) => { why = (e as WebGLContextEvent).statusMessage || why; };
  canvas.addEventListener('webglcontextcreationerror', note);
  try {
    const t0 = now();
    for (let round = 0; ; round++) {
      // after a crash the browser refuses 3D for a while (minutes on a console): wait on this page, reloading would only prolong it
      if (round) { const gone = now() - t0; if (gone > patience) break; onWait?.(gone / 1000); await wait(Math.min(4000, 500 * round)); }
      for (let attempt = 0; attempt < ATTEMPTS.length; attempt++) {
        let gl: WebGL2RenderingContext | null = null;
        try { gl = canvas.getContext('webgl2', { ...ATTEMPTS[attempt], ...extra }) as WebGL2RenderingContext | null; } catch (e) { why = String(e); }
        if (gl && !gl.isContextLost()) return { gl, attempt, round };
      }
    }
  } finally { canvas.removeEventListener('webglcontextcreationerror', note); }
  throw new BootError('gpu', why || 'getContext returned null');
}

export function explain(kind: Failure, xbox: boolean): string {
  const quit = xbox
    ? 'Zamknij Edge całkowicie: przycisk Xbox, zaznacz Edge, przycisk Menu (trzy kreski), „Zakończ”. Potem otwórz grę ponownie. Jeśli to nie pomoże, przytrzymaj przycisk zasilania na konsoli 10 sekund i włącz ją od nowa.'
    : 'Zamknij wszystkie okna przeglądarki i otwórz grę ponownie. Sprawdź też w ustawieniach przeglądarki, czy włączona jest akceleracja sprzętowa.';
  switch (kind) {
    case 'gpu': return `Przeglądarka chwilowo nie daje dostępu do karty graficznej. ${quit}`;
    case 'lost': return `Karta graficzna przerwała pracę, prawdopodobnie zabrakło pamięci. ${quit}`;
    case 'old': return 'Ta przeglądarka nie ma WebGL2. Zaktualizuj ją lub użyj aktualnego Edge albo Chrome.';
    case 'wasm': return 'Przeglądarka blokuje WebAssembly. W Edge wejdź w Ustawienia, Prywatność, „Zwiększ bezpieczeństwo w sieci Web” i dodaj tę stronę do wyjątków.';
    default: return 'Coś przerwało uruchamianie gry. Spróbuj ponownie.';
  }
}

/** Resolves once the GPU has finished everything queued: one long queue at start can topple a console's driver. */
export async function drained(gl: WebGL2RenderingContext): Promise<void> {
  const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  if (!s) return;
  for (let i = 0; i < 2500 && !gl.isContextLost(); i++) {
    if (gl.clientWaitSync(s, 0, 0) !== gl.TIMEOUT_EXPIRED) break;
    await new Promise<void>((r) => setTimeout(r, 4));
  }
  gl.deleteSync(s);
}

/** One line in the server's access log, the same way the home page and the racing game do it. */
export function report(what: string): void {
  try { void fetch('/log?relic-' + encodeURIComponent(what.slice(0, 180)), { keepalive: true, cache: 'no-store' }).catch(() => undefined); } catch { /* unimportant */ }
}
