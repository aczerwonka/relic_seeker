import { expect, it } from 'vitest';
import { InputManager } from '../../src/core/InputManager';

it('przeciąganie palcem obraca kamerę bez przechwyconego kursora i nie powtarza się', () => {
  const input = new InputManager({ win: new EventTarget() as unknown as Window, getPads: () => [], locked: () => false });
  input.drag(10, -5);
  const f = input.poll(0.016);
  expect(f.lookX).toBeGreaterThan(0); expect(f.lookY).toBeLessThan(0);
  expect(input.poll(0.016).lookX).toBe(0);
});
