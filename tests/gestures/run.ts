import { withGestureLock } from '../../scripts/gestures/lock.mjs';
import { armSample } from '../../src/input/hand/features';
import { sideForHand } from '../../src/input/hand/arm';
import { classifyHand, PINCH_ON, pinchRatio } from '../../src/input/hand/gestures';
import { buildTrainingFold, lopoFold } from '../../src/input/hand/learn/candidates';
import { validSessions, type Take } from '../../src/input/hand/learn/dataset';
import {
  eligibleParticipants,
  evaluateLopo,
  hashLines,
  SEEDS,
} from '../../src/input/hand/learn/evaluate';
import { buildGestureModel } from '../../src/input/hand/learn/exportModel';
import { median } from '../../src/input/hand/learn/metrics';
import { PLAN_PEOPLE } from '../../src/input/hand/learn/plan';
import { buildMotionSamples, buildPoseSamples } from '../../src/input/hand/learn/samples';
import type { LoadedTorchExport } from '../../src/input/hand/learn/torchFold';
import { POSE, type HandFrame, type PoseFrame } from '../../src/input/hand/types';
import {
  assertMainCheckout,
  assertNoLinks,
  checkPreparedFold,
  readEvaluationDecision,
  readRegisteredPlan,
  readSessions,
  readTorchExportsForFold,
  writeEvaluationReport,
  writeFoldToData,
  writeGestureModel,
} from './io';

/**
 * Every refusal of the gesture code is a RangeError with a fixed text. Any other error may quote
 * data or a path (so a participant code), and Vitest would print it.
 */
export async function aggregatesOnly<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    /* eslint-disable preserve-caught-error -- Vitest prints a cause: the stack and text withheld here. */
    if (error instanceof RangeError) throw new RangeError(error.message);
    throw new Error('A gesture runner failed; the details were withheld.');
    /* eslint-enable preserve-caught-error */
  }
}

/** What every command starts with: the main checkout, no links, and no other gesture command. */
function runner<T>(repoRoot: string, work: (dataFolder: string) => Promise<T>): Promise<T> {
  return aggregatesOnly(async () => {
    const dataFolder = await assertMainCheckout(repoRoot);
    await assertNoLinks(repoRoot);
    return withGestureLock(dataFolder, () => work(dataFolder));
  });
}

const fraction = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);
const mean = (values: readonly number[]): number =>
  fraction(
    values.reduce((sum, value) => sum + value, 0),
    values.length,
  );

/**
 * The side whose pose wrist is nearest the hand and that distance in shoulder widths: what
 * `armSample` chooses by, here without its cut-off, which the pilot is there to check.
 */
function nearestWrist(
  hand: HandFrame,
  pose: PoseFrame,
  aspect: number,
): { side: 'left' | 'right'; distance: number } | null {
  const wrist = hand.image[0];
  const left = pose.image[POSE.LEFT_SHOULDER];
  const right = pose.image[POSE.RIGHT_SHOULDER];
  if (!wrist || !left || !right) return null;
  const width = Math.hypot((left.x - right.x) * aspect, left.y - right.y);
  const distanceTo = (index: number): number => {
    const point = pose.image[index];
    return point
      ? Math.hypot((point.x - wrist.x) * aspect, point.y - wrist.y) / width
      : Number.POSITIVE_INFINITY;
  };
  const distances = [distanceTo(POSE.LEFT_WRIST), distanceTo(POSE.RIGHT_WRIST)] as const;
  const distance = Math.min(...distances);
  return Number.isFinite(distance)
    ? { side: distances[0] <= distances[1] ? 'left' : 'right', distance }
    : null;
}

const MIN_DISTANCE_EDGES = [0.1, 0.25, 0.5];

function shouldersSeen(pose: PoseFrame | null): boolean {
  return [POSE.LEFT_SHOULDER, POSE.RIGHT_SHOULDER].every((index) => {
    const shoulder = pose?.image[index];
    return shoulder !== undefined && (shoulder.visibility ?? 1) >= 0.5;
  });
}

