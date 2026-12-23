# Phase K report — parts slid by hand, the lit board, the set-down copy, the test setup (2026-11-30)

Phú, 2026-11-30: every experiment's objects handled directly ("ở chuyển động thẳng đều thì ta có
thể cầm vật di chuyển qua lại ở trong khung đường đó (không thể cầm ra ngoài)"); the teacher's
board lit so it is clearly seen; the realistic Ultra people removed (docs/phase-max-report.md §5);
the teacher's test setup made professional; the extinguisher showing, as a see-through copy, where
it will be set down. Asked (AskUserQuestion): sliding a part that is a setting changes that
setting, other parts slide for the feel and RUN starts from the model's start; the air track
first, the other experiments after Phú has tried it; the test setup laid out as the Settings page.

Status: built and checked; §1, §5, §7 (the first-visit wait), §9 and §10 committed on 2026-12-01
(Phú: commit what passed): `279bc72` (§9), `a85440d` (§1), `efb6d22` (§5), `7a8cbf4` (§7's
wait), `7aeabed` (the benches' p99), `1f1bb24` (§10). The visual changes still wait for Phú's look
on his display.

## 1. Parts slid by hand (`bench.handles`, HandleSystem)

- Data: an item's `bench.handles` (gameplay/item.ts): a part's track in the rig's frame (`origin`,
  unit `axis`, `range` in m), the aim's `radius`, a localized `name`, and what it is — a
  `parameter` of the experiment or a model `variable`. Checked by the schema (one of the two, a
  unit axis, low < high).
- `gameplay/experiment/HandleSystem.ts`: aimed at on its apparatus (the interaction's focus), the
  nearest part along the view within reach and its radius is offered first ("Drag the glider (hold
  the left mouse button)" / "Kéo xe trượt (giữ chuột trái)"). The left button held (no E, since
  the evening of 2026-11-30: see "Dragged with the mouse" below), the view slides it: the value where the view
  passes nearest its line, kept off the track's ends; the grab's offset kept, so it does not jump.
  - A **parameter** is set with the desk's own command (`ExperimentCommand` set: the station's
    refusals, locks and other players as for the dial), snapped to its nearest preset or step.
  - A **variable** is drawn where the hand leaves it (`StationSystem.placeByHand`) while no run
    goes; RUN clears it and the run starts from the model's start. Never a model input, never saved.
  - Refused while a run goes ("Wait for the run to end." / "Đợi lần chạy kết thúc đã.").
  - `HandleAimChanged` tells the HUD when the part aimed at changes (its prompt is drawn on events).
- The bench pose (StationSystem) draws hand-placed variables over the run's samples, and a
  hand-set parameter over a finished run's inputs, while no run goes (no allocation per frame).
- **Only the air track (uniform motion and Newton's second law) has handles so far**: the glider
  (`distance`, 0–0.8 m) and light gate B (`gateB`, its presets 0.4–0.7 m). The other experiments
  wait for Phú's word on how it feels.

### Dragged with the mouse, outlined, striking its ends (Phú, evening of 2026-11-30)

- **The left button, not E.** The left button is the `throw` action (`Mouse0`, read only while the
  mouse is captured): with empty hands a click performs the focused target's first `click` action
  (taking a paper), holding something it throws. The handle's offer is now `click` and the new
  `clickOnly` (InteractionAction): `clickAction(id)` finds it first, so a left click takes the part;
  `primaryAction` / `secondaryAction` (E, F) pass it by and do what they did before handles existed
  (on the air track E is the bench's own first action again, as the unit test checks). The part is offered only while the aim is
  on it with empty hands (`aim()` now also needs `heldId === null`), so the left button changes
  nothing anywhere else: a held object is still thrown, a paper still taken. While dragging,
  `HandleSystem` follows `isHeld('throw')`; released, the part stays.
- **Touch: the existing "⤴ Throw" button held** (TouchControls presses `throw` while a finger is on
  it), the same action as the mouse: no new control. The HUD (told `touch` by main.ts) names the
  key ⤴ and adds "(hold the button)" / "(giữ nút)" instead of "(hold the left mouse button)" /
  "(giữ chuột trái)". The action's own label is "Drag the {name}" / "Kéo {name}"; the HUD shows
  it with LMB first and E's own action after it.
- **The outline.** `platform/render/handleView.ts` outlines every shown mesh of the part's rig
  group (named as the handle: `glider`, `gate-b`) with the game's amber outline (`outlines.ts`),
  its own `Outlines` set: no diamond marker over it, and its glow its own — the usual pulse while
  aimed at, steady at 1.5× width and brightness while dragged (`Outlines.bright`), gone when the aim
  leaves. Re-made only when the part aimed at changes (compared by entity id and handle object);
  nothing allocated per frame. WebGPU (Ultra) gets the no-stencil outline as the other set does.
- **Striking an end.** While dragging, `strikeSpeed` (HandleSystem) finds the frame the part comes
  to rest at an end of its range, with its speed: |where the hand took it (unclamped) − where it
  was| / dt, in m/s along its track. Once per arrival: it may strike again only after leaving the
  end by more than 5 mm (no repeats while pressed against it). From `HANDLE_HIT_SOFT` = 0.15 m/s,
  `HandleHitLimit {entityId, handleId, speed, position}` (GameEvents) is published, `position` the
  part's track point at that end. Gameplay only tells; no value changes (the part's value is the
  clamped one either way).
  - **Sound** (`SoundCues`, `handleHit`): from `HANDLE_HIT_HARD` = 0.6 m/s the impact bank's sound
    for the part's `material` (new optional handle field: glider `metal` → `impact-metal`, gate B
    `plastic` → `impact-hard`; the apparatus's look without one), gain 0.8 × speed / 0.6, at most
    1.6; slower, the soft knock (`impact-soft`), gain 0.15 + 0.45 × speed / 0.6 (≈0.26–0.6).
  - **Sight** (`HandleView`): from 0.6 m/s a burst of sparks (a `Particles` pool, as `breach.ts`
    and `fireView.ts` use): 14 at 0.6 m/s, more with speed, at most 36, 4 cm, thrown up and out at
    up to 1.6 m/s, 0.3–0.6 s; orange and not added light (first tried as added yellow 1.2 cm
    sparks: lost on the white bench in the still). **No camera shake**: the only one
    (`EmergencyView.shake`) reads the emergency's blast and stun state; there is no general shake
    to reuse, so none was added.
  - The strike's point is the part's track point at the end (the glider's middle): the track has
    no stop drawn at 0 or 0.8 m, so the sparks come from the glider itself.

## 2. The teacher's board lit

- The whiteboard's face is its own finish, `board-face` (#f4f6f8 satin, glowing × 0.45 of its
  colour), over a backing panel that stays the body; the teacher's writing stays 1 mm over it.
- A board light (`board-lamp`, a 1.4 m light bar, material `light`) above each of the four boards:
  the Physics, Chemistry and Biology labs and the teacher room. Placement heights are bases: the
  boards stand 1.25–2.15 m, the bars at 2.2 m.
- No new real light: the labs' light pools are full (8 other lights per scene pair; a Chemistry or
  Biology lab with its annex and the hub already take 8), and Low has no room lights.

## 3. The set-down copy (the CO₂ extinguisher)

