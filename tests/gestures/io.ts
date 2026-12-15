import { execFileSync } from 'node:child_process';
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { parseSessionDetailed, sessionValid } from '../../src/input/hand/learn/dataset';
import {
  parsePlanBlock,
  validatePlanRegistration,
  type GesturePlan,
  type EvaluationResult,
  type GestureModelFile,
  type TrainingFoldData,
} from '../../src/input/hand/learn/evaluate';
import {
  encodeFold,
  featuresHash,
  writeFold,
  type FoldMeta,
} from '../../src/input/hand/learn/folds';
import {
  generateGestureReport,
  serializePublicEvaluation,
} from '../../src/input/hand/learn/report';
import {
  loadTorchExport,
  type LoadedTorchExport,
  type TorchCandidate,
} from '../../src/input/hand/learn/torchFold';
import type { ParsedSession } from '../../src/input/hand/learn/dataset';

export interface SessionFiles {
  sessions: ParsedSession[];
  rawLines: string[];
  invalidLineCount: number;
  invalidSessionCount: number;
}

function safeFsError(message: string): RangeError {
  return new RangeError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingPath(error: unknown): boolean {
  return isRecord(error) && error.code === 'ENOENT';
}

export async function assertMainCheckout(repoRoot: string): Promise<string> {
  try {
    const entry = await lstat(join(repoRoot, '.git'));
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error();
  } catch {
    throw safeFsError('Gesture runners require a main checkout.');
  }
  return join(repoRoot, 'scripts', 'data', 'gesture_training');
}

export async function readSessions(
  dataFolder: string,
  source: 'raw' | 'pilot' = 'raw',
): Promise<SessionFiles> {
  let participantEntries;
  try {
    participantEntries = await readdir(join(dataFolder, source), { withFileTypes: true });
  } catch {
    throw safeFsError('Unable to read gesture sessions.');
  }
  const sessions: ParsedSession[] = [];
  const rawLines: string[] = [];
  let invalidLineCount = 0;
  for (const participant of participantEntries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    let files;
    try {
      files = await readdir(join(dataFolder, source, participant.name), { withFileTypes: true });
    } catch {
      throw safeFsError('Unable to read gesture sessions.');
    }
    for (const file of files
      .filter((entry) => entry.isFile() && /^S[1-3]\.jsonl$/.test(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name))) {
      let text;
      try {
        text = await readFile(join(dataFolder, source, participant.name, file.name), 'utf8');
      } catch {
        throw safeFsError('Unable to read gesture sessions.');
      }
      const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
      rawLines.push(...lines);
      const parsed = parseSessionDetailed(text);
      invalidLineCount += parsed.invalidLines.length;
      sessions.push(parsed);
    }
  }
  return {
    sessions,
    rawLines: rawLines.sort(),
    invalidLineCount,
    invalidSessionCount: sessions.filter((session) => !sessionValid(session)).length,
  };
}

export async function writeFoldToData(
  dataFolder: string,
  fold: TrainingFoldData['input'],
): Promise<FoldMeta> {
  try {
    return await writeFold(join(dataFolder, 'derived', 'features', `fold-${fold.fold}`), fold);
  } catch {
    throw safeFsError('Unable to write prepared gesture features.');
  }
}

function isFoldMeta(value: unknown): value is FoldMeta {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const meta = value as Partial<FoldMeta>;
  return (
    meta.format === 'simlab-gesture-features' &&
    meta.featureVersion === 1 &&
    (typeof meta.fold === 'number' || meta.fold === 'all') &&
    typeof meta.featuresHash === 'string' &&
    typeof meta.dataHash === 'string' &&
    typeof meta.planCommit === 'string'
  );
}

export async function checkPreparedFold(
  dataFolder: string,
  fold: TrainingFoldData,
): Promise<FoldMeta> {
  let value: unknown;
  try {
    value = JSON.parse(
      await readFile(
        join(dataFolder, 'derived', 'features', `fold-${fold.input.fold}`, 'meta.json'),
        'utf8',
      ),
    ) as unknown;
  } catch {
    throw safeFsError('Prepared gesture features are missing or invalid.');
  }
  if (
    !isFoldMeta(value) ||
    value.fold !== fold.input.fold ||
    value.featuresHash !== featuresHash(encodeFold(fold.input)) ||
    value.dataHash !== fold.input.dataHash ||
    value.planCommit !== fold.input.planCommit
  ) {
    throw safeFsError('Prepared gesture feature hash is stale.');
  }
  return value;
}

export async function readTorchExportFile(
  dataFolder: string,
  meta: FoldMeta,
  candidate: TorchCandidate,
  seed: number,
  trainingRows: readonly ArrayLike<number>[],
): Promise<LoadedTorchExport> {
  const expectedFile = `${candidate}.seed${seed}.json`;
  let json: unknown;
  try {
    json = JSON.parse(
      await readFile(
        join(dataFolder, 'derived', 'torch', `fold-${meta.fold}`, expectedFile),
        'utf8',
      ),
    ) as unknown;
  } catch {
    throw safeFsError('Required PyTorch gesture export is missing or invalid.');
  }
  let loaded: LoadedTorchExport;
  try {
    loaded = loadTorchExport(json, meta, trainingRows);
  } catch {
    throw safeFsError('PyTorch gesture export failed validation.');
  }
  if (loaded.candidate !== candidate || loaded.fold !== meta.fold || loaded.seed !== seed) {
    throw safeFsError('PyTorch gesture export does not match its file name.');
  }
  return loaded;
}

export async function readTorchExportsForFold(
  dataFolder: string,
  meta: FoldMeta,
  fold: TrainingFoldData,
): Promise<LoadedTorchExport[]> {
  const exports: LoadedTorchExport[] = [];
  for (const candidate of ['pose-mlp', 'motion-gru'] as const) {
    const rows = candidate === 'pose-mlp' ? fold.poseX : fold.sequenceX;
    for (const seed of [1, 2, 3]) {
      exports.push(await readTorchExportFile(dataFolder, meta, candidate, seed, rows));
    }
  }
  return exports;
}

export async function readRegisteredPlan(
  repoRoot: string,
): Promise<{ file: string; plan: GesturePlan; commit: string }> {
  let names: string[];
  try {
    names = await readdir(join(repoRoot, 'docs', 'gesture-eval'));
  } catch {
    throw safeFsError('No registered gesture evaluation plan is available.');
  }
  const name = names
    .filter((entry) => /^plan-v[1-9]\d*\.md$/.test(entry))
    .sort((a, b) => {
      const av = Number(/plan-v(\d+)/.exec(a)?.[1]);
      const bv = Number(/plan-v(\d+)/.exec(b)?.[1]);
      return av - bv;
    })
    .at(-1);
  if (!name) throw safeFsError('No registered gesture evaluation plan is available.');
  let markdown: string;
  try {
    markdown = await readFile(join(repoRoot, 'docs', 'gesture-eval', name), 'utf8');
  } catch {
    throw safeFsError('Unable to read the registered gesture evaluation plan.');
  }
  let plan: GesturePlan;
  try {
    plan = parsePlanBlock(name, markdown);
  } catch {
    throw safeFsError('The registered gesture evaluation plan is invalid.');
  }
  let status: string;
  let commits: string[];
  const path = relative(repoRoot, join(repoRoot, 'docs', 'gesture-eval', name))
    .split(sep)
    .join('/');
  try {
    status = execFileSync('git', ['status', '--porcelain', '--', path], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    commits = execFileSync('git', ['log', '--format=%H', '--', path], {
      cwd: repoRoot,
      encoding: 'utf8',
    })
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    throw safeFsError('Unable to verify the registered gesture plan history.');
  }
  let commit: string;
  try {
    commit = validatePlanRegistration(name, plan, status, commits);
  } catch {
    throw safeFsError('The registered gesture plan is not committed exactly once.');
  }
  return { file: `docs/gesture-eval/${name}`, plan, commit };
}

export async function writeEvaluationArtifacts(
  dataFolder: string,
  repoRoot: string,
  result: EvaluationResult,
): Promise<void> {
  const markdown = generateGestureReport(result);
  const evaluation = serializePublicEvaluation(result);
  try {
    const docs = join(repoRoot, 'docs');
    const archive = join(docs, 'gesture-eval');
    await mkdir(archive, { recursive: true });
    const previous = join(docs, 'GESTURE_EVAL.md');
    let previousExists = true;
    try {
      await lstat(previous);
    } catch (error) {
      if (isMissingPath(error)) previousExists = false;
      else throw error;
    }
    if (previousExists) {
      const entries = await readdir(archive);
      const runs = entries.map((entry) => Number(/^run-(\d+)\.md$/.exec(entry)?.[1] ?? 0));
      await writeFile(
        join(archive, `run-${Math.max(0, ...runs) + 1}.md`),
        await readFile(previous, 'utf8'),
        'utf8',
      );
    }
    await mkdir(join(dataFolder, 'derived'), { recursive: true });
    await writeFile(previous, markdown, 'utf8');
    await writeFile(join(dataFolder, 'derived', 'eval.json'), evaluation, 'utf8');
  } catch {
    throw safeFsError('Unable to write gesture evaluation results.');
  }
}

export type ExportDecision = Pick<
  EvaluationResult,
  'adopted' | 'winner' | 'dataHash' | 'planFile' | 'planCommit'
>;

export async function readEvaluationDecision(dataFolder: string): Promise<ExportDecision> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(join(dataFolder, 'derived', 'eval.json'), 'utf8')) as unknown;
  } catch {
    throw safeFsError('Gesture evaluation result is missing or invalid.');
  }
  if (!isRecord(value)) {
    throw safeFsError('Gesture evaluation result is missing or invalid.');
  }
  const record = value;
  const adoptedValue = record.adopted;
  const winnerValue = record.winner;
  if (
    typeof record.dataHash !== 'string' ||
    typeof record.planFile !== 'string' ||
    typeof record.planCommit !== 'string' ||
    !isRecord(adoptedValue) ||
    !isRecord(winnerValue)
  ) {
    throw safeFsError('Gesture evaluation result is missing required fields.');
  }
  const adoptedPose = adoptedValue.pose;
  const adoptedMotion = adoptedValue.motion;
  const winnerPose = winnerValue.pose;
  const winnerMotion = winnerValue.motion;
  if (
    typeof adoptedPose !== 'boolean' ||
    (adoptedMotion !== false && adoptedMotion !== 'model' && adoptedMotion !== 'rule') ||
    (typeof winnerPose !== 'string' && winnerPose !== false) ||
    (typeof winnerMotion !== 'string' && winnerMotion !== false)
  ) {
    throw safeFsError('Gesture evaluation result has invalid adoption fields.');
  }
  return {
    adopted: { pose: adoptedPose, motion: adoptedMotion },
    winner: { pose: winnerPose, motion: winnerMotion },
    dataHash: record.dataHash,
    planFile: record.planFile,
    planCommit: record.planCommit,
  };
}

export async function writeGestureModel(
  dataFolder: string,
  model: GestureModelFile,
): Promise<void> {
  const path = join(dataFolder, '..', '..', '..', 'data', 'gesture_model.json');
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(model, null, 2)}\n`, 'utf8');
  } catch {
    throw safeFsError('Unable to write the generated gesture model.');
  }
}

export async function readPilotSessions(dataFolder: string): Promise<SessionFiles> {
  return readSessions(dataFolder, 'pilot');
}
