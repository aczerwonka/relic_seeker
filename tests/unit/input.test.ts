import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deadzone, InputManager, PAD } from '../../src/core/InputManager';

const target = () => { const t = new EventTarget(); return { t, fire: (type: string, o: object = {}) => t.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), o)) }; };
const makePad = () => ({ connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: vi.fn(() => Promise.resolve()) } });

let ev: ReturnType<typeof target>, pad: ReturnType<typeof makePad> | null, locked: boolean, input: InputManager;
beforeEach(() => { ev = target(); pad = null; locked = true; input = new InputManager({ win: ev.t as unknown as Window, getPads: () => [null, pad], locked: () => locked }); });
const press = (i: number, v = 1) => { pad!.buttons[i] = { pressed: v > 0.5, value: v }; };

describe('martwa strefa', () => {
  it('0,15 zeruje szum, brzeg jest ciągły, pełne wychylenie daje 1', () => {
    expect(deadzone(0.1, 0.1)).toEqual([0, 0]);
    expect(deadzone(0.151, 0)[0]).toBeLessThan(0.01);
    expect(deadzone(1, 0)[0]).toBeCloseTo(1);
    expect(Math.hypot(...deadzone(1, 1))).toBeCloseTo(1);
  });
});
describe('klawiatura i mysz', () => {
  it('WASD względem kamery, po skosie bez przyspieszenia', () => {
    ev.fire('keydown', { code: 'KeyW' }); ev.fire('keydown', { code: 'KeyD' });
    const f = input.poll(0.016);
    expect(Math.hypot(f.moveX, f.moveY)).toBeCloseTo(1);
    ev.fire('keyup', { code: 'KeyD' });
    expect(input.poll(0.016)).toMatchObject({ moveX: 0, moveY: 1 });
  });
  it.each([['Space', 'jump'], ['KeyC', 'crouch'], ['KeyE', 'interact'], ['KeyF', 'torch'], ['Escape', 'pause']] as const)('%s działa raz na naciśnięcie', (code, hit) => {
    ev.fire('keydown', { code }); ev.fire('keydown', { code, repeat: true });
    expect(input.poll(0.016)[hit]).toBe(true);
    expect(input.poll(0.016)[hit]).toBe(false);
  });
  it('krótkie naciśnięcie między klatkami nie ginie', () => { ev.fire('keydown', { code: 'Space' }); ev.fire('keyup', { code: 'Space' }); expect(input.poll(0.2).jump).toBe(true); });
  it('mysz: kamera i strzał tylko przy przechwyconym kursorze, PPM i Q celują', () => {
    ev.fire('mousemove', { movementX: 100, movementY: 0 }); ev.fire('mousedown', { button: 0 }); ev.fire('mousedown', { button: 2 });
    expect(input.poll(0.016)).toMatchObject({ shoot: true, aim: true, lookX: 100 * input.mouseSensitivity });
    ev.fire('mouseup', { button: 2 }); locked = false;
    ev.fire('mousemove', { movementX: 100, movementY: 0 }); ev.fire('mousedown', { button: 0 }); ev.fire('keydown', { code: 'KeyQ' });
    expect(input.poll(0.016)).toMatchObject({ shoot: false, aim: true, lookX: 0 });
  });
  it('utrata okna puszcza klawisze', () => { ev.fire('keydown', { code: 'KeyW' }); ev.fire('blur'); expect(input.poll(0.016).moveY).toBe(0); });
});
describe('pad Xbox', () => {
  beforeEach(() => { pad = makePad(); });
  it.each([[PAD.A, 'jump'], [PAD.B, 'crouch'], [PAD.X, 'interact'], [PAD.Y, 'torch'], [PAD.RT, 'shoot'], [PAD.MENU, 'pause']] as const)('przycisk %i → %s, raz', (i, hit) => {
    input.poll(0.016); press(i);
    expect(input.poll(0.016)[hit]).toBe(true);
    expect(input.poll(0.016)[hit]).toBe(false);
    press(i, 0); input.poll(0.016); press(i);
    expect(input.poll(0.016)[hit]).toBe(true);
  });
  it('gałki, spusty i bumpery', () => {
    pad!.axes = [0.05, -1, 1, 0.1]; press(PAD.LT, 0.6); press(PAD.RB);
    const f = input.poll(0.1);
    expect(f.moveY).toBeCloseTo(1, 2);
    expect(f.lookX).toBeCloseTo(input.stickSpeed * 0.1, 2);
    expect(f).toMatchObject({ aim: true, sprint: true });
    expect(Math.abs(f.lookY)).toBeLessThan(0.02);
  });
  it('dryf poniżej 0,15 nie rusza postaci ani kamery', () => { pad!.axes = [0.1, 0.09, -0.12, 0.05]; expect(input.poll(0.1)).toMatchObject({ moveX: 0, moveY: 0, lookX: 0, lookY: 0 }); });
  it('ogłasza podłączenie i odłączenie', () => {
    const on = vi.fn(); input.onPad = on;
    ev.fire('gamepadconnected'); pad = null; ev.fire('gamepaddisconnected');
    expect(on.mock.calls).toEqual([[true], [false]]);
  });
  it('wibruje tylko, gdy gra się padem', () => {
    input.rumble(50); expect(pad!.vibrationActuator.playEffect).not.toHaveBeenCalled();
    press(PAD.A); input.poll(0.016); input.rumble(50);
    expect(pad!.vibrationActuator.playEffect).toHaveBeenCalledWith('dual-rumble', expect.objectContaining({ duration: 50 }));
  });
  it('krzyżak przesuwa menu krokami z powtarzaniem', () => {
    press(PAD.DOWN);
    const steps = Array.from({ length: 60 }, () => input.poll(1 / 60).navY).filter(Boolean).length;
    expect(steps).toBeGreaterThan(3); expect(steps).toBeLessThan(8);
  });
});
