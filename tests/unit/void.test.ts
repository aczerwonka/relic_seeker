import { describe, expect, it } from 'vitest';
import { gorge } from '../../src/world/Zone1_Gorge';
import { edges } from './headless';

describe('nie da się wypaść ze świata', () => {
  it('wąwóz na początku gry', async () => {
    const spots: [number, number, number][] = [-74, -71, -68, -65, -62].flatMap((z): [number, number, number][] => [[-4, 0.3, z], [4, 0.3, z]]);
    spots.push([-3, -0.4, -59], [3, -0.4, -59], [-2.6, 0.1, -55.4], [2.6, 0.1, -55.4], [2.6, 1.1, -51], [-2.6, 1.1, -51], [2.8, 3.5, -47.6], [-2.8, 3.5, -47.6], [0, 2, -40]);
    expect(await edges(spots, 7, -1.9, 2.5, (p) => p.z < -58 && p.y < gorge(p.x, p.z) - 0.6)).toEqual([]);
  }, 240000);
});
