import { describe, expect, it } from 'vitest';
import freeFallJson from '../../content/experiments/free-fall.json';
import { createTexts, ENGLISH } from '../../core/i18n';
import { ExperimentDefinitionSchema, type SetupStep } from '../../simulation/experiment';
import {
  assemblyCard,
  assemblyProgress,
  CardAdvance,
  guideMilestones,
  guideSettings,
  keyOfAction,
  keyOfProcedure,
  keyOfRun,
  keyOfStep,
  neededPieces,
  optionalPiece,
  resultsPieceOf,
  runPieceOf,
  settingChoices,
  settingMilestone,
  settingValue,
  skippableSteps,
  stationCard,
  targetPiece,
  type GuideCard,
  type NextLike,
  type StepDone,
} from './guideCard';

// The beginner's "what to do now" card (docs/guide-style.md): which step, which action, which
// key, why, what to highlight, and the ✓ between two steps. Pure: no game needed.

const VI = createTexts({ vi: {} }, () => 'vi');

/** A setup step as the schema gives it (defaults filled). */
const step = (fields: Partial<SetupStep> & { id: string }): SetupStep => ({
  instruction: `Do ${fields.id}.`,
  refusal: `First ${fields.id}.`,
  place: fields.id,
  onto: 'base',
  after: [],
  phase: 'before-run',
  ...fields,
});

const MAGNET = step({
  id: 'magnet',
  by: 'attach',
  key: 'drag',
  instruction: 'Fit the electromagnet on the rail.',
  why: 'It holds the ball.',
  vi: { instruction: 'Lắp nam châm điện vào ray.', why: 'Nó giữ viên bi.' },
});
const HEIGHT = step({
  id: 'height',
  place: 'magnet',
  by: 'slide',
  instruction: 'Drag the electromagnet to h.',
});
const GATE = step({ id: 'gate', by: 'attach', instruction: 'Stand the gate on the foot.' });
const SENSOR = step({ id: 'sensor', by: 'attach', optional: true });
const READ = step({ id: 'read-later', by: 'attach', phase: 'after-run' });

const setupOf = (done: Record<string, boolean>): StepDone[] =>
  [MAGNET, HEIGHT, GATE, SENSOR, READ].map((s) => ({ step: s, done: done[s.id] === true }));

const next = (fields: Partial<NextLike> & Pick<NextLike, 'kind'>): NextLike => ({
  text: 'Generic action.',
  entityId: null,
  socket: null,
  step: null,
  ...fields,
});

const DONE_TEXT = 'All assembled.';

describe('the step count', () => {
  it('counts the required before-run steps only: n is the first not done', () => {
    expect(assemblyProgress(setupOf({}))).toEqual({ n: 1, total: 3 });
    expect(assemblyProgress(setupOf({ magnet: true }))).toEqual({ n: 2, total: 3 });
    // An optional instrument or an after-run reading neither counts nor moves n.
    expect(assemblyProgress(setupOf({ magnet: true, sensor: true, 'read-later': true }))).toEqual({
      n: 2,
      total: 3,
    });
    expect(assemblyProgress(setupOf({ magnet: true, height: true, gate: true }))).toEqual({
      n: 3,
      total: 3,
    });
  });
});