- Item flag `setDownPreview` (only the CO₂ extinguisher has it). While held, the interaction asks
  physics 20 times a second where a set-down at the aim would put it (`ObjectHolder.previewSetDown`:
  the same checks as `planSetDown`, keeping no plan); the renderer draws a see-through copy of the
  held object there (its geometry shared, one pale unlit material, no shadow), hidden where it
  cannot be set down, gone when let go.

## 4. The test setup

- `TestSetupView` as the Settings page: the subjects on the left in their lab's colour (Physics the
  interface cyan), each with how many of its simulations are chosen; the chosen subject's topics on
  the right as rows turned on and off by a click, a tick in the subject's colour; under them rows
  for the number of questions (‹ n ›), the kinds and the levels as chips. No native checkboxes or
  grey drop-downs, no gradients. Its CSS block in `styles.css` replaced.

## 5. A phone held sideways (afternoon, 2026-11-30)

Measured first at 844×390, 740×360 and 932×430 (`?device=phone`): the test form was 100–128 px
tall with "Write it" off the screen, the menu's buttons under Play off the screen, the touch
buttons' small column out of line with the big one. Changed (a computer's layout is not touched):

- **Test form** (`@media (height <= 520px)`): it fills the screen over the teacher's line; the
  subjects and a new "Test options" tab (`testSetup.options`, shown only there) on the left, the
  chosen subject's rows or the options on the right, the answers always at the foot; every control
  44 px.
- **Touch buttons**: Closer / Pour / Put away level with More / Throw / Use, row by row; the word
  is read first and the key under it small; long words wrap ("Điện thoại") instead of being cut.
- **Menu** (`liveMenu.css`, `height <= 520px`): the name small at the top left with its line and
  the trailer under it, the character, Play wide, the other three in a row; the wheel's "scroll to
  turn the view" hint hidden on touch.

Probe (not in the suite): `npx playwright test -c .claude/phone/playwright.config.ts phone-ui`.
"Write it" in view at all three sizes (327–371 of 390, 297–341 of 360, 367–411 of 430); the Use
button tapped at all three. Looked at again later that afternoon at all three sizes: the test form
is fine.

### Buttons only when they can act (Phú's option 2C, evening of 2026-11-30)

- **Which**: Use (E), Throw (⤴), More (F), Put away (Q), Pour (R) and Closer (C) come and go; the
  stick, the look area, Bag, Tasks, Explain, Phone and Pause stay. (There is no jump or crouch
  button.) A computer's layout is not touched.
- **The rule** (`platform/ui/touchOffers.ts`, `touchOffers`, the same facts the HUD's prompt is drawn
  from; nothing allocated):
  - holding: Use always (set down, drop, or use it on what takes it); Throw if it is throwable; Put
    away if it goes in the inventory; Closer for glassware (a container), Pour for one that pours;
  - the phone out: Use (call, hang up), Put away, More (delete a digit) while no call goes;
  - empty hands: Use / More while the focus has a first / second action; Throw while it has a click
    action (a paper taken, **a part dragged** on the air track: the ⤴ button held, Section 1); Put
    away (take out) while the selected slot holds something (the phone too), not a chosen paper,
    which E holds up — then Use; talking (a lecture too), Use, as E goes on; sitting or lying, Use
    (E gets up; the stick does too).
  - A blocked action still shows its button: the tap gives the reason, as the prompt does.
- **When it is asked**: the HUD tells (`Hud.onPrompt`, set in main.ts) each time it draws the prompt
  — the prompt already follows every event that changes what the keys do (focus, grab and release,
  the handle aimed at, the phone, the inventory, papers, conversations, procedures…) — and
  TouchControls asks the rule on its next frame. No new game event was needed.
- **Places kept**: a button that cannot act gets `.off`: it fades and shrinks to 0.8 in 140 ms in
  its own place (opacity, `visibility: hidden` after the fade, no taps, `aria-hidden`); nothing
  moves under the thumb. A button under a finger stays until it is let go (a part dragged with ⤴
  while the view leaves the apparatus). Shown buttons keep their size (phone 60 / 44 px).
- **The prompt's key** on touch is the button's own cap (`TOUCH_KEYS`): "⤴ Throw" and "E / ⤴" for
  a paper, instead of "LMB"; E, F, Q, R, C were already the buttons' caps.
- **Checks**: `npx vitest run src/platform/ui/touchOffers.test.ts` PASS (6: nothing, a door, the
  focus's second and click actions, held items, the phone, the slot and paper, talking and
  resting). `npm run check` PASS (348 files, 4254 tests; a first run had
  `EnzymeActivityStation.test.ts` time out at 6 s while the phone probe loaded the machine, then
  PASS alone in the rerun). Phone probe `npx playwright test -c .claude/phone/playwright.config.ts
phone-ui -g "only when they can act"` PASS at 844×390, 740×360 and 932×430 (SwiftShader, Edge,
  touch): the Physics Lab, looking at the ceiling, focus "—", no button shown; at the hub door,
  Use alone ("E Back to SIMLAB Hub"); at the steel ball, Use and More ("E Grab F Inspect"); the
  ball taken with a tap on Use, Use / Throw / Put away ("E Drop ⤴ Throw Q Put away"), Use's box
  unchanged, every shown button ≥ 44 px, no "LMB". Pour and Closer with held glassware, the
  phone's buttons and a dragged part's ⤴: run on the page since (the table below).
- Not looked at on a real phone; the 140 ms fade not judged by eye.

#### The held cases on the page (2026-12-01)

The phone probe got a group `844x390 held` (`.claude/phone/phone-ui.spec.ts`, `?device=phone`,
touch, SwiftShader in Edge): taps on the buttons, and two fingers at once through CDP
(`Input.dispatchTouchEvent`, one session for the page) for a button held while the other finger
turns the view. Nothing in the game needed fixing; the first run's two failures were the probe's
(a new CDP session per touch: "Must send a TouchStart first").

| Case                             | What was checked                                                                                                                                                                                                                                                               | Result |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Glassware held (the wash bottle) | Aimed at: Use only ("E Grab"). Taken with a tap on Use: Use, Pour, Closer — no Throw (not throwable), no Put away (not for the bag); prompt "E Set down · R Squeeze (hold) · C Look closely (hold)", no "LMB". Closer held 0.6 s by a finger: it stays; let go: the same three | PASS   |
| The phone out                    | Looking at the ceiling: no button. Phone tapped: Use, More, Put away ("E Call · F Delete · Q Put the phone away"). "1" on the keypad, Use: ringing, More gone (Use, Put away). Put away: no button                                                                             | PASS   |
| An air-track part dragged with ⤴ | Gate B aimed at: Use and ⤴ ("⤴ Drag the light gate B (hold the button) · E Inspect"). ⤴ held by one finger, a second finger dragged across the free screen: gate B to its 0.4 m setting; ⤴ still shown while held; both fingers lifted: gate B stays at 0.4 m                  | PASS   |

Command: `npx playwright test -c .claude/phone/playwright.config.ts phone-ui -g "844x390 held"` —
PASS (3/3, 48 s). Stills `844x390-held-1-bottle` … `-9-gate-dragged` in the phone probe's output
folder. Seen in the still of the drag: the "H Explain this experiment" hint sits over the prompt's
line at 844×390 (each only partly readable); not changed here.

