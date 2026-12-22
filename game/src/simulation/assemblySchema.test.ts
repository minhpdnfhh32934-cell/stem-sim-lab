import { describe, expect, it } from 'vitest';
import { bundledContent } from '../content';
import { ExperimentDefinitionSchema } from './experiment';

// The Phase N2 assembly data in an experiment definition (the shipped pendulum, by hand): slides,
// adjustments, optional extras, the release, simulated parameters, instrument pieces; and the air
// track by hand: masses that add up (`sums`), a release drawn back along a slide (`variable`).

type Raw = {
  presentation?: string;
  parameters: { id: string; simulated?: boolean }[];
  measurements: { id: string; instrument?: string }[];
  workspace?: {
    pieces: { id: string; owns: string[] }[];
    setup: Record<string, unknown>[];
    release?: { place: string; parameter?: string; variable?: string };
    trigger?: { place: string };
    circuit?: { board: string; supply: string; volts: string; leads?: string };
  };
};
const pendulum = (): Raw =>
  structuredClone(
    (bundledContent.experiments as { id: string }[]).find((e) => e.id === 'pendulum'),
  ) as unknown as Raw;
const problems = (raw: Raw) => {
  const parsed = ExperimentDefinitionSchema.safeParse(raw);
  return parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
};
const airTrack = (): Raw =>
  structuredClone(
    (bundledContent.experiments as { id: string }[]).find((e) => e.id === 'newtons-second-law'),
  ) as unknown as Raw;
const step = (raw: Raw, id: string) => raw.workspace!.setup.find((s) => s.id === id)!;
const shipped = (id: string): Raw =>
  structuredClone(
    (bundledContent.experiments as { id: string }[]).find((e) => e.id === id),
  ) as unknown as Raw;
type Materials = { materials: Record<string, unknown>[] };
const ohmsLaw = (): Raw =>
  structuredClone(
    (bundledContent.experiments as { id: string }[]).find((e) => e.id === 'ohms-law'),
  ) as unknown as Raw;

