import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { bootTestGame, flush, placePlayer } from '../../game/testing';

// Owner request (N11 2026-12-14): pressing the wall "Call Mr. Quang" button in any lab room brings
// him through that room's main door at his normal walk speed, opens a normal conversation with a
// call greeting, and returns him to his schedule on goodbye (never saved across loads).

const H = 1 / 60;

async function step(game: Game, seconds: number) {
  const count = Math.round(seconds / H);
  for (let i = 0; i < count; i++) {
    game.update(H);
    if (i % 15 === 0) await flush();
  }
}

async function inScene(sceneId: string) {
  const { game } = await bootTestGame();
  await game.newGame('researcher-male');
  await game.scenes.load(sceneId);
  await step(game, 0.2);
  const notices: string[] = [];
  game.events.subscribe('GameNotice', ({ text }) => notices.push(text));
  return { game, notices };
}

describe('Call Mr. Quang button (NpcSystem.call)', () => {
  it('places Mr. Quang outside the Physics wing room door, opens the sliding door, walks in and opens a conversation', async () => {
    const { game, notices } = await inScene('physics-lab');
    // Stand inside Kinematics right beside its call button ([-2, 1.21, -2.262]).
    placePlayer(game, [-2, 0, -3.5], Math.PI, 0);
    await step(game, 0.1);

    const view = game.npcs.view('teacher')!;
    expect(view.sceneId).toBe('simlab-hub');

    // Press E on the Kinematics call button.
    expect(game.interaction.perform('phys-kinematics/call-teacher', 'call-teacher')).toBe(true);
    expect(game.npcs.mode('teacher')).toBe('called');
    expect(view.sceneId).toBe('physics-lab');
    // Placed just outside Kinematics' south door (z = -2.25) on the Physics Gallery side (z > -2).
    expect(view.z).toBeGreaterThan(-2.1);
    expect(view.z).toBeLessThan(0);
    expect(Math.abs(view.x - -0.5)).toBeLessThan(0.5);

    // Pressing again while he is on his way does nothing more and shows a toast.
    expect(game.interaction.perform('phys-kinematics/call-teacher', 'call-teacher')).toBe(true);
    expect(notices.at(-1)).toBe('Mr. Quang is on his way');
    game.setLanguage('vi');
    game.npcs.call('teacher', 'phys-kinematics');
    expect(notices.at(-1)).toBe('Thầy Quang đang tới');
    game.setLanguage('en');

    // Walk in through Kinematics' starship sliding door at normal walk speed (~1.1 m/s).
    let maxLeafOpen = 0;
    let peakSpeed = 0;
    for (let i = 0; i < 60 * 8 && !game.state.session.conversation; i++) {
      game.update(H);
      maxLeafOpen = Math.max(
        maxLeafOpen,
        game.sliders.fraction('physics-lab/door-kinematics-leaf-a'),
      );
      peakSpeed = Math.max(peakSpeed, view.speed);
    }
    // Sliding door opened for him, and he walked calmly (not sprinting).
    expect(maxLeafOpen).toBeGreaterThan(0.8);
    expect(peakSpeed).toBeGreaterThan(0.8);
    expect(peakSpeed).toBeLessThan(1.5);

    // Arrived ~1.2 m from the player and opened the conversation with the call greeting.
    const [px, , pz] = game.state.player.position;
    expect(Math.hypot(view.x - px, view.z - pz)).toBeLessThanOrEqual(1.35);
    expect(game.state.session.conversation).toMatchObject({
      npcId: 'teacher',
      stage: 'greeting',
      called: true,
    });
    expect(game.npcs.say?.text).toBe('You called? What can I help you with?');
    game.setLanguage('vi');
    expect(game.npcs.say?.text).toBe('Em gọi thầy à? Thầy giúp gì được nào?');
    game.setLanguage('en');

    // Existing menu options (explain, test, goodbye) work normally from here.
    game.npcs.advance();
    expect(game.state.session.conversation?.stage).toBe('menu');
    expect(game.npcs.choices.map((c) => c.id)).toEqual([
      'explain-simulation',
      'solve-problem',
      'give-test',
      'goodbye',
    ]);

    // Saying goodbye sends him back out of the door to his schedule.
    expect(game.npcs.pick('goodbye')).toBeNull();
    expect(game.state.session.conversation?.stage).toBe('farewell');
    game.npcs.advance();
    expect(game.state.session.conversation ?? null).toBeNull();
    expect(game.npcs.mode('teacher')).toBe('return');
  });

  it('opens the hub walk-through door and walks Mr. Quang into Chemistry Lab', async () => {
    const { game } = await inScene('chemistry-lab');
    // Stand inside Chemistry Lab near its call button ([-1.35, 1.21, 3.988]).
    placePlayer(game, [-1.35, 0, 2.4], Math.PI, 0);
    await step(game, 0.1);

    expect(game.interaction.perform('chemistry-lab/call-teacher', 'call-teacher')).toBe(true);
    const view = game.npcs.view('teacher')!;
    // Placed just outside chemistry-lab/door-hub on the simlab-hub side, and the door opens.
    expect(view.sceneId).toBe('simlab-hub');
    expect(['preparing', 'opening', 'open']).toContain(game.doors.state('chemistry-lab/door-hub'));

    // Let the door open and Mr. Quang walk through it into Chemistry Lab.
    for (let i = 0; i < 60 * 10 && !game.state.session.conversation; i++) {
      game.update(H);
      if (i % 15 === 0) await flush();
    }
    expect(view.sceneId).toBe('chemistry-lab');
    expect(game.state.session.conversation?.npcId).toBe('teacher');
    expect(game.npcs.say?.text).toBe('You called? What can I help you with?');
  });

  it('walks Mr. Quang straight over when he is already inside that room', async () => {
    const { game } = await inScene('physics-lab');
    const view = game.npcs.view('teacher')!;
    // Put Mr. Quang already inside Kinematics at (-2.5, -10).
    view.sceneId = 'physics-lab';
    view.x = -2.5;
    view.z = -10;
    placePlayer(game, [-2, 0, -6], 0, 0);
    await step(game, 0.05);

    expect(game.npcs.call('teacher', 'phys-kinematics')).toBe(true);
    // Must stay inside Kinematics (NOT teleported out to the gallery door at z ≈ -1).
    expect(view.sceneId).toBe('physics-lab');
    expect(view.z).toBeLessThan(-8);

    // Walks directly to the caller and opens the conversation.
    for (let i = 0; i < 60 * 8 && !game.state.session.conversation; i++) game.update(H);
    expect(game.state.session.conversation?.npcId).toBe('teacher');
    expect(Math.hypot(view.x - -2, view.z - -6)).toBeLessThanOrEqual(1.35);
  });

  it('never saves a call in progress: after loading a save, Mr. Quang is back on his schedule', async () => {
    const { game } = await inScene('physics-lab');
    placePlayer(game, [-2, 0, -3.5], Math.PI, 0);
    await step(game, 0.1);

    expect(game.npcs.call('teacher', 'phys-kinematics')).toBe(true);
    expect(game.npcs.mode('teacher')).toBe('called');
    expect(game.npcs.view('teacher')?.sceneId).toBe('physics-lab');

    // Save while Mr. Quang is walking in, then load that save.
    game.save();
    const loaded = await game.continueGame();
    expect(loaded.ok).toBe(true);
    await step(game, 0.2);

    expect(game.npcs.mode('teacher')).toBe('day');
    expect(game.npcs.view('teacher')?.sceneId).toBe('simlab-hub');
    expect(game.state.session.conversation ?? null).toBeNull();
  });
});
