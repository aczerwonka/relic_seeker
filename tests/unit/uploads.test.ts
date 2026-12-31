import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Uploads } from '../../src/core/Uploads';
import { Resolution } from '../../src/core/Resolution';

/** a card that remembers what every buffer holds */
function setup() {
  const live = new Map<object, Uint8Array>(), bound = new Map<number, object | null>();
  let made = 0;
  const gl = {
    ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, STATIC_DRAW: 35044,
    createBuffer: () => { made++; const b = {}; live.set(b, new Uint8Array()); return b; }, deleteBuffer: (b: object) => void live.delete(b), bindVertexArray: () => undefined,
    bindBuffer: (t: number, b: object | null) => void bound.set(t, b),
    bufferData: (t: number, d: Uint8Array, _: number, from: number, n: number) => void live.set(bound.get(t)!, d.slice(from, from + n)),
  } as unknown as WebGL2RenderingContext;
  const engine = new NullEngine() as unknown as Record<string, unknown>;
  engine._normalizeIndexData ??= (d: ArrayLike<number>) => (d instanceof Uint16Array || d instanceof Uint32Array ? d : new Uint32Array(d));
  const scene = new Scene(engine as unknown as NullEngine), up = new Uploads(engine, gl);
  const mesh = (seed: number, n = 30) => { const m = new Mesh('m' + seed, scene), v = new VertexData(); v.positions = Float32Array.from({ length: n * 3 }, (_, i) => seed + i); v.normals = Float32Array.from({ length: n * 3 }, () => 1); v.indices = Uint32Array.from({ length: n }, (_, i) => i); v.applyToMesh(m); return m; };
  const read = (m: Mesh, kind: string, n: number) => { const v = m.getVertexBuffer(kind)!, b = live.get(v.getBuffer()!.underlyingResource as object)!; return [...new Float32Array(b.slice(v.byteOffset, v.byteOffset + n * 4).buffer)]; };
  return { up, mesh, read, live, count: () => made };
}
const rest = () => Promise.resolve();

describe('wysyłanie etapu na kartę', () => {
  it('nic nie idzie na kartę, dopóki etap powstaje, a wyrzucone drobiazgi nie trafiają tam wcale', async () => {
    const { up, mesh, live, count } = setup(), kept = up.hold(() => { const l = Array.from({ length: 40 }, (_, i) => mesh(i)); l.slice(4).forEach((m) => m.dispose()); return l.slice(0, 4); });
    expect(count()).toBe(0);
    await up.flush(kept, rest);
    expect(up.pending).toBe(0);
    expect(live.size).toBe(2); // jeden na wierzchołki, jeden na wspólne indeksy
  });
  it('każda siatka znajduje w dużym buforze swoje dane', async () => {
    const { up, mesh, read } = setup(), l = up.hold(() => [mesh(1), mesh(500), mesh(1)]);
    await up.flush(l, rest);
    expect(read(l[0], 'position', 3)).toEqual([1, 2, 3]);
    expect(read(l[1], 'position', 3)).toEqual([500, 501, 502]);
    expect(read(l[2], 'position', 3)).toEqual([1, 2, 3]);
    expect(read(l[1], 'normal', 3)).toEqual([1, 1, 1]);
  });
  it('etap większy niż jeden bufor dzieli się na kilka i nic się nie gubi', async () => {
    const { up, mesh, read, live } = setup(), n = 60_000, l = up.hold(() => Array.from({ length: 12 }, (_, i) => mesh(i * 7, n)));
    await up.flush(l, rest);
    l.forEach((m, i) => expect(read(m, 'position', 2)).toEqual([i * 7, i * 7 + 1]));
    expect(live.size).toBeLessThan(10);
  });
  it('wspólny bufor znika dopiero z ostatnią siatką', async () => {
    const { up, mesh, live } = setup(), l = up.hold(() => [mesh(1), mesh(2)]);
    await up.flush(l, rest);
    l[0].dispose(); expect(live.size).toBe(2);
    l[1].dispose(); expect(live.size).toBe(0);
  });
});

describe('rozdzielczość', () => {
  const play = (r: Resolution, ms: (scale: number) => number, seconds: number) => { for (let t = 0; t < seconds * 1000;) { const m = ms(r.scale); r.frame(m); t += m; } };
  it('spada, gdy to pomaga', () => { const r = new Resolution(); play(r, (s) => 30 / s ** 2, 30); expect(r.scale).toBeGreaterThan(1); });
  it('wraca, gdy klatkę trzyma procesor, i nie próbuje bez końca', () => { const r = new Resolution(); let low = 0, all = 0; play(r, (s) => { all++; if (s > 1) low++; return 30; }, 120); expect(r.scale).toBe(1); expect(low / all).toBeLessThan(0.1); });
  it('nie schodzi poniżej granicy', () => { const r = new Resolution(1.25); play(r, (s) => 60 / s ** 2, 60); expect(r.scale).toBe(1.25); });
  it('wraca do pełnej, gdy znowu jest zapas', () => { const r = new Resolution(); play(r, (s) => 30 / s ** 2, 30); play(r, () => 10, 200); expect(r.scale).toBe(1); });
});
