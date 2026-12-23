import { expect, type Page, test } from '@playwright/test';
import {
  BOOTH,
  BOOTH_DOOR,
  D_DOOR,
  DYNAMICS,
  ELECTRICITY,
  GALLERY,
  HUB_DOOR,
  K_DOOR,
  KINEMATICS,
  ENERGY,
  G_DOOR,
  M_DOOR,
  MAGNETISM,
  MATTER,
  O_DOOR,
  OPTICS,
  RIPPLE_BOOTH,
  WAVES,
  walkTo,
  WING_SCENE,
} from './station';
import {
  Aim,
  continueFrom,
  doorsClosed,
  expectDebug,
  labSave,
  lookAngles,
  PROJECTILE_TARGETS as T,
  position,
  type Vec3,
  walkThrough,
  walkToDoor,
  walkUntil,
  settingsSection,
} from './support';
import { nextSave } from './byHand';
import { countWebGL, webglCounts } from './webgl';

// Rooms out of sight (world/dormancy.ts, Phú 2026-11-06), in the Physics wing (Phase N11): in
// Electricity, far from the field booth's door, the booth is not drawn and its buffers are freed;
// walking to the door wakes the booth before the door opens, without a long frame; the setting turns
// it off. Door-gated visibility (Phase N11): a room awake but behind a shut door is not drawn
// either (debug panel's Hidden line) — Kinematics and Electricity from the gallery's hub door — and
// is drawn as soon as its leaves open. Dynamics (N11 phase 2a) and Magnetism & Nuclear (phase 2b)
// asleep from Electricity and the hub door, drawn once walked into. Frame times are the lane's renderer's (named in the line),
// not a measurement of any GPU.

/** The booth's door, in the middle of its doorway in Electricity's south wall. */
const DOOR: Vec3 = [BOOTH_DOOR.centre.x, 1.6, BOOTH_DOOR.centre.z];
/** A floor point `m` metres from the booth's door, out into Electricity (south-east of it). */
const fromDoor = (m: number): Vec3 => [
  DOOR[0] + 0.3 * m,
  0,
  DOOR[2] - 0.954 * m, // (0.3, −0.954): a unit vector, across Electricity's open middle
];
const doorDistance = ([x, , z]: Vec3) => Math.hypot(x - DOOR[0], z - DOOR[2]);
/** In Electricity, 7.6 m from the booth's door, looking at it. */
const STAND = fromDoor(7.6);

/** The rooms asleep now (the debug panel's Asleep line, before any "· waking"). */
const asleep = async (page: Page): Promise<string[]> => {
  const line = /Asleep:\s+(.*)/.exec(await page.locator('.debug-text').innerText())?.[1] ?? '';
  const now = line.split(' · ')[0]?.trim() ?? '—';
  return now === '—' ? [] : now.split(', ');
};
/** The rooms awake but hidden behind a shut door now (the debug panel's Hidden line). */
const hidden = async (page: Page): Promise<string[]> => {
  const line = /Hidden:\s+(.*)/.exec(await page.locator('.debug-text').innerText())?.[1]?.trim();
  return !line || line === '—' ? [] : line.split(', ');
};