/** Mean distance between the main hand and the other hand of one person showing the same pose. */
function handSideFeatureDistance(takes: readonly Take[]): number {
  const groups = new Map<string, { main: Float64Array[]; other: Float64Array[] }>();
  for (const take of takes) {
    if (take.task !== 'pose') continue;
    const key = `${take.participant}/${take.session}/${take.label}`;
    const group = groups.get(key) ?? { main: [], other: [] };
    group[take.hand].push(...buildPoseSamples([take], { augment: false }).map(({ x }) => x));
    groups.set(key, group);
  }
  const center = (rows: readonly Float64Array[]): number[] =>
    Array.from(rows[0] ?? [], (_, column) => mean(rows.map((row) => row[column] ?? 0)));
  return mean(
    [...groups.values()]
      .filter(({ main, other }) => main.length > 0 && other.length > 0)
      .map(({ main, other }) => {
        const otherCenter = center(other);
        return Math.hypot(
          ...center(main).map((value, column) => value - (otherCenter[column] ?? 0)),
        );
      }),
  );
}

export function runGesturePilot(repoRoot: string) {
  return runner(repoRoot, async (dataFolder) => {
    const loaded = await readSessions(dataFolder, 'pilot');
    const takes = loaded.sessions.flatMap((session) => session.takes);
    const frames = takes.flatMap((take) => take.frames.map((frame) => ({ take, ...frame })));
    const nearest = frames.flatMap(({ take, hand, pose }) => {
      const found = hand && pose ? nearestWrist(hand, pose, take.aspect) : null;
      return hand && found ? [{ ...found, label: sideForHand(hand.handedness) }] : [];
    });
    const minDistanceBins = new Array<number>(MIN_DISTANCE_EDGES.length + 1).fill(0);
    for (const { distance } of nearest) {
      const bin = MIN_DISTANCE_EDGES.filter((edge) => distance > edge).length;
      minDistanceBins[bin] = (minDistanceBins[bin] ?? 0) + 1;
    }
    const poses = frames.flatMap(({ take, t, hand }) =>
      take.task === 'pose' && hand && t >= 500
        ? [classifyHand(hand.world, pinchRatio(hand.world) < PINCH_ON) === take.label]
        : [],
    );
    const motionTakes = takes.filter((take) => take.task === 'motion');
    const positives = buildMotionSamples(motionTakes).filter((sample) => sample.label !== 'none');
    const rightSwipes = positives.filter((sample) => sample.label === 'swipeRight');
    return {
      takes: takes.length,
      hzMedian: median(takes.map((take) => take.hz)),
      latencyMedianMs: median(takes.map((take) => take.latencyMs)),
      largestPostBytes: loaded.largestLineBytes,
      handSeenFraction: fraction(frames.filter(({ hand }) => hand).length, frames.length),
      shouldersSeenFraction: fraction(
        frames.filter(({ pose }) => shouldersSeen(pose)).length,
        frames.length,
      ),
      armSeenFraction: fraction(
        frames.filter(({ take, hand, pose }) => armSample(hand, pose, take.aspect)).length,
        frames.length,
      ),
      minDistanceEdges: MIN_DISTANCE_EDGES,
      minDistanceBins,
      sideAgreementFraction: fraction(
        nearest.filter(({ side, label }) => side === label).length,
        nearest.length,
      ),
      rulesLabelAgreementFraction: fraction(poses.filter(Boolean).length, poses.length),
      swipeRightPositiveWxFraction: fraction(
        rightSwipes.filter((sample) => (sample.x[0] ?? 0) > 0).length,
        rightSwipes.length,
      ),
      handSideFeatureDistance: handSideFeatureDistance(takes),
      positiveWindowsPerMotionTake: fraction(positives.length, motionTakes.length),
      invalidLines: loaded.invalidLineCount,
    };
  });
}

/** The registered plan first: without one, no recording is read. */
async function loadRegistered(repoRoot: string, dataFolder: string) {
  const registered = await readRegisteredPlan(repoRoot);
  const loaded = await readSessions(dataFolder, 'raw');
  const takes = validSessions(loaded.sessions).flatMap((session) => session.takes);
  return {
    registered,
    loaded,
    takes,
    participants: eligibleParticipants(takes, registered.plan.minSessionsPerPerson),
    dataHash: hashLines(loaded.rawLines),
  };
}