describe('assembly data (Phase N2)', () => {
  it('parses the shipped pendulum by hand', () => {
    expect(problems(pendulum())).toEqual([]);
  });

  it('checks slides, adjustments, optional steps and what may wait for them', () => {
    const raw = pendulum();
    delete step(raw, 'length').slides;
    step(raw, 'gate').adjust = step(raw, 'zero').adjust;
    step(raw, 'zero').optional = true;
    step(raw, 'timer').after = ['gate-align'];
    expect(problems(raw)).toEqual([
      'workspace.setup.4.slides: a "slide" step names what it "slides", and only it',
      'workspace.setup.6.optional: only fitting or wiring a piece ("attach", "hang", "connect", "switch") is optional',
      'workspace.setup.7.adjust: an "adjust" step has an "adjust", and only it',
      'workspace.setup.9.after.0: "gate-align" never gates RUN: nothing waits for it',
    ]);
  });

  it('checks the release and simulated parameters: no hand sets g', () => {
    const raw = pendulum();
    raw.workspace!.release = { place: 'frame', parameter: 'gravity' };
    raw.workspace!.pieces.find((p) => p.id === 'frame')!.owns = ['gravity'];
    expect(problems(raw)).toEqual([
      'workspace.pieces: simulated parameter "gravity" is owned by "frame"',
      'workspace.release.place: no step hangs or attaches "frame"',
      'workspace.release.parameter: "gravity" is simulated: no hand sets it',
    ]);
  });

  it('checks instrument pieces: a piece of a physical lab', () => {
    const raw = pendulum();
    raw.measurements[0]!.instrument = 'stopwatch';
    expect(problems(raw)).toEqual(['measurements.0.instrument: no piece "stopwatch"']);
    const desk = (bundledContent.experiments as { id: string }[]).find(
      // A desk station (the Physics hall's are by hand since Phases N3–N4).
      (e) => e.id === 'galvanic-cell',
    ) as unknown as Raw;
    const copy = structuredClone(desk);
    copy.measurements[0]!.instrument = 'timer';
    expect(problems(copy)).toEqual([
      'measurements.0.instrument: an instrument piece is for a "physical-lab" experiment',
    ]);
  });

  it('parses the shipped air track by hand: masses that add up, a release along a slide', () => {
    const raw = airTrack();
    expect(problems(raw)).toEqual([]);
    expect(raw.workspace?.release).toEqual({ place: 'glider', variable: 'distance' });
    expect(step(raw, 'riders').sums).toEqual({ parameter: 'hangingMass' });
  });

  it('checks sums (only fitting a piece adds a mass) and the release (a parameter or a variable)', () => {
    const raw = airTrack();
    step(raw, 'gate-b-position').sums = { parameter: 'gateB' };
    step(raw, 'hanger').sums = { parameter: 'pull' };
    raw.workspace!.release = { place: 'glider', parameter: 'gateB', variable: 'distance' };
    expect(problems(raw)).toEqual([
      'workspace.release: a release names a "parameter" (drawn to it), a "variable" (drawn back along a slide) or neither (let go where it is held)',
      'workspace.setup.8.sums: no parameter "pull"',
      'workspace.setup.13.sums: only fitting a piece ("attach", "hang") sums',
    ]);
    raw.workspace!.release = { place: 'glider', variable: 'force' };
    expect(problems(raw)).toEqual([
      'workspace.setup.8.sums: no parameter "pull"',
      'workspace.setup.13.sums: only fitting a piece ("attach", "hang") sums',
      'workspace.release.variable: no measurement reads "force"',
    ]);
  });

  it('parses the shipped Ohm’s law by hand and checks its circuit: connect, switch, the board', () => {
    expect(problems(ohmsLaw())).toEqual([]);
    const raw = ohmsLaw();
    delete step(raw, 'ammeter').connect;
    step(raw, 'voltmeter').by = 'switch';
    step(raw, 'switch').onto = 'position';
    // Phase N4: a load may go without a configuration (one resistor alone), never without its
    // resistances.
    delete (step(raw, 'resistors').connect as { resistances?: unknown }).resistances;
    raw.workspace!.circuit!.volts = 'resistance1';
    expect(problems(raw)).toEqual([
      'workspace.circuit.volts: "resistance1" is not owned by the supply',
      'workspace.setup: one switch is RUN: not two',
      'workspace.setup.3.connect: a "load" names its resistances (and configuration), only it',
      'workspace.setup.4.onto: a wired piece goes onto the board "board"',
      'workspace.setup.5.connect: a "connect" step has a "connect", and only it',
      'workspace.setup.6.connect: a "connect" step has a "connect", and only it',
    ]);
    const bare = ohmsLaw();
    delete bare.workspace!.circuit;
    expect(problems(bare)).toContain(
      `workspace.setup.3.by: "connect" needs the workspace's "circuit"`,
    );
  });

  it('parses the shipped circuits of Phase N4-A: fixed resistances, a cell as source, ranges', () => {
    for (const id of ['electrical-power', 'cell-emf', 'capacitor'])
      expect(problems(shipped(id)), id).toEqual([]);
    // R1 and R2 are the model's fixed 10 Ω and 20 Ω (initial conditions), not settings.
    expect(step(shipped('electrical-power'), 'resistors').connect).toMatchObject({
      resistances: ['resistance1', 'resistance2'],
    });
    const emf = shipped('cell-emf');
    // No supply: a cell is the source; the rheostat alone is the load (no configuration).
    expect(emf.workspace?.circuit).toEqual({ board: 'board', leads: 'leads' });
    step(emf, 'rheostat').connect = { as: 'load', resistances: ['rheostat', 'cell'] };
    step(emf, 'voltmeter').connect = { as: 'series', of: 'source', range: 'speed' };
    (emf.workspace!.circuit as Record<string, string>).supply = 'leads';
    expect(problems(emf)).toEqual([
      'workspace.setup.6.connect: no parameter "speed"',
      'workspace.circuit: a circuit names its "supply" and its "volts", or neither',
      'workspace.setup.2.connect: a "source" is for a circuit without a "supply"',
      'workspace.setup.3.connect: two resistances need a "configuration"',
      'workspace.setup.6.connect: "of" says what an "across" piece is across',
    ]);
    const power = shipped('electrical-power');
    step(power, 'ammeter').connect = { as: 'source' };
    expect(problems(power)).toEqual([
      'workspace.setup.7.connect: a "source" is for a circuit without a "supply"',
    ]);
  });

  describe('assembly data (Phase N3-B)', () => {
    it("parses the shipped Hooke's law, buoyancy and resonance by hand", () => {
      for (const id of ['hookes-law', 'buoyancy', 'resonance'])
        expect(problems(shipped(id)), id).toEqual([]);
      expect(step(shipped('hookes-law'), 'masses').sums).toEqual({
        parameter: 'mass',
        anyOrder: true,
      });
      expect((shipped('resonance').workspace as { power?: unknown }).power).toEqual({
        place: 'generator',
      });
    });

    it('checks what else a material sets: presets of other parameters, never one twice', () => {
      const raw = shipped('buoyancy');
      const materials = (raw.workspace as unknown as Materials).materials;
      materials[0]!.alsoSets = [{ parameter: 'edgeLength', value: 0.025 }];
      materials[1]!.alsoSets = [{ parameter: 'objectDensity', value: 905 }];
      materials[2]!.alsoSets = [{ parameter: 'size', value: 1 }];
      delete materials[3]!.sets;
      expect(problems(raw)).toEqual([
        'workspace.materials.0.alsoSets.0: 0.025 is not a preset of "edgeLength"',
        'workspace.materials.1.alsoSets.0: "objectDensity" is set twice',
        'workspace.materials.2.alsoSets.0: no parameter "size"',
        'workspace.materials.3.alsoSets: "alsoSets" needs "sets"',
      ]);
    });

    it('checks the power switch: a fitted piece, and the only trigger', () => {
      const raw = shipped('resonance');
      (raw.workspace as { power?: unknown }).power = { place: 'scale-card' };
      expect(problems(raw)).toEqual(['workspace.power.place: no step attaches "scale-card"']);
      (raw.workspace as { power?: unknown }).power = { place: 'generator' };
      raw.workspace!.release = { place: 'spring', variable: 'displacement' };
      expect(problems(raw)).toEqual([
        'workspace.power: a run is a power switch, a trigger, a release or a drive: only one',
      ]);
    });
  });
});

