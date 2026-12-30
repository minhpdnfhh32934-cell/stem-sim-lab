import { describe, expect, it } from 'vitest';
import { ExperimentDefinitionSchema, type ExperimentDefinition } from '../simulation/experiment';
import freeFall from './experiments/free-fall.json';
import inclinedPlane from './experiments/inclined-plane.json';
import projectile from './experiments/projectile-motion.json';

// The guide card's style (docs/guide-style.md), checked on the experiments written for it (the
// pilots): one short imperative action per step, its key chip, a one-line "Why?", in English and
// Vietnamese. Vietnamese is counted in syllables (its written words), so its limits are higher.

const PILOTS: readonly ExperimentDefinition[] = [freeFall, inclinedPlane].map((raw) =>
  ExperimentDefinitionSchema.parse(raw),
);

/** The limits of docs/guide-style.md. */
const ACTION_WORDS = 15;
const ACTION_SYLLABLES_VI = 22;
const WHY_WORDS = 20;
const WHY_SYLLABLES_VI = 30;

const words = (text: string) => text.trim().split(/\s+/).length;
/** Sentences: an end mark followed by a space or the end (a decimal point, "e.g." are none). */
const sentences = (text: string) =>
  (text.replace(/\be\.g\./g, 'eg').match(/[.!?](?:\s|$)/g) ?? []).length;

interface Line {
  readonly where: string;
  readonly action: string;
  readonly actionVi: string | undefined;
  readonly why: string | undefined;
  readonly whyVi: string | undefined;
  readonly key: string | undefined;
  /** Needs a key chip (the assembly's procedure step shows the apparatus' own actions). */
  readonly keyed: boolean;
}

function lines(d: ExperimentDefinition): Line[] {
  return [
    ...d.procedure.map((s) => ({
      where: `${d.id}/procedure.${s.id}`,
      action: s.instruction,
      actionVi: s.vi?.instruction,
      why: s.why,
      whyVi: s.vi?.why,
      key: s.key,
      keyed: s.done.kind !== 'setup',
    })),
    ...(d.workspace?.setup ?? []).map((s) => ({
      where: `${d.id}/setup.${s.id}`,
      action: s.instruction,
      actionVi: s.vi?.instruction,
      why: s.why,
      whyVi: s.vi?.why,
      key: s.key,
      keyed: true,
    })),
    ...d.guideNotes.map((n) => ({
      where: `${d.id}/note.${n.id}`,
      action: n.text,
      actionVi: n.vi?.text,
      why: n.why,
      whyVi: n.vi?.why,
      key: n.key,
      keyed: true,
    })),
  ];
}

describe('guide card texts of the pilot experiments (docs/guide-style.md)', () => {
  const all = PILOTS.flatMap(lines);

  it('say one short action per step, in both languages', () => {
    const long = all.filter(
      (l) =>
        words(l.action) > ACTION_WORDS ||
        words(l.actionVi ?? '') > ACTION_SYLLABLES_VI ||
        sentences(l.action) > 1 ||
        sentences(l.actionVi ?? '') > 1,
    );
    expect(long.map((l) => `${l.where}: ${l.action}`)).toEqual([]);
    expect(all.filter((l) => !l.actionVi).map((l) => l.where)).toEqual([]);
  });

  it('give every step a key chip and a one-line "Why?", in both languages', () => {
    expect(all.filter((l) => l.keyed && !l.key).map((l) => l.where)).toEqual([]);
    expect(all.filter((l) => !l.why || !l.whyVi).map((l) => l.where)).toEqual([]);
    const long = all.filter(
      (l) => words(l.why ?? '') > WHY_WORDS || words(l.whyVi ?? '') > WHY_SYLLABLES_VI,
    );
    expect(long.map((l) => `${l.where}: ${l.why}`)).toEqual([]);
  });

  it('keep the adjustment notices to one or two short sentences', () => {
    for (const d of PILOTS) {
      for (const s of d.workspace?.setup ?? []) {
        if (!s.adjust) continue;
        expect(words(s.adjust.notice), `${d.id}/${s.id}`).toBeLessThanOrEqual(30);
        expect(words(s.adjust.vi?.notice ?? ''), `${d.id}/${s.id} vi`).toBeLessThanOrEqual(40);
      }
    }
  });

  it("highlight a target that is one of the experiment's pieces", () => {
    for (const d of PILOTS) {
      const pieces = new Set((d.workspace?.pieces ?? []).map((p) => p.id));
      for (const s of d.workspace?.setup ?? []) {
        if (s.target !== undefined) expect(pieces.has(s.target), `${d.id}/${s.id}`).toBe(true);
      }
    }
  });
});

describe("the projectile's guide card", () => {
  it('says which shelf the tape is on, and to hook it, before the shot it reads', () => {
    const steps = ExperimentDefinitionSchema.parse(projectile).procedure;
    const run = steps.find((step) => step.id === 'run');
    expect(run?.instruction).toMatch(/tape measure from shelf PM1 and hook it/);
    expect(run?.vi?.instruction).toMatch(/thước dây ở ngăn PM1, móc vào chân bệ phóng/);
  });
});
