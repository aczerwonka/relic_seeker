// Bakes sounds off the main thread, so neither the title screen nor the game drops frames.
import { type Key, bake } from './sfx';

const port = globalThis as unknown as { onmessage: ((e: MessageEvent<Key[]>) => void) | null; postMessage(m: unknown, t: Transferable[]): void };
port.onmessage = (e) => {
  for (const key of e.data) {
    // copies: the worker keeps its instrument cache for the printed cues
    const s = bake(key), ch = key.startsWith('inst:') ? s.ch.map((c) => c.slice()) : s.ch;
    port.postMessage({ key, sample: { ch, sr: s.sr } }, ch.map((c) => c.buffer));
  }
};