/** Display frame intervals (ms) from now on, kept in the page. */
async function recordFrames(page: Page) {
  await page.evaluate(() => {
    const frames: number[] = [];
    (window as unknown as { frames: number[] }).frames = frames;
    let last = performance.now();
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return () => page.evaluate(() => (window as unknown as { frames: number[] }).frames.slice());
}

test('far from its door the booth is not drawn; it wakes before its door opens, without a long frame', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(countWebGL);
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  // Dynamics (phase 2a), Energy & Momentum, Optics, Matter, Magnetism & Nuclear (phase 2b), Waves
  // and its darkroom (phase 3) asleep too before the count: they fall asleep after the booth on
  // load, and their buffers freed on the walk were counted against the booth's.
  await expect
    .poll(() => asleep(page), { timeout: 10_000 })
    .toEqual(
      expect.arrayContaining([
        BOOTH,
        DYNAMICS,
        ENERGY,
        OPTICS,
        MATTER,
        MAGNETISM,
        WAVES,
        RIPPLE_BOOTH,
      ]),
    );
  const sleeping = await webglCounts(page);

  const frames = await recordFrames(page);
  // To 4.6 m from the door: within 7 m it wakes; the door (2.2 m) stays shut.
  await walkUntil(page, 'w', (p) => doorDistance(p) <= 4.6);
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(BOOTH);
  // Woken, not only waking: ready behind its shut door, 4.6 m off, and not drawn (door-gated).
  const waking = Date.now();
  await expect.poll(() => hidden(page), { timeout: 10_000 }).toContain(BOOTH);
  const wokenMs = Date.now() - waking;
  await expectDebug(page, 'Room', ELECTRICITY);
  // The first interval runs from the recorder's start, not from a frame: left out.
  const intervals = (await frames()).slice(1);
  const sorted = [...intervals].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const longest = sorted[sorted.length - 1] ?? 0;
  const awake = await webglCounts(page);
  const line = `${sleeping.renderer} | room sleep: buffers asleep ${sleeping.live.Buffer}, ${awake.buffersMade - sleeping.buffersMade} made for the booth in ${wokenMs} ms; frames ${intervals.length}, median ${median.toFixed(1)} ms, longest ${longest.toFixed(1)} ms; in order ${intervals.map((ms) => ms.toFixed(0)).join(' ')}`;
  test.info().annotations.push({ type: 'room-sleep', description: line });
  process.stdout.write(`${line}\n`);
  // The booth's buffers uploaded (another room may have fallen asleep on the walk: not `live`).
  expect(awake.buffersMade).toBeGreaterThan(sleeping.buffersMade);
  // No frame of the wake as long as a load's: within 3 usual frames, 150 ms at least (rendering is
  // uneven); a freed texture sampled again cost ~300 ms here.
  expect(longest).toBeLessThan(Math.max(3 * median, 150));

  // Through the door (it opens on the walk up): the booth's room.
  await walkUntil(page, 'w', ([, , z]) => z >= DOOR[2] + 0.8);
  await expectDebug(page, 'Room', BOOTH);
  expect(errors).toEqual([]);
});

test('door-gated visibility: a room behind a shut door is hidden; its leaves opening show it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(countWebGL);
  // In the gallery by the hub door, looking along it: Kinematics' and Electricity's doors 3.6 and
  // 6.4 m off — both rooms awake (within 7 m), both hidden behind their shut doors.
  const START: Vec3 = [HUB_DOOR.at[0] + 1.45, 0, 0];
  const errors = await continueFrom(page, labSave(START, [K_DOOR.centre.x, 1.6, 0]));
  await expectDebug(page, 'Room', GALLERY);
  await expect.poll(() => hidden(page), { timeout: 10_000 }).toEqual([ELECTRICITY, KINEMATICS]);
  expect(await asleep(page)).not.toContain(KINEMATICS);
  const shut = await webglCounts(page);

  // Up to Kinematics' door: its leaves open on the walk up, and the room behind is drawn at once;
  // Electricity's stays shut and hidden.
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(START, [K_DOOR.centre.x, 1.6, 0]);
  await aim.at([K_DOOR.outside.x, 1.6, K_DOOR.outside.z], START);
  await walkUntil(
    page,
    'w',
    (p) => Math.hypot(p[0] - K_DOOR.outside.x, p[2] - K_DOOR.outside.z) < 0.4,
  );
  await expect.poll(() => hidden(page), { timeout: 10_000 }).toEqual([ELECTRICITY]);
  await aim.at([K_DOOR.inside.x, 1.6, K_DOOR.inside.z]);
  await page.waitForTimeout(500);
  const open = await webglCounts(page);

  // Back to the hub door, 3.6 m off: the leaves shut again, the room hidden again.
  await aim.at([START[0], 1.6, START[2]]);
  await walkUntil(page, 'w', (p) => Math.hypot(p[0] - START[0], p[2] - START[2]) < 0.4);
  await expect.poll(() => hidden(page), { timeout: 15_000 }).toEqual([ELECTRICITY, KINEMATICS]);
  const line = `${shut.renderer} | door-gated: draws ${shut.draws} both doors shut (looking along the gallery), ${open.draws} Kinematics' door open (looking in)`;
  test.info().annotations.push({ type: 'room-sleep', description: line });
  process.stdout.write(`${line}\n`);
  expect(errors).toEqual([]);
});

test('with the setting off every room is drawn; turned on in the pause menu, the far ones sleep', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(countWebGL);
  await page.addInitScript(() => localStorage.setItem('simlab.settings.roomSleep', 'false'));
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  await page.waitForTimeout(1000);
  expect(await asleep(page)).toEqual([]);
  expect(await hidden(page)).toEqual([]);
  const all = await webglCounts(page);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await settingsSection(page, 'graphics');
  const box = page.getByLabel('Draw only rooms you can see');
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(BOOTH);
  const some = await webglCounts(page);
  const line = `${all.renderer} | room sleep off: draws ${all.draws}, buffers ${all.live.Buffer}; on: draws ${some.draws}, buffers ${some.live.Buffer}`;
  test.info().annotations.push({ type: 'room-sleep', description: line });
  process.stdout.write(`${line}\n`);
  expect(some.live.Buffer ?? 0).toBeLessThan(all.live.Buffer ?? 0);
  expect(await page.evaluate(() => localStorage.getItem('simlab.settings.roomSleep'))).toBe('true');
  expect(errors).toEqual([]);
});

