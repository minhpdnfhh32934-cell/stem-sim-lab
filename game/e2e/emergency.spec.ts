import { expect, type Page, test } from '@playwright/test';
import {
  Aim,
  continueFrom,
  expectDebug,
  labSave,
  lookAngles,
  menuContinue,
  shot,
  type Vec3,
} from './support';
import { CIRCUIT_TABLE, HUB_DOOR } from './station';

// An emergency call answered in the real app (Phú 2026-11-13): 113 on the phone in the hub brings
// the police by helicopter. It blows a hole in the ceiling over the hall, four come down the ropes,
// look round, ask the teacher (nothing is wrong), warn the caller, climb back, and the ceiling
// mends. The player is put in the hub by Continue from a save (the game's own load path).

const STAND: Vec3 = [0, 0, 4.9];
/** Near the ropes on the hall's +x side (3 m from the nearest): the slide down seen close. */
const NEAR: Vec3 = [1.6, 0, 0.8];
/** Between the two ropes on the +x side, half way up. */
const ROPES_EAST: Vec3 = [1.45, 5.5, -3];
const HOLE: Vec3 = [0, 8.6, -3];
const FLOOR_UNDER: Vec3 = [0, 0, -3];

/** In the hub from a save, the phone out, `number` called; the console's errors listed. */
async function callFromHub(page: Page, number: string, squad: string, stand = STAND) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const [yaw, pitch] = lookAngles(stand, HOLE);
  const save = {
    version: 2,
    savedAt: '2026-11-13T00:00:00.000Z',
    player: {
      characterId: 'researcher-male',
      sceneId: 'simlab-hub',
      position: stand,
      yaw,
      pitch,
      equipment: [],
    },
    world: { entityStates: {} },
    progression: { completedExperiments: [], procedures: {} },
  };
  await page.addInitScript(
    ({ key, value }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    },
    { key: 'simlab.save.slot-1', value: JSON.stringify(save) },
  );
  await page.goto('/');
  await menuContinue(page);
  await expectDebug(page, 'Scene', 'simlab-hub');
  const aim = new Aim(page);
  await aim.sync();
  await page.keyboard.press('p');
  await expectDebug(page, 'Phone', 'out — idle');
  let dialled = '';
  for (const digit of number) {
    await page.keyboard.press('Digit' + digit);
    dialled += digit;
    await expectDebug(page, 'Phone', 'out ' + dialled + ' idle');
  }
  await page.keyboard.press('e');
  await expectDebug(page, 'Phone', `out ${number} talking dispatched`);
  await expectDebug(page, 'Fire', `.*${squad} inbound`);
  await page.keyboard.press('q');
  await expectDebug(page, 'Phone', 'away');
  return { aim, errors };
}

test('113: the police come through the hub ceiling, ask the teacher, warn the caller, and go', async ({
  page,
}) => {
  test.setTimeout(330_000);
  const { aim, errors } = await callFromHub(page, '113', 'police-squad');

  // The blast: the ceiling open over the hall.
  await aim.at(HOLE);
  const fire = page.locator('.debug-text');
  await expect(fire).toContainText(/police-squad breach (2|3)\./, { timeout: 30_000 });
  await shot(page, 'emergency-1-blast');
  await expect(fire).toContainText(/police-squad rappel (1|2)\./, { timeout: 15_000 });
  await shot(page, 'emergency-2-ropes');
  await aim.at(ROPES_EAST);
  await shot(page, 'emergency-2b-sliding');
  await expect(fire).toContainText(/police-squad mission/, { timeout: 15_000 });
  await aim.at(FLOOR_UNDER);
  await shot(page, 'emergency-3-landed');

  // Their lines, and the teacher's answer, under the screen.
  const who = page.locator('.emergency-caption-who');
  await expect(who).toHaveText(/Police|Cảnh sát/i, { timeout: 30_000 });
  await expect(who).toHaveText(/^(Mr\.|Thầy)/, { timeout: 90_000 });
  await shot(page, 'emergency-4-asked');
  await expect(page.locator('.emergency-caption-text')).toHaveText(/warning|cảnh cáo/i, {
    timeout: 90_000,
  });
  await shot(page, 'emergency-5-warned');

  // Back up the ropes, away, and the ceiling mended.
  await aim.at(HOLE);
  await expect(fire).toContainText(/police-squad ascend/, { timeout: 60_000 });
  await shot(page, 'emergency-6-climbing');
  await expect(fire).toContainText(/police-squad repair 1[0-9]\./, { timeout: 60_000 });
  await shot(page, 'emergency-7-mending');
  await expect(fire).not.toContainText(/police-squad/, { timeout: 40_000 });
  await shot(page, 'emergency-8-whole');
  expect(errors).toEqual([]);
});

// 114 with nothing burning: the firefighters come down, find the caller, tell them off and slap
// them (the screen flashes red and shakes).
test('114 for nothing: the firefighters find the caller, tell them off and slap them', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { aim, errors } = await callFromHub(page, '114', 'fire-squad', NEAR);
  const fire = page.locator('.debug-text');
  await aim.at(HOLE);
  await expect(fire).toContainText(/fire-squad rappel (1|2)./, { timeout: 30_000 });
  await shot(page, 'emergency-fire-1-ropes');
  await aim.at(ROPES_EAST);
  await shot(page, 'emergency-fire-1b-sliding');
  await shot(page, 'emergency-fire-1c-sliding');
  await expect(fire).toContainText(/fire-squad mission/, { timeout: 15_000 });
  await aim.at(FLOOR_UNDER);
  await shot(page, 'emergency-fire-2-landed');
  // They come to the caller: the telling off, then the slap.
  await expect(page.locator('.emergency-caption-who')).toHaveText(/Firefighter|Lính cứu/i, {
    timeout: 30_000,
  });
  await expect(page.locator('.hud-hurt.flash')).toHaveCount(1, { timeout: 90_000 });
  await shot(page, 'emergency-fire-3-slapped');
  await expect(fire).toContainText(/fire-squad (regroup|ascend)/, { timeout: 30_000 });
  await shot(page, 'emergency-fire-4-leaving');
  expect(errors).toEqual([]);
});

