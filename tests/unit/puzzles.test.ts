import { describe, expect, it } from 'vitest';
import { bladeAngle, BrazierPuzzle, CollapseTimer, EchoPuzzle, FinaleSequence, GatePuzzle, GuardianPuzzle, LeverPuzzle, MelodyPuzzle, MirrorPuzzle, OrderPuzzle, PlatePuzzle, wheelSeat } from '../../src/gameplay/PuzzleSystem';
import { bladeHits, BLADES } from '../../src/world/Zone4_SunSanctum';
import { makeGearTrain } from '../../src/world/EngineRoom';
import { makeMirrorPuzzle } from '../../src/world/Zone3_HallOfGears';

describe('strefa 1: dwie dźwignie', () => {
  it('bramę otwierają obie, w dowolnej kolejności, każda raz', () => {
    const p = new LeverPuzzle(2);
    expect([p.pull(1), p.solved, p.pull(1), p.pull(5), p.pull(0), p.solved]).toEqual([true, false, false, false, true, true]);
    const q = new LeverPuzzle(2);
    q.load(p.save());
    expect(q.solved).toBe(true);
    q.load('śmieci');
    expect(q.count).toBe(2);
  });
});
describe('strefa 2: trzy koksowniki', () => {
  it('zapala je tylko płonąca pochodnia', () => {
    const p = new BrazierPuzzle(3);
    expect(p.light(0, false)).toBe(false);
    expect([0, 1, 2].map((i) => p.light(i, true))).toEqual([true, true, true]);
    expect(p.solved).toBe(true);
  });
});
describe('strefa 3: lustra', () => {
  it('odbicie zgadza się z prawem odbicia', () => {
    const m = new MirrorPuzzle({ x: -5, z: 0 }, { x: 1, z: 0 }, [{ pos: { x: 0, z: 0 }, step: 7 }], { x: 0, z: 5 }, 20, { x: 0, z: 0 });
    m.on = true;
    expect(m.trace()).toMatchObject({ hits: [0], altar: true });
    m.steps[0] = 5; // normal to the south-west: beam goes south, to the wall
    const r = m.trace();
    expect(r.altar).toBe(false);
    expect(r.points.at(-1)!.z).toBeCloseTo(-20, 4);
    m.steps[0] = 1; // back of the mirror
    expect(m.trace().hits).toEqual([]);
  });
  it('dokładnie jedno z 512 ustawień prowadzi światło 1 → 2 → 3 → ołtarz', () => {
    const p = makeMirrorPuzzle(), good: number[][] = [];
    expect(p.solved).toBe(false);
    p.on = true;
    expect(p.solved).toBe(false);
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) for (let c = 0; c < 8; c++) { p.steps = [a, b, c]; if (p.solved) good.push([a, b, c]); }
    expect(good).toEqual([[7, 5, 3]]);
    p.steps = [7, 5, 3];
    expect(p.trace().hits).toEqual([0, 1, 2]);
    p.on = false;
    expect(p.solved).toBe(false);
  });
  it('obrót co 45° zawija się po pełnym kole i przeżywa zapis', () => {
    const p = makeMirrorPuzzle(), s = [...p.steps];
    for (let i = 0; i < 8; i++) p.rotate(1);
    expect(p.steps).toEqual(s);
    p.rotate(0); p.on = true;
    const q = makeMirrorPuzzle();
    q.load(p.save());
    expect([q.steps, q.on]).toEqual([p.steps, true]);
  });
  it('płyta reaguje na blok i zostaje wciśnięta', () => {
    const p = new PlatePuzzle({ x: 2, z: 2 }, 0.6);
    expect([p.update({ x: 0, z: 0 }), p.update({ x: 2.3, z: 2 }), p.update({ x: 9, z: 9 }), p.pressed]).toEqual([false, true, false, true]);
  });
});
describe('strefa 4: finał', () => {
  it('płyta drży 1,5 s, spada i wraca', () => {
    const t = new CollapseTimer(), ev: string[] = [];
    expect([t.step(), t.step(), t.state]).toEqual([true, false, 'shaking']);
    for (let i = 1; i <= 360; i++) { const e = t.update(1 / 60); if (e) ev.push(`${e}@${(i / 60).toFixed(1)}`); }
    expect(ev).toEqual(['fall@1.5', 'reset@5.5']);
    expect(t.state).toBe('solid');
  });
  it('ostrze trafia pod osią, a po wychyleniu przepuszcza', () => {
    const y = BLADES.deck + 0.22 + BLADES.length, p = { x: 0, y: BLADES.deck, z: 10 };
    expect(bladeHits(p, y, 10, 0, BLADES.length)).toBe(true);
    expect(bladeHits(p, y, 10, 0.6, BLADES.length)).toBe(false);
    expect(bladeHits({ ...p, z: 11 }, y, 10, 0, BLADES.length)).toBe(false);
    expect(bladeAngle(0, 2, 0.25)).toBeCloseTo(1.05);
  });
  it('tarcze → relikt → orbita → podsumowanie, nic przed czasem', () => {
    const f = new FinaleSequence(3);
    expect(f.takeRelic()).toBe(false);
    f.hitTarget(0); f.hitTarget(0); f.hitTarget(2);
    expect(f.wayOpen).toBe(false);
    f.hitTarget(1);
    expect([f.wayOpen, f.step, f.takeRelic(), f.step]).toEqual([true, 'relic', true, 'orbit']);
    expect(f.update(FinaleSequence.ORBIT - 0.1)).toBe(false);
    expect([f.update(0.2), f.step, f.update(1)]).toEqual([true, 'done', false]);
    f.load([true, false, false]);
    expect([f.step, f.wayOpen]).toEqual(['climb', false]);
  });
});

