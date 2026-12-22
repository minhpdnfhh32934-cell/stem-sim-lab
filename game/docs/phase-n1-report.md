# Phase N1 report — the Physics hall built (2026-12-01)

Contract: `docs/phase-n-physics-hall-contract.md` (decisions §11), paper plan:
`docs/phase-n0-physics-hall-plan.md` (decisions §6). Step N1: the hall built with today's 37 rigs
moved onto it **with their present desks**, so everything works as before in the new room; the
engine (cabinets in use, assembly by hand, wall screen, tablet) is N2.

## 1. What was built

| Room (id)                                     | Where (world m)      | Height | What                                                                                                                                                                                                                         |
| --------------------------------------------- | -------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The hall (`physics-lab`)                      | x −5…22.75, z −12…12 | 6 m    | the O-bench ring of 20 stations (x 4…20, z −4…4, each facing out, its desk outside), the projectile launcher on the open floor (z 8, firing east), the teacher zone (west wall, south half), the circuit corner (south wall) |
| The tall-rig corner (`pendulum-bay`)          | x 23…31, z −12…3     | 5 m    | free-fall tower, spring stand, inclined plane, long pendulum, Atwood machine, resonance rig; open to the hall over z −4.8…2.0                                                                                                |
| The dark booth (`waves-optics`)               | x 23…31, z 3.25…12   | 5 m    | ten stations (refraction, reflection, lens, double slit, ripple tank, string, resonance tube, oscilloscope, field, Charles's law); entered by the old optics door, now in the hall's east wall at z 4.6                      |
| ~~The projectile range~~ (`projectile-range`) | —                    | —      | gone: its launcher, cart and balls are on the hall's floor                                                                                                                                                                   |

The four rooms were 762 m²; the three are now 856 m² (the hall 666, the corner 120, the booth 70).
The hub door and the wall it is in did not move (campus unchanged). Drawing of the plan:
`docs/plans/physics-hall.svg` (N0); top view of what is placed: produced by the layout script.

**How**: every station moved as one rigid cluster (the apparatus, its controls, desk, bench,
displays, monitor and instructions), by a quarter turn and a translation, so each station is the same
to work as before. The cluster moves are the source of the save migration and of every test's new
coordinates (the lead's scripts, not in the repo: `clusters.cjs`, `layout.cjs`, `rooms.cjs`,
`xform.cjs`, `zones.cjs`).

## 2. Decisions made while building (for Phú)

- **The hall is 6 m high, not 5.** With one key light the cone must reach the corners at bench height
  (lighting test): at 5 m the far corner sat 77.6° off the key's axis against its 75° maximum. 6 m is
  the old range's height, so the projectile keeps its 5.7 m working height (no run refused that ran
  before).
