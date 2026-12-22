# Seats report — sitting on the hub's benches (2026-12-01)

Phú, 2026-12-01: "Thêm tính năng để người chơi có thể ngồi lên ghế trong hub." Branch
`feat/hub-seats` (from `main` c7ab4ac).

## What was there, and why it never showed

Sitting already existed (Phase F-1, `gameplay/player/RestSystem.ts`): items with `rest` data (the
hub's twelve `hub-bench` placements with three places each, the chairs, the beds) offered "Sit
down", and the view moved to the seat. But in the real game **E sat the player down and stood them
up again in the same frame**: the interaction system performed the action (RestRequested, handled
at once), then RestSystem — later in the same update — read the same E press as "get up". The unit
test called `perform` directly, so it never saw it. A unit test now taps E as a key does.

Other gaps against the brief: the player's own body stayed standing where they had stood (seen in
front of the seated view and in mirrors), no place was ever taken by someone else, the place was
the one nearest the feet (not the one looked at), a chair could be sat on backwards, Space did not
stand up, and nothing in the prompt said how to get up.

## How sitting works now

- **Data** (`gameplay/item.ts` `rest`): `kind` `sit`/`lie`, its places `spots[].at` (from the
  item's centre, its frame: a seat's top; a long bench has several) and an optional `yaw`: the way
  the body faces on a seat with a front (the chair: `yaw` 0, its front at −z). Without it a seat
  faces out towards where the player stood (a backless bench has two sides). Any item with `rest`
  and the `rest` behaviour is a seat, in any scene. The teacher-room chair, which faced the wall, is
  turned to face the room (`rotationY` π).
- **Rule** (`RestSystem`): "Sit down" (E) sits on the free place nearest the line of sight (the end
  of the bench aimed at). A place is taken when a person of the world is on it (sitting down or
  seated: `NpcView.sit > 0`) or another player is seated or lying there (their pose's `restAt`),
  within 0.35 m (`placeTaken`, wired in `Game.ts` through the `seats` port of the interaction
  system). With every place taken the action is refused: "Someone is already there." / "Đã có
  người ở đó rồi." (prompt and `ActionBlocked`). Seated, the player cannot walk; looking is free.
  E, Space or a step stands up — not the E that sat them down, and a walking key already held while
  sitting down must be let go first. Hands must be empty to sit (as before).
- **Physics** (`PhysicsSystem.followRest`): gameplay never moves the capsule. While
  `state.player.rest` is set, physics puts the capsule at the seat's place (its feet at the floor
  they stood on, under the seat) and holds it there — the character controller does not run, so the
  furniture is no obstacle and no walking intent applies; when rest ends it puts the capsule back
  where they stood (`RestState.from`). Both are teleports (drawn at once). The gait resets while
  resting (no footsteps from those moves).
- **View**: the camera is at `rest.eye` (as before), now from the body's height: the hip joints
  `SEAT_HIP` (0.07 m) over the seat's top, the eye 0.40 of the height over them (0.93 − 0.53, the
  body model's joints) — 1.22 m over the floor on a 0.45 m bench for the 1.75 m default character.
  `BodyView` draws the player's own body seated (thighs along the seat, shins down, hands on the
  lap), sat 0.12 m back as the actors sit, facing the seat's way and turned at most 0.6 rad towards
  the view, the head taking up to 1.1 rad more; the view itself turns freely. The skirt's cloth is
  told the seat height. Lying, the body is not drawn. The HUD prompt says "E Stand up" ("Đứng dậy";
  "Get up" / "Dậy" from a bed); the debug panel has a `Seat:` line.
- **Multiplayer**: unchanged protocol: poses already carried `rest` and `restAt`; other players
  are drawn seated at the seat (their actors now with the same `SEAT_HIP`), and their seated poses
  take places here. The pose's `x, z` is now the seat (the capsule is there).
- **Touch**: the E (Use) button sits down when aimed at a bench and stays offered while seated
  (`touchOffers` already offered it), so the same button stands up; the stick stands up too.
