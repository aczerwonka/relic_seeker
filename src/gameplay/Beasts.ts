// Wild animals. A den is a patch of flat ground with a pack in it. They follow her a few steps out of it over firm, level ground,
// never on to planks or edges, so nothing attacks during jumps. Whoever shoots from where they cannot come gets nothing for it:
// they take cover and lick their wounds until she comes down.
// Wolves circle and dart in one at a time, pumas drop from a ledge and stalk, the bear charges and strikes with its paws.
// The guards of the pyramids think the same way with numbers and moves of their own: the scorpion walks sideways like a crab and stings,
// the mummy trudges on and gets up once more after a fall, the stone sentinel sweeps, smashes the floor and charges after a warning.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Sfx, ZoneId } from '../core/contracts';
import type { Body } from '../assets/beasts/Creatures';
import type { BeastKind } from '../assets/beasts/species';
import type { Act, BeastPose } from '../assets/beasts/rig';
import type { Game, Target } from '../world/World';
import { Rays } from './Rays';

export interface Spot { x: number; z: number; yaw: number; /** waits up on a ledge and jumps down */ y?: number }
export interface DenSpec {
  zone: ZoneId; key: string; kind: BeastKind; spots: Spot[]; y: number;
  area: { x0: number; x1: number; z0: number; z1: number };
  /** distance at which they notice her */
  wake: number;
  hint?: string; name?: string;
}
/** pistols hurt an animal only from here; farther away the bullets fall short */
export const PISTOL_RANGE = 17;
interface Nature {
  hp: number; size: number; walk: number; jog: number; run: number; turn: number;
  /** distance kept while circling, distance from which it jumps */
  ring: number; reach: number;
  leapV: number; leapT: number; bite: number; push: number;
  /** pause between two attacks of the pack */
  rest: readonly [number, number];
  low: number; call: Sfx; voice: Sfx; pain: Sfx; height: number;
  /** how far out of the den it follows her */
  leash: number;
  /** walks straight at her and strikes, instead of circling and leaping */
  brute?: boolean;
  /** pitch of its voice */
  pitch?: number;
  /** jumps high like a cat */
  cat?: boolean;
  /** faces her while its legs carry it any way */
  crab?: boolean;
  /** share of the leap spent on the warning, distance at which it hurts */
  gather?: number; touch?: number;
  /** blow of a brute: length, reach, half the arc, moment it lands, speed of the step into it */
  blow?: { T: number; arm: number; arc: number; from: number; to: number; step: number };
  /** charge of a brute: seconds of warning, distance at which it hurts */
  charge?: { ready: number; touch: number };
  /** never runs except in a charge */
  march?: boolean;
  /** strength left at which it falls for a while, once */
  fall?: number;
  /** every other blow hits the floor: length, moment it lands, where, speed and range of the wave */
  smash?: { T: number; at: number; front: number; speed: number; range: number };
  /** speed of the blows when enraged */
  rage?: number;
  /** seconds until the dead body lies */
  dying?: number;
}
export const NATURE: Record<BeastKind, Nature> = {
  wolf: { hp: 4, size: 0.42, walk: 1.4, jog: 4.4, run: 7.4, turn: 6.5, ring: 5.2, reach: 3.2, leapV: 7, leapT: 0.8, bite: 11, push: 4, rest: [0.9, 1.9], low: 0.12, call: 'howl', voice: 'growl', pain: 'yelp', height: 0.6, leash: 5 },
  puma: { hp: 6, size: 0.45, walk: 1.2, jog: 3.4, run: 8, turn: 7, ring: 6, reach: 4.4, leapV: 8.6, leapT: 0.92, bite: 17, push: 5, rest: [1.3, 2.4], low: 0.6, call: 'snarl', voice: 'snarl', pain: 'yelp', height: 0.55, leash: 4, cat: true },
  bear: { hp: 24, size: 0.72, walk: 1.5, jog: 3.8, run: 7.6, turn: 2.3, ring: 0, reach: 2.7, leapV: 0, leapT: 0, bite: 22, push: 6.2, rest: [0.5, 0.9], low: 0, call: 'roar', voice: 'grunt', pain: 'grunt', height: 0.95, leash: 10, brute: true, blow: { T: 1.05, arm: 2.35, arc: 0.85, from: 0.46, to: 0.62, step: 2.4 }, charge: { ready: 0, touch: 1.5 } },
  jaguar: { hp: 8, size: 0.48, walk: 1.2, jog: 3.6, run: 8.2, turn: 7, ring: 5.6, reach: 4.4, leapV: 8.8, leapT: 0.9, bite: 19, push: 5, rest: [1.1, 2.1], low: 0.6, call: 'snarl', voice: 'snarl', pain: 'yelp', height: 0.55, leash: 4, cat: true, pitch: 0.8 },
  jackal: { hp: 3, size: 0.36, walk: 1.4, jog: 4.6, run: 7.8, turn: 7.5, ring: 4.6, reach: 3, leapV: 7, leapT: 0.74, bite: 9, push: 3, rest: [0.7, 1.5], low: 0.15, call: 'howl', voice: 'growl', pain: 'yelp', height: 0.5, leash: 5, pitch: 1.28 },
  scorpion: { hp: 8, size: 0.68, walk: 1.1, jog: 2.8, run: 5, turn: 4.2, ring: 4, reach: 2.7, leapV: 4.2, leapT: 1.25, bite: 16, push: 4, rest: [1.1, 2.1], low: 0, call: 'snarl', voice: 'growl', pain: 'yelp', height: 0.45, leash: 4, crab: true, gather: 0.48, touch: 1.75, pitch: 1.75, dying: 1.3 },
  mummy: { hp: 14, size: 0.42, walk: 0.9, jog: 1.9, run: 2.6, turn: 2.6, ring: 0, reach: 1.8, leapV: 0, leapT: 0, bite: 14, push: 4, rest: [0.6, 1.2], low: 0, call: 'grunt', voice: 'grunt', pain: 'grunt', height: 1.2, leash: 8, brute: true, march: true, fall: 5, blow: { T: 1.3, arm: 1.75, arc: 0.85, from: 0.5, to: 0.66, step: 1.3 }, pitch: 0.62, dying: 1.9 },
  sentinel: { hp: 40, size: 0.8, walk: 1.4, jog: 2.5, run: 7, turn: 2.1, ring: 0, reach: 3.2, leapV: 0, leapT: 0, bite: 24, push: 7, rest: [0.7, 1.2], low: 0, call: 'roar', voice: 'grunt', pain: 'dryRicochet', height: 1.9, leash: 6, brute: true, march: true, rage: 1.22, blow: { T: 1.7, arm: 3, arc: 1.25, from: 0.45, to: 0.58, step: 1.6 }, charge: { ready: 0.85, touch: 1.95 }, smash: { T: 2.3, at: 0.46, front: 1.9, speed: 7.5, range: 7 }, pitch: 0.55, dying: 2.4 },
};
type Mind = 'rest' | 'wake' | 'circle' | 'dart' | 'leap' | 'retreat' | 'pace' | 'home' | 'drop' | 'chase' | 'charge' | 'swipe' | 'rear' | 'hurt' | 'hide' | 'fallen' | 'dead';
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
interface Box { x0: number; x1: number; z0: number; z1: number }
const within = (a: Box, x: number, z: number, m = 0): boolean => x > a.x0 - m && x < a.x1 + m && z > a.z0 - m && z < a.z1 + m;
/** seconds on the floor, seconds to get up */
const DOWN = 2.2, UP = 1.5;
const FAR = 'Za daleko! Pistolety ranią zwierzęta z kilkunastu metrów', HIDE = 'Nie dosięga cię, więc kryje się i liże rany. Podejdź do niego';
const WORDS: Partial<Record<BeastKind, { far?: string; hide?: string; fury?: string }>> = {
  bear: { fury: 'Ranny niedźwiedź wpada w szał: szarżuje szybciej i bije dwa razy' },
  scorpion: { far: 'Za daleko! Kule odbijają się od pancerza. Podejdź bliżej', hide: 'Skorpion nie dosięga cię, więc kryje się i odzyskuje siły. Podejdź do niego' },
  mummy: { far: 'Za daleko! Pistolety ranią mumię z kilkunastu metrów', hide: 'Mumia nie dosięga cię, więc wraca w cień i odzyskuje siły. Podejdź do niej' },
  sentinel: { far: 'Za daleko! Kule kruszą kamień dopiero z kilkunastu metrów', hide: 'Strażnik nie dosięga cię, więc cofa się, a jego pęknięcia się zrastają. Podejdź do niego', fury: 'Strażnik pęka i wpada w szał: jest szybszy i bije dwa razy' },
};
/** the session has a camera to shake, a bare test world does not */
const shake = (g: Game, v: number): void => (g as Game & { cam?: { kick(v: number): void } }).cam?.kick(v);
/** hints already given */
const said = new Set<string>();