describe('the assembly card', () => {
  it('says a step written for the card as written: its action, key chip and "Why?"', () => {
    const card = assemblyCard(
      setupOf({}),
      next({ kind: 'fit', step: 'magnet', entityId: 'room/magnet', socket: 'room/tower/rail' }),
      ENGLISH,
      true,
      DONE_TEXT,
    );
    expect(card).toMatchObject({
      n: 1,
      total: 3,
      action: 'Fit the electromagnet on the rail.',
      key: 'drag',
      why: 'It holds the ball.',
      note: null,
      done: false,
    });
    // In Vietnamese, from its `vi`.
    const vi = assemblyCard(setupOf({}), next({ kind: 'fit', step: 'magnet' }), VI, true, '');
    expect(vi.action).toBe('Lắp nam châm điện vào ray.');
    expect(vi.why).toBe('Nó giữ viên bi.');
  });

  it('falls back to the generic action and an inferred key for a step not written for it', () => {
    const fit = assemblyCard(
      setupOf({ magnet: true, height: true }),
      next({
        kind: 'fit',
        step: 'gate',
        text: 'Drag the Light gate from the tray onto its lit place.',
      }),
      ENGLISH,
      true,
      DONE_TEXT,
    );
    expect(fit).toMatchObject({
      n: 3,
      action: 'Drag the Light gate from the tray onto its lit place.',
      key: 'drag',
      why: null,
    });
    // A hand step says its own instruction (no generic one exists), its key from how it is done.
    const slide = assemblyCard(
      setupOf({ magnet: true }),
      next({ kind: 'step', step: 'height', entityId: 'room/magnet' }),
      ENGLISH,
      false,
      DONE_TEXT,
    );
    expect(slide).toMatchObject({ action: 'Drag the electromagnet to h.', key: 'drag', why: null });
  });

  it('says fetching and setting the base down in the generic words, without a "Why?"', () => {
    const fetch = assemblyCard(
      setupOf({}),
      next({
        kind: 'fetch',
        step: 'magnet',
        text: 'Fetch the Electromagnet from cabinet C, shelf C4.',
      }),
      ENGLISH,
      true,
      DONE_TEXT,
    );
    expect(fetch).toMatchObject({
      action: 'Fetch the Electromagnet from cabinet C, shelf C4.',
      key: 'interact',
      why: null,
    });
    const base = assemblyCard(setupOf({}), next({ kind: 'place-base' }), ENGLISH, false, '');
    expect(base).toMatchObject({ action: 'Generic action.', key: 'interact', why: null });
  });

  it('a finishing action is a click in the view, E in the room', () => {
    const finish = next({
      kind: 'finish',
      entityId: 'room/timer',
      text: 'Click the Timer: plug A.',
    });
    expect(assemblyCard(setupOf({}), finish, ENGLISH, true, '').key).toBe('click');
    expect(assemblyCard(setupOf({}), finish, ENGLISH, false, '').key).toBe('interact');
  });

  it('in the view, a piece slid by hand says to leave the view first (a drag there turns it)', () => {
    const slide = next({ kind: 'step', step: 'height', entityId: 'room/magnet' });
    expect(assemblyCard(setupOf({ magnet: true }), slide, ENGLISH, true, '').note).toMatch(/Esc/);
    expect(assemblyCard(setupOf({ magnet: true }), slide, ENGLISH, false, '').note).toBeNull();
  });

  it('carries what to highlight: the piece and the place the next action names', () => {
    const card = assemblyCard(
      setupOf({}),
      next({ kind: 'fit', step: 'magnet', entityId: 'room/magnet', socket: 'room/tower/rail' }),
      ENGLISH,
      true,
      '',
    );
    expect([card.entityId, card.socket]).toEqual(['room/magnet', 'room/tower/rail']);
    // A step's target: its own `target`, else the piece it places.
    expect(targetPiece(HEIGHT)).toBe('magnet');
    expect(targetPiece(step({ id: 'plumb', place: 'gate', target: 'gate-foot' }))).toBe(
      'gate-foot',
    );
  });

  it('with nothing left to assemble, says what comes after, done', () => {
    const card = assemblyCard(
      setupOf({ magnet: true, height: true, gate: true }),
      null,
      ENGLISH,
      true,
      DONE_TEXT,
    );
    expect(card).toMatchObject({ done: true, action: DONE_TEXT, key: null, n: 3, total: 3 });
  });
});

describe('the keys', () => {
  it('infers the chip from how a step is done, unless the step names it', () => {
    expect(keyOfStep(GATE)).toBe('drag');
    expect(keyOfStep(GATE, false)).toBe('interact');
    expect(keyOfStep(HEIGHT)).toBe('drag');
    expect(keyOfStep(step({ id: 'w', by: 'connect' }))).toBe('interact');
    expect(keyOfStep(step({ id: 't', by: 'turn' }))).toBe('interact');
    expect(
      keyOfStep(
        step({
          id: 'z',
          by: 'adjust',
          adjust: { kind: 'zero', of: 'slide', tolerance: 1, notice: 'Off.' },
        }),
      ),
    ).toBe('drag');
    expect(keyOfStep(step({ id: 'l', by: 'slide', key: 'wheel' }))).toBe('wheel');
    expect(keyOfAction('fetch', true)).toBe('interact');
    expect(keyOfAction('fit', true)).toBe('drag');
  });
});

