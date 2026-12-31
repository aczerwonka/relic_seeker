import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { AudioApi, ILightPool, LightSource, ZoneId } from '../core/contracts';
import type { Game } from './World';
import { buildZone1 } from './Zone1_Courtyard';
import { buildZone2 } from './Zone2_Caverns';
import { buildZone3 } from './Zone3_HallOfGears';
import { buildZone4 } from './Zone4_SunSanctum';
import { buildZone5 } from './Zone5_JungleTemple';
import { buildZone6 } from './Zone6_PyramidHeart';
import { buildZone7 } from './Zone7_SphinxAvenue';
import { buildZone8 } from './Zone8_PharaohTomb';

/** A stage is built in portions; between them the browser may draw the progress bar. Yields the share that is done, 0..1 */
export type Build = Generator<number, void>;

const BUILDERS: Record<ZoneId, (g: Game) => Build> = { 1: buildZone1, 2: buildZone2, 3: buildZone3, 4: buildZone4, 5: buildZone5, 6: buildZone6, 7: buildZone7, 8: buildZone8 };

/** The stages that exist right now. Whatever a stage takes from the shared services while it lives is given back when it goes. */
export class Stages {
  private readonly up = new Set<ZoneId>();
  constructor(private game: Game) {}
  has(z: ZoneId): boolean { return this.up.has(z); }
  get all(): ZoneId[] { return [...this.up]; }

  /** `saved` is asked for at the end: what the player had solved there before */
  *build(z: ZoneId, saved: () => Record<string, unknown>): Build {
    const { world } = this.game;
    this.up.add(z);
    world.begin(z);
    yield 0;
    yield* BUILDERS[z](this.lend(z));
    world.finish(z, saved());
  }

  drop(z: ZoneId): void {
    if (!this.up.delete(z)) return;
    const { world, env } = this.game, root = world.roots.get(z), meshes: AbstractMesh[] = root?.getChildMeshes(false) ?? [];
    for (const m of meshes) env.removeShadowCaster(m);
    world.release(z);
    // materials made for one mesh go with it; the libraries keep theirs for the next stage
    const own = new Set(meshes.map((m) => m.material).filter((m) => m && (m.getClassName() === 'ShaderMaterial' || (m.getClassName() === 'StandardMaterial' && !m.name.endsWith('_plain')))));
    root?.dispose(false, false);
    for (const m of own) m!.dispose();
  }

  /** the services as one stage sees them: they remember what it took */
  private lend(z: ZoneId): Game {
    const g = this.game, { world, pool, audio } = g;
    const lights: ILightPool = {
      add: (s: LightSource) => { world.own(z, () => pool.remove(s)); return pool.add(s); },
      remove: (s) => pool.remove(s),
    };
    const playing = new Set<{ stop(): void }>();
    world.own(z, () => { for (const l of [...playing]) l.stop(); });
    const sounds: AudioApi = {
      unlock: () => audio.unlock(),
      play: (s, at, gain, pitch) => audio.play(s, at, gain, pitch),
      step: (s, v) => audio.step(s, v),
      loop: (kind, at, gain, ref) => {
        const l = audio.loop(kind, at, gain, ref), mine = { stop: () => { if (playing.delete(mine)) l.stop(); }, setGain: (v: number) => l.setGain(v) };
        playing.add(mine);
        return mine;
      },
      setZone: (n) => audio.setZone(n),
      setListener: (p, f) => audio.setListener(p, f),
      setVolume: (a, b) => audio.setVolume(a, b),
      suspend: (on) => audio.suspend(on),
    };
    return {
      ctx: g.ctx, mats: g.mats, props: g.props, env: g.env, fx: g.fx, bus: g.bus, world, pool: lights, audio: sounds,
      get player() { return g.player; },
      get hp() { return g.hp; },
      torchLit: () => g.torchLit(),
      mount: (hands) => g.mount(hands),
      cutscene: (shots, done) => g.cutscene(shots, done),
      setback: (why, n) => g.setback(why, n),
      damage: (n) => g.damage(n),
      heal: (n) => g.heal(n),
      playing: () => g.playing(),
      saveNow: () => g.saveNow(),
      travel: (to) => g.travel(to),
    };
  }
}
