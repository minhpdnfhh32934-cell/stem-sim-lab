import { MOTION_LABELS, MOTION_TASK_LABELS, POSE_LABELS } from '../gestureProtocol';
import type { EvaluationResult } from './evaluate';
import {
  addConfusions,
  type CandidateMetrics,
  type PersonMetrics,
  type PoseMetrics,
} from './metrics';

type Scores = readonly CandidateMetrics<PersonMetrics | PoseMetrics>[];

function table(header: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(header), line(header.map(() => '---')), ...rows.map(line), ''];
}

/** Coarse on purpose: "0.083 a minute" or "29 of 30" tells how many sessions a person recorded. */
function metricTable(candidates: Scores): string[] {
  return table(
    ['Candidate', 'Person', 'Macro-F1', 'False/min', 'Pinch recall', 'No-hand fraction'],
    candidates.flatMap(({ name, people }) =>
      Object.entries(people).map(([person, metrics]) => [
        name,
        person,
        metrics.macroF1.toFixed(2),
        metrics.falsePerMinute.toFixed(1),
        'pinchRecall' in metrics ? metrics.pinchRecall.toFixed(2) : '—',
        'noHandFraction' in metrics ? metrics.noHandFraction.toFixed(2) : '—',
      ]),
    ),
  );
}

/** Shares of each row, not counts: the counts tell how many sessions and takes a person recorded. */
function confusionTables(
  candidates: Scores,
  actualLabels: readonly string[],
  predictedLabels: readonly string[],
): string[] {
  return candidates.flatMap(({ name, people }) =>
    Object.entries(people).flatMap(([person, { confusion }]) => [
      `### ${name} · ${person}`,
      '',
      ...table(
        ['Actual \\ Predicted', ...predictedLabels],
        actualLabels.map((label, actual) => {
          const row = confusion[actual] ?? [];
          const total = row.reduce((sum, value) => sum + value, 0);
          return [label, ...row.map((value) => (total ? (value / total).toFixed(2) : '—'))];
        }),
      ),
    ]),
  );
}

/** Motion takes are few: even the shares of one person would tell how many they recorded. */
function everybodyPooled(candidates: Scores): Scores {
  return candidates.map(({ name, people }) => {
    const scores = Object.values(people);
    const confusion = addConfusions(scores.map((score) => score.confusion));
    return {
      name,
      people: Object.fromEntries(
        scores.slice(0, 1).map((score) => ['everybody', { ...score, confusion }]),
      ),
    };
  });
}

/** The report ends with it; `gestures:export` reads it there and the model must agree with it. */
export function decisionBlock({
  planFile,
  planCommit,
  dataHash,
  adopted,
  winner,
}: EvaluationResult): string {
  return JSON.stringify({ planFile, planCommit, dataHash, adopted, winner }, null, 2);
}

export interface RunFacts {
  invalidSessions: number;
  runtimeSeconds: number;
}

function scoreSections(result: EvaluationResult): string[] {
  return [
    'Scores are rounded; the decision uses the exact ones.',
    '',
    '## Pose',
    '',
    ...metricTable(result.pose),
    '## Motion',
    '',
    ...metricTable(result.motion),
    '## Stability (seeds 2 and 3, never used for the decision)',
    '',
    ...metricTable(result.stability),
    '## Main hand and other hand, everybody pooled',
    '',
    ...table(
      ['Candidate', 'Main hand macro-F1', 'Other hand macro-F1'],
      result.handSideMacroF1.map(({ candidate, mainHand, otherHand }) => [
        candidate,
        mainHand.toFixed(3),
        otherHand.toFixed(3),
      ]),
    ),
    '## Pose confusion (share of each row)',
    '',
    ...confusionTables(result.pose, POSE_LABELS, POSE_LABELS),
    '## Motion confusion (share of each row, everybody pooled)',
    '',
    ...confusionTables(everybodyPooled(result.motion), MOTION_TASK_LABELS, MOTION_LABELS),
  ];
}

function scoreFacts(result: EvaluationResult): string[] {
  return [
    `- Classifier time in Node, all candidates averaged: pose ${result.classifierMsPerFrame.pose.toFixed(4)} ms a frame, motion ${result.classifierMsPerFrame.motion.toFixed(4)} ms a frame`,
    result.ruleChangeProposed
      ? '- The tuned pinch rules clear the pose bar against the shipped ones: a separate change to `gestures.ts` is proposed.'
      : '- The tuned pinch rules do not clear the pose bar against the shipped ones.',
  ];
}

export function generateGestureReport(result: EvaluationResult, run: RunFacts): string {
  const scored = result.pose.length > 0;
  return [
    '# Gesture evaluation',
    '',
    `Verdict: ${result.verdict}.`,
    '',
    `- Plan: ${result.planFile} (${result.planCommit})`,
    `- Data hash: ${result.dataHash}`,
    `- Invalid sessions left out: ${run.invalidSessions}`,
    `- Run time: ${run.runtimeSeconds.toFixed(0)} s`,
    '',
    'Each person is scored by models that never saw them, and is shown as a letter. A candidate is adopted only when it clears every registered bar for every person. Several candidates mean several chances of a lucky pass: the every-person rule and the margin a more complex model needs are the guard.',
    '',
    // Without enough people nothing was replayed: an empty table or "0 ms" would read as a result.
    ...(scored ? scoreSections(result) : []),
    '## Result',
    '',
    `- Pose: ${result.winner.pose || 'none'}`,
    `- Motion: ${result.winner.motion || 'none'}`,
    ...(scored ? scoreFacts(result) : []),
    '',
    '```json',
    decisionBlock(result),
    '```',
    '',
  ].join('\n');
}
