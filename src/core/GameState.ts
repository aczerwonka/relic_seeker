import type { EventBus } from './EventBus';
import type { ZoneId } from './contracts';

export type GameStateName = 'MENU' | 'PLAYING' | 'PAUSED' | 'CUTSCENE' | 'VICTORY' | 'GAME_OVER';

const ALLOWED: Record<GameStateName, GameStateName[]> = {
  MENU: ['PLAYING', 'CUTSCENE'],
  PLAYING: ['PAUSED', 'CUTSCENE', 'GAME_OVER', 'VICTORY', 'MENU'],
  PAUSED: ['PLAYING', 'CUTSCENE', 'MENU'],
  CUTSCENE: ['PLAYING', 'VICTORY', 'PAUSED', 'MENU'],
  VICTORY: ['MENU', 'PLAYING', 'CUTSCENE'],
  GAME_OVER: ['PLAYING', 'MENU'],
};

export class GameState {
  current: GameStateName = 'MENU';
  constructor(private bus: EventBus) {}
  can(to: GameStateName): boolean { return ALLOWED[this.current].includes(to); }
  go(to: GameStateName): boolean {
    if (to === this.current || !this.can(to)) return false;
    const from = this.current;
    this.current = to;
    this.bus.emit('state', { from, to });
    return true;
  }
  /** the world simulates only in these states */
  get simulating(): boolean { return this.current === 'PLAYING' || this.current === 'CUTSCENE' || this.current === 'MENU' || this.current === 'VICTORY'; }
}

// ───────── zone flow ─────────
/** World is a north-going chain along Z, so the zone is a pure function of position. */
export const ZONE_LIMITS: [ZoneId, number][] = [[1, 41], [2, 156], [3, 222], [4, 400], [5, 580], [6, 820], [7, 1060], [8, Infinity]];
export function zoneAt(z: number): ZoneId {
  for (const [id, max] of ZONE_LIMITS) if (z < max) return id;
  return 8;
}

/** Tunnels of the sanctuary, by the stage south of them. Past `on` the next stage replaces the last one, before `back` the last one returns; in between nothing changes. */
export const PASSAGES: Partial<Record<ZoneId, { back: number; on: number }>> = { 1: { back: 41, on: 44.5 }, 2: { back: 152.5, on: 157 }, 3: { back: 221, on: 226 } };
/** the stage someone who walks out of `from` belongs to */
export function crossing(z: number, from: ZoneId): ZoneId {
  const next = PASSAGES[from], last = PASSAGES[(from - 1) as ZoneId];
  return next && z > next.on ? (from + 1) as ZoneId : last && z < last.back ? (from - 1) as ZoneId : from;
}

// ───────── save ─────────
export interface SaveData {
  version: 1;
  checkpoint: string;
  zone: ZoneId;
  pos: [number, number, number];
  yaw: number;
  hp: number;
  time: number;
  deaths: number;
  secrets: boolean[];
  puzzles: Record<string, unknown>;
}
export const SECRETS_TOTAL = 14;
/** five before the jungle temple was added, eight before Egypt; such saves stay valid */
const SECRETS_OLD = [5, 8];
export function newSave(): SaveData {
  return { version: 1, checkpoint: 'start', zone: 1, pos: [0, 0, 0], yaw: 0, hp: 100, time: 0, deaths: 0, secrets: Array(SECRETS_TOTAL).fill(false), puzzles: {} };
}
interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const KEY = 'relicseeker.save';

export class SaveStore {
  constructor(private storage: StorageLike | null) {}
  load(): SaveData | null {
    try {
      const d = JSON.parse(this.storage?.getItem(KEY) ?? 'null') as SaveData | null;
      if (Array.isArray(d?.secrets) && SECRETS_OLD.includes(d.secrets.length)) d.secrets = [...d.secrets, ...Array<boolean>(SECRETS_TOTAL - d.secrets.length).fill(false)];
      const ok = d?.version === 1 && Array.isArray(d.pos) && d.pos.length === 3 && d.pos.every(Number.isFinite)
        && Array.isArray(d.secrets) && d.secrets.length === SECRETS_TOTAL && Number.isFinite(d.time) && typeof d.puzzles === 'object' && d.puzzles !== null;
      return ok ? d : null;
    } catch { return null; }
  }
  store(d: SaveData): void { try { this.storage?.setItem(KEY, JSON.stringify(d)); } catch { /* private mode: play without saving */ } }
  clear(): void { try { this.storage?.removeItem(KEY); } catch { /* as above */ } }
}

export function formatTime(s: number): string {
  const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
