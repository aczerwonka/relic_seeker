import type { Quality } from '../core/contracts';
import { isQuality } from '../core/Tiers';

export interface Prefs { quality: Quality; master: number; music: number; sensitivity: number; invertY: boolean; compass: boolean }
const KEY = 'relicseeker.prefs';
const DEFAULTS: Prefs = { quality: 'balanced', master: 0.8, music: 0.6, sensitivity: 1, invertY: false, compass: true };

export function loadPrefs(storage: Storage | null): Prefs {
  try {
    const d = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
    return {
      quality: isQuality(d.quality) ? d.quality : 'balanced',
      master: num(d.master, DEFAULTS.master, 0, 1), music: num(d.music, DEFAULTS.music, 0, 1), sensitivity: num(d.sensitivity, 1, 0.3, 3),
      invertY: d.invertY === true, compass: d.compass !== false,
    };
  } catch { return { ...DEFAULTS }; }
}
export function storePrefs(storage: Storage | null, p: Prefs): void { try { storage?.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } }
export const QUALITY_LABEL: Record<Quality, string> = { mini: 'Najlżejsza (Xbox)', safe: 'Minimalna', low: 'Niska (telefon)', balanced: 'Balanced', ultra: 'Ultra PC (High)' };
export const QUALITY_NOTE: Record<Quality, string> = { mini: 'Najszybszy start: proste kamienie i światła, 720p', safe: 'Mało pamięci: małe tekstury, 720p, mało trawy', low: 'Mniejsze tekstury, 900p, rzadsza trawa', balanced: 'Cienie 1024, płynność przed detalem', ultra: 'Cienie 2048, tekstury 1024, pełne cząsteczki i odbicia' };
export const QUALITY_SHORT: Record<Quality, string> = { mini: 'Xbox', safe: 'Minimalna', low: 'Niska', balanced: 'Balanced', ultra: 'Ultra' };