describe('strefa 3: koła maszynowni', () => {
  const put = (t: ReturnType<typeof makeGearTrain>, wheel: number, slot: number) => { expect(t.pick(wheel)).toBe(true); return t.place(slot); };
  it('jedyne ustawienie, które porusza salą', () => {
    let n = 0;
    for (let a = -1; a < 4; a++) for (let b = -1; b < 4; b++) for (let c = -1; c < 4; c++) {
      const t = makeGearTrain();
      t.load([a, b, c]);
      if (t.solved) { n++; expect([a, b, c]).toEqual([...t.answer]); }
    }
    expect(n).toBe(1);
  });
  it('obroty idą od wału, sąsiedzi kręcą się przeciwnie, prędkość na obwodzie jest wspólna', () => {
    const t = makeGearTrain();
    expect(put(t, 2, 0)).toBe('ok');
    expect(t.turning).toBe(2);
    expect(t.speed(2)).toBe(0);
    put(t, 0, 1); put(t, 3, 2);
    expect(t.solved).toBe(true);
    for (let i = 1; i < 5; i++) expect(Math.abs(t.speed(i) * t.radius(i) + t.speed(i - 1) * t.radius(i - 1))).toBeLessThan(1e-9);
  });
  it('za duże koło nie wchodzi i zostaje na plecach, za małe się nie kręci', () => {
    const t = makeGearTrain();
    expect(put(t, 3, 0)).toBe('big');
    expect(t.carried).toBe(3);
    t.carried = -1;
    expect(put(t, 1, 0)).toBe('ok');
    expect(t.turning).toBe(1);
    expect(t.take(0)).toBe(true);
  });
  it('zapis: pusty lub zepsuty stan nie szkodzi, stary zapis można wymusić', () => {
    const t = makeGearTrain();
    for (const d of [undefined, null, 'x', [9, 9, 9], [2, 2, 2], {}]) { t.load(d); expect(t.solved).toBe(false); }
    t.force();
    const u = makeGearTrain();
    u.load(JSON.parse(JSON.stringify(t.save())));
    expect(u.solved).toBe(true);
  });
});