- **The booth keeps a door** (the optics room's starship door, its ids unchanged) where the drawing had
  a curtain: closed, the booth sleeps when the player is far from it (`world/dormancy.ts`), as the
  optics room did; a doorless booth would always be drawn. The corner is open to the hall over 6.8 m
  of its wall (not its whole side: a doorway's passage must be clear of furniture, P5).
- **The active station** (HUD objective, debug) is now the station with a part nearest the player —
  its apparatus, a control, a display, its monitor — not only its apparatus (`StationSystem.activeStation`,
  test `activeStation.test.ts`): in the corner the pendulum's monitor stands nearer the resonance rig
  than the pendulum, and the ring's stations are 2 m apart.
- **Ring board stands** are 0.6 m beside a desk, not 0.85 (tests and e2e): at 2 m apart a stand
  0.85 m aside with the walk's 0.3 m tolerance reaches the next station's controls.
- **Placement**: the air track with the pulley (Newton II) stands at the ring's north-east end, so
  the hand-slide stand beside its track end is free; the inclined plane at z −6 in the corner (off
  the tower's desk and out of the corner opening's passage).

## 3. Saves

`SAVE_VERSION` 13 (`persistence/saveData.ts`): ids from `persistence/phaseN1.ts` (a generated
snapshot: 117 renamed — stations that changed room, a few generic ids prefixed by their station —
and 21 removed: the bay's and range's doors, the room signs, the old light housings). A station keeps
its settings under its new id; bench states and moved objects' poses are cleared (as in v6); what the
player carries keeps its placements' new ids; a player in the Physics wing stands at its hub door.
The run history: `stationNow` maps a stored station id through Phase T-1a and Phase N1.
Tests: `persistence.test.ts` (a v12 save upgraded: renamed, doors dropped, settings kept, at the door),
`game/runHistory.test.ts` (stored runs under their station's new id).

## 4. Checks

Renderer for screenshots: Edge, WebGL2, ANGLE (NVIDIA GeForce RTX 5070 Laptop GPU, Direct3D11). E2E on
SwiftShader.

| Check                                | Command                                                                        | Result                                         |
| ------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------- |
| Types                                | `npx tsc --noEmit -p .`                                                        | PASS                                           |
| Unit tests                           | `npx vitest run --testTimeout=60000`                                           | PASS (see the final run in the commit message) |
| Lint, format (changed files)         | `npx eslint <files>`, `npx prettier --check <files>`                           | PASS                                           |
| E2E (34 specs naming a physics room) | `SIMLAB_DEV_ONLY=1 npx playwright test <specs> --project=warmup --project=dev` | see §5                                         |

## 5. E2E

Updated by the e2e agent and three forks (stand points, looks and ids moved with their stations;
walks re-routed round the ring; `labSave` writes the current save version). Results: filled in when
the runs, queued one at a time on the shared machine, are done.

## 5a. The hall's door and GPU resources (branch fix/hall-perf)

All numbers: headless Edge, ANGLE (Google, Vulkan 1.3.0, SwiftShader Device (Subzero)), Low preset
(chosen for a software renderer), one e2e worker. SwiftShader is a CPU rasteriser: these are not GPU
numbers. Same specs before and after (before = `WorldRenderer.ts` and `SceneManager.ts` of 76165bf).

| Door to the Physics hall                       | before                    | after                                           |
| ---------------------------------------------- | ------------------------- | ----------------------------------------------- |
| hub → hall, first visit (`doors.spec.ts`)      | 13.3 s from E to open     | 8.7, 9.1, 8.2 s (three runs)                    |
| hall → hub → hall, visits 1–4 (resources walk) | 12.3, 11.1, 10.6, 11.1 s  | 7.0, 5.4, 5.4, 6.0 s; 7.5, 6.0, 5.9, 5.4, 6.0 s |
| its shaders and first draws (1386 objects)     | 6714, 5383, 5270, 5483 ms | 2993, 1950, 1980, 1925 ms                       |
| door to the hub (169 objects)                  | 5.0–6.5 s; 1834–3727 ms   | 3.9–5.5 s; 893–2704 ms                          |

Where the time went (after, from the renderer's own line): compile 421–435 ms, of which 230 ms wait
for the one program a visit recompiles (a ShaderMaterial, not kept on purpose); 807 first draws in
~1.47 s over 21 frames. The rest of E → open is the attach (prepare, spawning 560 entities) and the
two leaves sliding one after the other (~1.3 s at these frame rates).

What changed: an attach spawns a quarter of each frame instead of a fixed 4 ms (`attachSlice`:
the same 4 ms at 60 Hz); the precompile takes one object per shader program (`programKey.ts`)
instead of all 1386 twice; the warm-up's per-frame budgets (objects, texture bytes) are a 60 Hz
frame's and grow with the usual frame interval up to 8× (`warmPace`: unchanged at 60 Hz and up). No
object is shown before it is compiled and drawn once: the door still opens only when all of the
hall is ready (no pops).

GPU resources: `resources.spec.ts` grew by one Buffer and one VertexArray per lab visit (lab[0..4]
3098…3102): the circuit board view's instanced sockets were never disposed (three keeps an
instanced mesh's matrix buffer and vertex array until its dispose). Fixed; after: lab[0..4] all
3098 / 771. The hub's "still changing" (`resources.spec.ts` hub[0] once, `draw-calls.spec.ts`
"simlab-hub/spawn medium" on integrate) was the periodic table display's print appearing when its
idle-time drawing finished (~15–25 s after load on SwiftShader: Buffer +4, Texture +1, Program +1,
VertexArray +1, draws +1); its texture is now made, uploaded blank and shown with the scene and
filled again when printed. Later hub differences between trips follow the teacher's hand props (his
book at ~190 s: 16 buffers), as the spec already allows.

Checks (e2e through the shared lane's runner, `--project=warmup --project=dev --workers=1`):

| Check                                                                       | Result                          |
| --------------------------------------------------------------------------- | ------------------------------- |
| `doors.spec.ts` hub → physics-lab → hub                                     | PASS                            |
| `resources.spec.ts`                                                         | PASS (lab[0..4] 3098 / 771)     |
| `draw-calls.spec.ts` simlab-hub/spawn medium, physics-lab/spawn medium      | PASS (hub at 926/46/42 at once) |
| Unit tests, one file at a time (the changed files' tests, door, room sleep) | PASS                            |
| Other e2e specs, the whole unit suite                                       | NOT RUN on this branch          |

## 6. Known limitations

- The ring is tight with today's desks (2 m between stations): N2 removes the desks.
- The cabinets, the wall screen and the tablet are not built yet (N2); the cable tray, signs and
  decor are where the old rooms had them unless listed above.
- No cabinet furniture placed yet beyond the old teacher cabinets and the circuit cabinet.

## 7. Next

Phú's look at the hall on his display (High and Low), then N2.