export class Beast implements Target {
  readonly at = new Vector3(); readonly pos = new Vector3();
  readonly radius: number; readonly beast = true; readonly zone: ZoneId;
  mind: Mind = 'rest'; t = 0; yaw = 0; speed = 0; hp: number; gone = false;
  /** side it circles to, its place on the ring */
  side: 1 | -1; slot = 0;
  readonly pose: BeastPose = { speed: 0, turn: 0, low: 0, act: '', t: 0, lookY: 0, lookP: 0, snarl: 0, side: 0, fury: 0, wave: 0 };
  model: Body | null = null;
  /** jump down: start, end, height of the arc */
  readonly from = new Vector3(); readonly to = new Vector3();
  struck = false; hop = 0; strikes = 0; sore = 0; flinch = 0; voiceIn = 2; wait = 0; probe = 0; bend = 0; deadFor = 0; /** below half strength: faster, two blows in a row */ fury = false; combo = 0; look = 0;
  /** where the legs go when it walks sideways */ course = 0; fell = false; blows = 0; /** the blow under way hits the floor */ heavy = false;
  /** shock wave: its age or -1, where it began */ wave = -1; swept = false; readonly origin = new Vector3();
  readonly cover = new Vector3();
  constructor(readonly den: Den, readonly n: Nature, readonly spot: Spot, readonly index: number) {
    this.radius = n.size; this.hp = n.hp; this.zone = den.o.zone; this.side = index % 2 ? 1 : -1; this.reset();
  }
  get alive(): boolean { return this.mind !== 'dead' && !this.gone; }
  get awake(): boolean { return this.alive && this.mind !== 'rest' && this.mind !== 'home'; }
  hit(): void { this.den.shot(this); }
  reset(): void {
    if (this.mind === 'dead') return;
    this.pos.set(this.spot.x, this.spot.y ?? this.den.o.y, this.spot.z); this.yaw = this.spot.yaw; this.hp = this.n.hp; this.speed = this.hop = this.strikes = this.sore = this.combo = this.blows = 0; this.fury = this.fell = this.heavy = false; this.wave = -1; this.course = this.yaw; this.set('rest');
    this.model?.rig.reset(); this.place();
  }
  footfall(at: Vector3): void { this.den.footfall(this, at); }
  set(m: Mind): void { this.mind = m; this.t = 0; this.struck = false; }
  place(): void { this.at.set(this.pos.x + Math.sin(this.yaw) * 0.15, this.pos.y + this.hop + (this.mind === 'fallen' && this.t < DOWN ? 0.35 : this.n.height), this.pos.z + Math.cos(this.yaw) * 0.15); if (this.model) { this.model.root.position.set(this.pos.x, this.pos.y + this.hop, this.pos.z); this.model.root.rotation.y = this.yaw; } }
}