test('five wakes and sleeps of the booth: the last two leave the same GL objects, nothing leaks', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.addInitScript(countWebGL);
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  const objects = async () => {
    const { live } = await webglCounts(page);
    return live;
  };
  // Every room's state, once nothing is waking any more and the player has stopped.
  const settled = async () => {
    let last = await position(page);
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(300);
      const now = await position(page);
      const text = await page.locator('.debug-text').innerText();
      const moved = Math.hypot(now[0] - last[0], now[2] - last[2]);
      last = now;
      if (moved < 0.01 && !/Asleep:.*· waking/.test(text)) break;
    }
    // Sorted: rooms fall asleep in load order, which the merged wing's rooms do not fix.
    return { asleep: (await asleep(page)).sort(), hidden: (await hidden(page)).sort() };
  };
  const asleepCounts: Record<string, number>[] = [];
  const awakeCounts: Record<string, number>[] = [];
  for (let cycle = 0; cycle < 5; cycle++) {
    // Back past 9.1 m from the booth's door (past sleepM): the booth sleeps; then to within 6 m of
    // it: it wakes again. 2026-12-14 (N11 round 4): the stops were 10 and 4.6 m, which in the wing
    // are 7.0 m from Kinematics' door (its wakeM, exactly) and ~9 m from the gallery's (its sleepM)
    // with the walk's overshoot (0–0.6 m): Kinematics (~555 buffers) woke or not, and its warm-up
    // was or was not done, at either reading. From these stops (overshoot included) Kinematics is
    // 7.2–7.8 m and 10.8 m from its door (asleep throughout), the gallery 3.5–4.1 and 7.2–7.8 m
    // (awake, hidden behind Electricity's shut door): only the booth changes. Each reading waits
    // for the player to stop and nothing to be waking. Dynamics (N11 phase 2a) and Magnetism &
    // Nuclear (phase 2b), across the gallery, sleep throughout.
    await walkUntil(page, 's', (p) => doorDistance(p) >= 9.1);
    expect(await settled()).toEqual({
      asleep: [
        ...[DYNAMICS, BOOTH, KINEMATICS, ENERGY, OPTICS, MATTER],
        ...[MAGNETISM, WAVES, RIPPLE_BOOTH],
      ].sort(),
      hidden: [GALLERY],
    });
    asleepCounts.push(await objects());
    await walkUntil(page, 'w', (p) => doorDistance(p) <= 6);
    expect(await settled()).toEqual({
      asleep: [
        ...[DYNAMICS, KINEMATICS, ENERGY, OPTICS, MATTER],
        ...[MAGNETISM, WAVES, RIPPLE_BOOTH],
      ].sort(),
      hidden: [BOOTH, GALLERY].sort(),
    });
    awakeCounts.push(await objects());
  }
  const line = `room sleep cycles: asleep ${asleepCounts.map((c) => c.Buffer).join(', ')} buffers; awake ${awakeCounts.map((c) => c.Buffer).join(', ')}`;
  test.info().annotations.push({ type: 'room-sleep', description: line });
  process.stdout.write(`${line}\n`);
  // The first cycles draw everything once (where a walk stops decides what is first drawn in which);
  // the last two must be equal.
  expect(asleepCounts[4]).toEqual(asleepCounts[3]);
  expect(awakeCounts[4]).toEqual(awakeCounts[3]);
  expect(errors).toEqual([]);
});

test('back from the hub, the rooms of the wing are drawn again when they wake', async ({
  page,
}) => {
  // Phú, 2026-11-06: after a visit to the other labs the range, the bay and the optics room stayed
  // dark and empty. Put to sleep while the wing, attached again, was being warmed, they kept the
  // warm-up's pending layer as their own and were never drawn when they woke. Since Phase N11 the
  // booth behind Electricity is the room checked.
  test.setTimeout(240_000);
  await page.addInitScript(countWebGL);
  const HERE = fromDoor(5.2); // 5.2 m from the booth's door: it is awake
  const errors = await continueFrom(page, labSave(HERE, DOOR));
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(HERE, DOOR);
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(BOOTH);
  await page.waitForTimeout(1000);
  const before = (await webglCounts(page)).draws;

  // To the hub and back through the doors (the wing released, then attached and warmed again):
  // out of Electricity through its sliding door, along the gallery to the hub door.
  await walkTo(page, aim, GALLERY, { x: HUB_DOOR.at[0] + 1.65, z: 0.3 });
  await walkToDoor(page, aim, T.labDoor, HUB_DOOR.id);
  await walkThrough(page, {
    label: 'Back to SIMLAB Hub',
    to: 'simlab-hub',
    done: (p) => p[0] < 10.5,
  });
  await doorsClosed(page, 'simlab-hub');
  await walkToDoor(page, aim, T.hubDoorPhysics, 'simlab-hub/door-physics');
  await walkThrough(page, {
    label: 'Enter Physics Lab',
    to: WING_SCENE,
    done: (p) => p[0] > -2.6,
  });
  await doorsClosed(page, WING_SCENE);

  // Where it stood, looking the same way: the booth drawn as before.
  await walkTo(page, aim, ELECTRICITY, { x: HERE[0], z: HERE[2] }, 0.2);
  await aim.at(DOOR, await position(page));
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(BOOTH);
  await page.waitForTimeout(1000);
  const after = (await webglCounts(page)).draws;
  const line = `room sleep after a hub trip: draws ${before} before, ${after} after`;
  test.info().annotations.push({ type: 'room-sleep', description: line });
  process.stdout.write(`${line}\n`);
  expect(after).toBeGreaterThan(0.9 * before);
  expect(errors).toEqual([]);
});

