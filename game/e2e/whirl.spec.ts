import { expect, type Page, test } from '@playwright/test';
import {
  dragAlong,
  dragAt,
  fit,
  type HandStation,
  pieceFor,
  press,
  wingHand,
  closeTablet,
  openTablet,
  tabletPanel,
} from './byHand';
import { D_TABLET, DYNAMICS, frameOf, roomMiddle, WHIRL as AT_WHIRL } from './station';
import {
  Aim,
  approach,
  continueFrom,
  EYE_HEIGHT,
  expectDebug,
  labSave,
  menuContinue,
  use,
} from './support';

// Phase N3 in the real app: uniform circular motion by hand, since N11 phase 2a (2026-12-14) on its
// own bench in the Dynamics room with its parts on shelf CM beside it. Continue from a save before
// the whirling frame's board and read it; the nylon string, the 40 g bung and the marker clip (CM2),
// the 100 g hanger and a 100 g mass (CM3), the stopwatch (CM1), fitted (E aimed at the frame); the
// clip dragged to L = 0.35 m and the hanger down until the clip rests under the tube; the hanger let
// go (RUN, E): the stopwatch times ten turns. E on the stopwatch reads T against theory. Reload and
// Continue. Points: the frame as it stands at work on its bench (e2e/station.ts), its tube's top
// 0.55 m over the bench.

const STATION = AT_WHIRL.id;
const piece = (name: string) => AT_WHIRL.piece(`whirl-${name}`);
/** The frame's own frame (its base's centre on the bench, local +z towards the player). */
const FRAME = frameOf(STATION);
const BASE = AT_WHIRL.apparatus.position[1];
const TUBE_TOP = BASE + 0.55;
const onFrame = (x: number, y: number, z: number) => FRAME.at(x, BASE + y, z);
/** The tube's axis on the bench (world x, z), where the string runs down. */
const AXIS = onFrame(0, 0, 0);
const WHIRL: HandStation = wingHand(AT_WHIRL, onFrame(-0.12, 0.02, 0.08)); // the base's front left
const STOPWATCH = onFrame(0.1, 0.05, 0.08);
const SAVE = labSave([AT_WHIRL.boardStand.x, 0, AT_WHIRL.boardStand.z], AT_WHIRL.board);

// Theory written out here: M = 0.2 kg, m = 0.04 kg, L = 0.35 m: M·g = m·ω²·L.
const G = 9.81;
const OMEGA = Math.sqrt((0.2 * G) / (0.04 * 0.35));
const T = (2 * Math.PI) / OMEGA;

async function expectStation(page: Page, pattern: string) {
  await expectDebug(page, 'Station', `${STATION} ${pattern}`);
}

test('whirling bung by hand: string, bung, hanger and mass, clip at L, let go, ten turns, reload', async ({
  page,
}) => {
  test.setTimeout(1_800_000);
  const errors = await continueFrom(page, SAVE);
  const aim = new Aim(page);
  // The save's view exactly, not the panel's whole degrees (sync): half a degree is 9 mm a metre
  // away, as much as the small parts aimed at here are wide.
  [aim.yaw, aim.pitch] = [SAVE.player.yaw, SAVE.player.pitch];
  await expectStation(
    page,
    'idle length=0.3 hangingMass=0.2 bungMass=0.04 stopwatchResolution=0.01 step 0/7',
  );
  await use(page, aim, AT_WHIRL.board, AT_WHIRL.boardId, 'Inspect');
  await expectStation(page, 'idle .* step 1/7');

  for (const name of ['string', 'bung-40', 'hanger', 'mass-1', 'clip', 'stopwatch']) {
    await fit(page, aim, WHIRL, piece(name));
  }
  // Still idle: L is a setting made by dragging the clip down the string (its step gates RUN).
  await expectStation(page, 'idle length=0.3 hangingMass=0.2 bungMass=0.04 ');

  // Phase N8d: the marker clip squeezed shut on the string (its finishing action, E).
  await press(
    page,
    aim,
    [AXIS[0], TUBE_TOP - 0.3, AXIS[2]],
    pieceFor(page, piece('clip')),
    'Squeeze the clip shut on the string',
  );

  // L: the clip dragged down the string to 0.35 m from the tube's top; the hanger drawn down until
  // the clip rests under the tube (3 cm).
  await dragAt(
    page,
    aim,
    WHIRL,
    [AXIS[0], TUBE_TOP - 0.3, AXIS[2]],
    [AXIS[0], TUBE_TOP - 0.35, AXIS[2]],
    'Drag the Marker clip',
  );
  // The hanger where the mounts hang it (items.json): the string's mount 0.175 m over the frame's
  // centre (0.31 m over the bench), the hanger's 0.3 m under that, 0.03 m higher at the start (its
  // slide: how far short of the clip's place under the tube); drawn 3 cm down.
  const hanger = onFrame(0, 0.31 + 0.175 - 0.3 + 0.03, 0);
  // By the whole-pixel view move worked out for 3 cm down (dragAlong): what the drag leaves of the
  // gap is the run's input (the clip's ±5 mm) and shortens the radius.
  await approach(page, aim, WHIRL.stand.x, WHIRL.stand.z, 0.15);
  await dragAlong(page, aim, hanger, [0, 1, 0], -0.03, 'Drag the Hanger');
  await expectStation(page, 'configured length=0.35 hangingMass=0.2 bungMass=0.04 ');

  await press(page, aim, hanger, pieceFor(page, piece('hanger')), 'Let go of the Mass hanger');
  await expectStation(page, '(running|completed)');
  await expect(page.locator('.hud-toast.warn')).not.toContainText(['not just under']);
  await expectStation(page, `completed .*period=${T.toFixed(3)}`);
  await use(page, aim, STOPWATCH, pieceFor(page, piece('stopwatch')), 'Read the results');
  await expect(page.locator('.results-panel tr[data-result="period"] .measured')).toContainText(
    T.toFixed(2),
  );
  expect(errors).toEqual([]);

  // On a tablet from the dock TD: the result beside its theory, the runs kept, the guide's steps.
  const tablet = await openTablet(page, aim, WHIRL, D_TABLET, roomMiddle(DYNAMICS));
  await expect(tabletPanel(page).locator('tr[data-result="period"] .measured')).toContainText(
    T.toFixed(2),
  );
  await expect(tabletPanel(page).locator('tr[data-result="period"] .theory')).not.toBeEmpty();
  await closeTablet(page, aim, tablet, WHIRL);

  await aim.at(AT_WHIRL.at(0, EYE_HEIGHT, 3));
  await page.waitForTimeout(1500);
  await page.reload();
  await menuContinue(page);
  await aim.sync();
  await expectStation(page, 'configured length=0.35 hangingMass=0.2 bungMass=0.04 ');
  expect(errors).toEqual([]);
});