export class Den {
  readonly beasts: Beast[];
  /** one attacker at a time */
  private turn: Beast | null = null; private pause = 0; private mercy = 0; private told = false;
  private rays: Rays | null = null;
  /** she stands where they can come */ private near = false; private roam = false; private feelIn = 0; private readonly wide: Box;
  private readonly a = new Vector3(); private readonly b = new Vector3();
  constructor(private g: Game, readonly o: DenSpec) {
    const l = NATURE[o.kind].leash, e = o.area; this.wide = { x0: e.x0 - l, x1: e.x1 + l, z0: e.z0 - l, z1: e.z1 + l };
    this.beasts = o.spots.map((s, i) => new Beast(this, NATURE[o.kind], s, i));
    g.world.targets.push(...this.beasts); g.world.dens.push(this);
    g.world.persist(o.key, { save: () => ({ dead: this.beasts.map((b) => !b.alive) }), load: (d) => { const dead = (d as { dead?: boolean[] }).dead ?? []; this.beasts.forEach((b, i) => { b.gone = !!dead[i]; b.mind = b.gone ? 'dead' : 'rest'; }); } }, () => this.reset());
    g.world.onUpdate(o.zone, (dt) => this.update(dt));
  }
  get awake(): boolean { return this.beasts.some((b) => b.awake); }
  private get brute(): boolean { return !!NATURE[this.o.kind].brute; }
  /** back to the lair, healed; the dead stay dead */
  reset(): void { this.near = this.roam = false; this.feelIn = 0; this.turn = null; this.pause = 0; this.mercy = 0; for (const b of this.beasts) { b.model?.root.setEnabled(!b.gone); if (b.mind === 'dead') continue; b.reset(); } this.boss(); }

  /** its own voice */
  private cry(b: Beast, s: Sfx, gain = 1): void { this.g.audio.play(s, b.at, gain, b.n.pitch); }

  /** guards on two legs: stone shakes the floor, bandages drag over it */
  footfall(b: Beast, at: Vector3): void {
    const g = this.g; if (!b.n.smash) { g.fx.dust(at, 0.12); return; }
    g.fx.dust(at, 0.5); g.audio.play('land', at, 0.55, 0.6); shake(g, 0.34 * clamp(1.15 - this.dist(b) / 13, 0, 1));
  }

  // ───────── being shot ─────────
  shot(b: Beast): void {
    if (!b.alive) return;
    const g = this.g, f = g.player.feet, asleep = b.mind === 'rest' || b.mind === 'home';
    if (Math.hypot(f.x - b.at.x, f.y + 1 - b.at.y, f.z - b.at.z) > PISTOL_RANGE + 1) { this.missed(b); return; }
    this.reach(true);
    if (!this.near && !asleep) { // it is already on the run: no killing from a safe place
      g.fx.dust(b.pos, 0.5); g.audio.play('dryRicochet', b.pos, 0.5); if (b.mind !== 'fallen' && b.mind !== 'leap' && b.mind !== 'drop' && b.mind !== 'hide') this.hide(b); return;
    }
    b.hp--; b.sore++; g.fx.dust(b.at, 0.3);
    if (b.hp <= 0) {
      if (this.turn === b) { this.turn = null; this.pause = 0.8; }
      b.set('dead'); b.deadFor = 0; b.wave = -1; this.cry(b, b.n.pain); this.boss();
      if (!this.beasts.some((x) => x.alive)) g.bus.emit('solved', { puzzle: this.o.key });
      g.saveNow(); return;
    }
    if (asleep) { this.wake(b); return; }
    if (b.mind === 'fallen') { this.boss(); return; }
    if (b.n.fall && !b.fell && b.hp <= b.n.fall) { b.fell = true; b.set('fallen'); this.cry(b, b.n.pain); this.boss(); this.say('Mumia jeszcze wstanie! Strzelaj, póki leży', 5); return; }
    if (b.voiceIn < 1.6 || !this.brute) this.cry(b, b.n.pain, 0.8);
    b.voiceIn = 2.2; b.flinch = 0.3;
    if (this.brute) { if (!b.fury && !b.n.fall && b.hp <= b.n.hp / 2) { b.fury = true; b.sore = 0; b.set('rear'); this.cry(b, b.n.call); this.say(WORDS[this.o.kind]?.fury ?? '', 5); }
      else if (b.sore >= 9 && b.mind !== 'swipe' && b.mind !== 'charge') { b.sore = 0; b.set('rear'); this.cry(b, b.n.call); } this.boss(); return; }
    if (b.mind !== 'leap' && b.mind !== 'drop' && b.mind !== 'wake') { if (this.turn === b) { this.turn = null; this.pause = 0.6; } b.set('hurt'); }
  }
  /** a bullet spent beyond the range of the pistols: it hears it and comes */
  missed(b: Beast): void {
    const g = this.g; if (!b.alive) return;
    g.fx.dust(b.pos, 0.4); g.audio.play('dryRicochet', b.pos, 0.6);
    this.say(WORDS[this.o.kind]?.far ?? FAR, 5);
    if (b.mind === 'rest' || b.mind === 'home') this.wake(b);
  }
  private say(text: string, seconds: number): void { if (!text || said.has(text)) return; said.add(text); this.g.bus.emit('toast', { text, seconds }); }
  private boss(): void { const b = this.beasts[0]; if (this.o.name) this.g.world.boss = b.awake ? { name: b.fury ? `${this.o.name}: szał` : this.o.name, k: b.hp / b.n.hp } : null; }

