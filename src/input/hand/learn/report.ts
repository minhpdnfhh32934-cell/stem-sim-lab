import { createHash } from 'node:crypto';
import { rng } from '../../../biology/genetics/stats';
import { MOTION_LABELS, MOTION_TASK_LABELS, POSE_LABELS } from '../gestureProtocol';
import type { EvaluationResult, CandidateMetrics, PersonMetrics } from './evaluate';

export interface PublicEvaluation {
  verdict: string;
  planFile: string;
  planCommit: string;
  dataHash: string;
  adopted: EvaluationResult['adopted'];
  winner: EvaluationResult['winner'];
  invalidSessionCount: number;
  pose: Array<{
    name: string;
    people: Record<string, Omit<PersonMetrics, 'mainHandConfusion' | 'otherHandConfusion'>>;
  }>;
  motion: Array<{
    name: string;
    people: Record<string, Omit<PersonMetrics, 'mainHandConfusion' | 'otherHandConfusion'>>;
  }>;
  stability: Array<{
    name: string;
    people: Record<string, Omit<PersonMetrics, 'mainHandConfusion' | 'otherHandConfusion'>>;
  }>;
  handSideMacroF1: EvaluationResult['handSideMacroF1'];
  ruleChangeProposed: boolean;
  classifierMsPerFrame: number;
}

export function anonymousSeed(lines: readonly string[]): number {
  const hex = createHash('sha256')
    .update(`anon:${[...lines].sort().join('\n')}`)
    .digest('hex')
    .slice(0, 8);
  return Number.parseInt(hex, 16);
}

export function anonymizeParticipants(
  participants: readonly string[],
  lines: readonly string[],
): Record<string, string> {
  const ordered = [...participants].sort();
  const random = rng(anonymousSeed(lines));
  for (let index = ordered.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [ordered[index], ordered[other]] = [ordered[other] ?? '', ordered[index] ?? ''];
  }
  return Object.fromEntries(
    ordered.map((participant, index) => [participant, String.fromCharCode(65 + index)]),
  );
}

function publicCandidates(
  candidates: readonly CandidateMetrics[],
  mapping: Readonly<Record<string, string>>,
): PublicEvaluation['pose'] {
  return candidates.map((candidate) => {
    const people: Record<string, PersonMetrics> = {};
    for (const [participant, score] of Object.entries(candidate.people)) {
      const letter = mapping[participant];
      if (!letter) throw new RangeError('Evaluation has no anonymous label for a scored person.');
      people[letter] = {
        macroF1: score.macroF1,
        falsePerMinute: score.falsePerMinute,
        ...(score.pinchRecall === undefined ? {} : { pinchRecall: score.pinchRecall }),
        confusion: score.confusion,
        ...(score.noHandFraction === undefined ? {} : { noHandFraction: score.noHandFraction }),
        minutes: score.minutes,
        trueSupport: score.trueSupport,
      };
    }
    return { name: candidate.name, people };
  });
}

export function toPublicEvaluation(result: EvaluationResult): PublicEvaluation {
  return {
    verdict: result.verdict,
    planFile: result.planFile,
    planCommit: result.planCommit,
    dataHash: result.dataHash,
    adopted: result.adopted,
    winner: result.winner,
    invalidSessionCount: result.invalidSessionCount,
    pose: publicCandidates(result.pose, result.mapping),
    motion: publicCandidates(result.motion, result.mapping),
    stability: publicCandidates(result.stability, result.mapping),
    handSideMacroF1: result.handSideMacroF1,
    ruleChangeProposed: result.ruleChangeProposed,
    classifierMsPerFrame: result.classifierMsPerFrame,
  };
}

