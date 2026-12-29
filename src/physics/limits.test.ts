import { describe, expect, it } from 'vitest';
import { createEngine } from '@/core/sim/engine';
import { DIM, toSI } from '@/core/units';
import '@/workers/engines';
import { applyAutoDefaults } from './autoDefaults';
import { loadScene, sceneIds } from './registry';
import { sliderSweep } from './testing';
import { compareCheck } from './tolerance';
import type { ParamDef, Params, ParamSource, PhysicsScene } from './types';

/** The defaults, then each other choice and toggle in turn: another set-up shows other numbers. */
function setUps(scene: PhysicsScene): Params[] {
  const base: Params = scene.usesGravity ? { ...scene.defaults, g: 9.81 } : scene.defaults;
  const others = scene.params.flatMap((d) => {
    const values = d.kind === 'toggle' ? [0, 1] : (d.choices ?? []).map((c) => c.value);
    return values.filter((v) => v !== base[d.key]).map((v) => ({ ...base, [d.key]: v }));
  });
  return [base, ...others];
}

/** Values (SI) at and past the ends of a slider: a problem or a hand-edited file may hold any. */
function pastTheSlider({ min = 0, max = 0, unit = '1' }: ParamDef): number[] {
  const [lo, hi] = [toSI(min, unit), toSI(max, unit)];
  return [0, -hi / 1000, lo, hi, -hi, lo / 5, 5 * hi];
}

/** What goes wrong when the scene is opened with these values, as `sim.open` and the stage do it. */
async function faults(scene: PhysicsScene, given: Params, def: ParamDef): Promise<string[]> {
  const found: string[] = [];
  const finite = (what: string, values: Iterable<number>) => {
    if (![...values].every(Number.isFinite)) found.push(`${what}: ${[...values].join(' ')}`);
  };
  const run = (what: string, f: () => void) => {
    try {
      f();
    } catch (e) {
      found.push(`${what} throws ${String(e)}`);
    }
  };
  const sources: Record<string, ParamSource> = { [def.key]: 'user' };
  const p = applyAutoDefaults(scene, given, sources);
  scene.suggestedSpeed?.(p);
  const refused = scene.validate?.(p) ?? [];
  const engine = await createEngine(scene.engineId);
  const state = new Float64Array(engine.stateSize);
  // The app loads the engine whatever `validate` says: it must neither throw nor hang.
  run('engine', () => {
    engine.reset(scene.engineParams?.(p) ?? p);
    engine.readState(state);
    if (refused.length === 0) finite('first state', state);
    engine.step();
    engine.readState(state);
    if (refused.length === 0) finite('state after a step', state);
  });
  run('graph guides', () => {
    for (const graph of scene.graphs) graph.guides?.(p);
  });
  if (refused.length > 0) {
    for (const { vi, en } of refused)
      if (!vi.endsWith('.') || !en.endsWith('.')) found.push(`"${vi}" / "${en}"`);
    return found;
  }
  // Some numbers are finite and mean nothing: a negative mass or g, and no mass where one moves.
  const value = p[def.key] ?? 0;
  if (value < 0 && (def.dim === DIM.mass || def.key === 'g')) found.push('a negative one is taken');
  if (value === 0 && def.dim === DIM.mass && (def.min ?? 0) > 0) found.push('no mass is taken');
  run('solve', () => {
    for (const a of scene.solve(p, 'vi').answers) {
      finite(a.id, [a.value, a.check ?? 0]);
      if (a.value < 0 && /lực căng/i.test(a.label.vi)) found.push(`${a.id}: a string pushes`);
      if (a.check !== undefined && !compareCheck(a.value, a.check, a.checkTol).agrees)
        found.push(`${a.id}: ${a.value}, its check says ${a.check}`);
    }
  });
  run('card', () => scene.scienceCard(p));
  run('view', () => {
    const { xMin, xMax, yMin, yMax } = scene.view(p);
    if (!(xMax > xMin && yMax > yMin)) found.push(`view ${[xMin, xMax, yMin, yMax].join(' ')}`);
  });
  return found;
}

describe('a number past its slider (120 km between two cars, g = 0, a hand-edited file)', () => {
  it.each(sceneIds())('%s: gives finite numbers, or says what it cannot take', async (id) => {
    const scene = await loadScene(id);
    const wrong: string[] = [];
    for (const [i, setUp] of setUps(scene).entries())
      for (const def of scene.params) {
        if (def.kind !== 'number' || def.when?.(setUp) === false) continue;
        for (const value of pastTheSlider(def))
          for (const fault of await faults(scene, { ...setUp, [def.key]: value }, def))
            wrong.push(`set-up ${i}, ${def.key} = ${value}: ${fault}`);
      }
    expect(wrong).toEqual([]);
  });
});

describe('a number the picture has no meaning for is refused by its name', () => {
  const deg = Math.PI / 180;
  it.each([
    ['dumpBed', 'theta', -30 * deg],
    ['dumpBed', 'theta', 100 * deg],
    ['dumpBed', 'g', 0],
    ['cargoTow', 'F', -10],
    ['kiteBalance', 'theta', 120 * deg],
    ['forceComposition', 'F2', -3],
    ['horizontalProjectile', 'v0', -10],
    ['droneDrop', 'v0', -10],
    ['tableEdge', 'v0', -1],
    ['shotPut', 'v0', -10],
  ])('%s: %s = %s', async (id, key, value) => {
    const scene = await loadScene(id);
    const refused = scene.validate?.({ ...scene.defaults, g: 9.81, [key]: value }) ?? [];
    const { vi, en } = scene.params.find((d) => d.key === key)?.label ?? { vi: '?', en: '?' };
    expect(refused).toHaveLength(1);
    expect(refused[0]?.vi.startsWith(vi), refused[0]?.vi).toBe(true);
    expect(refused[0]?.en.startsWith(en), refused[0]?.en).toBe(true);
  });
});

describe('a setting the chosen set-up hides', () => {
  it('never stops the lesson: only what the learner can see is refused', async () => {
    const wrong: string[] = [];
    let tried = 0;
    for (const id of sceneIds()) {
      const scene = await loadScene(id);
      if (!scene.params.some((d) => d.when)) continue;
      const others = sliderSweep(scene, 200, 6);
      for (const [i, p] of sliderSweep(scene, 200, 5).entries()) {
        const hidden = scene.params.filter((d) => d.when?.(p) === false);
        // Any value of the hidden ones: on their sliders, then past them (0 and negative too).
        for (const change of [(v: number) => v, (v: number) => -v, () => 0, (v: number) => 5 * v]) {
          const q = { ...p };
          for (const { key, kind } of hidden) {
            const v = others[i]?.[key] ?? 0;
            q[key] = kind === 'number' ? change(v) : v;
          }
          tried++;
          const [seen, now] = [p, q].map((x) => JSON.stringify(scene.validate?.(x) ?? []));
          if (seen !== now) wrong.push(`${id} ${JSON.stringify(q)}: ${seen} became ${now}`);
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(tried).toBeGreaterThan(5000);
  }, 60_000);
});
