import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { TIERS } from './Tiers';
import type { ILightPool, LightSource, Quality } from './contracts';

interface Slot { light: PointLight; src: LightSource | null; fade: number }

/** Constant number of PointLights moved between the most relevant sources: lighting a torch never recompiles a shader. */
export class LightPool implements ILightPool {
  private sources: LightSource[] = [];
  private slots: Slot[] = [];
  private time = 0;
  /** `gain`: the classic shader fades lights linearly instead of by the square of the distance */
  constructor(private scene: Scene, quality: Quality, private gain = 1) { this.setQuality(quality); }

  setQuality(q: Quality): void {
    const n = TIERS[q].lights;
    while (this.slots.length > n) this.slots.pop()!.light.dispose();
    while (this.slots.length < n) {
      const light = new PointLight('pool' + this.slots.length, new Vector3(0, -500, 0), this.scene);
      light.metadata = { gain: this.gain };
      light.intensity = 0;
      light.range = 10;
      light.radius = 0.08;
      this.slots.push({ light, src: null, fade: 0 });
    }
  }
  add(s: LightSource): LightSource { this.sources.push(s); return s; }
  remove(s: LightSource): void {
    const i = this.sources.indexOf(s);
    if (i >= 0) this.sources.splice(i, 1);
  }
  update(dt: number, focus: Vector3): void {
    this.time += dt;
    const score = (s: LightSource) => (s.priority ?? 0) * 1000 - Vector3.Distance(s.position, focus) + s.range * 0.4;
    const want = this.sources.filter((s) => s.enabled && s.intensity > 0 && ((s.priority ?? 0) > 0 || Vector3.Distance(s.position, focus) < s.range + 34))
      .sort((a, b) => score(b) - score(a)).slice(0, this.slots.length);
    for (const slot of this.slots) {
      const keep = slot.src !== null && want.includes(slot.src);
      slot.fade = Math.max(0, Math.min(1, slot.fade + (keep ? dt * 5 : -dt * 8)));
      if (keep) want.splice(want.indexOf(slot.src!), 1);
      else if (slot.fade === 0) slot.src = null;
    }
    for (const s of want) {
      // urgent sources (muzzle flash) take over a slot immediately
      const free = this.slots.find((k) => !k.src) ?? ((s.priority ?? 0) >= 10 ? this.slots[this.slots.length - 1] : undefined);
      if (!free) break;
      free.src = s;
      free.fade = (s.priority ?? 0) >= 5 ? 1 : 0;
    }
    this.slots.forEach((slot, i) => {
      const s = slot.src;
      if (!s) { slot.light.intensity = 0; return; }
      const t = this.time * 9 + i * 17.3;
      const f = 1 - s.flicker * (0.16 + 0.1 * Math.sin(t) + 0.07 * Math.sin(t * 2.3 + 1) + 0.05 * Math.sin(t * 5.1));
      slot.light.position.copyFrom(s.position);
      // hotter when brighter: 2000–3000 K sway
      slot.light.diffuse.set(s.color.r, s.color.g * (1 - s.flicker * 0.12 * (1 - f) * 4), s.color.b * (1 - s.flicker * 0.3 * (1 - f) * 4));
      slot.light.specular.copyFrom(slot.light.diffuse);
      slot.light.range = s.range;
      slot.light.intensity = s.intensity * f * slot.fade * this.gain;
    });
  }
  /** test/debug */
  get active(): number { return this.slots.filter((s) => s.light.intensity > 0).length; }
}