describe('a trigger that is RUN (Phase N3)', () => {
  const shipped = (id: string): Raw =>
    structuredClone(
      (bundledContent.experiments as { id: string }[]).find((e) => e.id === id),
    ) as unknown as Raw;

  it('parses the shipped free fall, measuring speed and projectile by hand', () => {
    for (const id of ['free-fall', 'measuring-speed', 'projectile-motion']) {
      const raw = shipped(id);
      expect(raw.presentation, id).toBe('physical-lab');
      expect(raw.workspace?.trigger, id).toBeDefined();
      expect(problems(raw), id).toEqual([]);
    }
    expect(shipped('free-fall').workspace?.trigger).toEqual({ place: 'magnet' });
    expect(shipped('projectile-motion').workspace?.trigger).toEqual({ place: 'launcher' });
  });

  it('checks its piece, and that a run is started one way only', () => {
    const raw = shipped('free-fall');
    raw.workspace!.trigger = { place: 'switch' };
    expect(problems(raw)).toEqual(['workspace.trigger.place: no piece "switch"']);
    raw.workspace!.trigger = { place: 'magnet' };
    raw.workspace!.release = { place: 'ball', variable: 'y' };
    expect(problems(raw)).toEqual([
      'workspace.trigger: a run is a trigger, a release or a drive: only one',
    ]);
  });
});