// 114 with a fire in the Physics Lab (Phú 2026-12-01): they come down in the middle of the hall as
// always, but the lab's door is kicked in — never opened — and they run in through it, put the
// fire out, go back out and up the ropes; the door is whole again when the call is over. The player
// stands in the lab, looking at that door (the hall behind it not drawn until the first kick).
// Since Phase N11 the fire is on the free circuit bench in Electricity: they run in through the
// gallery and Electricity's sliding door (e2e/station.ts); the player stands in the gallery.
const LAB_STAND: Vec3 = [HUB_DOOR.at[0] + 3.35, 0, 0.6];
const LAB_DOOR: Vec3 = HUB_DOOR.at;
const BOARD = CIRCUIT_TABLE.trainer;
/** A 0.25 W resistor of 10 Ω across 12 V (circuit-fire.spec.ts): smoke, then fire within seconds. */
const OVERLOAD = JSON.stringify({
  parts: [
    {
      id: CIRCUIT_TABLE.part('part-resistor-10-1'),
      item: 'part-resistor-10',
      edge: 18,
      flip: false,
      setting: 0,
      broken: false,
    },
  ],
  wires: [
    [28, 21],
    [22, 29],
  ],
  volts: 12,
  burnt: false,
});

test('114 with a fire in the Physics Lab: they land in the hall, kick the lab door in, put the fire out, walk out and go', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = await continueFrom(
    page,
    labSave(LAB_STAND, LAB_DOOR, { [BOARD]: { circuit: OVERLOAD } }),
  );
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(LAB_STAND, LAB_DOOR);
  await expectDebug(page, 'Fire', `${BOARD} 0\\.\\d\\d`);
  await page.keyboard.press('p');
  await expectDebug(page, 'Phone', 'out — idle');
  let dialled = '';
  for (const digit of '114') {
    await page.keyboard.press('Digit' + digit);
    dialled += digit;
    await expectDebug(page, 'Phone', 'out ' + dialled + ' idle');
  }
  await page.keyboard.press('e');
  await expectDebug(page, 'Phone', 'out 114 talking dispatched');
  await page.keyboard.press('q');
  await expectDebug(page, 'Phone', 'away');
  const text = page.locator('.debug-text');
  const DOOR = /Doors:\s+\S*(physics-lab\/door-hub|simlab-hub\/door-physics) (\w+)( broken)?/;

  // Down the ropes in the middle of the hall, as always (the ropes round its centre, 0, −3).
  await expect(text).toContainText(/fire-squad mission [\d.]+ · lead simlab-hub/, {
    timeout: 60_000,
  });
  const landed = /lead simlab-hub (-?[\d.]+), (-?[\d.]+)/.exec(await text.innerText());
  expect(landed).not.toBeNull();
  expect(Math.abs(Number(landed![1]))).toBeLessThan(2.5);
  expect(Math.abs(Number(landed![2]) + 3)).toBeLessThan(2.5);
  await shot(page, 'emergency-kick-1-door-shut');

  // The leader at the lab's door, kicking it: watched every 100 ms until it is down, the pair never
  // opened by a card (no preparing or opening on its way).
  let kicked = false;
  const seen = new Set<string>();
  for (let i = 0; i < 1200; i++) {
    const now = await text.innerText();
    if (/m\/s kick/.test(now)) kicked = true;
    const door = DOOR.exec(now);
    if (door) seen.add(`${door[2]}${door[3] ?? ''}`);
    if (door?.[3]) break;
    await page.waitForTimeout(100);
  }
  expect(kicked).toBe(true);
  expect([...seen]).toEqual(['open broken']);
  await page.waitForTimeout(1500); // the leaves down on the floor (0.55 s; slower frames under SwiftShader)
  await shot(page, 'emergency-kick-2-broken');

  // In through it, the fire out, back out and up the ropes; the door still down meanwhile.
  await expect(text).toContainText(/lead physics-lab/, { timeout: 30_000 });
  await shot(page, 'emergency-kick-3-in');
  await expect(text).toContainText(/Fire:\s+— · fire-squad/, { timeout: 90_000 });
  await expect(text).toContainText(/fire-squad (regroup|ascend)/, { timeout: 30_000 });
  await expect(text).toContainText(/fire-squad ascend [\d.]+ · lead simlab-hub/, {
    timeout: 90_000,
  });
  expect(DOOR.exec(await text.innerText())?.[3]).toBe(' broken');
  await shot(page, 'emergency-kick-4-climbing');

  // The call over, the ceiling whole: the door whole again (standing in its open slot, then shut).
  await expect(text).not.toContainText(/fire-squad/, { timeout: 240_000 });
  await expect(text).not.toContainText(/door-hub open broken|door-physics open broken/);
  await page.waitForTimeout(1600); // stood up again (1.4 s)
  await shot(page, 'emergency-kick-5-whole');
  expect(errors).toEqual([]);
});