test('Dynamics (N11 phase 2a) sleeps while the player is elsewhere, and is drawn once they walk in', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // In Electricity, across the gallery from Dynamics' door: Dynamics is asleep.
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(DYNAMICS);
  // By the hub door, 13 m down the gallery from its door: still asleep.
  await nextSave(
    page,
    labSave([HUB_DOOR.at[0] + 1, 0, 0], [D_DOOR.centre.x, 1.6, D_DOOR.centre.z]),
  );
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(DYNAMICS);
  // Walked in through its door: awake, drawn, the player's room.
  const aim = new Aim(page);
  await aim.sync();
  await walkTo(page, aim, DYNAMICS, D_DOOR.inside);
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(DYNAMICS);
  expect(await hidden(page)).not.toContain(DYNAMICS);
  await expectDebug(page, 'Room', DYNAMICS);
  expect(errors).toEqual([]);
});

test('Optics (N11 phase 2b) sleeps while the player is elsewhere, and is drawn once they walk in', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // In Electricity, across the gallery from Optics' east door: Optics is asleep.
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(OPTICS);
  // In the gallery 11 m west of Optics' door (past sleepM): still asleep.
  await nextSave(
    page,
    labSave([O_DOOR.outside.x - 10, 0, 0], [O_DOOR.centre.x, 1.6, O_DOOR.centre.z]),
  );
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(OPTICS);
  // Walked in through its east door: awake, drawn, the player's room.
  const aim = new Aim(page);
  await aim.sync();
  await walkTo(page, aim, OPTICS, O_DOOR.inside);
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(OPTICS);
  expect(await hidden(page)).not.toContain(OPTICS);
  await expectDebug(page, 'Room', OPTICS);
  expect(errors).toEqual([]);
});

test('Fluids, Heat & Gases (N11 phase 2b) sleeps while the player is elsewhere, and is drawn once they walk in', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // In Electricity, far from Matter's door: Matter is asleep.
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(MATTER);
  // By the hub door, 35 m down the gallery from its door: still asleep.
  await nextSave(
    page,
    labSave([HUB_DOOR.at[0] + 1, 0, 0], [M_DOOR.centre.x, 1.6, M_DOOR.centre.z]),
  );
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(MATTER);
  // Walked in through its door from the gallery near it: awake, drawn, the player's room.
  await nextSave(
    page,
    labSave([M_DOOR.outside.x - 3, 0, 0], [M_DOOR.centre.x, 1.6, M_DOOR.centre.z]),
  );
  const aim = new Aim(page);
  await aim.sync();
  await walkTo(page, aim, MATTER, M_DOOR.inside);
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(MATTER);
  expect(await hidden(page)).not.toContain(MATTER);
  await expectDebug(page, 'Room', MATTER);
  expect(errors).toEqual([]);
});

test('Magnetism & Nuclear (N11 phase 2b) sleeps while the player is elsewhere, and is drawn once they walk in', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // In Electricity, across the gallery from Magnetism's door: Magnetism is asleep.
  const errors = await continueFrom(page, labSave(STAND, DOOR));
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(MAGNETISM);
  // By the hub door, 18 m down the gallery from its door: still asleep.
  await nextSave(
    page,
    labSave([HUB_DOOR.at[0] + 1, 0, 0], [G_DOOR.centre.x, 1.6, G_DOOR.centre.z]),
  );
  await expect.poll(() => asleep(page), { timeout: 10_000 }).toContain(MAGNETISM);
  // Walked in through its door: awake, drawn, the player's room.
  const aim = new Aim(page);
  await aim.sync();
  await walkTo(page, aim, MAGNETISM, G_DOOR.inside);
  await expect.poll(() => asleep(page), { timeout: 10_000 }).not.toContain(MAGNETISM);
  expect(await hidden(page)).not.toContain(MAGNETISM);
  await expectDebug(page, 'Room', MAGNETISM);
  expect(errors).toEqual([]);
});
