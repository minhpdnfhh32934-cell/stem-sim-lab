import { describe, expect, it } from 'vitest';
import { createEngine } from '@/core/sim/engine';
import { DIM, toSI } from '@/core/units';
import '@/workers/engines';
import { applyAutoDefaults } from './autoDefaults';
import { loadScene, sceneIds } from './registry';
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
