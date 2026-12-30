import { describe, expect, it } from 'vitest';
import { tFor } from '@/app/i18n';
import { fromSI } from '@/core/units';
import { loadScene, sceneIds } from '@/physics/registry';
import type { Params } from '@/physics/types';
import { choiceLabel } from './poeLabels';
import { changedValue, observe, POES, poeFor } from './poe';
import { answerValue, CHALLENGES, optimum, startParams } from './challenges';

it('a ratio below one is said as a fall, never "Tăng 0,25 lần"', () => {
  const quarter = { kind: 'ratio', ratio: 0.25 } as const;
  expect(choiceLabel(tFor('vi'), 'vi', quarter)).toBe('Giảm 4 lần');
  expect(choiceLabel(tFor('en'), 'en', quarter)).toBe('Falls to 1/4');
});

describe('predict – observe – explain', () => {
  it('every physics topic has a prediction question', () => {
    for (const id of sceneIds()) expect(poeFor(id), id).toBeDefined();
  });

  for (const g of [9.81, 9.8, 10]) {
    it(`the right choice is computed by the engine and exists (g = ${g})`, async () => {
      for (const poe of POES) {
        const s = await loadScene(poe.topic);
        const params: Params = s.usesGravity
          ? { ...s.defaults, ...poe.start, g }
          : { ...s.defaults, ...poe.start };
        const out = observe(s, poe, params);
        expect(out, poe.id).not.toBeNull();
        expect(out?.correct ?? -1, poe.id).toBeGreaterThanOrEqual(0);
        // The changed value stays inside the slider range.
        const def = s.params.find((d) => d.key === poe.param);
        const shown = fromSI((params[poe.param] ?? 0) * poe.factor, def?.unit ?? '1');
        expect(shown, poe.id).toBeGreaterThanOrEqual(def?.min ?? -Infinity);
        expect(shown, poe.id).toBeLessThanOrEqual(def?.max ?? Infinity);
      }
    });
  }

  it('the question asks what the buttons answer (UI-11)', () => {
    for (const poe of POES) {
      // "sớm hơn, muộn hơn hay…" / "lâu hơn, ngắn hơn hay…": words no button uses.
      expect(poe.question.vi, poe.id).not.toMatch(/hơn, .* hơn hay/);
      if (poe.optimum) {
        expect(poe.question.vi, poe.id).toContain('nhỏ hơn, bằng hay lớn hơn 45°');
        expect(poe.question.en, poe.id).toContain('less than, equal to, or greater than 45°');
        expect(
          poe.choices.map((choice) => choiceLabel(tFor('vi'), 'vi', choice)),
          poe.id,
        ).toEqual(['Nhỏ hơn 45°', 'Bằng 45°', 'Lớn hơn 45°']);
        expect(
          poe.choices.map((choice) => choiceLabel(tFor('en'), 'en', choice)),
          poe.id,
        ).toEqual(['Less than 45°', 'Equal to 45°', 'Greater than 45°']);
      } else if (poe.choices.some((c) => c.kind === 'direction')) {
        expect(poe.question.vi, poe.id).toContain('tăng, giảm hay không đổi');
        expect(poe.question.en, poe.id).toMatch(/go up, (go )?down or stay/);
      }
    }
  });

  it('a question that switches the stage mode names that mode (UI-52)', async () => {
    for (const poe of POES) {
      const s = await loadScene(poe.topic);
      const mode = poe.start?.mode;
      if (mode === undefined || mode === s.defaults.mode) continue;
      const label = s.params.find((d) => d.key === 'mode')?.choices?.find((c) => c.value === mode);
      expect(label, poe.id).toBeDefined();
      expect(poe.question.vi, poe.id).toContain(label?.label.vi ?? '?');
      expect(poe.question.en.toLowerCase(), poe.id).toContain(label?.label.en.toLowerCase() ?? '?');
      // The stage switches only when the learner presses this button.
      expect(poe.question.vi, poe.id).toContain(`“${tFor('vi')('learn.observe')}”`);
      expect(poe.question.en, poe.id).toContain(`“${tFor('en')('learn.observe')}”`);
    }
  });

  it('known closed forms: free fall √2, stopping distance ×4, stretch ×2', async () => {
    const pick = async (id: string) => {
      const poe = POES.find((p) => p.id === id);
      if (!poe) throw new Error(id);
      const s = await loadScene(poe.topic);
      const out = observe(s, poe, { ...s.defaults });
      if (!out) throw new Error(id);
      return { out, poe };
    };
    const ff = await pick('freeFall.h0');
    expect(ff.out.after / ff.out.before).toBeCloseTo(Math.SQRT2, 6);
    expect(ff.poe.choices[ff.out.correct]).toEqual({ kind: 'ratio', ratio: Math.SQRT2 });
    const drone = await pick('droneDrop.h0');
    expect(drone.out.after / drone.out.before).toBeCloseTo(Math.SQRT2, 6);
    expect(drone.poe.choices[drone.out.correct]).toEqual({ kind: 'ratio', ratio: Math.SQRT2 });
    const ua = await pick('uniformAcceleration.vA');
    expect(ua.out.after / ua.out.before).toBeCloseTo(4, 6);
    const hk = await pick('hookeSpring.stretch');
    // Hooke's law at rest: Δl₀ = mg/k, twice the mass → twice the stretch.
    expect(hk.out.after / hk.out.before).toBeCloseTo(2, 9);
    // Standing wave, v from F and μ (the POE's start): F × 4 → v × 2 → f × 2.
    const sw = POES.find((x) => x.id === 'standingWave.tension');
    if (!sw) throw new Error('standingWave.tension');
    const sws = await loadScene(sw.topic);
    const swo = observe(sws, sw, { ...sws.defaults, ...sw.start });
    expect(swo && swo.after / swo.before).toBeCloseTo(2, 9);
    expect(swo && sw.choices[swo.correct]).toEqual({ kind: 'ratio', ratio: 2 });
    expect(hk.poe.choices[hk.out.correct]).toEqual({ kind: 'ratio', ratio: 2 });
    const ob = await pick('obliqueProjectile.m');
    expect(ob.poe.choices[ob.out.correct]).toEqual({ kind: 'ratio', ratio: 1 });
  });

  it('computes the shot-put POE answer from the scene solve optimum', async () => {
    const poe = poeFor('shotPut');
    const challenge = CHALLENGES.find((item) => item.id === 'shotPut.maxRange');
    if (!poe || !challenge || !poe.optimum) throw new Error('missing shot-put POE');
    const s = await loadScene('shotPut');
    for (const g of [9.8, 9.81, 10]) {
      const params = startParams(s, challenge, g);
      const expected = optimum(s, challenge, params).params.angle;
      const out = observe(s, poe, { ...params, angle: poe.optimum.reference });
      expect(out?.before).toBe(poe.optimum.reference);
      expect(out?.after).toBeCloseTo(expected ?? NaN, 12);
      expect(out?.correct).toBe(0); // choice 0 is lower than 45°
      expect(changedValue(poe, params, s)).toBeCloseTo(expected ?? NaN, 12);
    }
  });

  it('computes basketball POE outcomes and compares required speeds from solve()', async () => {
    const noDrag = await loadScene('basketShot');
    const noDragPoe = poeFor('basketShot');
    if (!noDragPoe) throw new Error('missing no-drag basketball POE');
    const noDragParams = { ...noDrag.defaults };
    const noDragAfter = {
      ...noDragParams,
      v0: (noDragParams.v0 ?? 0) * noDragPoe.factor,
    };
    const outcome = observe(noDrag, noDragPoe, noDragParams);
    expect(outcome?.after).toBe(answerValue(noDrag, noDragAfter, 'basket_miss'));
    expect(noDragPoe.choices[outcome?.correct ?? -1]).toEqual({
      kind: 'basketOutcome',
      outcome: 'long',
    });

    const drag = await loadScene('basketShotDrag');
    const dragPoe = poeFor('basketShotDrag');
    if (!dragPoe?.compareTo) throw new Error('missing drag speed comparison');
    const dragParams = { ...drag.defaults };
    const comparison = observe(drag, dragPoe, dragParams);
    expect(comparison?.before).toBe(answerValue(drag, dragParams, dragPoe.compareTo));
    expect(comparison?.after).toBe(answerValue(drag, dragParams, dragPoe.answer));
    expect(dragPoe.choices[comparison?.correct ?? -1]).toEqual({
      kind: 'direction',
      dir: 'up',
    });
    expect(changedValue(dragPoe, dragParams, drag)).toBe(comparison?.after);
  });
});

it('"unchanged" is no rounding: 4.5 % longer is not the same fall time', async () => {
  const scene = await loadScene('freeFall');
  const poe = POES.find((p) => p.id === 'freeFall.h0')!;
  const same = { kind: 'ratio' as const, ratio: 1 };
  const lesson = { ...poe, choices: [{ kind: 'ratio' as const, ratio: 4 }, same] };
  // Thrown down at 30 m/s, the height hardly matters any more, but it does.
  const out = observe(scene, lesson, { ...scene.defaults, h0: 10, v0: 30 })!;
  expect(out.after / out.before).toBeGreaterThan(1.001);
  expect(Math.abs(Math.log(out.after / out.before))).toBeLessThan(Math.log(1.05));
  expect(out.correct).toBe(-1);
});
