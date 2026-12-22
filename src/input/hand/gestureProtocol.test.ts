import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  IDLE_LABELS,
  MAX_BODY,
  MAX_FRAMES,
  MEDIAPIPE_VERSION,
  MOTION_LABELS,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
} from './gestureProtocol';
import type { HandPose } from './types';

describe('gesture protocol constants', () => {
  it('uses the protocol labels and task labels in order', () => {
    const handPoseLabels: HandPose[] = [...POSE_LABELS];
    expect(handPoseLabels).toEqual(POSE_LABELS);
    expect(POSE_LABELS).toEqual(['pinch', 'grab', 'point', 'open', 'none']);
    expect(MOTION_LABELS).toEqual(['push', 'pull', 'swipeLeft', 'swipeRight', 'raise', 'none']);
    expect(MOTION_TASK_LABELS).toEqual(MOTION_LABELS.slice(0, -1));
    expect(IDLE_LABELS).toEqual(['idle.talk', 'idle.desk', 'idle.free', 'idle.use']);
  });

  it('records Protocol 1 timing and repetition counts', () => {
    expect(PROTOCOL_1).toEqual({
      pose: {
        durationMs: 8000,
        repetitions: 3,
        mainHandRepetitions: 2,
        otherHandRepetitions: 1,
      },
      motion: {
        durationMs: 3000,
        repetitions: 10,
        mainHandRepetitions: 8,
        otherHandRepetitions: 2,
        cueMs: 1200,
      },
      idle: { durationMs: 15000, repetitions: 4 },
    });
  });

  it('pins recorder data limits and the installed MediaPipe version', () => {
    expect(MAX_FRAMES).toBe(1000);
    expect(MAX_BODY).toBe(2 * 1024 * 1024);
    const packageJson = JSON.parse(
      readFileSync(
        resolve(process.cwd(), 'node_modules/@mediapipe/tasks-vision/package.json'),
        'utf8',
      ),
    ) as { version: string };
    expect(MEDIAPIPE_VERSION).toBe(packageJson.version);
  });

  it('finds module specifiers in every import form, multi-line included', () => {
    const source = [
      "import {\n  t,\n} from '../../app/i18n';",
      "import 'side-effect';",
      "const lazy = import('./lazy');",
      'export { x } from "./re-export";',
    ].join('\n');
    expect(moduleSpecifiers(source)).toEqual([
      '../../app/i18n',
      './re-export',
      'side-effect',
      './lazy',
    ]);
  });

  it('keeps Vite imported modules free of aliases, i18n, and recorder markers', () => {
    for (const file of ['src/input/hand/gestureProtocol.ts', 'src/input/hand/dev/schema.ts']) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8');
      for (const specifier of moduleSpecifiers(source)) {
        expect(specifier, file).not.toMatch(/i18n/i);
        expect(specifier.startsWith('@/'), `${file}: ${specifier}`).toBe(false);
        expect(specifier.startsWith('.') || specifier === 'zod', `${file}: ${specifier}`).toBe(
          true,
        );
      }
      expect(source).not.toContain('simlab-gesture-recorder');
      expect(source).not.toContain('/__simlab/gestures');
    }
  });
});

// `from '…'`, `import '…'` and `import('…')`, wherever they sit (a multi-line import ends in `from`).
function moduleSpecifiers(source: string): string[] {
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]/g,
  ];
  return patterns.flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => match[1] ?? ''),
  );
}
