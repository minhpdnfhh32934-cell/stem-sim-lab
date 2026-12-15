import { buildMotionSamples, buildPoseSamples } from '../../src/input/hand/learn/samples';
import {
  buildTrainingFold,
  buildGestureModelForExport,
  evaluateLopo,
  hashLines,
} from '../../src/input/hand/learn/evaluate';
import { classifyHand, pinchRatio } from '../../src/input/hand/gestures';
import { validSessions } from '../../src/input/hand/learn/dataset';
import {
  assertMainCheckout,
  checkPreparedFold,
  readEvaluationDecision,
  readPilotSessions,
  readRegisteredPlan,
  readSessions,
  readTorchExportFile,
  readTorchExportsForFold,
  writeEvaluationArtifacts,
  writeFoldToData,
  writeGestureModel,
} from './io';

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return ((sorted[middle - 1] ?? sorted[middle] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function takeKey(participant: string, session: number, take: number): string {
  return `${participant}/${session}/${take}`;
}

export async function runGesturePilot(
  repoRoot: string,
): Promise<Record<string, number | number[]>> {
  const dataFolder = await assertMainCheckout(repoRoot);
  const loaded = await readPilotSessions(dataFolder);
  const takes = loaded.sessions.flatMap((session) => session.takes);
  const frames = takes.flatMap((take) => take.frames.map((frame) => ({ take, frame })));
  const handFrames = frames.filter(({ frame }) => frame.hand !== null);
  const shoulderFrames = frames.filter(
    ({ frame }) => frame.pose?.image[11] !== undefined && frame.pose.image[12] !== undefined,
  );
  const distances = handFrames.flatMap(({ frame }) =>
    frame.hand ? [pinchRatio(frame.hand.world)] : [],
  );
  const poseSamples = buildPoseSamples(takes, { augment: false });
  const motionSamples = buildMotionSamples(takes);
  const poseTakes = new Map(
    takes
      .filter((take) => take.task === 'pose')
      .map((take) => [takeKey(take.participant, take.session, take.n), take]),
  );
  const posePairs = new Map<string, { main: Float64Array[]; other: Float64Array[] }>();
  for (const sample of poseSamples) {
    const take = poseTakes.get(takeKey(sample.participant, sample.session, sample.takeN));
    if (!take) continue;
    const group = `${take.participant}/${take.session}/${take.label}`;
    const pair = posePairs.get(group) ?? { main: [], other: [] };
    pair[take.hand].push(sample.x);
    posePairs.set(group, pair);
  }
  let featureDistanceSum = 0;
  let featureDistanceCount = 0;
  for (const pair of posePairs.values()) {
    const main = pair.main[0];
    const other = pair.other[0];
    if (!main || !other) continue;
    let squareSum = 0;
    for (let index = 0; index < main.length; index++) {
      squareSum += ((main[index] ?? 0) - (other[index] ?? 0)) ** 2;
    }
    featureDistanceSum += Math.sqrt(squareSum);
    featureDistanceCount++;
  }
  let sideAgreement = 0;
  let handCount = 0;
  let labelAgreement = 0;
  let poseHandCount = 0;
  for (const session of loaded.sessions) {
    if (!session.header) continue;
    for (const take of session.takes) {
      for (const frame of take.frames) {
        if (frame.hand) {
          const expected =
            take.hand === 'main'
              ? session.header.mainHand
              : session.header.mainHand === 'left'
                ? 'right'
                : 'left';
          if (frame.hand.handedness.toLowerCase() === expected) sideAgreement++;
          handCount++;
        }
        if (take.task === 'pose' && frame.hand && frame.t >= 500) {
          poseHandCount++;
          const predicted = classifyHand(frame.hand.world, pinchRatio(frame.hand.world) < 0.25);
          if (predicted === take.label) labelAgreement++;
        }
      }
    }
  }
  const windows = new Map<string, number>();
  for (const sample of motionSamples) {
    if (sample.label !== 'none') {
      const id = takeKey(sample.participant, sample.session, sample.takeN);
      windows.set(id, (windows.get(id) ?? 0) + 1);
    }
  }
  const motionTakeIds = takes
    .filter((take) => take.task === 'motion')
    .map((take) => takeKey(take.participant, take.session, take.n));
  const positiveWindowMean =
    motionTakeIds.length === 0
      ? 0
      : motionTakeIds.reduce((sum, id) => sum + (windows.get(id) ?? 0), 0) / motionTakeIds.length;
  const rightSwipes = motionSamples.filter((sample) => sample.label === 'swipeRight');
  const maxLineBytes = loaded.rawLines.reduce(
    (max, line) => Math.max(max, Buffer.byteLength(line, 'utf8')),
    0,
  );
  const minDistanceBins = [0, 0, 0, 0];
  for (const distance of distances) {
    const bin = distance < 0.1 ? 0 : distance < 0.2 ? 1 : distance < 0.3 ? 2 : 3;
    minDistanceBins[bin] = (minDistanceBins[bin] ?? 0) + 1;
  }
  return {
    hzMedian: median(takes.map((take) => take.hz)),
    latencyMedianMs: median(takes.map((take) => take.latencyMs)),
    largestPostBytes: maxLineBytes,
    handSeenFraction: frames.length === 0 ? 0 : handFrames.length / frames.length,
    shouldersSeenFraction: frames.length === 0 ? 0 : shoulderFrames.length / frames.length,
    minDistanceBins,
    labelAgreementFraction: poseHandCount === 0 ? 0 : labelAgreement / poseHandCount,
    sideAgreementFraction: handCount === 0 ? 0 : sideAgreement / handCount,
    swipeRightPositiveWxFraction:
      rightSwipes.length === 0
        ? 0
        : rightSwipes.filter((sample) => (sample.x[0] ?? 0) > 0).length / rightSwipes.length,
    leftRightFeatureDistance:
      featureDistanceCount === 0 ? 0 : featureDistanceSum / featureDistanceCount,
    positiveWindowsPerMotionTake: positiveWindowMean,
    invalidLines: loaded.invalidLineCount,
  };
}

export async function runGesturePrepare(repoRoot: string): Promise<Record<string, number>> {
  const dataFolder = await assertMainCheckout(repoRoot);
  const plan = await readRegisteredPlan(repoRoot);
  const loaded = await readSessions(dataFolder);
  const sessions = validSessions(loaded.sessions);
  const participants = [
    ...new Set(
      sessions
        .map((session) => session.header?.participant)
        .filter((person): person is string => person !== undefined),
    ),
  ].sort();
  const eligible = participants.filter(
    (participant) =>
      sessions.filter((session) => session.header?.participant === participant).length >=
      plan.plan.minSessionsPerPerson,
  );
  if (eligible.length !== plan.plan.minPeople || eligible.length !== 5) {
    throw new RangeError('Preparation requires five participants with enough valid sessions.');
  }
  const takes = sessions.flatMap((session) => session.takes);
  const dataHash = hashLines(loaded.rawLines);
  for (const [fold, heldOut] of eligible.entries()) {
    const training = eligible.filter((participant) => participant !== heldOut);
    const prepared = buildTrainingFold(takes, training, fold, dataHash, plan.commit, heldOut);
    await writeFoldToData(dataFolder, prepared.input);
  }
  const all = buildTrainingFold(takes, eligible, 'all', dataHash, plan.commit);
  await writeFoldToData(dataFolder, all.input);
  return {
    validSessions: sessions.length,
    invalidSessions: loaded.invalidSessionCount,
    invalidLines: loaded.invalidLineCount,
    foldsWritten: 6,
  };
}

export async function runGestureEval(repoRoot: string): Promise<Record<string, unknown>> {
  const dataFolder = await assertMainCheckout(repoRoot);
  const started = performance.now();
  try {
    const registered = await readRegisteredPlan(repoRoot);
    const loaded = await readSessions(dataFolder);
    const sessions = validSessions(loaded.sessions);
    const participants = [
      ...new Set(
        sessions
          .map((session) => session.header?.participant)
          .filter((person): person is string => person !== undefined),
      ),
    ].sort();
    const eligible = participants.filter(
      (participant) =>
        sessions.filter((session) => session.header?.participant === participant).length >=
        registered.plan.minSessionsPerPerson,
    );
    const takes = sessions
      .filter((session) => eligible.includes(session.header?.participant ?? ''))
      .flatMap((session) => session.takes);
    const dataHash = hashLines(loaded.rawLines);
    const torchByFold = new Map<number, Awaited<ReturnType<typeof readTorchExportsForFold>>>();
    if (eligible.length === 5) {
      for (const [fold, heldOut] of eligible.entries()) {
        const training = eligible.filter((participant) => participant !== heldOut);
        const prepared = buildTrainingFold(
          takes,
          training,
          fold,
          dataHash,
          registered.commit,
          heldOut,
        );
        const meta = await checkPreparedFold(dataFolder, prepared);
        if (meta.dataHash !== dataHash || meta.planCommit !== registered.commit) {
          throw new RangeError('Prepared gesture fold does not match this evaluation.');
        }
        torchByFold.set(fold, await readTorchExportsForFold(dataFolder, meta, prepared));
      }
    }
    const result = evaluateLopo({
      takes,
      validParticipants: eligible,
      rawLines: loaded.rawLines,
      plan: registered.plan,
      planFile: registered.file,
      planCommit: registered.commit,
      torchByFold,
      invalidSessionCount: loaded.invalidSessionCount,
    });
    await writeEvaluationArtifacts(dataFolder, repoRoot, result);
    const latencyMedianMsByPerson: Record<string, number> = {};
    for (const participant of eligible) {
      const letter = result.mapping[participant];
      if (letter) {
        latencyMedianMsByPerson[letter] = median(
          sessions
            .filter((session) => session.header?.participant === participant)
            .flatMap((session) => session.takes.map((take) => take.latencyMs)),
        );
      }
    }
    const exports = [...torchByFold.values()].reduce<
      Awaited<ReturnType<typeof readTorchExportsForFold>>
    >((all, foldExports) => all.concat(foldExports), []);
    const stabilityByPerson: Record<string, Record<string, number>> = {};
    for (const candidate of result.stability) {
      const scores: Record<string, number> = {};
      for (const [participant, score] of Object.entries(candidate.people)) {
        const letter = result.mapping[participant];
        if (letter) scores[letter] = score.macroF1;
      }
      stabilityByPerson[candidate.name] = scores;
    }
    return {
      verdict: result.verdict,
      planFile: result.planFile,
      planCommit: result.planCommit,
      dataHash: result.dataHash,
      torchVersions: [...new Set(exports.map((entry) => entry.torch))],
      devices: [...new Set(exports.map((entry) => entry.device))],
      latencyMedianMsByPerson,
      stabilityByPerson,
      handSideMacroF1: result.handSideMacroF1,
      ruleChangeProposed: result.ruleChangeProposed,
      classifierMsPerFrame: result.classifierMsPerFrame,
      runtimeSeconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    };
  } catch {
    throw new Error('Gesture evaluation failed; participant details were suppressed.');
  }
}

export async function runGestureExport(repoRoot: string): Promise<Record<string, unknown>> {
  const dataFolder = await assertMainCheckout(repoRoot);
  try {
    const registered = await readRegisteredPlan(repoRoot);
    const loaded = await readSessions(dataFolder);
    const sessions = validSessions(loaded.sessions);
    const participants = [
      ...new Set(
        sessions
          .map((session) => session.header?.participant)
          .filter((person): person is string => person !== undefined),
      ),
    ].sort();
    const eligible = participants.filter(
      (participant) =>
        sessions.filter((session) => session.header?.participant === participant).length >=
        registered.plan.minSessionsPerPerson,
    );
    if (eligible.length !== 5)
      throw new RangeError('Export requires five participants with enough valid sessions.');
    const takes = sessions
      .filter((session) => eligible.includes(session.header?.participant ?? ''))
      .flatMap((session) => session.takes);
    const dataHash = hashLines(loaded.rawLines);
    const decision = await readEvaluationDecision(dataFolder);
    if (decision.dataHash !== dataHash || decision.planCommit !== registered.commit) {
      throw new RangeError('Evaluation result is stale for the current gesture data or plan.');
    }
    if (!decision.adopted.pose && decision.adopted.motion === false) {
      throw new RangeError('No gesture candidate was adopted.');
    }
    const all = buildTrainingFold(takes, eligible, 'all', dataHash, registered.commit);
    const meta = await checkPreparedFold(dataFolder, all);
    const torchExports = [];
    if (decision.winner.pose === 'pose.mlp.torch') {
      torchExports.push(await readTorchExportFile(dataFolder, meta, 'pose-mlp', 1, all.poseX));
    }
    if (decision.winner.motion === 'motion.gru.torch') {
      torchExports.push(
        await readTorchExportFile(dataFolder, meta, 'motion-gru', 1, all.sequenceX),
      );
    }
    const model = buildGestureModelForExport(decision, all, torchExports);
    await writeGestureModel(dataFolder, model);
    return { exported: true, adopted: decision.adopted, dataHash, planCommit: registered.commit };
  } catch {
    throw new Error('Gesture export failed; participant details were suppressed.');
  }
}