## 6. Play as: computer or phone, in Settings (2026-11-30)

Settings › Controls › "Play as" (`menu.deviceMode`): Automatic (as the device is found, the
default), Computer (keyboard and mouse), Phone or tablet (touch buttons, phone or tablet by the
screen's shorter side). Kept in the browser (`simlab.settings.device`, `loadDeviceMode` /
`saveDeviceMode`), never in the save; `?device=` in the address still wins. The controls are built
at start (`detectDevice(mode)` → `deviceFor`), so a choice that gives other controls shows a row
"Restart now" (the shared `menu-button primary`); it reloads the page, and leaving the page saves
the game (`pagehide`). `SettingsPanel.selector` is public so the Controls section draws the choice
as ‹ value ›.

| Check                            | Command                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deviceFor`                      | `npx vitest run src/platform/device.test.ts`                                                      | PASS (7)                                                                                                                                                                                                                                                                                                                                                       |
| Restart and back                 | `npx playwright test -c .claude/phone/playwright.config.ts device-mode` (probe, not in the suite) | PASS (2/2: a computer window auto → computer, no restart → phone or tablet → "Restart now" → `data-device=tablet`, touch controls → back to auto → `computer`; the row on a phone in Vietnamese). Two earlier runs FAIL: one reloaded by another session's file save, one stuck checking a radio in the sliding track; the probe now uses ‹ › as a player does |
| Whole check                      | `npx tsc --noEmit`, `npx eslint .`, `npx prettier --check .`, `npx vitest run`                    | PASS (4241/4241). `npm run check` once FAIL on another session's unformatted `PromoVideo.ts`, formatted by it since                                                                                                                                                                                                                                            |
| Settings and menu                | `npx playwright test e2e/settings.spec.ts e2e/menu.spec.ts --project=warmup --project=dev`        | First run 9 PASS, 2 FAIL while another session's menu e2e shared the server. Rerun alone (`SIMLAB_DEV_ONLY=1 … -g "ceiling                                                                                                                                                                                                                                     | High and Ultra"`): "Physics Lab ceiling" PASS; "High and Ultra ask first" FAIL again, the same way: the page reloads right after Ultra is turned on, then the General tab is never visible. Not from the device mode (its only reload is the Restart button). Likely cause, already in HEAD: Vite's dependency scan fails on `virtual:wallpaper-city`(imported by`src/platform/wallpaper/main.ts`, provided only by `vite.wallpaper.config.ts`), so the dev server pre-bundles nothing and reloads the page when Ultra's packages are first imported |
| Dev scan fixed                   | `vite.config.ts` `optimizeDeps.entries: ['index.html']`; a dev server started with `--force`      | The scan no longer fails on `virtual:wallpaper-city` (it crawled `wallpaper.html`, whose module only `vite.wallpaper.config.ts` provides): no "Failed to run dependency scan", dependencies pre-bundled. In HEAD since the wallpaper page (Phase W).                                                                                                           |
| Settings and menu, after the fix | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/settings.spec.ts e2e/menu.spec.ts --workers=1`         | 10 PASS, 1 FAIL: "High and Ultra ask first" no longer reloaded; its free-fall run under Ultra was at t = 0.499 of 0.553 s when the 15 s wait ended (SwiftShader, 2.7 s a frame). The test now waits 150 s for that run and has 360 s in all (only the time; the values checked are the same).                                                                  |
| High and Ultra, after            | `… e2e/settings.spec.ts -g "High and Ultra ask first" --repeat-each=2`                            | PASS 2/2 (2.9 and 2.0 min). One earlier pair FAIL: a reload while another agent saved `DoorSystem.ts` (the dev server reloads on a source save), and the 180 s limit at 3.5 s a frame with the machine busy.                                                                                                                                                   |

## 7. A lab dark through its open hub door (2026-11-30)

Phú, asked first: High, in the browser; the lab is black (not dim) behind the open door and lights
up only once walked into. Earlier session: lights assigned and the room awake (headless), so the
fault was in what is drawn.

- **Seen** (probe `.claude/probe/via-corridor.spec.ts`, gitignored; Edge on the RTX 5070, High):
  the way a new game goes — walked from the clean-area corridor into the hub, to the Physics Lab
  door, E. The doorway was the background colour (no floor, no benches) for 0–4 s after the leaves
  opened, the lab drawn at 8 s. Log: `physics-lab` attached at +31.7 s (ahead, as the player walked
  up), door opening at +36.5 s, "Shaders of 1503 new objects ready in 6110 ms" at +38.0 s. A save
  continued in the hub beside the door (`door-open.spec.ts`) did not show it: no attach ahead, the
  door waits in `preparing`. SwiftShader at High ran ~1 fps (the door never opened in 4 s): no use.
- **Cause**: `SceneManager.attach` makes the scene resident and publishes `SceneAttached`, then
  awaits `settleAttach` (the renderer's `precompile`, which keeps everything of that scene on
  `PENDING_LAYER` until its shaders are compiled). `DoorSystem.open` took "resident" as ready: a
  request while an attach ahead (`prepare`) was still settling opened the leaves at once onto an
  undrawn scene. Not the lights.
- **Fix** (`DoorSystem.open`, one condition): resident and no attach of it under way
  (`this.attaching`) → opening; otherwise `preparing`, awaiting that same attach (`attachOnce`
  shares it). The leaves now stay shut until the scene behind can be drawn (up to the compile's
  time on a first visit: 6–9 s at High on this machine).
- Test: `DoorSystem.test.ts` "a request once the scene behind is resident but its attach not done
  waits for it": the fake made resident before its attach resolves, as the scene manager does.