export function runGesturePrepare(repoRoot: string) {
  return runner(repoRoot, async (dataFolder) => {
    const { registered, loaded, takes, participants, dataHash } = await loadRegistered(
      repoRoot,
      dataFolder,
    );
    if (participants.length !== PLAN_PEOPLE) {
      throw new RangeError('Preparation requires five participants with enough valid sessions.');
    }
    for (const index of participants.keys()) {
      const fold = lopoFold(takes, participants, index, dataHash, registered.commit);
      await writeFoldToData(dataFolder, fold.input);
    }
    const all = buildTrainingFold(takes, participants, 'all', dataHash, registered.commit);
    await writeFoldToData(dataFolder, all.input);
    return {
      foldsWritten: PLAN_PEOPLE + 1,
      invalidSessions: loaded.invalidSessionCount,
      invalidLines: loaded.invalidLineCount,
    };
  });
}

export function runGestureEval(repoRoot: string) {
  return runner(repoRoot, async (dataFolder) => {
    const started = performance.now();
    const { registered, loaded, takes, participants, dataHash } = await loadRegistered(
      repoRoot,
      dataFolder,
    );
    const torchByFold = new Map<number, LoadedTorchExport[]>();
    if (participants.length === PLAN_PEOPLE) {
      for (const index of participants.keys()) {
        const fold = lopoFold(takes, participants, index, dataHash, registered.commit);
        const meta = await checkPreparedFold(dataFolder, fold);
        torchByFold.set(index, await readTorchExportsForFold(dataFolder, meta, fold));
      }
    }
    const result = evaluateLopo({
      takes,
      rawLines: loaded.rawLines,
      plan: registered.plan,
      planFile: registered.file,
      planCommit: registered.commit,
      torchByFold,
    });
    const runtimeSeconds = (performance.now() - started) / 1000;
    await writeEvaluationReport(repoRoot, result, {
      invalidSessions: loaded.invalidSessionCount,
      runtimeSeconds,
    });
    const exports = [...torchByFold.values()].flat();
    return {
      verdict: result.verdict,
      winner: result.winner,
      planFile: result.planFile,
      planCommit: result.planCommit,
      dataHash: result.dataHash,
      seeds: SEEDS,
      invalidSessions: loaded.invalidSessionCount,
      torchVersions: [...new Set(exports.map((entry) => entry.torch))],
      devices: [...new Set(exports.map((entry) => entry.device))],
      latencyMedianMs: result.latencyMedianMs,
      stabilityMacroF1: result.stability.map(({ name, people }) => ({
        name,
        people: Object.fromEntries(
          Object.entries(people).map(([letter, score]) => [letter, score.macroF1]),
        ),
      })),
      runtimeSeconds: Math.round(runtimeSeconds),
    };
  });
}

export function runGestureExport(repoRoot: string) {
  return runner(repoRoot, async (dataFolder) => {
    const { registered, takes, participants, dataHash } = await loadRegistered(
      repoRoot,
      dataFolder,
    );
    const decision = await readEvaluationDecision(repoRoot);
    if (
      decision.dataHash !== dataHash ||
      decision.planCommit !== registered.commit ||
      decision.planFile !== registered.file
    ) {
      throw new RangeError('The evaluation is stale for the current gesture data or plan.');
    }
    const all = buildTrainingFold(takes, participants, 'all', dataHash, registered.commit);
    const meta = await checkPreparedFold(dataFolder, all);
    const exports = [decision.winner.pose, decision.winner.motion].some(
      (winner) => winner !== false && winner.endsWith('.torch'),
    )
      ? await readTorchExportsForFold(dataFolder, meta, all)
      : [];
    await writeGestureModel(repoRoot, buildGestureModel(decision, all, exports));
    return { adopted: decision.adopted, dataHash, planCommit: registered.commit };
  });
}