describe('the station card (the HUD at the bench)', () => {
  const definition = ExperimentDefinitionSchema.parse(freeFallJson);

  it("says the procedure step's own words, key and why", () => {
    const card = stationCard(definition, 0, [], null, ENGLISH, '');
    expect(card).toMatchObject({
      n: 1,
      total: 6,
      action: 'Aim at the Free fall board on the wall and read it.',
      key: 'interact',
      kind: 'procedure',
      step: 'read',
    });
    expect(card.why).toBeTruthy();
    expect(keyOfProcedure(definition.procedure[1]!)).toBeNull(); // the assembly: its own actions
  });

  it("while assembling, says the apparatus' next action under the step it serves", () => {
    const action = next({ kind: 'open', step: 'magnet', text: 'Open the assembly view: E on it.' });
    const card = stationCard(definition, 1, [], action, ENGLISH, '');
    expect(card).toMatchObject({
      n: 2,
      total: 6,
      action: 'Open the assembly view: E on it.',
      key: 'interact',
    });
    // Its "Why?" is the assembly step's, here the procedure step's when the step has none.
    expect(card.why).toBe(ENGLISH.of(definition.procedure[1]!, 'why'));
  });

  it('with every step done, says what to try next', () => {
    const card = stationCard(definition, 6, [], null, ENGLISH, 'Try other values.');
    expect(card).toMatchObject({ done: true, action: 'Try other values.', n: 6, total: 6 });
  });
});

describe('the ✓ between two cards', () => {
  const card = (fields: Partial<GuideCard> & Pick<GuideCard, 'id'>): GuideCard => ({
    n: 1,
    total: 3,
    action: fields.id,
    key: null,
    why: null,
    note: null,
    entityId: null,
    socket: null,
    step: null,
    kind: 'step',
    done: false,
    ...fields,
  });

  it('shows the step just done, then the next one; nothing on the first card or no change', () => {
    const advance = new CardAdvance();
    const done = new Set<string>();
    const a = card({ id: 'a', step: 'magnet' });
    const b = card({ id: 'b', step: 'height', n: 2 });
    expect(advance.see(a, (s) => done.has(s))).toBeNull();
    expect(advance.see(a, (s) => done.has(s))).toBeNull();
    done.add('magnet');
    expect(advance.see(b, (s) => done.has(s))).toBe(a);
  });

  it('a card that changes without its step done (the piece set down, taken off) has no ✓', () => {
    const advance = new CardAdvance();
    const fetch = card({ id: 'fetch', step: 'magnet', kind: 'fetch' });
    const fit = card({ id: 'fit', step: 'magnet', kind: 'fit' });
    advance.see(fetch, () => false);
    expect(advance.see(fit, () => false)).toBeNull();
  });

  it('a finishing action done advances with a ✓, unless the piece must be fitted again', () => {
    const advance = new CardAdvance();
    const plugA = card({ id: 'plug-a', kind: 'finish', entityId: 'timer', n: 3 });
    const plugB = card({ id: 'plug-b', kind: 'finish', entityId: 'timer', n: 3 });
    advance.see(plugA, () => false);
    expect(advance.see(plugB, () => false)).toBe(plugA);
    expect(advance.see(card({ id: 'fit', kind: 'fit', n: 3 }), () => false)).toBeNull();
  });

  it('the base set down advances with a ✓; reset forgets the last card', () => {
    const advance = new CardAdvance();
    const base = card({ id: 'base', kind: 'place-base' });
    advance.see(base, () => false);
    expect(advance.see(card({ id: 'fetch', kind: 'fetch', step: 'magnet' }), () => false)).toBe(
      base,
    );
    advance.reset();
    expect(advance.see(card({ id: 'x', step: 'magnet' }), () => true)).toBeNull();
  });

  it('after the assembly the card only goes forward: a ✓ for each action passed', () => {
    const advance = new CardAdvance();
    const run = card({ id: 'run', kind: 'run' });
    const running = card({ id: 'running', kind: 'running' });
    const results = card({ id: 'results', kind: 'results' });
    advance.see(card({ id: 'set-p', kind: 'setting' }), () => false);
    expect(advance.see(run, () => false)?.id).toBe('set-p');
    expect(advance.see(running, () => false)).toBe(run);
    expect(advance.see(results, () => false)).toBe(running);
    expect(advance.see(card({ id: 'all', done: true, kind: 'done' }), () => false)).toBe(results);
  });
});

// ---- After the assembly: settings, run, results (fixes of the physics guides' audit) ----------

