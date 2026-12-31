import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { DataBuffer } from '@babylonjs/core/Buffers/dataBuffer';
import type { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { WebGLDataBuffer } from '@babylonjs/core/Meshes/WebGL/webGLDataBuffer';

type Bytes = Uint8Array<ArrayBufferLike>;
/** the part of Babylon's engine that hands out buffers */
interface Card {
  createVertexBuffer(data: unknown, updatable?: boolean, label?: string): DataBuffer;
  createIndexBuffer(data: ArrayLike<number>, updatable?: boolean, label?: string): DataBuffer;
  _normalizeIndexData(data: ArrayLike<number>): Uint16Array | Uint32Array;
  _deleteBuffer(b: DataBuffer): void;
  unbindAllAttributes?(): void;
  bindVertexArrayObject?: unknown;
  wipeCaches(bruteForce?: boolean): void;
}
interface Waiting { bytes: Bytes; index: boolean }
/** one buffer on the card that several of Babylon's buffers look into */
interface Shared { gl: WebGLBuffer; users: number }
interface Place { shared: Shared; at: number }

/** vertex data of a stage is gathered in buffers of this size */
const CHUNK = 4 << 20;
const PORTION = 3 << 20;

const bytesOf = (d: unknown): Bytes => {
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  return d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(new Float32Array(d as number[]).buffer);
};
export function hash(b: Bytes): number {
  let h = 0x811c9dc5 ^ b.length;
  const words = b.byteOffset % 4 ? null : new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
  if (words) for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 0x01000193);
  for (let i = words ? words.length * 4 : 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
  return h >>> 0;
}
const equal = (a: Bytes, b: Bytes): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

/**
 * Building a stage makes thousands of small meshes that are merged a moment later. Sent to the card one by one they were ten thousand
 * buffers for a single stage, and Direct3D sets aside a block of memory for each: Edge on Xbox did not survive that.
 * While a stage is built nothing goes to the card. Afterwards only what is left goes there: the same data once, gathered in a few large buffers, with pauses.
 */
export class Uploads {
  private readonly waiting = new Map<DataBuffer, Waiting>();
  private readonly shares = new Map<DataBuffer, Shared>();
  private readonly card: Card;
  private readonly now: Pick<Card, 'createVertexBuffer' | 'createIndexBuffer'>;
  private holding = false;

  constructor(engine: unknown, private gl: WebGL2RenderingContext) {
    const card = (this.card = engine as Card), remove = card._deleteBuffer.bind(card);
    this.now = { createVertexBuffer: card.createVertexBuffer.bind(card), createIndexBuffer: card.createIndexBuffer.bind(card) };
    card.createVertexBuffer = (data, updatable, label) => (this.holding && !updatable && typeof data !== 'number' ? this.later(bytesOf(data), false) : this.now.createVertexBuffer(data, updatable, label));
    card.createIndexBuffer = (data, updatable, label) => {
      if (!this.holding || updatable) return this.now.createIndexBuffer(data, updatable, label);
      const d = card._normalizeIndexData(data), b = this.later(bytesOf(d), true);
      b.is32Bits = d.BYTES_PER_ELEMENT === 4;
      return b;
    };
    card._deleteBuffer = (b) => {
      if (this.waiting.delete(b)) return;
      const s = this.shares.get(b);
      if (!s) { remove(b); return; }
      this.shares.delete(b);
      if (--s.users === 0) this.gl.deleteBuffer(s.gl);
    };
  }
  /** buffers that exist only on paper so far */
  get pending(): number { return this.waiting.size; }

  /** whatever `work` creates waits for `flush`; nothing may be drawn in between */
  hold<T>(work: () => T): T { this.holding = true; try { return work(); } finally { this.holding = false; } }

  private later(bytes: Bytes, index: boolean): DataBuffer {
    const b = new WebGLDataBuffer(null as unknown as WebGLBuffer);
    b.references = 1;
    b.capacity = bytes.length;
    this.waiting.set(b, { bytes, index });
    return b;
  }
  private settle(b: DataBuffer, s: Shared): void {
    (b as unknown as { _buffer: WebGLBuffer })._buffer = s.gl;
    s.users++;
    this.shares.set(b, s);
    this.waiting.delete(b);
  }
  private send(target: number, bytes: Bytes, length = bytes.length): Shared {
    const { gl } = this, b = gl.createBuffer();
    if (!b) throw new Error('no buffer');
    gl.bindVertexArray(null);
    gl.bindBuffer(target, b);
    gl.bufferData(target, bytes, gl.STATIC_DRAW, 0, length);
    gl.bindBuffer(target, null);
    return { gl: b, users: 0 };
  }

  /** `meshes` belong to the stage and go with it: their data may share buffers. Returns bytes sent */
  async flush(meshes: readonly AbstractMesh[], rest: () => Promise<void>): Promise<number> {
    if (!this.waiting.size) return 0;
    const { gl } = this, all = new Set(meshes), geometries = new Set<Geometry>(), moved = new Set<VertexBuffer>();
    let sum = 0, total = 0;
    const pause = async (): Promise<void> => { this.card.wipeCaches(true); await rest(); sum = 0; };
    const count = (n: number): void => { sum += n; total += n; };
    for (const m of meshes) { const g = (m as AbstractMesh & { geometry?: Geometry | null }).geometry; if (g && g.meshes.every((o) => all.has(o))) geometries.add(g); }

    // vertices: many into one
    const scratch = new Uint8Array(CHUNK), places = new Map<DataBuffer, Place>(), same = new Map<number, { bytes: Bytes; at: number; shared: Shared }[]>();
    let fill = 0, open: { shared: Shared; buffers: DataBuffer[] } = { shared: { gl: null as unknown as WebGLBuffer, users: 0 }, buffers: [] };
    const close = (): void => {
      if (!fill) return;
      open.shared.gl = this.send(gl.ARRAY_BUFFER, scratch, fill).gl;
      for (const b of open.buffers) this.settle(b, open.shared);
      count(fill);
      fill = 0; open = { shared: { gl: null as unknown as WebGLBuffer, users: 0 }, buffers: [] };
    };
    for (const g of geometries) for (const v of Object.values(g.getVertexBuffers() ?? {}) as VertexBuffer[]) {
      const b = v.getBuffer();
      if (!b || moved.has(v)) continue;
      let p = places.get(b);
      const w = this.waiting.get(b);
      if (!p) {
        if (!w || w.index) continue;
        const { bytes } = w;
        if (bytes.length > CHUNK / 2) { // big enough to stand alone
          const shared = this.send(gl.ARRAY_BUFFER, bytes);
          this.settle(b, shared); count(bytes.length);
          p = { shared, at: 0 };
        } else {
          const key = hash(bytes), twin = same.get(key)?.find((o) => equal(o.bytes, bytes));
          if (twin) {
            p = twin;
            if (twin.shared === open.shared) open.buffers.push(b); else this.settle(b, twin.shared);
          } else {
            if (fill + bytes.length > CHUNK) { close(); await pause(); }
            scratch.set(bytes, fill);
            open.buffers.push(b);
            const o = { bytes, at: fill, shared: open.shared };
            (same.get(key) ?? same.set(key, []).get(key)!).push(o);
            p = o;
            fill += (bytes.length + 3) & ~3;
          }
        }
        places.set(b, p);
      }
      // Babylon keeps the place in the buffer with every attribute
      (v as { byteOffset: number }).byteOffset += p.at;
      moved.add(v);
      if (sum > PORTION) await pause();
    }
    close();
    await pause();

    // indices, and what outlives the stage: the same data once, otherwise as it is
    const twins = new Map<number, { bytes: Bytes; shared: Shared }[]>();
    for (const [b, w] of [...this.waiting]) {
      if (!this.waiting.has(b)) continue;
      const key = hash(w.bytes), list = w.index ? twins.get(key) ?? twins.set(key, []).get(key)! : [];
      let shared = list.find((o) => equal(o.bytes, w.bytes))?.shared;
      if (!shared || !shared.users) { shared = this.send(w.index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER, w.bytes); count(w.bytes.length); list.push({ bytes: w.bytes, shared }); }
      this.settle(b, shared);
      if (sum > PORTION) await pause();
    }
    await pause();
    return total;
  }
}