function metricTable(
  candidates: readonly CandidateMetrics[],
  mapping: Readonly<Record<string, string>>,
): string[] {
  const lines = [
    '| Candidate | Person | Macro-F1 | False/min | Pinch recall | No-hand fraction |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
  ];
  for (const candidate of candidates) {
    for (const [participant, metrics] of Object.entries(candidate.people)) {
      const person = mapping[participant];
      if (!person) throw new RangeError('Evaluation has no anonymous label for a scored person.');
      lines.push(
        `| ${candidate.name} | ${person} | ${metrics.macroF1.toFixed(3)} | ${metrics.falsePerMinute.toFixed(3)} | ${metrics.pinchRecall === undefined ? '—' : metrics.pinchRecall.toFixed(3)} | ${metrics.noHandFraction === undefined ? '—' : metrics.noHandFraction.toFixed(3)} |`,
      );
    }
  }
  return lines;
}

function confusionTables(
  candidates: readonly CandidateMetrics[],
  mapping: Readonly<Record<string, string>>,
  actualLabels: readonly string[],
  predictedLabels: readonly string[],
): string[] {
  const lines: string[] = [];
  for (const candidate of candidates) {
    for (const [participant, metrics] of Object.entries(candidate.people)) {
      const person = mapping[participant];
      if (!person) throw new RangeError('Evaluation has no anonymous label for a scored person.');
      lines.push(
        `### ${candidate.name} · ${person}`,
        '',
        `| Actual \\ Predicted | ${predictedLabels.join(' | ')} |`,
        `| --- | ${predictedLabels.map(() => '---:').join(' | ')} |`,
      );
      for (const [actual, label] of actualLabels.entries()) {
        const row = metrics.confusion[actual] ?? [];
        lines.push(
          `| ${label} | ${predictedLabels.map((_, predicted) => row[predicted] ?? 0).join(' | ')} |`,
        );
      }
      lines.push('');
    }
  }
  return lines;
}

export function generateGestureReport(result: EvaluationResult): string {
  const block = {
    planFile: result.planFile,
    planCommit: result.planCommit,
    dataHash: result.dataHash,
    adopted: result.adopted,
    winner: result.winner,
  };
  return [
    '# Gesture evaluation',
    '',
    `Verdict: ${result.verdict}.`,
    '',
    `Plan: ${result.planFile} (${result.planCommit})`,
    `Data hash: ${result.dataHash}`,
    `Invalid sessions excluded: ${result.invalidSessionCount}`,
    '',
    'Scores are shown by anonymous person. A candidate is adopted only when it clears every registered bar for every held-out person. The all-person rule and the 0.03 complexity margin limit lucky wins across multiple candidates.',
    '',
    '## Pose',
    '',
    ...metricTable(result.pose, result.mapping),
    '',
    '## Pose confusion matrices',
    '',
    ...confusionTables(result.pose, result.mapping, POSE_LABELS, POSE_LABELS),
    '## Motion',
    '',
    ...metricTable(result.motion, result.mapping),
    '',
    '## Motion confusion matrices',
    '',
    ...confusionTables(result.motion, result.mapping, MOTION_TASK_LABELS, MOTION_LABELS),
    '## Stability seeds 2–3',
    '',
    ...metricTable(result.stability, result.mapping),
    '',
    '## Pooled main-hand and other-hand macro-F1',
    '',
    '| Candidate | Main hand | Other hand |',
    '| --- | ---: | ---: |',
    ...result.handSideMacroF1.map(
      (entry) =>
        `| ${entry.candidate} | ${entry.mainHand.toFixed(3)} | ${entry.otherHand.toFixed(3)} |`,
    ),
    '',
    `Classifier time: ${result.classifierMsPerFrame.toFixed(4)} ms/frame in Node.`,
    result.ruleChangeProposed
      ? 'The tuned pinch rules clear the registered pose bar against shipped rules; this is a separate proposed change.'
      : 'The tuned pinch rules do not clear the registered pose bar against shipped rules.',
    '',
    '## Result',
    '',
    `Pose: ${result.adopted.pose || 'none'}.`,
    `Motion: ${result.adopted.motion}.`,
    '',
    '```json',
    JSON.stringify(block, null, 2),
    '```',
    '',
  ].join('\n');
}

export function serializePublicEvaluation(result: EvaluationResult): string {
  return `${JSON.stringify(toPublicEvaluation(result), null, 2)}\n`;
}