| Check                    | Command                                                                                                                                  | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New test, before the fix | `npx vitest run src/gameplay/door/DoorSystem.test.ts -t "resident but its attach not done"`                                              | FAIL (expected `preparing`, received `opening`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Door tests, after        | `npx vitest run src/gameplay/door/DoorSystem.test.ts`                                                                                    | PASS (53/53)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Whole check              | `npm run check`                                                                                                                          | PASS (347 files, 4243 tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Real GPU, after          | `PROBE_TAG=fixed-gpu PROBE_LABS=<lab> npx playwright test -c .claude/probe/playwright.gpu.config.ts via-corridor` (Edge, RTX 5070, High) | Physics PASS: shaders ready +47.26 s, leaves opening +47.83 s, the lab drawn in the 0 s still. Biology PASS: ready +40.70 s, opening +41.20 s. Chemistry PASS (2026-12-01, `PROBE_LABS=chemistry-lab`): attached +32.9 s, "Shaders of 973 new objects ready in 4264 ms" +37.3 s, E +46.4 s, opening +47.7 s; the lab's green floor in the gap of the 0 s still, the lab whole at 1 s. Its first run FAIL before the door (stuck at the hub's middle, the view turned); the probe now walks round the reception desk by waypoints, aimed again every second, ending square to the door (a second run's oblique view was not judged) |
| Transitions              | `npx playwright test e2e/transitions.spec.ts --project=dev --workers=1`                                                                  | PASS (2/2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Room sleep               | `npx playwright test e2e/room-sleep.spec.ts --project=dev --workers=1`                                                                   | First run FAIL 1 of 5 (a `toBeLessThan`); rerun PASS (5/5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Doors                    | `npx playwright test e2e/doors.spec.ts --project=dev --workers=1`                                                                        | FAIL. Run 1: 1 PASS, 4 FAIL (2 of them `ERR_CONNECTION_REFUSED` on 5199: the dev server went away). Run 2: 4 PASS, 1 FAIL. "hub → physics-lab → hub" alone (`-g physics-lab`): FAIL, door `preparing 0.00 0.00` when the 15 s wait ended, 5–10 fps at Low                                                                                                                                                                                                                                                                                                                                                                          |
| Doors, without the fix   | the one condition removed by hand, `… e2e/doors.spec.ts --project=dev --workers=1 -g physics-lab`, then put back                         | FAIL the same way (`preparing 0.00 0.00`, 5–7 fps): not from this fix. That test starts beside the door (no attach ahead), so it always waited for the whole attach, compile included; on this busy machine the SwiftShader compile outlasts `walkThrough`'s 15 s                                                                                                                                                                                                                                                                                                                                                                  |

Known: a first visit through an attached-ahead door now waits for the compile with the leaves shut
(6–9 s at High here) instead of opening onto black; the compile itself (`compileOnly`: batches of
24, `PROGRAM_MS` per 4 programs) is the next thing to shorten. `doors.spec.ts` physics leg fails on
this machine today with or without the fix (see above).

### The first visit's wait, shortened (2026-12-01)

**Measured** (probe `.claude/probe/door-wait.spec.ts`, gitignored; Edge on the real GPU, a fresh
browser per run, the dev server): continued in the hub ~7 m from a lab's door, beyond `PREPARE_M`,
W held towards it — so the scene is attached ahead on the way, as in play — and E as soon as its
prompt shows; the wait is E → a leaf moving (the debug panel's `Doors` line, read every 40 ms,
itself changing 4 times a second: ±0.25 s). Every frame interval recorded in the page from the walk
to 2 s after the opening (hub frames). Renderer: **WebGL2, ANGLE (NVIDIA GeForce RTX 5070 Laptop
GPU, Direct3D11)** at every level (Ultra included: the browser path is WebGL here), 1280×720.

**Cause of most of it**: `compileOnly` waited `PROGRAM_MS × ⌈new programs / 4⌉` after _each_ batch of
24 objects. A batch bringing 1 program waited as long as one bringing 4: a lab's ~60 batches, many
with one to three new programs, rounded up one by one.

**Changed** (`WorldRenderer.compileOnly`): batches are still issued 24 objects at a time, one task
each, but a batch whose programs, with those issued since the last wait, number fewer than the 4
the GPU process compiles at once waits for nothing: the next batch joins them. At 4 or more (or at
the last batch) the wait is for all of them (`PROGRAM_MS × ⌈n / 4⌉`), then `compileAsync` asks for
them all. No more programs in flight at once than before (a batch of 24 objects could already bring
more than 4); nothing compiled, drawn or uploaded inside a frame that was not before. The helper
`standInRoot` holds three's traverse shortcut that was inline.

| Level  | Lab       | Wait before (s) | Wait after (s) | Runs (before / after) |
| ------ | --------- | --------------- | -------------- | --------------------- |
| Medium | Physics   | 2.84            | 2.31           | 1 / 1                 |
| Medium | Chemistry | 2.31            | 1.42           | 1 / 1                 |
| Medium | Biology   | 1.53            | 1.10           | 1 / 1                 |
| High   | Physics   | 3.97–4.33       | 2.04–2.28      | 3 / 3                 |
| High   | Chemistry | 2.83–3.08       | 1.16–1.36      | 3 / 3                 |
| High   | Biology   | 2.05–2.11       | 1.01–1.06      | 3 / 3                 |
| Ultra  | Physics   | 4.25–4.60       | 2.33–2.53      | 2 / 2                 |
| Ultra  | Chemistry | 2.82–3.12       | 1.79–1.89      | 2 / 2                 |
| Ultra  | Biology   | 2.08–2.86       | 1.00–1.25      | 2 / 2                 |

(High and Ultra pooled with Part 2's GTAO changes in both arms; Medium single runs before them. The
6–9 s of the corridor walk above came from walking up slower than here, the attach starting
sooner, so the two are not the same measure.) Every wait is now under 3 s, so starting the compile
earlier (on entering the hub) was **not built**: an attach ahead in the hub costs the long frames
below, and it would add them at a moment where there are none now.

**The hub's frames, before → after** (pooled: High 9 runs a side, Ultra 6):

| Level | Window                       | p99 (ms)    | Max (ms)      | Frames > 33 ms per run | Frames > 50 ms per run |
| ----- | ---------------------------- | ----------- | ------------- | ---------------------- | ---------------------- |
| High  | Walk to the door (to E)      | 26.7 → 26.8 | 120.1 → 120.3 | —                      | —                      |
| High  | Walk → opening + 2 s (whole) | 20.0 → 23.3 | 120.1 → 120.3 | 4.9 → 5.0              | 3.1 → 3.1              |
| Ultra | Walk to the door (to E)      | 30.1 → 33.3 | 116.6 → 110.2 | —                      | —                      |
| Ultra | Walk → opening + 2 s (whole) | 23.4 → 26.6 | 116.9 → 110.2 | 5.7 → 6.2              | 4.0 → 4.2              |

The long frames per run and the longest are the same at High; at Ultra 0.5 more over 33 ms and 0.2
more over 50 ms a run, with runs ranging 4–8 and 3–5 on both sides (per run, before: 4/4 5/3 4/3
6/4 8/5 7/5; after: 4/4 5/3 6/4 7/4 7/5 8/5) and the longest 7 ms shorter: no hitch was added that
this can tell from the spread. The walk's own p99 at Ultra (30.1 → 33.3) is in that spread too:
the compile starts during the walk, but its batches are the same tasks as before. The whole window's p99 is
higher because the window is ~2 s shorter: the same heavy frames (the door sliding open, the lab
drawn through it) are a larger share of fewer frames. Those long frames (up to ~120 ms, ~3 a walk
over 50 ms) are the attach ahead itself, before and after: in a CPU profile of the walk
(`.claude/probe/profile.spec.ts`) `StationSystem.attach` on `SceneAttached` (~59 ms in one frame:
every station's session, its states, its screens painted), the renderer's own `SceneAttached` work
(~28 ms), `dressOf` (~20 ms) and `AudioView` synthesising a sound at its first use (~58 ms over the
walk). Not changed: spreading the stations' attach over frames changes when gameplay sees them.

## 8. Every panel in the Settings' look (2026-11-30)

Phú: "Chỉnh lại phần giao diện cho hiện đại như thiết kế ở trong cài đặt … Bỏ toàn bộ kiểu thiết
kế màu pha màu xanh biển." Previews first (pause menu, inventory, the default menu's home, before
and after): he chose **one accent** (the Settings' General blue) rather than a colour per panel.
Then, while the rest was done: "menu live để như cũ đi", "Các phần ở trang chủ để như cũ" — the
live menu (home and pages, `liveKit.css`, `liveMenu.css`) and the default menu's home are as before.

- **Tokens** (`styles.css` `:root`): the surface is the Settings shell's solid `11 19 30` (the
  former gradient's top and bottom are now one colour each; `--surface-bottom-rgb` is the tab
  column's `7 13 21`); raised / hover are the accent at 6 % / 14 % (the selector box);
  hairlines neutral white 8–10 % instead of light blue; `--line-control` (accent 28 %) for a
  control's edge; the main action one solid accent with dark ink (`--primary-*`, `--primary-ink`);
  radii 10 px controls, 18 px panels, 12 px HUD plates (`--radius-plate`); the dialog shadow the
  shell's; no glow (`--glow-frame`).
- **Rules**: every `linear-gradient(surface-top → surface-bottom)` panel is one solid colour (pause,
  inventory, catalog, conversation box); the shared buttons as the Settings' selector box and the
  primary as its chosen tab icon; the pause, inventory and results titles as the Settings heading
  (bold, a 2 px accent rule under it); results panel on the shell, its run column as the tab
  column; the shared dialog (`.menu-dialog`) on the shell; Explain's primary button, the
  conversation's answers, the task badge, results badges / CSV / select, captions, the touch keys,
  the laptop's desktop / boot bar / file icons / reader bar, the app opening's dark and loading bar,
  Biology's checked cards (one tint, not layered over another), the entering screen's dark and
  progress bar: solid colours from the tokens. Play's pages (`playPages.css`): solid surface, the
  two modes one solid colour each (alone amber `245 180 70`, together the accent), no sheen,
  radial lights or glows; in the live menu the cards' sheen and the room pips are kept as they were.
- **Kept as before**: the default menu's home (its sky, emblem, instrument frame and buttons, on the
  old tokens under `.menu:not(.live) .menu-panel`), the whole live menu; in-world and effect
  gradients (the face shield's tint, goggles, the hurt flash, the cursor trail, stars, the
  entering portal's streaks and ring, the laptop's boot grid and sweep, the opening still's sky);
  the paper test and the character page's light backdrops.
- Stills before / after (SwiftShader, 1280×720): pause, its settings, inventory, HUD, the default
  menu's home / settings / catalog / trailer, the live menu's home / settings / catalog / trailer,
  in the shared notes folder `ui-restyle-shots/` (outside the repo); after only (no before was
  taken): the results panel, Explain, the test setup, the paper, the conversation box.

| Check           | Command                                                                                                                                                                                                                                                                                                                                                        | Result                                                                                                                                                                                                                                                                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole check     | `npm run check`                                                                                                                                                                                                                                                                                                                                                | FAIL 4242 of 4243: `EnzymeActivityStation.test.ts` "plots the activity…" timed out at 5 s under the parallel run (the same timeout as in the Checks below). Alone, `npx vitest run src/gameplay/experiment/EnzymeActivityStation.test.ts`: PASS (5/5). Format, lint, types: PASS                                                 |
| UI specs        | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/settings.spec.ts e2e/menu.spec.ts e2e/pause.spec.ts e2e/inventory.spec.ts e2e/test-paper.spec.ts e2e/teacher.spec.ts e2e/play-menu.spec.ts e2e/results-view.spec.ts e2e/explain.spec.ts e2e/guided-task.spec.ts e2e/touch.spec.ts e2e/character-page.spec.ts e2e/vietnamese.spec.ts --project=warmup --project=dev` | 26 PASS, 1 skipped, 4 FAIL (inventory's door leg, pause "drawn 20 times a second", play-menu "the opening slides its logo", teacher "explains a simulation")                                                                                                                                                                     |
| The four, rerun | `… e2e/inventory.spec.ts:54 e2e/pause.spec.ts:252 e2e/play-menu.spec.ts:67 e2e/teacher.spec.ts:80 --project=dev --workers=1`                                                                                                                                                                                                                                   | inventory, teacher PASS. pause FAIL: SwiftShader gave the page 21 frames in 2 s and drew all 21 (`offered > drawn` needs a faster machine). play-menu FAIL: `.app-intro.ready` (a class `AppIntro.ts` adds) not set in 15 s; the live opening's cover path, not a style. Neither is from this change; not run on HEAD to compare |
| Stills          | `… e2e/results-view.spec.ts e2e/test-paper.spec.ts e2e/explain.spec.ts --project=dev`                                                                                                                                                                                                                                                                          | PASS (5/5)                                                                                                                                                                                                                                                                                                                       |
| Graph           | `graphify update .`                                                                                                                                                                                                                                                                                                                                            | done                                                                                                                                                                                                                                                                                                                             |

Known: not seen on the real GPU or the 300 Hz display; phone layouts not looked at (only the
touch spec ran). `liveMenu.ts` `paintRanges` and the live sliders are untouched (the live menu kept).
Next: Phú looks on his display; then the commit.

## 9. Unit tests timing out at random (2026-11-30)

`npm run check` failed at random: under the full parallel run a few heavy tests passed 5 s (seen:
`titrationBench`, `EnzymeActivityStation` "plots the activity…", `StationHistory`, `NpcSystem`,
`chemistryWorkspaces`, `PhotosynthesisStation`, `body.test`, `quality.test`; in this pass also
`StationSystem` "flies the same at any frame rate" at 6.2 s and `body.test` "shows skin…" at 5.9 s).

- **Not the content or the boot.** A CPU profile of every test file showed the content checks
  (Zod) and Rapier's set-up large in total, but warm they are small: a boot with the lab pack
  ~60 ms, the content checks 25–40 ms of it; caching the parsed content and cloning it per game
  would cost ~21 ms (JSON fingerprint + `structuredClone`), so it was not done. The big part is
  cold code at each file's first test (each file runs in fresh modules) and the tests' own work
  (game frames, runs, bodies built): the heavy ones take 1–2.6 s alone.
- **The cause: too many workers.** At 40 % (12 workers on this 16-core / 32-thread Ryzen 9 8940HX,
  on mains) those tests ran 2.5–4× slower than alone. Same suite, same machine, idle: 12 workers
  83–97 s with tests at 5–7 s; 10 workers 63 s; **8 workers 64–72 s, no test without its own
  timeout past 3.7 s**; 6 workers 91 s. `vite.config.ts` `maxWorkers` is now `'25%'` (8 here),
  with the measurement in its comment. No test and no timeout changed.

| Check                 | Command                                                  | Result                                                                                   |
| --------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Whole check, 3 in row | `npm run check` (three times in a row, nothing else run) | PASS ×3: 4243 of 4243 each, tests 67 s / 86 s / 90 s (whole check 144 s / 159 s / 160 s) |

Known: measured on this laptop only; another machine's best share may differ (`'25%'` of 4 threads
is one worker). Heavy tests keep ~1.5–2× headroom under 5 s, so a build or a second suite run at
the same time can still push one over.

## 10. Smoother frames, nothing lowered (2026-12-01)

Phú: smoother play with no visible loss at any level and no new hitch; one change at a time,
measured before and after on the same route and level, kept only if the mean or p99 improves and
the stills look the same. Earlier work read first: Phase G §6 (door hitches spread over frames),
Phase V §6 (Ultra's AO at a lower resolution: tried, not kept — a visible loss), Phase V §7–9.

**Renderer for every number here**: Edge, **WebGL2, ANGLE (NVIDIA GeForce RTX 5070 Laptop GPU,
Direct3D11)**, the bench's `gpu-headless` project (the real GPU, no window), 1280×720, pixel ratio
1, vsync on (the display's ~300 Hz), production build; on mains. Ultra is WebGL here too.

### Measured first

`BENCH_GRAPHICS=high|ultra npx playwright test -c playwright.bench.config.ts --project=gpu-headless
e2e/labs.bench.ts e2e/physics-lab.bench.ts` (the benches now print p99 beside p95): every place is
held by the main thread, not the GPU — the Physics Lab's lane 5.2 ms of script a frame at High
(GPU 3.0), a ball in flight 6.8 ms (GPU 5.7, 1184 draws), the titration flowing 5.7 ms (GPU 4.0).
The route hub → each lab door: the first-visit probe of §7 (its long frames are the attach ahead's).

### Where the time goes (CPU profiles)

`.claude/probe/steady-profile.spec.ts` (gitignored): continued in a place, 5 s, then V8's sampling
profiler through CDP (100 µs) for 5 s, frames counted, summed per frame. Dev server (unminified
three, so the numbers are larger than the production bench's, the ranking is the same). High, the
Physics Lab's lane (2535 objects in the scene, 638 draws), µs per frame:

| #   | Cost                                                                                                                                                      | µs a frame | What                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | three's draw submission (`projectObject` 395, `setProgram` 286, `bindVertexArray` 271, `setValue` 263, `renderBufferDirect` 201, `getBindingState` 180 …) | ~2000      | per draw call: the world pass and GTAO's normals pass both draw the scene                                                                                                                          |
| 2   | Matrices (`updateMatrixWorld` 711, `multiplyMatrices` 262)                                                                                                | 973        | every object's matrix composed **twice** a frame: by the world pass and again by GTAO's normals pass (three updates the scene on each `render`)                                                    |
| 3   | Uniform arrays (`flatten` 342, `copyArray` 158, `arraysEqual` 89)                                                                                         | 589        | the lights' shadow matrices copied and compared at each material switch (three's `setValueM4Array`); 57 at Medium                                                                                  |
| 4   | Programs chosen again (`getParameters` 372, `getProgram` 152)                                                                                             | 524        | 131 at Medium (no GTAO): GTAO's one override material took another program at each change of kind along the draw order (instanced, skinned, morphed) and worked out its parameters again each time |
| 5   | The game's own per-frame work (`shadowCache` walk/check 168, `updateFocus` + `rayBox` 135, physics ~150)                                                  | ~450       | already incremental (Phase V shadow cache)                                                                                                                                                         |

Garbage collection: 10 ms in each 5 s profile (Physics lane, Chemistry overview) — no per-frame
allocation worth chasing. Texture uploads: one small one a frame (≤ 0.2 ms, the bench). Shader
compiles in play: none in the steady benches (`links 0`); on a first visit, §7.

### Changes, one at a time

| Change                                                                                                                                                                                                    | Kept?       | Why                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **B.** GTAO's normals pass does not update the scene's matrices again (`post.ts` `SolidAoPass._renderOverride`: `scene.matrixWorldAutoUpdate` off around it; the world pass did it in this frame)         | kept        | Bench vs the baseline: main thread lower in 23 of 26 scenarios at High (mean −0.18 ms), 20 of 25 at Ultra (−0.08 ms); profile: `updateMatrixWorld` 711 → 519 µs, `multiplyMatrices` 262 → 191. Stills at High and Ultra within the noise floor                                                                                                                                     |
| **D.** Flat see-through two-sided parts drawn in one pass (`forceSinglePass`: the protractors, the guided path) — exact for a flat shape                                                                  | **dropped** | Stills identical (Low/Medium to the pixel), but the profile showed no work removed (`getParameters` 372 → 390 µs: those two parts were not where it came from); the bench's −0.05 / −0.09 ms means were within run-to-run spread (8 better / 11 worse at High). Reverted                                                                                                           |
| **E.** GTAO's normals pass draws each mesh with a `MeshNormalMaterial` of its kind (`normalKind`: instancing, its colours and morphs, skinning, batching, morph targets) instead of one override material | kept        | The same programs (three picks them from those same facts), each kept by its own material: `getParameters` 390 → 123 µs a frame (Physics lane), 316 → 156 (Chemistry). Bench vs B: main thread lower in 18 of 26 at High (mean −0.10 ms; the Physics Lab −0.6 to −0.7 ms), 24 of 24 at Ultra (−0.16 ms). Stills within the noise floor (one Ultra still at 0.69 % retaken: 0.07 %) |
| **A.** The first visit's compile waits per 4 programs, not per batch (§7)                                                                                                                                 | kept        | Waits halved, no hitch added (§7's tables)                                                                                                                                                                                                                                                                                                                                         |

Not done (each would need a change of how things look, or more than this pass): instancing or
merging the stations' parts (most of the 2535 objects are apparatus parts moved by their rigs);
freezing static objects' matrices (`matrixAutoUpdate`) across the code that moves them; fewer
materials (cost 3); the attach ahead's long frames (§7); a sound synthesised at its first use.

### Before → after (baseline: the tree with A; after: A + B + E)

| Level | Place     | Scenario                      | Mean frame (ms) | p99 (ms)    | Max (ms)    | Main thread (ms) | Draw calls  |
| ----- | --------- | ----------------------------- | --------------- | ----------- | ----------- | ---------------- | ----------- |
| High  | Hub       | idle (from the spawn)         | 3.34 → 3.34     | 3.5 → 3.5   | 3.5 → 6.7   | 2.31 → 2.22      | 385 → 385   |
| High  | Hub       | city in view (looking down)   | 3.34 → 3.34     | 3.5 → 3.5   | 3.5 → 3.5   | 2.22 → 2.05      | 330 → 330   |
| High  | Physics   | idle (looking down the lane)  | 5.34 → 4.69     | 6.8 → 6.8   | 10.0 → 10.1 | 5.20 → 4.57      | 638 → 638   |
| High  | Physics   | running (ball in flight)      | 7.03 → 6.08     | 10.1 → 10.0 | 13.4 → 10.1 | 6.84 → 5.94      | 1184 → 1194 |
| High  | Physics   | pendulum swinging             | 4.36 → 4.08     | 6.8 → 6.8   | 10.0 → 6.9  | 4.22 → 3.96      | 511 → 509   |
| High  | Chemistry | bench + cabinet in view, idle | 3.34 → 3.34     | 3.5 → 3.5   | 6.7 → 3.5   | 2.60 → 2.49      | 227 → 227   |
| High  | Chemistry | titration tap open (flowing)  | 6.51 → 6.05     | 10.1 → 10.0 | 13.4 → 13.4 | 5.65 → 5.29      | 537 → 535   |
| High  | Biology   | room idle (from the door)     | 3.36 → 3.34     | 3.5 → 3.5   | 6.7 → 3.5   | 3.15 → 2.70      | 370 → 370   |
| High  | Biology   | observing (workspace open)    | 3.38 → 3.36     | 3.5 → 3.5   | 23.3 → 13.4 | 1.77 → 1.66      | 106 → 106   |
| Ultra | Hub       | idle (from the spawn)         | 3.34 → 3.34     | 3.5 → 3.5   | 3.5 → 6.8   | 2.45 → 2.33      | 386 → 386   |
| Ultra | Hub       | city in view (looking down)   | 3.34 → 3.34     | 3.5 → 3.5   | 6.7 → 6.8   | 2.33 → 2.17      | 331 → 331   |
| Ultra | Physics   | idle (looking down the lane)  | 5.08 → 4.94     | 6.8 → 6.8   | 10.0 → 10.1 | 4.95 → 4.80      | 639 → 639   |
| Ultra | Physics   | running (ball in flight)      | 6.41 → 6.19     | 10.1 → 10.0 | 10.1 → 10.2 | 6.25 → 6.02      | 1168 → 1163 |
| Ultra | Physics   | pendulum swinging             | 4.19 → 3.92     | 6.8 → 6.7   | 10.0 → 6.8  | 4.05 → 3.79      | 506 → 505   |
| Ultra | Chemistry | bench + cabinet in view, idle | 3.34 → 3.34     | 3.4 → 3.5   | 3.5 → 3.6   | 2.58 → 2.42      | 228 → 228   |
| Ultra | Chemistry | titration tap open (flowing)  | 6.32 → 6.12     | 10.1 → 10.0 | 20.2 → 10.2 | 5.56 → 5.32      | 545 → 549   |
| Ultra | Biology   | room idle (from the door)     | 3.54 → 3.39     | 6.7 → 6.6   | 10.1 → 13.4 | 3.39 → 2.94      | 373 → 373   |
| Ultra | Biology   | observing (workspace open)    | 3.37 → 3.40     | 3.5 → 3.5   | 13.4 → 23.3 | 1.82 → 1.67      | 108 → 108   |

All 26 scenarios a level: the main thread lower in 25 of 26 at High (mean −0.28 ms a frame) and 26
of 26 at Ultra (−0.23 ms). Frame times at 3.34 ms are the display's 300 Hz (vsync): there only the
main thread shows the saving. Max is one frame in a 3–6 s scenario and moves both ways from run to
run (e.g. Ultra's Biology workspace 13.4 → 23.3, its titration 20.2 → 10.2); p99 is the same or
lower everywhere but Ultra's Chemistry idle (3.4 → 3.5, the vsync grid). Draw calls are unchanged
(± a flying ball's shadows). Low and Medium have no post-processing (`quality.ts` `post`), so B and
E do not run there; A runs at every level.

**Stills** (`.claude/probe/stills.spec.ts`, gitignored: the same save and view per place, the debug
panel hidden, 6 s settled, compared pixel by pixel: mean difference 0–255 and the share of pixels
off by more than 12), in `C:/Users/ADMIN/AppData/Local/Temp/claude/C--Users-ADMIN/3e54caf0-3ac0-4eca-ad16-3989b6fc1058/scratchpad/stills/`:
`before/` (Low, Medium, High, Ultra × hub, physics-lane, physics-incline, pendulum, chem-overview,
bio-door) and `after-BE/` (the same four levels and places; retakes in `after-BE2/`, `after-BE3/`); `noise/` (the
same code shot twice: Low and Medium identical to the pixel, High and Ultra up to 0.99 mean and
0.63 % of pixels — moving people, cloth, AO). After A + B + E: Low and Medium identical to the
pixel (one Medium still 0.01 mean, 0.00 %), every High and Ultra still inside the noise floor. Change D's pairs (dropped): `before-D/`, `after-D/` (pendulum-far, incline-b; Low and Medium
identical to the pixel).

### Checks

| Check                                   | Command                                                                                                                            | Result                                                                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Whole check                             | `npm run check`                                                                                                                    | PASS (348 files, 4254 tests)                                                                                               |
| Benches, baseline and after each change | `BENCH_GRAPHICS=high                                                                                                               | ultra npx playwright test -c playwright.bench.config.ts --project=gpu-headless e2e/labs.bench.ts e2e/physics-lab.bench.ts` | PASS, 8/8 each run (baseline, B, D, E at High and at Ultra)                                     |
| Doors (the compile, A)                  | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/transitions.spec.ts e2e/room-sleep.spec.ts e2e/doors.spec.ts --project=dev --workers=1` | PASS (10/10; the doors spec's physics leg, FAIL in §7's runs, passed on a quiet machine)                                   |
| Ultra in the game (B, E)                | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/settings.spec.ts -g "High and Ultra" --project=dev --workers=1`                         | PASS (2/2; SwiftShader: the post chain runs, its numbers are not GPU ones)                                                 |
| First-visit wait                        | `PROBE_TAG=… PROBE_GRAPHICS=medium                                                                                                 | high                                                                                                                       | ultra PROBE_LABS=<lab> npx playwright test -c .claude/probe/playwright.gpu.config.ts door-wait` | PASS, every run (§7's tables) |
| Stills                                  | `PROBE_TAG=… PROBE_COMPARE=before npx playwright test -c .claude/probe/playwright.gpu.config.ts stills`                            | PASS by eye and by number (above)                                                                                          |
| Graph                                   | `graphify update .`                                                                                                                | done                                                                                                                       |

## 11. Rust, draw calls and the game's own work (2026-12-01, later)

Phú asked whether parts could move to Rust (WebAssembly) to speed the game up, then to do the
alternatives "all at once". **Renderer**: Edge, WebGL2, ANGLE (NVIDIA GeForce RTX 5070 Laptop GPU,
Direct3D11). The machine ran on battery (60 Hz panel) for the first profiles, then on mains while
charging from 22 %, shared with other sessions: noisier than §10's.

**Rust: not done.** In the profiles after §10, 80–85 % of a frame's main thread is three's draw
submission (WebGL calls, which WebAssembly can only make through JavaScript: slower, not faster);
physics is already Rust (Rapier); the game's own work is 13–17 %, and each hot spot reads three's
objects or entity poses, so WebAssembly would copy them in and out each frame for at most ~0.2 ms.

**Draw calls: nothing left to merge without a change of look.** A probe (`.claude/probe/draws.spec.ts`,
gitignored) grouped one frame's draws: the Physics lane's 638 are 344 world + 294 normals; the
apparatus frames are merged already (`mergeStill.ts`), decor instanced (`decorBatches.ts`). What
still shares a material under one station is named parts (looked up by name: readings, the
explain framing), parts moved by rigs, or one item's decor beside another's — a few draws each.

| Change                                                                                                                                                                         | Kept?         | Measured                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F.** The scene's matrices worked out only where something moved (`matrices.ts`: position, turn and scale compared with the last compose; three's compose and removal hooked) | **held back** | Profile (dev, High): matrix work 835 → 314 µs a frame in the Physics lane, 548 → 130 Chemistry, 228 → 105 hub; three's world matrices equal (unit test against three, 40 frames of moves, re-parenting, IK-style updates). Bench inconclusive on this machine (below) |
| **G.** The gas and reaction boxes write only the matrix entries that change (place; scale) into their instance buffer                                                          | kept          | `pose` 107 → 5 µs (gas box), 99 → 2 µs (reaction box) a frame, Chemistry overview; the same numbers in the buffer                                                                                                                                                     |
| **H.** The focus ray skips a target out of reach whatever its turn (its centre farther than reach and its half-diagonal) before the box test                                   | kept          | `updateFocus` with `rayBox` 179 → 97 µs (Physics lane), 118 → 56 µs (Chemistry); the same target chosen (a box out of that sphere cannot be hit within reach)                                                                                                         |

F found on the way: three's `updateWorldMatrix(true, …)` (the hands' and vessels' updates, each
frame) recomposes every ancestor and leaves the scene's `matrixWorldNeedsUpdate` raised, so a check
on that flag works out all 2473 world matrices again; F compares the transform itself.

**Bench** (`gpu-headless`, production build, base and F + G + H alternated on mains): High 7 better
/ 14 worse (mean +0.14 ms), Ultra 14 / 9 (−0.10 ms); repeated for the Physics Lab: High 7 / 3
(−0.14 ms), Ultra 2 / 8 (+0.74 ms, with a disturbance: history closed 3.4 → 5.9 ms). The titration
scenario alone moved 5.3 ↔ 9.1 ms between two runs of the same code. On this machine today the
bench cannot resolve the 0.1–0.5 ms these remove, so F (a hook on three's prototype, the larger
change) waits for a quiet, plugged-in bench; G and H only remove work and give the same values.
F's patch and test: `C:/Users/ADMIN/AppData/Local/Temp/claude/C--Users-ADMIN/3e54caf0-3ac0-4eca-ad16-3989b6fc1058/scratchpad/p2/`
(`F.patch`, `matrices.ts`, `matrices.test.ts`).

**Stills** (F + G + H against `after-BE/`, in the `stills/` folder of §10: `after-FGH/`, and the hub
retaken on the original code now, `head-now/`): Low and Medium identical to the pixel in the three
labs; the hub's Low and Medium differences against yesterday's were the time of day (its light
follows the clock) — against the original code taken now, identical to the pixel; High and Ultra
within the noise floor (≤ 0.65 mean, ≤ 0.69 % of pixels).

| Check               | Command                                                                                                                                                                              | Result                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Whole check (G + H) | `npm run check`                                                                                                                                                                      | PASS (348 files, 4254 tests)                                                     |
| F's unit test       | `npx vitest run src/platform/render/matrices.test.ts` (with F applied)                                                                                                               | PASS (3/3; fails when its two hooks are cut)                                     |
| Related e2e (G + H) | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/reaction-rate.spec.ts e2e/practice-rooms.spec.ts e2e/grab.spec.ts e2e/game.spec.ts e2e/hand-slide.spec.ts --project=warmup --project=dev` | PASS (32/32, after the shared e2e lock)                                          |
| Benches             | `BENCH_GRAPHICS=high\|ultra npx playwright test -c playwright.bench.config.ts --project=gpu-headless e2e/labs.bench.ts e2e/physics-lab.bench.ts`                                     | PASS 8/8 each, but one base run 7/8 (the run-history test, on the original code) |

## Checks (2026-11-30, RTX 5070 Laptop machine; e2e on SwiftShader)

| Check              | Command                                                                                                                                          | Result                                                                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types              | `npx tsc --noEmit -p tsconfig.json`                                                                                                              | PASS                                                                                                                                                                                                                                                                    |
| Whole check        | `npm run check`                                                                                                                                  | FAIL: 4235 of 4236 pass; `EnzymeActivityStation.test.ts` "plots the activity…" timed out at 5 s under the full parallel run (3 full runs in a row; other runs also timed out `PhotosynthesisStation`, `body.test`, `quality.test` once each). Alone it passes in 1.2 s. |
| New unit tests     | `npx vitest run src/gameplay/experiment/HandleSystem.test.ts src/physics/PhysicsSystem.test.ts src/platform/render/bench/newton-benches.test.ts` | PASS                                                                                                                                                                                                                                                                    |
| Sliding in the app | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/hand-slide.spec.ts --project=warmup --project=dev`                                                    | PASS (gate B to 0.4 m, read on the debug panel; the glider slid, stills `hand-slide-1-gate`, `hand-slide-2-glider`)                                                                                                                                                     |
| Test setup         | `… e2e/test-paper.spec.ts …`                                                                                                                     | PASS (still `paper-1-setup`)                                                                                                                                                                                                                                            |
| Looks              | a temporary spec (deleted): the Physics Lab board, the extinguisher's copy, the character page at Ultra                                          | seen: lit board and its bar; the copy on the floor with "Set down"; drawn bodies at Ultra, no page error                                                                                                                                                                |
| Build              | `npm run build`                                                                                                                                  | PASS (18 s; `dist/` 216 MB)                                                                                                                                                                                                                                             |
| Graph              | `graphify update .`                                                                                                                              | done                                                                                                                                                                                                                                                                    |
| Phone pass (§5)    | `npm run check`                                                                                                                                  | PASS (4236 of 4236)                                                                                                                                                                                                                                                     |
| Phone pass (§5)    | `npx playwright test e2e/test-paper.spec.ts --project=warmup --project=dev`                                                                      | PASS (the computer's test form unchanged in use)                                                                                                                                                                                                                        |
| Phone pass (§5)    | the phone probe above, three sizes                                                                                                               | PASS; SwiftShader stills, not a real phone                                                                                                                                                                                                                              |
| Mouse drag (§1)    | `npm run check`                                                                                                                                  | PASS (4248 of 4248), twice: before and after the sparks were made larger                                                                                                                                                                                                |
| Mouse drag (§1)    | `npx vitest run src/gameplay/experiment/HandleSystem.test.ts src/platform/audio/cues.test.ts src/platform/ui`                                    | PASS (strike once per arrival, threshold, speed scaling; left button only on a part, E its own action; clank gains by material)                                                                                                                                         |
| Mouse drag (§1)    | `SIMLAB_DEV_ONLY=1 npx playwright test e2e/hand-slide.spec.ts --project=warmup --project=dev`                                                    | PASS ×3 (dragged with `page.mouse.down/up`; stills `hand-slide-0-glow` gate B outlined, `hand-slide-2-glider`, `hand-slide-3-hit` glider outlined bright at 0.8 m with orange sparks round it; SwiftShader)                                                             |

## Known limitations

- Handles exist on the air track only.
- Dragged with the mouse (§1): the clank and the sparks were not heard or seen on the real GPU or
  the 300 Hz display; the sound's gains are chosen, not tuned by ear. The touch drag (⤴ held) is
  checked only through the shared `throw` action in unit tests, not on a phone. A flick of the
  mouse reads as a fast strike (tens of m/s: the hand's speed in one frame); the sound's gain is
  capped, the sparks' count and speed too. The left button on a part gives no throw or click of
  anything else (it is the part's while aimed at, by design).
- From the control desk the results screen (`newton-display`, 0.9 × 0.5 m, in front of the bench)
  stands between the player and the glider's start: the glider is taken from the bench's end or its
  left; gate B can be reached from the desk's left.
- A hand-placed glider jumps back to the start at RUN (the model's start), as chosen.
- The board light glows also while its room's lights are switched off (a decor part, as the hub's
  light panels); the board's face too.
- A faint vertical line shows through the middle of the Physics Lab board in the SwiftShader still
  (the wall's seam behind it); not compared with before.
- Not seen on the real GPU or the 300 Hz display.

## Next

Phú tries the air track (both parts: dragged with the left button, the outline, a hard strike at an
end) and the board, the copy and the test setup on his display;
with his word on the feel, handles for the other experiments (each apparatus's moving parts and
which settings they are), then the commit.
