import { MOUNTING, WIRING } from '../../simulation/experiment';
import type { ExperimentGuide, GuideStep } from '../storage/guide';
import { spokenFor, tipsFor, type TeacherTips } from './teacherTips';

// The teacher's demonstration as data (Thầy làm mẫu): one step for each step of the player's guide,
// in the same order, from the same guide (never typed in per experiment). A step is a list of
// hand/foot actions; positions are named by reference (`DemoWorld` resolves them), so the plan is
// pure. Nothing here moves anything: only walking and carrying (`DemoDirector`).

export type DemoAction =
  /** Walk to stand at `ref` (a cabinet, a bench slot, the station). */
  | { readonly k: 'walk'; readonly ref: string }
  /** Open the door of the cabinet `ref` with the hand. */
  | { readonly k: 'door'; readonly ref: string }
  /** Take `piece` into the hand (it is carried: it follows the hand, never jumps). */
  | { readonly k: 'grab'; readonly piece: string }
  /** Carry the held piece to `ref` and let go. */
  | { readonly k: 'set'; readonly piece: string; readonly ref: string }
  /**
   * A hand job in place (the assembly hand's phases): fit, adjust (a slide, a screw, a turn: the
   * guide step `step`), finish (a fitted piece's next finishing action), plug (a part into its
   * place on a board), lead (the leads a wired part needs), load (a ball into a launcher), press,
   * read.
   */
  | {
      readonly k: 'work';
      readonly verb: DemoVerb;
      readonly piece: string;
      /** The workspace setup step it does (`adjust`, `plug`, `lead`). */
      readonly step?: string;
    }
  /** The station's real run, waited for. */
  | { readonly k: 'run' };

export type DemoVerb = 'fit' | 'adjust' | 'finish' | 'plug' | 'lead' | 'load' | 'press' | 'read';

/** What the apparatus asks of the hands beyond its guide's steps (read from the room by the host). */
export interface DemoPlanOptions {
  /**
   * A launcher: the piece (a ball from a store) the teacher loads before the run, its store
   * reached as a piece's (`cabinet:<piece>`), its place `socket:<piece>`.
   */
  readonly load?: string;
}

export interface DemoStep {
  /** The player's guide step id (`take.block`, `setup.support`, `run`, ...). */
  readonly id: string;
  readonly kind: GuideStep['kind'];
  readonly actions: readonly DemoAction[];
  /** The player's guide step text, per language (the status line names the step by it). */
  readonly label: { readonly vi: string; readonly en: string };
  /** What is said, per language: the tips (how, caution, tip), else the guide step's text. */
  readonly say: { readonly vi: string; readonly en: string };
}

export interface DemoPlan {
  readonly experimentId: string;
  readonly steps: readonly DemoStep[];
}

/** The piece a guide step is about (`take.block` → `block`), or null. */
const pieceOfStep = (id: string): string | null => {
  const m = /^(?:take|place)\.(.+)$/.exec(id);
  return m?.[1] ?? null;
};

export function demoPlan(
  guide: ExperimentGuide,
  tips: TeacherTips,
  options: DemoPlanOptions = {},
): DemoPlan {
  const setups = guide.definition.workspace?.setup ?? [];
  const steps = guide.steps.map((step): DemoStep => {
    const piece = pieceOfStep(step.id);
    const actions: DemoAction[] = [];
    if (step.kind === 'take' && piece) {
      actions.push({ k: 'walk', ref: `cabinet:${piece}` }, { k: 'door', ref: `cabinet:${piece}` });
      actions.push({ k: 'grab', piece });
    } else if (step.kind === 'place' && piece) {
      actions.push({ k: 'walk', ref: `slot:${piece}` }, { k: 'set', piece, ref: `slot:${piece}` });
    } else if (step.kind === 'setup') {
      const def = setups.find((s) => `setup.${s.id}` === step.id);
      const target = def?.place ?? '';
      actions.push({ k: 'walk', ref: 'station' });
      if (def?.by !== undefined && MOUNTING.includes(def.by)) {
        // Fits the piece from its slot into its socket by hand, then finishes it in place: each
        // finishing action (a screw, a lead's end, a clip) one after another.
        actions.push(
          { k: 'grab', piece: target },
          { k: 'set', piece: target, ref: `socket:${target}` },
        );
        actions.push({ k: 'work', verb: 'fit', piece: target });
        def.fit?.finish.forEach(() => actions.push({ k: 'work', verb: 'finish', piece: target }));
      } else if (def?.by !== undefined && WIRING.includes(def.by)) {
        // A part plugged into its place on the board, then the leads it needs drawn.
        actions.push(
          { k: 'grab', piece: target },
          { k: 'set', piece: target, ref: `plug:${target}` },
          { k: 'work', verb: 'plug', piece: target, step: def.id },
          { k: 'work', verb: 'lead', piece: target, step: def.id },
        );
      } else if (def?.by === 'adjust' || def?.by === 'slide' || def?.by === 'turn') {
        actions.push({ k: 'work', verb: 'adjust', piece: target, step: def.id });
      } else {
        actions.push({ k: 'work', verb: 'press', piece: target });
      }
    } else if (step.kind === 'run') {
      const ball = options.load;
      if (ball) {
        // A launcher: a ball from its store, carried and put into it, then the run.
        actions.push(
          { k: 'walk', ref: `cabinet:${ball}` },
          { k: 'door', ref: `cabinet:${ball}` },
          { k: 'grab', piece: ball },
          { k: 'walk', ref: 'station' },
          { k: 'set', piece: ball, ref: `socket:${ball}` },
          { k: 'work', verb: 'load', piece: ball },
        );
      }
      actions.push({ k: 'walk', ref: 'station' }, { k: 'run' });
    } else if (step.kind === 'results') {
      actions.push({ k: 'walk', ref: 'station' }, { k: 'work', verb: 'read', piece: '' });
    } else {
      actions.push({ k: 'walk', ref: 'station' });
    }
    const t = tipsFor(tips, guide.definition.id, step.id);
    return {
      id: step.id,
      kind: step.kind,
      label: { vi: step.vi?.instruction ?? step.instruction, en: step.instruction },
      actions,
      say: t
        ? { vi: spokenFor(t, 'vi'), en: spokenFor(t, 'en') }
        : { vi: step.vi?.instruction ?? step.instruction, en: step.instruction },
    };
  });
  return { experimentId: guide.definition.id, steps };
}
