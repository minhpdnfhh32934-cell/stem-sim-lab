import { registerEngine } from '@/core/sim/engine';

/**
 * Every simulation engine is registered here with a lazy import, so each domain's code
 * is only loaded when one of its scenes opens (MASTER_PROMPT §4.2 lazy loading).
 */
registerEngine('demo.oscillator', async () => {
  const { OscillatorEngine } = await import('@/core/sim/demoEngine');
  return () => new OscillatorEngine();
});

registerEngine('phys.projectile', async () => {
  const { ProjectileEngine } = await import('@/physics/projectile/engine');
  return () => new ProjectileEngine();
});

registerEngine('phys.twinDrop', async () => {
  const { TwinDropEngine } = await import('@/physics/projectile/twinDrop/engine');
  return () => new TwinDropEngine();
});

registerEngine('phys.projectileDrag', async () => {
  const { BasketDragEngine } = await import('@/physics/projectile/basketDragEngine');
  return () => new BasketDragEngine();
});

registerEngine('phys.linear', async () => {
  const { LinearEngine } = await import('@/physics/linear/engine');
  return () => new LinearEngine();
});

registerEngine('phys.stages', async () => {
  const { StagesEngine } = await import('@/physics/stages/engine');
  return () => new StagesEngine();
});

registerEngine('phys.incline', async () => {
  const { InclineEngine } = await import('@/physics/incline/engine');
  return () => new InclineEngine();
});

registerEngine('phys.pulley', async () => {
  const { PulleyEngine } = await import('@/physics/pulley/engine');
  return () => new PulleyEngine();
});

registerEngine('phys.spring', async () => {
  const { SpringEngine } = await import('@/physics/spring/engine');
  return () => new SpringEngine();
});

registerEngine('phys.pendulum', async () => {
  const { PendulumEngine } = await import('@/physics/pendulum/engine');
  return () => new PendulumEngine();
});

registerEngine('phys.track', async () => {
  const { TrackEngine } = await import('@/physics/track/engine');
  return () => new TrackEngine();
});

registerEngine('phys.thirdLaw', async () => {
  const { ThirdLawEngine } = await import('@/physics/thirdlaw/engine');
  return () => new ThirdLawEngine();
});

registerEngine('phys.fluidFall', async () => {
  const { FluidFallEngine } = await import('@/physics/fluid/engine');
  return () => new FluidFallEngine();
});

registerEngine('phys.liquidPressure', async () => {
  const { PressureEngine } = await import('@/physics/pressure/engine');
  return () => new PressureEngine();
});

registerEngine('phys.forces', async () => {
  const { ForcesEngine } = await import('@/physics/forces/engine');
  return () => new ForcesEngine();
});

registerEngine('phys.ringMeters', async () => {
  const { RingMetersEngine } = await import('@/physics/forces/ringMeters/engine');
  return () => new RingMetersEngine();
});

registerEngine('phys.tension', async () => {
  const { TensionEngine } = await import('@/physics/tension/engine');
  return () => new TensionEngine();
});

registerEngine('phys.torque', async () => {
  const { TorqueEngine } = await import('@/physics/torque/engine');
  return () => new TorqueEngine();
});

registerEngine('phys.collision', async () => {
  const { CollisionEngine } = await import('@/physics/collision/engine');
  return () => new CollisionEngine();
});

registerEngine('phys.circular', async () => {
  const { CircularEngine } = await import('@/physics/circular/engine');
  return () => new CircularEngine();
});

registerEngine('phys.electricPotential', async () => {
  const { PotentialEngine } = await import('@/physics/potential/engine');
  return () => new PotentialEngine();
});

registerEngine('phys.capacitor', async () => {
  const { CapacitorEngine } = await import('@/physics/capacitor/engine');
  return () => new CapacitorEngine();
});

registerEngine('phys.electricCurrent', async () => {
  const { CurrentEngine } = await import('@/physics/current/engine');
  return () => new CurrentEngine();
});

registerEngine('phys.travellingWave', async () => {
  const { TravelEngine } = await import('@/physics/travel/engine');
  return () => new TravelEngine();
});

registerEngine('phys.standingWave', async () => {
  const { StandingWaveEngine } = await import('@/physics/wave/engine');
  return () => new StandingWaveEngine();
});

registerEngine('phys.interference', async () => {
  const { InterferenceEngine } = await import('@/physics/interference/engine');
  return () => new InterferenceEngine();
});

registerEngine('phys.field', async () => {
  const { FieldEngine } = await import('@/physics/field/engine');
  return () => new FieldEngine();
});

registerEngine('phys.resonance', async () => {
  const { ResonanceEngine } = await import('@/physics/resonance/engine');
  return () => new ResonanceEngine();
});
registerEngine('phys.circuit', async () => {
  const { CircuitEngine } = await import('@/physics/circuit/engine');
  return () => new CircuitEngine();
});

registerEngine('phys.kepler', async () => {
  const { KeplerEngine } = await import('@/physics/kepler/engine');
  return () => new KeplerEngine();
});