  private wake(first: Beast): void {
    const g = this.g;
    this.cry(first, first.n.call);
    for (const b of this.beasts) if (b.mind === 'rest' || b.mind === 'home') { b.set(b.spot.y !== undefined && b.pos.y > this.o.y + 0.5 ? 'drop' : this.brute ? 'rear' : 'wake'); b.wait = b === first ? 0 : 0.35 + 0.5 * b.index; }
    this.pause = 1.2;
    if (this.o.hint && !this.told) { this.told = true; g.bus.emit('toast', { text: this.o.hint, seconds: 8 }); }
    this.boss();
  }

  // ───────── where they can go ─────────
  /** firm, level ground with room to both sides; y of the ground or NaN */
  private solid(x: number, z: number, y: number, room = 0.9): number {
    let out = NaN;
    for (const [dx, dz] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]]) {
      this.a.set(x + dx, y + 0.9, z + dz); this.b.set(x + dx, y - 0.7, z + dz); const h = this.rays!.cast(this.a, this.b);
      if (!h || h.normal.y < 0.7 || Math.abs(h.point.y - y) > 0.5) return NaN; if (!dx && !dz) out = h.point.y;
    }
    return out;
  }
  /** can they get to her: inside the den always, a few steps outside when the ground carries them all the way */
  private reach(now = false): void {
    if (!now && this.feelIn > 0) return;
    this.rays ??= new Rays(this.g.ctx.scene); this.feelIn = 0.2;
    const p = this.g.player, f = p.feet, o = this.o, a = o.area, level = Math.abs(f.y - o.y) < 1.3;
    this.roam = false; this.near = level && within(a, f.x, f.z, 0.8); if (this.near || !level || p.mode !== 'ground' || !within(this.wide, f.x, f.z)) return;
    const x0 = clamp(f.x, a.x0 + 0.5, a.x1 - 0.5), z0 = clamp(f.z, a.z0 + 0.5, a.z1 - 0.5), n = Math.ceil(Math.hypot(f.x - x0, f.z - z0) / 0.7); let y = o.y;
    for (let i = 0; i <= n; i++) { const x = x0 + ((f.x - x0) * i) / n, z = z0 + ((f.z - z0) * i) / n; y = this.solid(x, z, y); if (Number.isNaN(y)) return; }
    this.a.set(x0, o.y + 0.7, z0); this.b.set(f.x, f.y + 0.7, f.z); if (this.rays.cast(this.a, this.b)) return;
    this.near = this.roam = true;
  }
  /** how far outside the den a place lies */
  private out(x: number, z: number): number { const a = this.o.area; return Math.hypot(Math.max(a.x0 - x, 0, x - a.x1), Math.max(a.z0 - z, 0, z - a.z1)); }
  private box(b: Beast): Box { return this.roam || !within(this.o.area, b.pos.x, b.pos.z, 0.01) ? this.wide : this.o.area; }
  /** the place in the den she cannot see, or the far end of it */
  private hide(b: Beast): void {
    if (this.turn === b) this.free(b);
    const a = this.o.area, f = this.g.player.feet; let best = -Infinity;
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
      const x = a.x0 + 1 + ((a.x1 - a.x0 - 2) * i) / 6, z = a.z0 + 1 + ((a.z1 - a.z0 - 2) * j) / 3, y = this.solid(x, z, this.o.y, b.n.size); if (Number.isNaN(y)) continue;
      const d = Math.hypot(x - f.x, z - f.z); this.a.set(f.x, f.y + 1.5, f.z); this.b.set(x, y + b.n.height, z);
      const dark = this.rays!.cast(this.a, this.b) !== null, s = (dark ? 14 : 0) + Math.min(d, 24) - 0.35 * Math.hypot(x - b.pos.x, z - b.pos.z) - (this.beasts.some((q) => q !== b && q.mind === 'hide' && Math.hypot(q.cover.x - x, q.cover.z - z) < 2) ? 8 : 0);
      if (s > best) { best = s; b.cover.set(x, y, z); }
    }
    if (best === -Infinity) b.cover.set(b.spot.x, this.o.y, b.spot.z);
    b.look = 2; if (b.mind !== 'hide') b.set('hide');
    this.say(WORDS[this.o.kind]?.hide ?? HIDE, 6);
  }

  // ───────── one step ─────────
  private update(dt: number): void {
    const g = this.g, p = g.player, f = p.feet, o = this.o, a = o.area;
    this.rays ??= new Rays(g.ctx.scene);
    const cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2, far = Math.hypot(f.x - cx, f.z - cz) > 60, play = g.playing();
    this.mercy = Math.max(0, this.mercy - dt); this.pause = Math.max(0, this.pause - dt);
    this.feelIn -= dt; if (!far && this.awake) this.reach(); const home = Math.abs(f.y - o.y) < 1.3 && within(a, f.x, f.z, 0.8), inside = home || (this.roam && p.mode === 'ground');
    const open = play && inside && (p.mode === 'ground' || p.mode === 'air');
    for (const b of this.beasts) {
      if (b.gone) continue;
      if (b.model) { const on = !far; if (b.model.root.isEnabled(false) !== on) b.model.root.setEnabled(on); }
      if (far) { if (b.awake) b.reset(); continue; }
      b.t += dt; b.flinch = Math.max(0, b.flinch - dt);
      if (play || b.mind === 'dead') this.think(b, dt, open, inside); else { b.speed += (0 - b.speed) * Math.min(1, dt * 5); }
      if (b.wave >= 0) this.ripple(b, dt, open);
      this.apart(b);
      b.place();
      if (b.model) { this.dress(b); b.model.near(this.dist(b) < 20); b.model.update(dt, b.pose); }
    }
  }
  private dist(b: Beast): number { const f = this.g.player.feet; return Math.hypot(f.x - b.pos.x, f.z - b.pos.z); }
  private bearing(b: Beast): number { const f = this.g.player.feet; return Math.atan2(f.x - b.pos.x, f.z - b.pos.z); }

  private think(b: Beast, dt: number, open: boolean, inside: boolean): void {
    const g = this.g, p = g.player, f = p.feet, n = b.n, d = this.dist(b), o = this.o, mad = b.fury ? 1.18 : 1;
    b.hop = 0;
    if (b.awake && (b.voiceIn -= dt) < 0) { b.voiceIn = 2.4 + 2.6 * Math.random(); if (b.mind === 'circle' || b.mind === 'pace' || b.mind === 'chase') this.cry(b, n.voice, 0.55); }
    switch (b.mind) {
      case 'rest': this.go(b, 0, 0, 0, dt); if (d < o.wake && inside) this.wake(b); break;
      case 'wake': this.go(b, Math.sin(this.bearing(b)), Math.cos(this.bearing(b)), 0, dt); if (b.t > b.wait + (b.wait ? 0.2 : 1.5)) b.set('circle'); break;
      case 'drop': { // a ballistic jump from the ledge to where she is
        const crouch = 0.55 + b.wait, T = 0.8;
        if (b.t < crouch) { b.yaw += wrap(this.bearing(b) - b.yaw) * Math.min(1, dt * 6); b.from.copyFrom(b.pos); const a = o.area; b.to.set(clamp(f.x, a.x0 + 1, a.x1 - 1), o.y, clamp(f.z, a.z0 + 1, a.z1 - 1)); break; }
        const k = Math.min(1, (b.t - crouch) / T), H = b.from.y - b.to.y;
        b.pos.set(b.from.x + (b.to.x - b.from.x) * k, b.from.y - H * k * k + 1.1 * 4 * k * (1 - k) * 0.6, b.from.z + (b.to.z - b.from.z) * k);
        this.strike(b, open || k > 0.5, k > 0.7 && d < 1.15 && Math.abs(f.y - b.pos.y) < 1.4);
        if (k >= 1) { b.pos.y = o.y; this.ground(b); g.fx.dust(b.pos, 1.4); g.audio.play('land', b.pos, 0.8); b.set('retreat'); }
        break;
      }
      case 'circle': {
        if (!open) { b.set('pace'); break; }
        const at = Math.atan2(b.pos.x - f.x, b.pos.z - f.z) + b.side * 0.55, x = f.x + Math.sin(at) * n.ring - b.pos.x, z = f.z + Math.cos(at) * n.ring - b.pos.z, close = d < n.ring * 0.6;
        this.go(b, x, z, close ? n.run * 0.7 : n.jog, dt);
        if (b.t > 0.7 && !this.turn && this.pause === 0 && this.beasts.every((x2) => x2 === b || x2.mind !== 'circle' || this.dist(x2) + x2.t * -0.6 >= d - b.t * 0.6 - 0.01)) { this.turn = b; b.set('dart'); this.cry(b, n.voice, 0.9); }
        else if (b.t > 3.5 && Math.random() < dt * 0.6) { b.side = -b.side as 1 | -1; b.t = 0.7; }
        break;
      }
      case 'dart': {
        if (!open) { this.free(b); b.set('pace'); break; }
        const e = Math.abs(wrap(this.bearing(b) - b.yaw)); this.go(b, f.x - b.pos.x, f.z - b.pos.z, e > 1 ? n.jog : n.run, dt);
        if (d < n.reach && e < 0.35) b.set('leap'); else if (b.t > 4) { this.free(b); b.set('retreat'); }
        break;
      }
      case 'leap': {
        const k = b.t / n.leapT, c = n.gather ?? 0.3; if (k < c) { b.yaw += clamp(wrap(this.bearing(b) - b.yaw), -dt * 5, dt * 5); b.speed *= Math.exp(-dt * 14); }
        else if (k < 0.86) { const u = (k - c) / (0.86 - c); b.hop = n.crab ? 0 : 4 * u * (1 - u) * (n.cat ? 0.55 : 0.34); this.slide(b, n.leapV, dt); this.strike(b, open, k > c + 0.04 && d < (n.touch ?? 1.02) && (!n.crab || Math.abs(wrap(this.bearing(b) - b.yaw)) < 0.5) && Math.abs(f.y - b.pos.y - b.hop) < 1.3); }
        if (k >= 1) { this.free(b); b.speed = 1; b.set('retreat'); }
        break;
      }
      case 'retreat': this.go(b, b.pos.x - f.x + Math.cos(b.index * 2.1) * 2, b.pos.z - f.z + Math.sin(b.index * 2.1) * 2, n.run * 0.72, dt); if (b.t > 0.9 || d > n.ring * 1.15) b.set('circle'); break;
      case 'hurt': b.speed *= Math.exp(-dt * 6); if (b.t > 0.42) b.set('retreat'); break;
      case 'pace': { // she is out of reach: up and down below her
        const a = o.area, x = clamp(f.x + b.side * 2.6, a.x0, a.x1), z = clamp(f.z + (b.index - 1) * 1.4, a.z0, a.z1);
        if (Math.hypot(x - b.pos.x, z - b.pos.z) < 0.8) b.side = -b.side as 1 | -1;
        this.go(b, x - b.pos.x, z - b.pos.z, d > 9 ? n.jog : n.walk, dt);
        if (open) b.set(this.brute ? 'chase' : 'circle'); else if (b.t > 2.2 && p.mode !== 'air') this.hide(b);
        break;
      }
      case 'hide': { // out of her sight; the wounds close while she keeps away
        const x = b.cover.x - b.pos.x, z = b.cover.z - b.pos.z, l = Math.hypot(x, z);
        if (l > 0.8 && b.t < 8) this.go(b, x, z, n.march ? n.jog : n.run, dt); else { const w = this.bearing(b); this.go(b, Math.sin(w), Math.cos(w), 0, dt); }
        b.hp = Math.min(n.hp, b.hp + (dt * n.hp) / 14); if (b.hp > n.hp * 0.7) b.fury = false; this.boss();
        if (open) { b.hp = Math.ceil(b.hp); this.cry(b, n.voice); b.set(this.brute ? 'chase' : 'circle'); }
        else if ((b.look -= dt) < 0) { this.hide(b); if (b.hp >= n.hp && b.t > 6 && d > 15) { b.set('home'); this.boss(); } }
        break;
      }
      case 'home': { const x = b.spot.x - b.pos.x, z = b.spot.z - b.pos.z; if (b.spot.y !== undefined || Math.hypot(x, z) < 0.6) { b.speed = 0; if (d < o.wake && inside) this.wake(b); else if (b.spot.y === undefined) b.set('rest'); } else { this.go(b, x, z, n.walk * 1.3, dt); if (d < o.wake * 0.8 && inside) this.wake(b); } break; }
      // ── the bear and the guards ──
      case 'rear': b.speed *= Math.exp(-dt * 5); b.yaw += clamp(wrap(this.bearing(b) - b.yaw), -dt, dt); if (b.t > (b.fury ? 1.9 : n.fall ? 1.8 + b.wait : 2.3)) { b.wait = 0; b.set(open ? 'chase' : 'pace'); } break;
      case 'fallen': b.speed = 0; if (b.t > DOWN && b.t - dt <= DOWN) this.cry(b, n.call); if (b.t > DOWN + UP) b.set(open ? 'chase' : 'pace'); break;
      case 'chase': {
        if (!open) { b.set('pace'); break; }
        const e = Math.abs(wrap(this.bearing(b) - b.yaw)), c = n.charge; this.go(b, f.x - b.pos.x, f.z - b.pos.z, d < n.reach * 0.75 ? 0 : (d > 7 && !n.march ? n.run * 0.8 : n.jog) * mad, dt, n.turn * mad);
        if (this.pause === 0 && d < n.reach && e < 0.6) this.blow(b); else if (c && this.pause === 0 && d > 5 && e < 0.35 && b.t > (d > 9 || b.fury ? 0.25 : 0.8)) { b.set('charge'); this.cry(b, n.call, 0.7); }
        break;
      }
      case 'charge': {
        const c = n.charge!, e = wrap(this.bearing(b) - b.yaw); if (b.t < c.ready) { b.speed *= Math.exp(-dt * 6); b.yaw += clamp(e, -dt * n.turn, dt * n.turn); if (!open) b.set('pace'); break; }
        this.go(b, f.x - b.pos.x, f.z - b.pos.z, n.run * mad, dt, d > 6 ? 2 : 1.15);
        this.strike(b, open, d < c.touch && Math.abs(e) < 0.9, 1.15);
        if (b.struck || b.t > 3 + c.ready || (d < 4 && Math.abs(e) > 1.25) || !open) { this.pause = 0.8; b.set('chase'); }
        break;
      }
      case 'swipe': {
        const w = n.blow!, s = b.heavy ? n.smash! : null, k = this.part(b); b.speed *= Math.exp(-dt * 6);
        if (k < 0.4) b.yaw += clamp(wrap(this.bearing(b) - b.yaw), -dt * 1.6, dt * 1.6);
        if (s) {
          if (k >= s.at && b.wave < 0 && !b.swept) { // the floor cracks: a wave runs outwards along it
            b.wave = 0; b.origin.set(b.pos.x + Math.sin(b.yaw) * s.front, b.pos.y, b.pos.z + Math.cos(b.yaw) * s.front);
            g.fx.dust(b.origin, 3); this.cry(b, 'land'); g.audio.play('tileFall', b.origin, 0.9, 0.7); shake(g, 0.8 * clamp(1.4 - d / 12, 0, 1));
            this.strike(b, open, Math.hypot(f.x - b.origin.x, f.z - b.origin.z) < 1.1, 1.1);
          }
        } else {
          if (k >= 0.4 && k < w.to - 0.04) this.slide(b, w.step, dt);
          if (n.smash && !b.swept && k > w.from - 0.08) { b.swept = true; g.audio.play('bladeWhoosh', b.at, 1, 0.75); }
          this.strike(b, open, k > w.from && k < w.to && d < w.arm && Math.abs(wrap(this.bearing(b) - b.yaw)) < w.arc);
        }
        if (k >= 1 && b.fury && !b.combo && d < n.reach * 1.2) { b.combo = 1; this.blow(b); }
        else if (k >= 1) { b.combo = 0; this.pause = (b.fury ? 0.7 : 1) * n.rest[0] + Math.random() * (n.rest[1] - n.rest[0]); b.set('chase'); }
        break;
      }
      case 'dead':
        b.speed *= Math.exp(-dt * 8); b.deadFor += dt; b.pos.y += (Math.max(o.y, b.pos.y > o.y + 1 ? o.y : b.pos.y) - b.pos.y) * Math.min(1, dt * 8);
        if (n.fall && b.deadFor > 0.7 && b.deadFor < 2 && Math.floor(b.deadFor * 4) !== Math.floor((b.deadFor - dt) * 4)) g.fx.dust(b.pos, 0.9); // the bandages fall together, nothing but dust was in them
        { const lies = (n.smash ? 0.8 : 0.58) * (n.dying ?? 0.95); if (b.deadFor > lies && b.deadFor - dt <= lies) { g.fx.dust(b.pos, this.brute ? 2 : 1); g.audio.play('land', b.pos, 0.7); if (n.smash) { g.audio.play('tileFall', b.pos, 1, 0.6); shake(g, 0.7); } } }
        if (b.deadFor > 25) b.pos.y -= dt * 0.35; if (b.deadFor > 28) { b.gone = true; b.model?.root.setEnabled(false); }
        break;
    }
  }
  /** progress of the blow; enraged guards strike faster */
  private part(b: Beast): number { return (b.t * (b.fury ? b.n.rage ?? 1 : 1)) / (b.heavy ? b.n.smash!.T : b.n.blow!.T); }
  private blow(b: Beast): void { b.heavy = !!b.n.smash && b.blows++ % 2 === 1; b.swept = false; b.set('swipe'); this.cry(b, b.n.voice); if (b.heavy) this.g.audio.play('stoneSlide', b.at, 0.6, 1.3); }
  /** the ring on the floor: over it she jumps, or she rolls through */
  private ripple(b: Beast, dt: number, open: boolean): void {
    const s = b.n.smash!, g = this.g, p = g.player, f = p.feet; b.wave += dt; const r = b.wave * s.speed; if (r > s.range) { b.wave = -1; b.swept = true; return; }
    if (!b.swept && Math.abs(Math.hypot(f.x - b.origin.x, f.z - b.origin.z) - r) < 0.4 && p.mode === 'ground' && !p.dodging && Math.abs(f.y - b.origin.y) < 0.5) { b.swept = true; this.strike(b, open, true, 0.6); }
  }
  private free(b: Beast): void { if (this.turn === b) { this.turn = null; const r = b.n.rest; this.pause = r[0] + Math.random() * (r[1] - r[0]); } }

  /** a hit lands once per attack; a side jump or the moment after a wound saves her */
  private strike(b: Beast, open: boolean, touch: boolean, k = 1): void {
    if (!open || !touch || b.struck) return;
    const g = this.g, p = g.player, f = p.feet, a = this.o.area;
    if (p.dodging) return;
    b.struck = true; b.strikes++;
    if (this.mercy > 0) return;
    this.mercy = 0.9;
    let x = f.x - b.pos.x, z = f.z - b.pos.z; const l = Math.hypot(x, z);
    if (l < 0.3) { x = Math.sin(b.yaw); z = Math.cos(b.yaw); } else { x /= l; z /= l; }
    // never thrown over an edge: the push turns back towards the middle
    let soft = 1;
    if (this.roam) { if (Number.isNaN(this.solid(f.x + x * 1.6, f.z + z * 1.6, f.y, 0.5)) || Number.isNaN(this.solid(f.x + x * 3.4, f.z + z * 3.4, f.y, 0.5))) soft = 0.12; } else { if (f.x + x * 3.4 > a.x1 || f.x + x * 3.4 < a.x0) x = -x * 0.6; if (f.z + z * 3.4 > a.z1 || f.z + z * 3.4 < a.z0) z = -z * 0.6; }
    this.cry(b, this.brute ? 'land' : 'bite');
    p.knock(new Vector3(x * b.n.push * soft, 2.2 * soft, z * b.n.push * soft));
    g.damage(b.n.bite * k);
  }

  // ───────── legs ─────────
  /** turn towards (x, z) and move; walls are felt ahead and passed by */
  private go(b: Beast, x: number, z: number, speed: number, dt: number, agile = b.n.turn): void {
    let want = b.yaw; const a = this.box(b);
    if (x * x + z * z > 1e-4) {
      want = Math.atan2(x, z);
      if (speed > 0) {
        // along the border instead of against it
        const m = 1.2; let vx = Math.sin(want), vz = Math.cos(want);
        if ((b.pos.x < a.x0 + m && vx < 0) || (b.pos.x > a.x1 - m && vx > 0)) vx *= 0.05; if ((b.pos.z < a.z0 + m && vz < 0) || (b.pos.z > a.z1 - m && vz > 0)) vz *= 0.05;
        if (Math.hypot(vx, vz) > 0.08) want = Math.atan2(vx, vz); else want = Math.atan2((a.x0 + a.x1) / 2 - b.pos.x, (a.z0 + a.z1) / 2 - b.pos.z);
        if ((b.probe -= dt) <= 0) { b.probe = 0.1; b.bend = this.feel(b, want); }
        want += b.bend;
      }
    }
    const crab = b.n.crab && b.awake, e = wrap(want - (crab ? b.course : b.yaw)), step = clamp(e, -agile * dt, agile * dt);
    if (crab) { b.course = wrap(b.course + step * 1.6); const s = clamp(wrap(this.bearing(b) - b.yaw), -agile * 0.7 * dt, agile * 0.7 * dt); b.yaw = wrap(b.yaw + s); b.pose.turn = dt > 0 ? s / dt : 0; }
    else { b.yaw = b.course = wrap(b.yaw + step); b.pose.turn = dt > 0 ? step / dt : 0; }
    const v = speed * Math.max(0.25, Math.cos(Math.min(1.4, Math.abs(e)))); b.speed += clamp(v - b.speed, -14 * dt, 11 * dt);
    if (b.speed > 0.02) this.slide(b, b.speed, dt, b.course);
  }
  private feel(b: Beast, want: number): number {
    const L = 1.1 + b.speed * 0.22;
    for (const off of [0, b.side * 0.7, -b.side * 0.7, b.side * 1.35, -b.side * 1.35]) {
      this.a.set(b.pos.x, b.pos.y + 0.55, b.pos.z); this.b.set(b.pos.x + Math.sin(want + off) * L, b.pos.y + 0.55, b.pos.z + Math.cos(want + off) * L);
      const h = this.rays!.cast(this.a, this.b); if (!h || h.normal.y > 0.55) return off;
    }
    return b.side * 2.4;
  }
  private slide(b: Beast, v: number, dt: number, yaw = b.yaw): void {
    const a = this.box(b), x = clamp(b.pos.x + Math.sin(yaw) * v * dt, a.x0, a.x1), z = clamp(b.pos.z + Math.cos(yaw) * v * dt, a.z0, a.z1), r = b.n.size + 0.15;
    this.a.set(b.pos.x, b.pos.y + 0.55, b.pos.z); this.b.set(x + Math.sin(yaw) * r, b.pos.y + 0.55, z + Math.cos(yaw) * r);
    const h = this.rays!.cast(this.a, this.b); if (h && h.normal.y < 0.55) { b.speed *= 0.6; b.probe = 0; return; }
    if (this.out(x, z) > this.out(b.pos.x, b.pos.z) + 1e-4 && Number.isNaN(this.solid(x + Math.sin(yaw) * 0.4, z + Math.cos(yaw) * 0.4, b.pos.y))) { b.speed *= 0.5; return; }
    b.pos.x = x; b.pos.z = z; this.ground(b);
  }
  private ground(b: Beast): void {
    this.a.set(b.pos.x, b.pos.y + 0.9, b.pos.z); this.b.set(b.pos.x, b.pos.y - 1.6, b.pos.z);
    const h = this.rays!.cast(this.a, this.b); if (h) b.pos.y += (h.point.y - b.pos.y) * 0.35;
  }
  /** bodies do not overlap each other or her */
  private apart(b: Beast): void {
    if (b.mind === 'dead' || b.mind === 'drop' || b.mind === 'rest') return;
    const push = (x: number, z: number, r: number): void => { const dx = b.pos.x - x, dz = b.pos.z - z, d = Math.hypot(dx, dz); if (d >= r || d < 1e-4) return; const a = this.box(b), nx = clamp(b.pos.x + (dx / d) * (r - d) * 0.5, a.x0, a.x1), nz = clamp(b.pos.z + (dz / d) * (r - d) * 0.5, a.z0, a.z1); if (this.out(nx, nz) > this.out(b.pos.x, b.pos.z) + 1e-4 && Number.isNaN(this.solid(nx, nz, b.pos.y, 0.4))) return; b.pos.x = nx; b.pos.z = nz; };
    for (const o of this.beasts) if (o !== b && o.alive) push(o.pos.x, o.pos.z, b.n.size * 2.6);
    const f = this.g.player.feet; if (Math.abs(f.y - b.pos.y) < 1.4) push(f.x, f.z, b.n.size + 0.45);
  }

  // ───────── what it looks like ─────────
  private dress(b: Beast): void {
    const p = b.pose, f = this.g.player.feet, n = b.n, near = this.dist(b) < 22, act = (a: Act, t: number): void => { p.act = a; p.t = t; };
    p.speed = n.crab ? b.speed * Math.cos(b.course - b.yaw) : b.speed; p.side = n.crab ? b.speed * Math.sin(b.course - b.yaw) : 0; p.fury = b.fury ? 1 : 0; p.wave = b.wave < 0 ? 0 : b.wave * n.smash!.speed; p.snarl = b.awake ? 1 : 0; p.low = b.awake ? n.low * (b.mind === 'circle' || b.mind === 'pace' || (b.mind === 'hide' && b.speed < 0.5) ? 1 : 0.4) : n.cat ? 1 : 0;
    const look = near && b.alive; p.lookY = look ? wrap(this.bearing(b) - b.yaw) : 0; if (Math.abs(p.lookY) > 2.2) p.lookY = 0; p.lookP = look ? Math.atan2(f.y + 1.2 - b.pos.y - n.height, Math.max(1, this.dist(b))) : 0;
    act('', 0);
    switch (b.mind) {
      case 'wake': if (n.call === 'howl' && !b.wait) act('howl', b.t / 1.5); break;
      case 'drop': { const c = 0.55 + b.wait; if (b.t < c) { p.low = 1; p.speed = 0; } else act('leap', 0.3 + 0.55 * Math.min(1, (b.t - c) / 0.8)); break; }
      case 'leap': act(n.crab ? 'sting' : 'leap', b.t / n.leapT); p.speed = 0; break;
      case 'swipe': act(b.heavy ? 'smash' : 'swipe', this.part(b)); break;
      case 'charge': if (n.charge!.ready) act('charge', b.t / n.charge!.ready); else if (b.flinch > 0) act('hit', 1 - b.flinch / 0.3); break;
      case 'fallen': act('fall', b.t < DOWN ? Math.min(1, b.t / 1.1) * 0.5 : 0.5 + (0.5 * (b.t - DOWN)) / UP); break;
      case 'rear': act('rear', n.fall ? Math.max(0, b.t - b.wait) / 1.8 : b.t / (b.fury ? 1.9 : 2.3)); break;
      case 'hurt': act('hit', b.t / 0.42); break;
      case 'dead': act('dead', b.deadFor / (n.dying ?? 0.95)); p.speed = 0; p.snarl = 0; break;
      default: if (b.flinch > 0 && this.brute) act('hit', 1 - b.flinch / 0.3);
    }
  }
}
