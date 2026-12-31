import { type Patch, paintCoat } from './BeastCoat';
import { type FurKind, SPECIES } from './species';
self.onmessage = (e: MessageEvent<{ kind: FurKind; patches: Patch[]; half: boolean }>) => {
  const m = paintCoat(SPECIES[e.data.kind], e.data.patches, e.data.half);
  (self as unknown as Worker).postMessage(m, [m.albedo.buffer, m.normal.buffer]);
};
