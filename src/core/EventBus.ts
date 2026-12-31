import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Quality, ZoneId } from './contracts';
import type { GameStateName } from './GameState';

export interface GameEvents {
  state: { from: GameStateName; to: GameStateName };
  zone: { zone: ZoneId };
  checkpoint: { id: string };
  secret: { index: number; total: number };
  damage: { amount: number; hp: number };
  death: { reason: string };
  shot: { from: Vector3 };
  objective: { text: string; at: Vector3 | null };
  toast: { text: string; seconds?: number };
  quality: { quality: Quality };
  pad: { connected: boolean };
  solved: { puzzle: string };
}
type Handler<T> = (payload: T) => void;

export class EventBus {
  private map = new Map<keyof GameEvents, Set<Handler<never>>>();
  on<K extends keyof GameEvents>(k: K, h: Handler<GameEvents[K]>): () => void {
    let set = this.map.get(k);
    if (!set) this.map.set(k, (set = new Set()));
    set.add(h as Handler<never>);
    return () => { set.delete(h as Handler<never>); };
  }
  emit<K extends keyof GameEvents>(k: K, payload: GameEvents[K]): void {
    for (const h of [...(this.map.get(k) ?? [])]) (h as Handler<GameEvents[K]>)(payload);
  }
}
