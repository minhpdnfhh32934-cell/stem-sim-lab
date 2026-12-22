import { describe, expect, it } from 'vitest';
import { labContent } from '../content/lab';
import { ExperimentDefinitionSchema, type ExperimentDefinition } from './experiment';
import { ExperimentRuntime, isDriven } from './ExperimentRuntime';
import { BUILT_IN_MODELS } from './models';

// Every experiment over its sliders' corners — each parameter at its min and its max with the
// others at their defaults, then every mix of mins and maxes (of the first six parameters, the
// rest at their defaults): a run either is refused with its reason (a squeeze past the gauge) or
// ends by its model, never cut off by maxDuration before the process finished (a 15 m/s lob
// straight up on g = 1 m/s² flies 30 s), with every result and every theory value finite.

const definitions = (labContent.experiments as unknown[]).map((raw) =>
  ExperimentDefinitionSchema.parse(raw),
);

const MIXED = 6;

/**
 * Runs a station refuses before the model sees them (`StationSystem.limits`): the spring stand's
 * 0.60 m elastic limit and a spring never shorter than its natural length (5 kg on 5 N/m would
 * stretch it 9.8 m), a pendulum released at 0°.
 */
const refusedByStation: Readonly<Record<string, (theory: Record<string, number>) => boolean>> = {
  'hookes-law': (t) => (t.peak ?? 0) > 0.6 || (t.lowest ?? 0) < 0,
  pendulum: (t) => (t.amplitude ?? 0) < 1e-6,
};

function corners(definition: ExperimentDefinition): [string, Record<string, number>][] {
  const { parameters } = definition;
  const mixed = parameters.slice(0, MIXED);
  return [
    ['defaults', {}],
    ...parameters.flatMap((p): [string, Record<string, number>][] => [
      [`${p.id} at its min`, { [p.id]: p.min }],
      [`${p.id} at its max`, { [p.id]: p.max }],
    ]),
    ...Array.from({ length: 2 ** mixed.length }, (_, bits): [string, Record<string, number>] => {
      const values = mixed.map((p, i) => [p.id, (bits >> i) & 1 ? p.max : p.min] as const);
      return [JSON.stringify(Object.fromEntries(values)), Object.fromEntries(values)];
    }),
  ];
}

describe('every experiment over its sliders', () => {
  it.each(definitions.map((d) => [d.id, d] as const))('%s', (_, definition) => {
    const model = BUILT_IN_MODELS.find((m) => m.id === definition.model);
    expect(model, `model ${definition.model}`).toBeDefined();
    if (!model) return;
    const problems: string[] = [];
    for (const [name, overrides] of corners(definition)) {
      let run: ExperimentRuntime;
      let theory: Record<string, number> | null;
      try {
        run = new ExperimentRuntime('sweep', definition, model, overrides);
        theory = run.theory();
      } catch {
        continue; // refused with its reason, as the station shows it
      }
      if (refusedByStation[definition.id]?.(theory ?? {})) continue;
      for (const [id, value] of Object.entries(theory ?? {})) {
        if (!Number.isFinite(value)) problems.push(`${name}: theory ${id} = ${value}`);
      }
      if (isDriven(definition, model)) continue;
      run.runToCompletion();
      if (run.status !== 'completed') {
        problems.push(`${name}: ${run.status} (${run.error})`);
        continue;
      }
      if (run.endReason !== 'model') problems.push(`${name}: cut off by maxDuration`);
      for (const [id, value] of Object.entries(run.results ?? {})) {
        if (!Number.isFinite(value)) problems.push(`${name}: result ${id} = ${value}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
