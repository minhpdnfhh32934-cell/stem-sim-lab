import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { basesAsBefore } from '../../game/stockTesting';
import { bootTestGame } from '../../game/testing';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// Phase N8d: the assembly view's column for the optics experiments (refraction, reflection,
// converging lens): offered on the apparatus set down, its purpose, specifications, pieces and
// adjustments' standards from the data, in English and Vietnamese; the sockets fitted in detail.
// (The fits, the mistakes and their physics: RefractionStation, ReflectionStation and
// ConvergingLensStation tests.)

const H = 1 / 60;
const ROOM = 'waves-optics';
const at = (id: string) => `${ROOM}/${id}`;

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};

async function lab() {
  const booted = await bootTestGame({ content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game);
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1);
  return booted;
}

describe('the assembly view on the optics apparatus (Phase N8d)', () => {
  const cases = [
    {
      id: at('refraction'),
      name: 'Refraction and total internal reflection',
      purpose: /^To measure how a ray bends where it crosses between air and a transparent block/,
      vi: /^Đo độ lệch của tia sáng khi đi qua mặt phân cách/,
      standards: ["The ray through the disc's centre, within ±1 mm"],
      viStandard: 'Tia đi qua tâm đĩa, lệch không quá ±1 mm',
      pieces: ['Protractor disc', 'Semicircular block', 'Ray box'],
      sockets: ['disc', 'block', 'ray-box'],
    },
    {
      id: at('mirror'),
      name: 'Reflection from a plane mirror',
      purpose: /^To check the law of reflection/,
      vi: /^Kiểm tra định luật phản xạ ánh sáng/,
      standards: ["Silvered face on the disc's 90°–90° line, within ±1 mm"],
      viStandard: 'Mặt tráng bạc nằm trên đường 90°–90° của đĩa, lệch không quá ±1 mm',
      pieces: ['Protractor disc', 'Mirror on its turntable', 'Ray box'],
      sockets: ['disc', 'mirror', 'ray-box'],
    },
    {
      id: at('lens'),
      name: 'Converging lens',
      purpose: /^To find where a converging lens forms the image of an object/,
      vi: /^Tìm chỗ thấu kính hội tụ cho ảnh của một vật/,
      standards: ['Lens centre on the axis, within a quarter turn of the screw (±0.5 mm)'],
      viStandard: 'Tâm thấu kính nằm trên trục, lệch không quá một phần tư vòng vít (±0,5 mm)',
      pieces: ['Object slide', 'Lens', 'Screen'],
      sockets: ['object', 'lens', 'screen'],
    },
  ];

  it.each(cases)(
    '$name: offered, its column from its data in English and Vietnamese',
    async (c) => {
      const { game } = await lab();
      expect(game.stations.assemblyAt(c.id), c.id).toBe(c.id);
      expect(game.assembly.open(c.id)).toBe(true);
      let column = game.assembly.column()!;
      expect(column.purpose).toMatch(c.purpose);
      expect(column.specs.length).toBe(4);
      expect(column.name).toBe(c.name);
      expect(column.pieces.map((p) => p.name)).toEqual(c.pieces);
      expect(column.pieces.map((p) => p.mark)).toEqual(c.pieces.map(() => 'missing'));
      expect(column.adjustments.map((a) => a.standard)).toEqual(c.standards);
      expect(column.adjustments.map((a) => a.mark)).toEqual(['pending']);
      game.setLanguage('vi');
      column = game.assembly.column()!;
      expect(column.purpose).toMatch(c.vi);
      expect(column.adjustments[0]?.standard).toBe(c.viStandard);
      expect(column.specs.every((s) => s.label.length > 0 && s.value.length > 0)).toBe(true);
      game.assembly.close();
      // The pieces that can go in more than one way are fitted in detail, on their own sockets.
      expect(game.stations.fitSockets(c.id).map((s) => s.mount.id)).toEqual(c.sockets);
    },
  );
});
