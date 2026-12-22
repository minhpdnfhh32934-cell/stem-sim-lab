import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { bootTestGame, placePlayer } from '../../game/testing';
import { basesAsBefore } from '../../game/stockTesting';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The later physics benches of the Physics wing were played through a desk here (the board read, a
// dial, RUN, the record against theory, the monitor, RESET). Every one is worked by hand now, each
// with its own *Station.test: the energy track, the collision air track and the whirling bung since
// Phase N3 (MechanicalEnergyStation, CollisionsStation, WhirlStation); electrical power since Phase
// N4 (ElectricalPowerStation); the plane mirror and the converging lens since Phase N5
// (ReflectionStation, ConvergingLensStation). What is left is the hall's own layout check.

const H = 1 / 60;
const LAB = 'physics-lab';

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};

/** New game, then the developer jump to the Physics Lab (setup only). */
async function lab() {
  const booted = await bootTestGame({ content: oldPhysicsHall() });
  await booted.game.newGame('researcher-male');
  basesAsBefore(booted.game); // its base where it stood before Phase N7
  await booted.game.scenes.load(LAB);
  frames(booted.game, 1);
  return booted;
}

describe('the range keeps only the launcher (Phase T-1a)', () => {
  it('keeps the launcher at the projectile desk and monitor, the incline at its island desk', async () => {
    const { game } = await lab();
    for (const at of [
      [0.55, 0, 9.35],
      [3.95, 0, 10.35],
    ] as const) {
      placePlayer(game, [...at]);
      expect(game.stations.activeStation()?.id).toBe('physics-lab/launcher');
    }
    placePlayer(game, [25.5, 0, -6]); // where the inclined plane's desk stood, by its bench (N3)
    expect(game.stations.activeStation()?.id).toBe('pendulum-bay/incline');
  });
});
