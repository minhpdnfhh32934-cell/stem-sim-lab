import { describe, expect, test } from 'vitest';
import { parsePlanBlock, validatePlanRegistration } from './plan';
import { PLAN } from './testData';

const FILE = 'docs/gesture-eval/plan-v1.md';
const markdown = (value: unknown) =>
  `Registered.\n\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\`\n`;

describe('registered evaluation plan', () => {
  test('reads the one json block', () => {
    expect(parsePlanBlock(FILE, markdown(PLAN))).toEqual(PLAN);
    expect(() => parsePlanBlock(FILE, markdown(PLAN) + markdown(PLAN))).toThrow('exactly one');
    expect(() => parsePlanBlock(FILE, 'no block')).toThrow('exactly one');
    expect(() => parsePlanBlock(FILE, '```json\n{\n```')).toThrow('json block is invalid');
    expect(() => parsePlanBlock('docs/plan.md', markdown(PLAN))).toThrow('filename');
  });

  test.each([
    ['another version than its file', { ...PLAN, planVersion: 2 }],
    ['four people', { ...PLAN, minPeople: 4 }],
    ['six people', { ...PLAN, minPeople: 6 }],
    ['one session', { ...PLAN, minSessionsPerPerson: 1 }],
    ['a missing pose bar', { ...PLAN, pose: { ...PLAN.pose, pinchRecallMaxDrop: undefined } }],
    ['a text as a motion bar', { ...PLAN, motion: { ...PLAN.motion, minMacroF1: '0.7' } }],
    ['a pose margin of 0', { ...PLAN, pose: { ...PLAN.pose, f1GainOverTunedRules: 0 } }],
    ['a motion margin below 0', { ...PLAN, motion: { ...PLAN.motion, modelGainOverRule: -0.1 } }],
    ['a recall drop below 0', { ...PLAN, pose: { ...PLAN.pose, pinchRecallMaxDrop: -0.1 } }],
    ['no margin for a more complex model', { ...PLAN, complexMustBeatSimplerBy: null }],
  ])('refuses %s', (_, plan) => {
    expect(() => parsePlanBlock(FILE, markdown(plan))).toThrow('required values');
  });

  test.each([
    ['a misspelt candidate', ['rule', 'logreg', 'mlp.ts', 'mlp.torch', 'gru.torch']],
    ['a missing candidate', ['rule', 'logreg.ts', 'mlp.ts', 'mlp.torch']],
    ['a repeated candidate', ['rule', 'rule', 'mlp.ts', 'mlp.torch', 'gru.torch']],
    ['no list', 'rule'],
  ])('refuses an order with %s', (_, simplicityOrder) => {
    expect(() => parsePlanBlock(FILE, markdown({ ...PLAN, simplicityOrder }))).toThrow(
      'simplicityOrder',
    );
  });

  test('counts as registered only when committed once and unchanged', () => {
    expect(validatePlanRegistration('', ['one'])).toBe('one');
    expect(() => validatePlanRegistration(' M plan-v1.md', ['one'])).toThrow('uncommitted');
    expect(() => validatePlanRegistration('', ['two', 'one'])).toThrow('exactly one commit');
    expect(() => validatePlanRegistration('', [])).toThrow('exactly one commit');
  });
});