describe('strefa 4: dzwony, ognie, koło wiatrowe', () => {
  it('melodia: fałszywy dźwięk zaczyna od nowa', () => {
    const m = new MelodyPuzzle([1, 3, 2]);
    expect([m.strike(1), m.strike(0), m.strike(3)]).toEqual(['next', 'wrong', 'wrong']);
    expect([m.strike(1), m.strike(1)]).toEqual(['next', 'wrong']);
    expect(m.at).toBe(1); // the wrong note was the first one of the melody
    expect([m.strike(3), m.strike(2), m.strike(1)]).toEqual(['next', 'solved', null]);
    const n = new MelodyPuzzle([1, 3, 2]);
    n.load(m.save()); expect(n.solved).toBe(true);
    n.load(undefined); expect(n.solved).toBe(false);
  });
  it('ognie: zła misa gasi wszystkie', () => {
    const o = new OrderPuzzle([0, 1, 2, 3]);
    expect([o.light(0), o.light(0), o.light(2)]).toEqual(['next', null, 'wrong']);
    expect(o.count).toBe(0);
    expect([0, 1, 2, 3].map((i) => o.light(i))).toEqual(['next', 'next', 'next', 'solved']);
    const p = new OrderPuzzle([0, 1, 2, 3]);
    p.load([true, false, true, false]); expect(p.lit).toEqual([true, false, false, false]);
  });
  it('koło: siedzenia wznoszą się po bliższej stronie', () => {
    const a = wheelSeat(0, 17, 0, 5, 3.6), b = wheelSeat(0.5, 17, 0, 5, 3.6);
    expect(a.out).toBeCloseTo(-3.6); expect(b.y).toBeGreaterThan(a.y);
  });
});

// ───── zones 1, 2 ─────
describe('strefa 1: krypta i brama z trzech części', () => {
  it('stary zapis z dwiema dźwigniami ma bramę otwartą, z jedną wymaga dysku', () => {
    const g = new GatePuzzle();
    g.load([true, true]);
    expect(g.solved).toBe(true);
    const h = new GatePuzzle();
    h.load([true, false]);
    expect([h.pull(1), h.solved, h.pull(GatePuzzle.DISC), h.solved]).toEqual([true, false, true, true]);
    const q = new GatePuzzle();
    q.load([true, true, false]);
    expect(q.solved).toBe(false);
  });
  it('środkowy strażnik obraca wszystkich, dysk dopiero po rozwiązaniu, zapis wraca', () => {
    const p = new GuardianPuzzle([2, 1, 3], [1, 2, 3]);
    expect(p.take()).toBe(false);
    expect(p.turn(1)).toEqual([0, 1, 2]);
    expect(p.steps).toEqual([3, 2, 0]);
    expect([p.turn(0), p.turn(0)]).toEqual([[0], [0]]);
    for (let i = 0; i < 3; i++) p.turn(2);
    expect([p.solved, p.turn(0), p.take(), p.take()]).toEqual([true, [], true, false]);
    const q = new GuardianPuzzle([2, 1, 3], [1, 2, 3]);
    q.load(p.save());
    expect([q.solved, q.taken]).toEqual([true, true]);
    q.load('śmieci');
    expect([q.steps, q.taken]).toEqual([[2, 1, 3], false]);
  });
});
describe('strefa 2: grota ech', () => {
  const play = (p: EchoPuzzle): number[] => { const out: number[] = []; for (let i = 0; i < 1200 && p.phase === 'listen'; i++) { const n = p.update(1 / 60); if (n >= 0) out.push(n); } return out; };
  it('trzy coraz dłuższe melodie, pomyłka powtarza tę samą', () => {
    const p = new EchoPuzzle(4);
    expect(p.answer(0)).toBe(null);
    p.listen();
    const a = play(p);
    expect(a).toEqual(p.notes(0));
    expect(a.length).toBe(3);
    expect([p.answer(a[0]), p.answer((a[1] + 1) % 4), p.phase]).toEqual(['note', 'wrong', 'listen']);
    expect(play(p)).toEqual(a);
    expect(a.map((n) => p.answer(n))).toEqual(['note', 'note', 'round']);
    const b = play(p);
    expect(b.length).toBe(4);
    b.forEach((n) => p.answer(n));
    const q = new EchoPuzzle(4);
    q.load(p.save());
    expect([q.round, q.solved]).toEqual([2, false]);
    q.listen();
    const c = play(q);
    expect([c.length, c.map((n) => q.answer(n)).at(-1), q.solved]).toEqual([5, 'done', true]);
    for (const r of [0, 1, 2]) p.notes(r).forEach((n, i, s) => { if (i) expect(n).not.toBe(s[i - 1]); });
  });
});
