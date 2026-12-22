import { expect, test } from '@playwright/test';
import { beforeSlot, focusOf, stock } from './byHand';
import { continueInto, sceneSave } from './saves';
import { OHM, WING_SCENE } from './station';
import { afterFrame, Aim, expectDebug, lookAngles, shot, use, type Vec3 } from './support';

// Phase N2's cabinets (room, docs/phase-n2-design.md §2.2), since Phase N11 a station's own parts
// shelf beside its bench (open, no doors), played by hand in the real app: Continue from a save of a
// player before Ohm's law's shelf OL in Electricity (no developer jump); the stock counted (debug
// panel's Stock line); a 100 Ω resistor aimed at on OL3 and taken (a world entity in the hands, one
// fewer in stock); put back on its shelf. Where the pieces stand comes from the stock's own layout
// (stock.ts); the shelf's sign names it.

const total = stock.slots.reduce((n, s) => n + s.pieces.length, 0);
const slot = stock.slots.find(
  (s) => s.shelf.cabinetId === OHM.shelf.entityId && s.item.id === 'board-resistor-100',
)!;
const focus = focusOf(slot);
/** Before the slot, level with it, at arm's length from the shelf. */
const at = beforeSlot(slot);
const STAND: Vec3 = [at.x, 0, at.z];

test('station shelves: take a piece from its shelf beside the bench, put it back', async ({
  page,
}) => {
  test.setTimeout(180_000);
  expect(slot.shelf.id).toBe(`${OHM.code}3`);
  const errors = await continueInto(page, sceneSave(WING_SCENE, STAND, slot.center));
  const aim = new Aim(page);
  [aim.yaw, aim.pitch] = lookAngles(STAND, slot.center);
  await expectDebug(page, 'Room', OHM.room);
  await expectDebug(page, 'Stock', `${total}/${total} in stock`);
  await shot(page, 'station-shelves-1-shelf');

  // Open storage: no door to open first; E takes one into the hands.
  await use(page, aim, slot.center, focus, 'Take one');
  await expectDebug(page, 'Holding', slot.pieces[0]!.entityId);
  await expectDebug(
    page,
    'Stock',
    `${total - 1}/${total} in stock · holding a piece of ${slot.shelf.id}`,
  );
  await shot(page, 'station-shelves-2-taken');

  // Held, aimed at its shelf: E puts it back.
  await aim.at(slot.center);
  await expectDebug(page, 'Focus', focus);
  await expect(page.locator('.hud-prompt')).toContainText(`Put it back on shelf ${slot.shelf.id}`);
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await expectDebug(page, 'Stock', `${total}/${total} in stock`);
  expect(errors).toEqual([]);
});
