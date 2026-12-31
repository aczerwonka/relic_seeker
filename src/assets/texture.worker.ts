import { makeTables, paint, paintDetail, paintNoise, type Tables } from './TexturePainter';
import type { MatName } from '../core/contracts';

const tables = new Map<number, Tables>();
const get = (n: number): Tables => { let t = tables.get(n); if (!t) tables.set(n, (t = makeTables(n))); return t; };
self.onmessage = (e: MessageEvent<{ id: number; name: MatName | 'noise' | 'detail'; n: number }>) => {
  const { id, name, n } = e.data;
  const px = name === 'noise' ? { size: 256, albedo: paintNoise(get(512)) } : name === 'detail' ? { size: 512, albedo: paintDetail(get(512)) } : paint(name, get(n));
  (self as unknown as Worker).postMessage({ id, px }, Object.values(px).filter((v): v is Uint8ClampedArray<ArrayBuffer> => typeof v !== 'number').map((v) => v.buffer));
};
