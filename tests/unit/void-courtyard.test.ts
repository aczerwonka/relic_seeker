import { expect, it } from 'vitest';
import { edges } from './headless';

it('nie da się wypaść z dziedzińca', async () => {
  const spots: [number, number, number][] = [[-28, 1.8, -30], [28, 1.8, -30], [-29, 1.2, -14], [30, 1.2, -14], [0, 0.1, -33], [26.4, 6.4, -30], [26.4, 6.4, -13], [-28, 0.8, 20], [28, 0.8, 20], [-22, 10.1, 24], [22, 10.1, 25], [0, 1.1, 34]];
  expect(await edges(spots, 8, -8, 3)).toEqual([]);
}, 240000);
