import { z } from 'zod';
import raw from '../../content/teacher-tips.json';

// What the teacher says at each step of a demonstration (`src/content/teacher-tips.json`):
// { experimentId: { guideStepId: { how, caution?, tip? } } }, each text in vi and en.

const TextSchema = z.object({ vi: z.string().min(1), en: z.string().min(1) });
const StepTipsSchema = z.object({
  how: TextSchema,
  caution: TextSchema.optional(),
  tip: TextSchema.optional(),
});
export const TeacherTipsSchema = z.record(z.string(), z.record(z.string(), StepTipsSchema));

export type TeacherTips = z.infer<typeof TeacherTipsSchema>;
export type StepTips = z.infer<typeof StepTipsSchema>;

export const teacherTips: TeacherTips = TeacherTipsSchema.parse(raw);

/** The tips of one step, or undefined (the caller falls back to the guide step's own text). */
export function tipsFor(
  tips: TeacherTips,
  experimentId: string,
  stepId: string,
): StepTips | undefined {
  return tips[experimentId]?.[stepId];
}

/** What is said at a step, per language: how, then caution, then tip. */
export function spokenFor(tips: StepTips, language: 'vi' | 'en'): string {
  return [tips.how, tips.caution, tips.tip]
    .filter((t): t is z.infer<typeof TextSchema> => t !== undefined)
    .map((t) => t[language])
    .join(' ');
}