describe('after the assembly', () => {
  const freeFall = ExperimentDefinitionSchema.parse(freeFallJson);

  it('optional extras and what waits on them may be skipped, never what the run or results need', () => {
    const tape = step({ id: 'tape', optional: true });
    const zero = step({ id: 'tape-zero', place: 'tape', by: 'adjust', after: ['tape'] });
    const logger = step({ id: 'logger', optional: true });
    const setup = [MAGNET, GATE, SENSOR, tape, zero, logger];
    const skip = skippableSteps(setup, new Set(['logger']));
    expect([...skip].sort()).toEqual(['sensor', 'tape', 'tape-zero']);
    expect(optionalPiece(setup, skip, 'sensor')).toBe(true);
    expect(optionalPiece(setup, skip, 'tape')).toBe(true);
    expect(optionalPiece(setup, skip, 'logger')).toBe(false); // needed: kept
    expect(optionalPiece(setup, skip, 'magnet')).toBe(false);
    expect(optionalPiece(setup, skip, 'base')).toBe(false); // no step fits it
  });

  it('names the piece that starts the run and how; the key follows the gesture', () => {
    expect(runPieceOf(freeFall)).toEqual({ piece: 'magnet', way: 'trigger' });
    expect(keyOfRun('trigger')).toBe('interact');
    expect(keyOfRun('slide')).toBe('drag');
    expect(keyOfRun('draw')).toBe('drag');
    expect(keyOfRun('power')).toBe('interact');
  });

  it('reads the results on a piece that shows them, with the instruments it needs', () => {
    const shown = resultsPieceOf(freeFall, (piece) => piece === 'timer');
    expect(shown?.piece).toBe('timer');
    expect(resultsPieceOf(freeFall, () => false)).toBeNull(); // the tablet then
    expect(neededPieces(freeFall, (piece) => piece === 'timer')).toEqual(
      new Set(['magnet', 'timer', ...(shown?.needs ?? [])]),
    );
  });

  it("asks for a procedure's settings that a knob owns, never one a setup step sets", () => {
    // Free fall: h is set by sliding the electromagnet (a setup step): no setting step.
    expect(guideSettings(freeFall)).toEqual([]);
    expect(guideMilestones(freeFall).has(settingMilestone('height'))).toBe(false);
    // The same procedure step on a parameter only a knob owns (the timer's resolution) is one.
    const knob = ExperimentDefinitionSchema.parse({
      ...freeFallJson,
      procedure: freeFallJson.procedure.map((p) =>
        p.id === 'height' ? { ...p, done: { kind: 'adjusted', parameter: 'resolution' } } : p,
      ),
    });
    const [setting] = guideSettings(knob);
    expect(setting).toMatchObject({ piece: 'timer', step: { id: 'height' } });
    expect(setting?.parameter.id).toBe('resolution');
    expect(guideMilestones(knob).has('adjusted:resolution')).toBe(true);
    const p = { ...setting!.parameter, presets: [], min: 20, max: 60, unit: 'W' };
    expect(settingChoices(p, ENGLISH)).toBe('20–60 W');
    expect(settingValue(p, 40, ENGLISH)).toBe('40 W');
  });

  it('a card after the assembly says its own action, key, why and note', () => {
    const card = assemblyCard(
      setupOf({ magnet: true, height: true, gate: true }),
      next({
        kind: 'run',
        text: 'Aim at the switch on the motor and press E.',
        entityId: 'room/motor',
        key: 'interact',
        why: 'Aimed at the body instead, E takes it off.',
        note: 'Load a ball first.',
      }),
      ENGLISH,
      false,
      DONE_TEXT,
    );
    expect(card).toMatchObject({
      kind: 'run',
      action: 'Aim at the switch on the motor and press E.',
      key: 'interact',
      why: 'Aimed at the body instead, E takes it off.',
      note: 'Load a ball first.',
      entityId: 'room/motor',
      done: false,
      n: 3,
      total: 3,
    });
  });

  it('at the bench, a setting, the run or the results not written for the card say the concrete action', () => {
    // The procedure without its card texts (as an experiment not yet rewritten).
    const plain = ExperimentDefinitionSchema.parse({
      ...freeFallJson,
      procedure: freeFallJson.procedure.map(({ key: _k, ...p }) => p),
    });
    const at = (id: string) => plain.procedure.findIndex((p) => p.id === id);
    const run = next({ kind: 'run', text: 'Aim at the magnet and press E.', key: 'interact' });
    expect(stationCard(plain, at('run'), [], run, ENGLISH, '').action).toBe(
      'Aim at the magnet and press E.',
    );
    const results = next({ kind: 'results', text: 'Aim at the timer and press E.' });
    expect(stationCard(plain, at('results'), [], results, ENGLISH, '').action).toBe(
      'Aim at the timer and press E.',
    );
    // Another phase than the step's: the step's own words.
    expect(stationCard(plain, at('results'), [], run, ENGLISH, '').kind).toBe('procedure');
    // A step written for the card keeps its words.
    expect(stationCard(freeFall, at('run'), [], run, ENGLISH, '').kind).toBe('procedure');
  });
});