- **Save**: not saved (no format change). A save made while seated records where the player stood
  (`SaveSystem.capture` reads `rest.from`), so a load stands them there.

## Checks

The machine was saturated by other agents' runs (CPU load 96 %, Rapier failing to load for lack
of memory), and the lead then stopped further e2e runs from workers.

- `npm run check` (once, under that load): **FAIL** — typecheck, lint and format check passed;
  the unit tests had 31 failures in 17 files, all `Test timed out in 5000ms` (22) or `Physics
engine could not be loaded: memory access out of bounds` (7). Those 17 files rerun with
  `npx vitest run <the 17 files> --maxWorkers=2 --testTimeout=60000`: **PASS** but for
  `propsWiring.test.ts` (its own 20 s timeout), which **PASS**ed alone
  (`npx vitest run src/platform/render/propsWiring.test.ts --testTimeout=120000`, 9/9).
- After that, one file at a time (`npx vitest run <file> --maxWorkers=1 --testTimeout=60000`):
  **PASS** — `RestSystem.test.ts` 10/10 (the seat rules: E sits and stays seated, E/Space/a step
  stands, a held key let go first, the place looked at, taken by another player, all taken refused
  with the reason, the capsule at the seat through physics and back, the save, the seated eye;
  `placeTaken` for people and players), `PhysicsSystem.test.ts` 47/47, `gait.test.ts` 3/3,
  `persistence.test.ts` 27/27, `strings.test.ts` 4/4, `InteractionSystem.test.ts` 16/16,
  `body.test.ts` 19/19, `PlayerSystem.test.ts` 6/6, `Peers.test.ts` 4/4, `content.test.ts` 49/49,
  `Game.test.ts` 44/44.
- `npx tsc --noEmit`, `npx eslint` and `npx prettier --check` on the changed files: **PASS**.
- `e2e/seats.spec.ts` (`SIMLAB_DEV_ONLY=1 npx playwright test e2e/seats.spec.ts --project=dev
--workers=1`, SwiftShader): first run — the phone test (touch E sits, a drag looks round
  seated, E stands up back where they stood) **PASS**; the hub walk test **FAIL** (it read the
  position from the 4 Hz debug text of the frame that sat down, before physics moved the capsule:
  the seat line already said seated) and the chair test **FAIL** (the mouse turn before E missed
  the chair: the view ended at yaw −70°). Both fixed in the spec (a poll for the position; the save
  looks at the chair, no turn). The rerun: **NOT RUN** (e2e stopped on the machine).
- `e2e/touch.spec.ts`, `e2e/controls.spec.ts`: **NOT RUN** (same reason).
- Seen in the phone run's picture (SwiftShader): the seated view from the lower eye, "E Stand up",
  no standing body in front of the view.

## Known limitations

- A person of the world whose day sends them to a seat the player is on still sits there (people
  do not check the player's place); only the player's side refuses taken places. In the hub only
  ring-bench-4's and ring-bench-2's middle places are on a schedule (Mr. Quang, the other person).
- While seated the capsule stands, full height, under the seat: something thrown at the space above
  a seated player's head still counts as a hit; dynamic objects lying on the seat's place are pushed
  off as the capsule arrives.
- The body is not drawn lying on a bed (hidden); other players see a lying actor as before.
- The seated pose uses fixed angles (thighs 1.5 rad, knees −1.5 rad), not IK to the floor: on a seat
  much higher or lower than 0.45 m the feet float or sink a little.
- The prompt's "taken" reason refreshes on focus and seat events, not when a person sits down while
  the player keeps aiming; E still refuses with the reason at that moment.

## Decisions for Phú

- The capsule moves to the seat (as the brief asked) instead of staying where the player stood (the
  Phase F-1 choice): other players, people and mirrors now find the player at the seat.
- A place aimed at but taken falls back to the bench's nearest free place; only a full bench is
  refused. Say if an aimed, taken place should refuse instead.
- A step (or the stick) stands up, as Phase F-1 did, rather than being ignored while seated.
- The teacher-room chair was turned to face the room (it faced the wall).
