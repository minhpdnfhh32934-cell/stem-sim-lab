# Phase N11: the Physics wing rebuilt by knowledge area (decision and build spec)

Owner's request (2026-12-13, Vietnamese, summarised): each experiment gets its own bench, prepared for
it, with its parts and instruments on a shelf right at that bench; each room is one knowledge area
(kinematics, optics, …); the instruments' dissection view is removed (done: `feat/n11-noinspect`,
merged d1e0cca); kinematics and electricity are built first, every other area is "Coming soon",
hidden in black; weak machines must run better. Three options were asked for, from different models,
with the lead choosing.

## The three options

|             | A. "Spine corridor" (Gemini 4 Neon via agy)                           | B. "Scene per topic" (NVIDIA Nemotron 3 Ultra)                                                             | C. "Physics Street" (Claude Opus)                                                     |
| ----------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Shape       | 31.75 m corridor in `physics-lab`, 8 topic rooms + field booth off it | a separate scene per topic off a shared corridor scene                                                     | 43 m gallery in `physics-lab`, 8 topic rooms + field booth off it                     |
| Groupings   | conservation+fluids, thermal+gases, magnetism+nuclear                 | thermal+gases only                                                                                         | fluids+heat+gases, magnetism+nuclear                                                  |
| Kinematics  | 9 × 24 × 6 m, lane on the west wall                                   | 24 × 20 m                                                                                                  | 10 × 26 × 6 m, 24.25 m lane (today 22.0)                                              |
| Electricity | 11 × 9 m + dark field booth                                           | 24 × 20 m, room dark-switchable                                                                            | 14 × 12 m + dark field booth, free circuit bench kept as a block                      |
| Coming soon | sealed black bulkheads, rooms not built                               | empty shell scenes, locked                                                                                 | locked black door fronts, rooms not built (~4 draws for all)                          |
| Perf idea   | room sleep with tighter wake 4.5/6 m                                  | scene isolation                                                                                            | door-gated visibility on top of room sleep                                            |
| Grounding   | concrete, checked against the code                                    | coordinates overlap (K and E share bounds, corridor crosses rooms); new scene ids break saves and LAN sync | concrete, checked against campus offset, LIGHT_SLOTS, navGrid, item sizes, ballistics |

**Chosen: C, "Physics Street"**, with these from A: the same field-booth idea (both had it) and
sealed fronts; from B: nothing structural (a scene per topic multiplies scene loads, changes scene
ids in saves and LAN rooms, and its plan does not fit together). Reasons: one scene id kept (saves,
multiplayer poses and the campus offset stay), every room behind one door so only the room the
player is in is drawn, the longest projectile lane, the free circuit bench moved intact, and a
complete migration/test plan.

### Lead's amendments to C

1. Shelf: the `station-shelf` stands at the bench end, touching it, so "the parts are at the bench"
   (Vietnamese label on its sign: "Kệ linh kiện — <experiment>").
2. Coming-soon fronts are matte black (#05070a) with the lit "SẮP RA MẮT · COMING SOON" header; no
   red LED (keep it calm). In menus, the wall screen and the tablet the 28 parked experiments show
   "Sắp ra mắt / Coming soon", disabled.
3. Door-gated visibility (C §6) ships in phase 1, not 1b: it is the main weak-machine gain.
4. Performance work from the research report (`n11-perf-report.md`, lead's scratchpad) is merged
   separately; nothing here may add lights beyond C's budget.

---

The full design (Claude's proposal, kept as the spec) follows.

Axes and frame are scene-local `physics-lab`, as in the facts brief. rotY 0 means the front faces +z, π/2 means +x, π means −z, −π/2 means −x (checked against the ring benches). The checks below are against code read on 2026-12-13: WALL_THICKNESS 0.25, `leadsInto`, `pairOffset`, DORMANCY 7/9 m, LIGHT_SLOTS {4, 8}, and the navGrid defaults (cell 0.1 m, clearance 0.35 m, so an aisle of 0.7 m or more is walkable).

## 1. Concept

One scene, `physics-lab`, laid out as a street. A 4 m wide gallery runs east from the unchanged hub door, and each knowledge area is a closed room off it with a single sliding door. Rooms run in curriculum order: grade-10 mechanics nearest the entrance, then fields, waves, heat and gases. Inside a room every experiment has its own station: its bench (or a floor bay, for floor rigs), its apparatus already set up on it, an open labelled parts shelf at the bench end (code + shelf number, e.g. `NL2`), and its instruction board on the wall above. A learner walks less than 2 m for any part, compared with up to 20 m today. For weak machines, walls plus one door per room let the renderer draw only the room the player is in. The gallery strip is added only while a door is open (door-gated visibility, on top of today's dormancy). Coming-soon rooms are not built yet: each is a locked, blacked-out door front on the gallery wall that costs a few batched draws.

## 2. Floor plan (campus offset unchanged: gallery west face x = −5, hub door z = 0, so `pairOffset` stays (18.25, 0, −3))

The wing covers campus x 13.25 to 66.5. No other scene lies at campus x > 13.25: hub, chemistry and the prep/teacher rooms all end at campus x 13 or less. The west walls of K and E sit exactly one wall from the hub's and chemistry's east walls, the same as today's hall.

| id                      | en / vi                                           | topics (exps)                           | bounds x · z (m), height                                    | door(s): opening 2.0 × 2.6, `starship-door-leaf` pair in the 0.25 m gap                              | phase |
| ----------------------- | ------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----- |
| `physics-lab` (id kept) | Physics Gallery / Hành lang Vật lý                | —                                       | −5…38 · −2…2, h 4 (43 × 4)                                  | W z 0 hub door (0.9 × 2.0, unchanged, `door-hub` + rail/header/jamb kept); N x −0.5 → K; S x 2.0 → E | 1     |
| `phys-kinematics`       | Kinematics / Động học                             | kinematics (4)                          | −5…5 · −28.25…−2.25, h 6 (10 × 26)                          | S x −0.5                                                                                             | 1     |
| `phys-electricity`      | Electricity / Điện học                            | electricity (4 + field)                 | −5…9 · 2.25…14.25, h 4 (14 × 12)                            | N x 2.0; S x −2.75 → booth                                                                           | 1     |
| `phys-field-booth`      | Field darkroom / Buồng tối điện trường            | electric-field                          | −5…−0.5 · 14.5…19, h 3, `dark: true`, `optics-darkroom`     | N x −2.75                                                                                            | 1     |
| `phys-dynamics`         | Dynamics / Động lực học                           | dynamics (6; NSL plaque "→ Kinematics") | 5.25…17.25 · −16.25…−2.25, h 5                              | S x 9.0                                                                                              | 2     |
| `phys-conservation`     | Energy & Momentum / Năng lượng & Động lượng       | conservation-laws (2)                   | 17.5…25.5 · −12.25…−2.25, h 4                               | S x 21.5                                                                                             | 2     |
| `phys-waves`            | Oscillations & Waves / Dao động & Sóng            | oscillations-and-waves (6)              | 19.5…33.5 · 2.25…16.25, h 5 (9.4 m pendulum lane fits 14 m) | N x 26.5                                                                                             | 3     |
| `phys-optics`           | Optics / Quang học                                | optics (4)                              | 38.25…48.25 · −5…5, h 4, dark                               | W z 0 (gallery's east end)                                                                           | 3     |
| `phys-matter`           | Fluids, Heat & Gases / Chất lưu, Nhiệt & Chất khí | fluids, thermal, ideal-gases (6)        | 25.75…37.75 · −14.25…−2.25, h 4                             | S x 31.75                                                                                            | 4     |
| `phys-magnetism`        | Magnetism & Nuclear / Từ học & Hạt nhân           | magnetism, nuclear (4)                  | 9.25…19.25 · 2.25…12.25, h 4                                | N x 14.25                                                                                            | 4     |

Groupings:

- **Fluids + thermal + gases.** All six are wet bench work (water baths, heaters, thermometers, syringes, tanks). One room means one sink, one hot-plate safety set, and one idea: properties of matter.
- **Magnetism + nuclear.** The decay counter is the only nuclear experiment. Both topics are grade 12. The nuclear bench gets a marked radiation corner with a source safe instead of a one-bench room.
- **Conservation laws stays separate.** It is its own grade-10 chapter pair, so it keeps one room per area.
- **NSL lives in Kinematics,** as the owner listed it. Dynamics gets a plaque pointing to it.

```
          N(-z)   x=-5     5 5.25        17.25 17.5   25.5 25.75       37.75 38.25     48.25
 z=-28.25 +---------+
          | K       |
          | KINEMAT.|      +-------------+                    +------------+
 z=-16.25 | 10x26 h6|      | D DYNAMICS  |  +-------+         | M FLUIDS,  |
 z=-14.25 | stations|      | 12x14 h5    |  | C E&M |         | HEAT, GAS  |
 z=-12.25 | W wall  |lane  |  (soon)     |  | 8x10  |         | 12x12 (soon)  +---------+ z=-5
          |  |..|   |x2.6- |             |  | (soon)|         |            |  | O OPTICS|
 z=-2.25  +--[K]----+4.6   +----[#]------+  +--[#]--+         +----[#]-----+  | 10x10   |
 HUB=door=  GALLERY "physics-lab" x -5..38, z -2..2, h4  ...................[#]  dark    |
 z=2.25   +----[E]-------+ +---[#]----+ +------[#]-------+                    | (soon)  |
          | E ELECTRICITY| | MN MAGN. | | W OSCILLATIONS |                    +---------+ z=5
          | 14x12 h4     | | & NUCLEAR| |   & WAVES      |
 z=12.25  |              | | 10x10    | |   14x14 h5     |
 z=14.25  +-[B]----------+ +----------+ |   (soon)       |
          |BOOTH|dark                   +----------------+ z=16.25
 z=19     +-----+  x -5..-0.5         [K][E][B] = working sliding doors; [#] = coming-soon front
```

How rooms connect: hub → (inter-scene door) → gallery → one intra-scene door per room. The booth opens only from E. No room joins another room directly, so every room can sleep on its own. From the hub door you reach the K door in 5.0 m and the E door in 7.3 m. The six reserved doors are 5–8 m apart and staggered north/south.

## 3. Kinematics room `phys-kinematics` (10 × 26 × 6 m, concrete floor)

- **Lights (1 key + 2 fill):** key `light-1` [0, 5.94, −15.25] (cone to the far corners 70° < 75° cap); fills [−3, 5.94, −7] and [−3, 5.94, −20] over the station wall. Lane fixtures [3.6, 5.94, −6/−15/−24] glow but carry no light.
- **Signs:** door sign in the gallery [−0.5, 3.3, −1.97]; room sign (3.4 × 0.55) high on the north wall [0, 4.2, −28.22]; one `*-instructions` board above each station (existing items).
- **Teacher area (south wall, left of the door):**
  - `whiteboard` (1.6 × 0.9) [−3.4, 1.25, −2.28] rotY π, `board-lamp` [−3.4, 2.2, −2.3].
  - `demo-bench` (lab-bench 2 × 0.8, `params.demo`) [−3.4, 0, −4.6] rotY π, with `steel-ball` and `lamp` on it. The teacher stands at [−3.4, −3.3], students at [−3.4, −5.8].
  - Guide `wall-screen` (3.2 × 1.8) on the west wall [−4.97, 0.9, −7.6] rotY π/2.
  - `tablet-dock` TK (3 tablets) [−4.9, 1.0, −5.5].

| Station (station id)                         | Bench / bay (centre, rotY)                                                                                                | Parts shelf `station-shelf` 1.2 × 1.5 × 0.45 (code: contents)                                                         | Stand points (player)                                                     | Special needs, how met                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| projectile-motion `phys-kinematics/launcher` | Floor launch pad. Launcher home [3.6, 0, −4.0] rotY π/2 (fires −z). `launcher-cart` + `ball-1..3` [1.5, 0, −2.6]          | PM [3.6, 0, −2.475] rotY π, behind the launcher: tape, video-camera, 8 projectile + 4 steel balls                     | operate [2.25, −3.8]; cart [1.5, −3.5]; shelf [3.6, −3.3]                 | Lane x 2.6…4.6, z −27.95…−3.5, y ≤ 5.7: 24.25 m from the foot to the wall (today 22.0). The longest Earth shot under the ceiling (v₀ 15, 40°) is 23.3 m, apex 5.36 m, and lands on the floor. Floor tape at x 3.6; range boards on the east wall (x 4.97) at z −9/−14/−19/−24 (5–20 m); banner `sign-projectile-motion` [2.0, 2.6, −28.22] |
| measuring-speed `…/speed`                    | `lab-bench-wide` (2 × 1.067) [−4.467, 0, −12.5] rotY π/2; photogate rail starts at its work position                      | MS [−4.775, 0, −10.6] rotY π/2: angle blocks ×3, magnet, ball, 2 gates, timer, motion sensor                          | bench [−2.83, −12.5]; shelf [−3.6, −10.6]                                 | Rail tilts ≤ 15°, top about 1.2 m, under its board at 2.05 m                                                                                                                                                                                                                                                                               |
| free-fall `…/tower`                          | Floor bay: `drop-tower` (3.3 m) [−4.45, 0, −16.6] rotY π/2 (landing pad +x); zone x −4.82…−3.85, z −17.15…−16.05, y 0…3.2 | FF [−4.775, 0, −18.6]: electromagnet, drop-ball, gate, timer, motion sensor                                           | desk [−2.75, −17.15]; board [−2.02, −14.92] (today's offsets rotated π/2) | 6 m ceiling gives 2.7 m above the tower. Floor staging slots unchanged (stationLayout). No bench, because a 3.3 m rig on a bench would be physically wrong                                                                                                                                                                                 |
| newtons-second-law `…/newton`                | `lab-bench-wide` [−4.467, 0, −21.5] rotY π/2; air track starts on it                                                      | NL [−4.775, 0, −24.3]: foot, blower, hose, glider, 2 masses, pulley, string, hanger, 3 riders, 2 gates, timer, sensor | bench [−2.83, −21.5]; shelf [−3.6, −24.3]                                 | The bench's local +x (pulley end) points −z. Free drop zone x −5…−3.9, z −22.5…−23.5, y 0…0.95; nothing else stands there                                                                                                                                                                                                                  |

Aisles: the open floor between the station fronts (x −3.93) and the lane (x 2.6) is 6.5 m wide. The teacher area opens east onto the 2 m entrance. The shelf-to-bench and tower-to-shelf gaps along the wall are 0.3–1.3 m, and all of those spaces are dead ends. The north end (z < −25) is open floor for watching landings. Every place to work or fetch from faces the open floor.

## 4. Electricity room `phys-electricity` (14 × 12 × 4 m) + booth `phys-field-booth`

- **Lights:** key [2, 3.94, 8.25] (72°); fill [−2.4, 3.94, 4.0] over the teacher area. Booth: one fill [−2.4, 2.94, 17.4], lux 2.
- **Teacher area (north wall, left of the door):**
  - `whiteboard` [−2.4, 1.25, 2.28] rotY 0, `board-lamp` [−2.4, 2.2, 2.3].
  - `demo-bench` [−2.4, 0, 4.6] rotY 0. The teacher stands at [−2.4, 3.3], students at [−2.4, 5.8].
  - `wall-screen` [5.6, 0.9, 2.28] rotY 0, `tablet-dock` TE [7.8, 1.0, 2.35].
- **Order, clockwise from the door:** Ohm → EMF → Power → free circuit → field booth → Capacitor (field and capacitor are the "electric field" chapter).

| Station                                 | Bench (centre, rotY)                                                               | Parts shelf (code, centre: contents)                                                                                                                                                                              | Stand points                                                                                     | Special                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| ohms-law `phys-electricity/circuit`     | lab-bench-wide [8.467, 0, 5.25] rotY −π/2; work mat at work position               | OL [8.775, 0, 3.35] rotY −π/2: baseboard, DC supply, lead set, ammeter, voltmeter, switch, 8 resistors                                                                                                            | [6.88, 5.25]; shelf [7.6, 3.35]                                                                  | Board [8.97, 2.05, 5.25]                                                         |
| cell-emf `…/emf`                        | lab-bench-wide [8.467, 0, 9.95] rotY −π/2                                          | CE [8.775, 0, 8.05]: baseboard, leads, switch, A, V, 3 cells, rheostat                                                                                                                                            | [6.88, 9.95]; shelf [7.6, 8.05]                                                                  | 1.2 m aisle to Ohm's bench                                                       |
| electrical-power `…/power`              | lab-bench-wide [6.4, 0, 13.717] rotY π                                             | EP [4.6, 0, 14.025] rotY π: baseboard, supply, 2 × 25 W resistors, leads, switch, A, V                                                                                                                            | [6.4, 12.13]; shelf [4.6, 13.0]                                                                  | SE corner x 7.4–9, z 10.95–14.25 left free                                       |
| capacitor `…/rc`                        | lab-bench-wide [−4.467, 0, 9.0] rotY π/2                                           | CP [−4.775, 0, 6.6] rotY π/2: baseboard, supply, leads, 3 R, 3 C, 2-way switch, current + voltage sensors, logger, stopwatch                                                                                      | [−2.88, 9.0]; shelf [−3.6, 6.6]                                                                  | Burst-hazard goggles poster                                                      |
| electric-field `phys-field-booth/field` | `optics-bench` (2 × 0.8, matte black) [−2.4, 0, 18.6] rotY π; display starts on it | EF [−4.3, 0, 18.775] rotY π: field probe ×2                                                                                                                                                                       | [−2.4, 17.45], 3.1 m from the door, which therefore closes behind (near 2.2); shelf [−4.3, 17.7] | `dark: true` gives DARK_ROOM_AMBIENT inside; no spill from E through a shut door |
| free-form circuit (not a station)       | `circuit-table` [1.5, 0, 13.85] rotY π, `circuit-trainer` [1.5, 0.9, 13.73]        | `circuit-cabinet` [0.24, 0, 14.0] with its 38 parts (a whole-cluster shift Δ = (−8.48, 0, +2.25), rotation unchanged); spares shelf CB [3.0, 0, 14.025] (A4/D1–D3 `part-*`); `co2-extinguisher` [−0.34, 0, 13.95] | table [1.5, 12.85]; cabinet [0.24, 13.1]                                                         | circuit-fire/emergency keep their pieces, shifted by Δ                           |

Aisles:

- The centre (x −1.4…6.0, z 5.0…12.1) is open.
- The booth approach (x −4.05…−1.45, z 10…14.25) is 4 m deep.
- The CP shelf is 1.15 m from the demo bench.
- The E door frame (x 0.7–3.3) is 0.7 m from the screen.
- The booth door frame (x −4.05…−1.45) is 1.0 m from the extinguisher.

All gaps are 0.8 m or more except the shelf-to-shelf and shelf-to-table gaps (0.2–0.4 m), which no one walks through.

## 5. "Coming soon" rooms

- **Nothing is built behind them in phase 1:** no room definition, shell, collider, light, navGrid floor or dormancy passage, and no opening in the gallery wall.
- **The front:** each reserved door gets a `coming-soon-portal`. It is a decor item 2.6 × 2.95 × 0.12 in the same style as the door frame, with closed leaves and a black glass vision strip (#05070a, roughness 1, no reflection), plus a red LOCKED LED.
- **Signs:** a lit header reads "ĐỘNG LỰC HỌC · DYNAMICS — SẮP RA MẮT · COMING SOON". A side poster lists the room's experiments greyed out with a lock.
- **Positions:** on the north wall z −1.94 rotY 0 at x 9.0, 21.5 and 31.75; on the south wall z 1.94 rotY π at x 14.25 and 26.5; on the east wall x 37.94 rotY −π/2 at z 0.
- **Behaviour:** pressing E shows a notice ("being prepared — Planned") and opens that topic's page in planned mode. On the wall screen, the tablet and the lab menu the 28 experiments appear as Planned and disabled, as CLAUDE.md requires. The gallery floor shows grey route stripes to them; open rooms get coloured stripes (K blue, E amber).
- **Cost:** DecorBatches instances one merged mesh per finish across all six fronts, about 3 draws, plus 1 draw for the sign atlas. Zero lights, zero room-sleep work.
- **Opening a room later:** add the room definition and the matching openings in both walls (`leadsInto`), and swap the front for real leaves. The gallery and the other rooms do not change.

## 6. Systems impact

- **Content:**
  - rooms.json: `physics-lab` is reshaped into the gallery. `phys-kinematics`, `phys-electricity` and `phys-field-booth` are added. `pendulum-bay` and `waves-optics` go away in phase 1.
  - scenes.json: physics-lab rooms = those four; spawn [−4, 0, 0], yaw −π/2 unchanged. laboratories.json gets the same rooms list.
  - topics.json: each topic gets `room` + `status` (open/planned).
  - The 28 other stations' placements move to `lab-placements.parked.json`. It is not bundled; unit fixtures import it, so their station and guide tests keep running.
  - New items: `station-shelf` (open store, 3 boards at y 0.12/0.55/0.98, top 1.45, below the 1.63 m eye height), `station-shelf-sign`, `tablet-dock`, `coming-soon-portal`, `range-marker`.
  - Removed: ring-desk with its 26 joined benches, cabinets A–I, racks L/M, deep shelves S/T/U.
- **Stock / cabinets:** no engine change; open stores have been supported since N7.
  - Each shelf carries `params.cabinet` = its code (PM FF MS NL OL CE EP CP EF CB TK TE). All codes are unique and match `^[A-Z]+[1-9]\d*$`.
  - Pieces keep their placement ids, and `params.shelf` is rewritten (C1 → NL1, …). The workspace `slot` values in the 9 experiment JSONs follow.
  - Bases start `atWork` on their home bench and stay `portable`.
  - Total shelf area is 1.44 m², more than any station kit (largest 0.41 m², excluding the bases that already sit on the bench).
- **StationSystem:** no rule changes. Ids change only in the room part: `phys-kinematics/{launcher,tower,speed,newton}`, `phys-electricity/{circuit,emf,power,rc}`, `phys-field-booth/field`. Add `resetStation(id)`, which returns the pieces to the shelf and the base to its home. The launcher still bounces with a red note; the tower's clamp height is unchanged.
- **guide.ts:**
  - `take.*` for an open station shelf reads "Take {piece} from shelf {shelf} beside this bench". It no longer says "walk to / open the doors", and the floor path is skipped when the shelf is within 3 m.
  - `take.base` / `place.base` are dropped when the base is already at work on its own bench.
  - WallScreenSystem lists the experiments of its screen's room, plus the other topics as Coming soon. `wallScreenView` binds its live canvas to the screen in the player's room, not to the first one found.
- **Room sleep / dormancy:** DORMANCY stays at 7/9 m. Add `visibleRooms`, a pure function tested in dormancy.test. A room counts as visible when the passage to it is doorless, any of its leaves is open more than 0, or the player is within near + 0.5 = 2.7 m of its door. A room that is awake but not visible stays warmed (buffers kept) but sits on ASLEEP_LAYER with no lights. Visibility is re-judged at once when a leaf starts to open; otherwise every 0.25 s. `darkroomGlow` reads visibility.
- **Light slots:** phase 1 is gallery 0 key/2 fill, K 1/2, E 1/1, booth 0/1. That is 2 key + 6 other for the scene, and 3 key + 8 other with the hub, which passes today's boot check unchanged. Before phase 2, content.ts (`lightsOf` used by checkRoomLights and checkWalkThrough) must switch from "sum over the scene" to "lit at once": run `awakeRooms` from 0.5 m grid points in every room, treat doors within `sleepM` as open, and add hub-side points near the hub door. LIGHT_SLOTS itself stays {4, 8}.
- **navGrid:** no code change. navGridBooth.test is replaced by navGridWing.test. It checks that every bench front, shelf, board, screen, dock, door and the booth stand are in the hub door's region, and that every aisle is at least 0.8 m.
- **Saves:** SAVE_VERSION 17 → 18, migration in `persistence/phaseN11.ts`:
  - (a) Rename `<oldRoom>/<id>` → `<newRoom>/<id>` for the 9 stations and their pieces in entityStates, world.objects and runHistory (appending to runHistory's RENAMED table).
  - (b) Move saved base and piece poses with their station's frame (old bench pose → new bench pose) when they lie within 2 m of the old bench; otherwise send them back to the shelf.
  - (c) Put a ≤ v17 player who is in physics-lab at the hub-door arrival, with one "wing rebuilt" notice.
  - (d) Leave the 28 parked stations' states and history untouched; the loader must not drop unknown station ids. The e2e `labSave` helper builds v18.
- **Multiplayer:** station ids change, and poses stay scene-local (same scene id). Add `content: SAVE_VERSION` to Join and a `'version'` refusal, so mixed builds never share locks or commands.
- **NPC:**
  - `boardNear` should pick the board in the station's own room first. Today it takes the nearest board anywhere in the scene, which could be one behind a wall.
  - demoBuild builds on the room's `demo-bench` from the station's own shelf.
  - Lessons for planned experiments are disabled.
  - Check that Walker opens intra-scene leaves, including the fireEntry route to E.
- **Unit tests to rewrite:** stationZones (zones above; the 685 placement count changes), hold.test (243 spawned changes), dormancy WING, propsWiring (ring gone), stock, guide, continuePose, content checks. Fixtures to retarget: benchFixture, physicalLabFixture, circuitBenchTesting, handBenchTesting (all hardcode the `physics-lab` room).
- **e2e:** a new helper, `e2e/station.ts`, gives stand, shelf and board points from each station's bench pose, so specs name "front of NL" rather than raw numbers.
  - **Survive, rewritten (40):** free-fall, projectile-by-hand, projectile-landing, experiment, measuring-speed, newton, ohms-law, electrical-power, capacitor, cell-emf, electric-field, circuit-bench, circuit-fire, emergency, assembly-pilots, hand-slide, free-bench (→ newton/speed onto the demo bench), climb (K benches), grab and multiplayer-world (demo-bench steel ball), measurement and results-view (cart balls, tablets), teacher (K board + NSL), teacher-demo, wall-screen, progress (hooke → speed), run-history, draw-calls, room-sleep (adds door-gated checks), doors (+ coming-soon refusal), cabinets → station-shelves, physics-benches (K/E subset), topics (planned labels), vietnamese, resources, analysis, assembly-dnd, assembly-view (minus the inspect part; separate task), explain, tablet.
  - **Disabled with `@planned`** (grep-inverted in the config until their room opens; 26): ac-generator, atwood, boyle, buoyancy, charles, collisions, energy-track, force-board, hooke, oscillation, inclined-plane, induction, latent-heat, lever, liquid-pressure, magnetic-force, optics-booth, pendulum, radioactive-decay, refraction, resonance, sound-frequency, specific-heat, speed-of-sound, standing-wave, whirl.
  - **Deleted:** obench (the ring is gone).
  - **GPU benches:** labs, physics-lab and gallery benches get new views (K entrance, K lane end, E centre, booth, gallery).

## 7. Performance estimate (estimates, not measurements; to be measured, naming the renderer)

|                               | Today: physics-lab hall                                                                                | Phase 1, in K                                                     | Phase 1, in E                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------- |
| Drawn rooms                   | hall 666 m² + tall-rig bay 120 m² (doorless, always) + darkroom within 7 m                             | K 260 m², plus the gallery only while the door is open            | E 168 m² (+ booth while its door is open) |
| Spawned entities (scene)      | 243                                                                                                    | ≈ 170 total (K ≈ 45, E ≈ 85 incl. 38 circuit parts, gallery ≈ 40) | same                                      |
| Entities in view at once      | up to ≈ 240 + bay rigs                                                                                 | ≤ ≈ 45 (+ ≈ 40 with the door open)                                | ≤ ≈ 90                                    |
| Room lights lit / shadow maps | 2 key + 6 fill / 2 maps                                                                                | 1 key + 2 fill (+2 gallery fills) / 1                             | 1 key + 1 fill (+1) / 1                   |
| Draw calls                    | older reports: 638 (Physics lane, phase-k) and 894 running (phase-labs), both GPU, before the N phases | expected ≤ ~1/3 of today                                          | expected ≤ ~1/2 of today                  |
| SwiftShader fps               | 5–24 hall, 4–7 tall-rig corner (N8, headless Edge)                                                     | target ≥ 20 at low                                                | target ≥ 20 at low                        |

The shader cost per pixel does not change, because the 12 light slots are always compiled in. The savings come from fewer draws, triangles and shadow passes, fewer Rapier bodies, and fewer entities to tick. Measure with `e2e/draw-calls.spec` (SwiftShader) and `physics-lab.bench` (GPU).

## 8. Risks

1. **e2e churn:** about 40 specs are rewritten. Mitigation: station-relative helpers, and one e2e lane run per room batch.
2. **28 experiments stop being playable for a while (the owner accepts this).** Their models, JSON, parked placements and unit tests all stay, so re-enabling them is a content move plus a migration.
3. **Light check:** phase 2 is blocked until the "lit at once" check lands. It is small and pure, but it must ship first.
4. **Door-gated visibility:** a remote player's door opening is picked up within 0.25 s, which can show a few frames of black gap at the leaf. Mitigate with event-driven re-judging and `hurry()`.
5. **Save migration edge cases:** half-built assemblies with poses away from the bench are sent home, with a notice. Run history is always kept.
6. **NPC routing through intra-scene doors and the room-first board choice** need checking. Teacher demos must not take a station bench that a player is using.
7. **Walking distance:** the gallery is 43 m long, but phase 1 uses only its first 7 m. Later rooms sit 9–32 m in, which is still less than today's walks to the cabinets.

## 9. Phased build plan

- **Phase 1a (world + content):**
  - Build the gallery, K, E and the booth, plus the six coming-soon fronts.
  - Add the station-shelf, tablet-dock and portal items.
  - Park the 28 experiments' placements; add topic status and the Planned UI.
  - Change the guide's take text and add per-room wall screens.
  - Bump to SAVE_VERSION 18 with its migration and add the multiplayer version check.
  - Rewrite the unit tests (stationZones, navGridWing, stock, guide, dormancy, content).
- **Phase 1b (performance + verification):**
  - Add door-gated visibility, the per-room screen view, the NPC board/demo-bench fix and `resetStation`.
  - Add the e2e station helper, rewrite the 40 specs and tag the 26 `@planned` specs.
  - Measure draw-calls (SwiftShader) and the GPU bench, renderer named, before and after.
- **Phase 2:** the "lit at once" light check, then Dynamics + Energy & Momentum (Atwood and Hooke need 3.2 m clear; h 5); re-enable 9 specs.
- **Phase 3:** Oscillations & Waves (with a ripple-tank darkroom off its south wall, like E's booth) + Optics (dark); re-enable 7 specs.
- **Phase 4:** Fluids, Heat & Gases (sink) + Magnetism & Nuclear (radiation corner); re-enable 10 specs; delete the parked file.

---

## Phase 1a built (2026-12-13, branch `feat/n11-wing`)

What is in the branch, as the spec above says unless listed under _Deviations_.

**World and content**

- `physics-lab` (id kept) is the 43 × 4 × 4 m gallery off the unchanged hub door; `phys-kinematics`
  (10 × 26 × 6 m), `phys-electricity` (14 × 12 × 4 m) and the dark `phys-field-booth`
  (4.5 × 4.5 × 3 m, `optics-darkroom`) open off it, each behind its own pair of `starship-door-leaf`
  (doors placed in the outer room: the gallery for K and E, Electricity for the booth). Floor route
  stripes (blue to K, amber to E, grey down the gallery), door and room signs.
- The nine open stations, each on its own bench (K: speed, Newton; E: Ohm, EMF, power, capacitor;
  booth: field) or floor bay (launcher pad, drop tower), the apparatus placed **at work** (no
  `shelf`: no take/place-base steps), each with its own `station-shelf` (codes PM MS FF NL OL CE EP
  CP EF) holding exactly its pieces, a sign "XX · KỆ LINH KIỆN / PARTS SHELF — <experiment>" and a
  label per shelf (XX1 top … XX3). The launcher's 8 + 4 spare balls are on PM2/PM3. The tablets lie
  on two wall docks (`tablet-dock`, TK in K, TE in E).
- Teacher areas in K and E: whiteboard + board lamp, `demo-bench` (`lab-bench`, `params.demo`;
  K's keeps the steel ball and the desk lamp), the wall screen, the tablet dock.
- The free-form circuit bench moved whole by Δ = (−8.48, 0, +2.25) with its 38 parts and the CO₂
  extinguisher; its 62 spare `part-*` (old A4, D1–D3) on CB.
- Six `coming-soon-portal` placements (W3's item) at the spec's positions, `params.topic`:
  dynamics, conservation-laws, fluids, magnetism, oscillations-and-waves, optics.
- Gone from the scene: the O-desk, its 26 joined benches/joints, cabinets A–I, racks L/M, deep
  shelves S/T/U. The whole old hall (its three rooms and all 685 placements) is kept verbatim in
  `src/content/lab-placements.parked.json`, imported only by the test fixture
  `src/game/parkedPhysics.ts` (`oldPhysicsHall()`), never by the game.
- topics.json: kinematics `open`/`phys-kinematics`, electricity `open`/`phys-electricity`, every
  other physics topic `planned` (W3's schema).
- Items: `station-shelf`, `tablet-dock` (props of the same names, colliders = the drawn layouts),
  10 shelf signs, 30 shelf labels, 3 door signs, 2 room signs, 4 range markers, the lane tape, 3
  route stripes, the capacitor's goggles poster. `lab-bench-wide` is drawn as a `wall-bench` (no
  O-desk over it any more). The nine instruction boards and their descriptions name the station's
  shelf. Workspace `slot` values follow the shelves.
- Counts: placements gallery 38, K 110, E 209, booth 11 (368; the hall had 685); spawned entities
  in the scene after load 210 (243 before); room lights gallery 0 key/2 fill, K 1/2, E 1/1, booth
  0/1 = 2 key + 6 other (with the hub 3 + 8, inside LIGHT_SLOTS {4, 8}, the boot check unchanged).

**Systems**

- guide.ts: a piece kept on an open store within 3 m of its station reads "Take {piece} from shelf
  {shelf} beside this bench (E)." (vi: "Lấy {piece} ở ngăn {shelf} trên kệ cạnh bàn này (E).");
  TaskGuide draws no floor path to such a piece when the player is within 3 m of it.
- Saves: SAVE_VERSION 18, `persistence/phaseN11.ts` (`migrateWing`): (a) the nine stations' and the
  moved stock's/tablets'/teacher's/circuit bench's ids renamed in entity states (and in any state
  string naming them, wiring JSON included), containers, carried stacks and run history
  (`stationNow`); (b) a pose within 2 m of a station's old bench moves with the bench's frame, the
  circuit bench's by Δ, any other moved one goes home; a base loses its `stock.out`; (c) a v17
  player in physics-lab stands at the hub-door spawn and gets one notice (`progression.notices`,
  shown once by `GameNotice` → HUD info toast, never written back); (d) the 28 parked stations'
  states and runs untouched. `movedWithStation(id, point)` is exported for tests (and the e2e
  station helper).
- Render: `stationShelf`/`tabletDock` builders; the optics darkroom's laser starts 0.65 m under a
  low ceiling and its upper-wall diagrams are skipped in a room too low for them (the 3 m booth).

**Tests** (unit; e2e not run, as asked)

- New: `world/navGridWing.test.ts` (replaces navGridBooth: every bench front, shelf, board, screen,
  dock, coming-soon front, both sides of each door and the floor stations' stand points reached from
  the hub door on a grid kept 0.4 m from everything — aisles ≥ 0.8 m), `game/wingContent.test.ts`
  (rooms, topics, the 9 stations and the 28 parked, bases at their work points, each shelf holds
  exactly its station's parts, codes/signs/labels, light budget, portals, removed furniture),
  `gameplay/experiment/WingStations.test.ts` (entity count, every part taken from its shelf and put
  back, the three doors open on the walk up), the v17 → v18 migration test, run history N11.
- Rewritten for the wing: stationZones (new zones, 368), stock (the wing's shelves; the hall's on
  the parked hall), guide (beside-the-bench takes, the free-fall slot walk at the tower), dormancy
  and roomSleep shipped-wing cases (K and the booth), continuePose (wing stand points; the old hall's
  unit-test poses checked on the parked hall), lighting (the gallery a passage: no key), campus,
  layout (shipped wing checked whole; malformed fixtures on the parked hall),
  layoutSweep, apparatusExtents, dress, content, labPack, progress, persistence (every older
  upgrade now ends with N11). The nine open stations' by-hand tests run in the wing: FreeFall,
  MeasuringSpeed, Newton, OhmsLaw, ElectricalPower, CellEmf, Capacitor (`circuitBenchTesting` moved
  to Electricity), ElectricField, ProjectileLanding, StationHistory.
- On the parked hall (`oldPhysicsHall()`): the 28 parked experiments' station tests and every test
  of a generic system that used the hall as its venue (hold, interaction, inventory, assembly,
  physical lab, bench fixtures, …): ~100 files, unchanged but for the boot option.
- Results: `npx vitest run --maxWorkers=2 --testTimeout=30000` PASS, 492 files, 6,671 tests (before
  the branch: 487 files, 6,584 tests), then `wingContinue.test.ts` PASS 1/1 (a v17 save continued
  at the hub door with one notice, none the next time); `npx tsc --noEmit` PASS; `npx eslint .`
  PASS; `npx prettier --check .` PASS but for `src/gameplay/player/carryState.test.ts`, unchanged
  here (as on main); `npx vite build` PASS, the parked file in no chunk. e2e: NOT RUN.

**Deviations from the spec, and why**

1. The parts shelves stand **5 cm off** their bench's end, not touching it: with the shelf flush, a
   piece taken from its near side (the capacitor's data logger on CP2) caught the bench's corner on
   its way to the hands and fell (CapacitorStation.test). Shelf MS is at z −10.85, OL 3.6, CE 8.3,
   EP x 4.75, CP 7.35, EF x −4.05.
2. **NL** stays where the table puts it, beyond the air track's free-drop zone (1.2 m from the
   bench): amendment 1 cannot apply at the pulley end, and its other end is the tower's shelf FF.
3. **CB** (the circuit bench's 62 spare parts) is a `deep-shelf` 1.6 × 1.8 × 0.6 m, not a
   station shelf: the parts do not fit three 1.14 m station shelves.
4. **EF** holds one field probe (the station has one, not two).
5. A portal names one topic: the matter room's front `fluids`, magnetism and nuclear's
   `magnetism`.
6. The **launcher** (rotY π/2 so that it fires −z) has its front, local +z, to the east, between
   it and the lane's wall; the unit tests load it and fit its tape from there, at [4.5, −4]. The
   spec's stand point [2.25, −3.8] (behind it) stays a clear zone in stationZones; whether every
   control works from there is for the e2e station helper to check.
7. The **parked file** is the whole old hall (its three room definitions and all 685 placements),
   not only the 28 stations' placements: the parked stations' tests need the cabinets, racks and
   shelves their pieces sit on, the O-desk benches they are assembled on.
8. `lighting.test` allows a **passage** without a key light (the gallery, 0 key/2 fill as the
   budget says); every other non-dark room still has exactly one.
9. `benchFixture`, `physicalLabFixture` and `handBenchTesting` (Boyle, parked) build on the parked
   hall (`oldPhysicsHall()`) instead of being retargeted: they place generic test benches at hall
   coordinates and test bench and physical-lab mechanics, not the wing. `circuitBenchTesting` is
   retargeted to Electricity.
10. The optics darkroom dress needed two guards for a 3 m room (see Systems → Render).
11. Not in 1a (spec §9 puts them in 1b): `resetStation`, the NPC's demo bench build, the per-room
    wall-screen canvas binding; the e2e station helper and spec rewrites (the lead's). `params.demo`
    on the demonstration benches is data only so far.

**Measured** (draw calls and triangles of one drawn frame, shadow pass included, the median of the
frames drawn in 60 animation frames, counted by wrapping WebGL draw calls; headless Microsoft Edge
at 1280 × 720, renderer `ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU Direct3D11 vs_5_0
ps_5_0, D3D11)`: counts only, no timings. Continue from a v18 save (the wing, this branch) or a
v17 save (the old hall: the worktree `D:\SimLab-worktrees\n11-old` at d1e0cca; the same numbers
at main 788ebc7, door-gated visibility included). The probe (`probe.mjs`, its view lists), its JSON results and the screenshots are in
`D:\SimLab-worktrees\n11-shots\`; the content generator that wrote the wing from the pre-N11
content is in its `generator\` folder.)

| View                                   | Medium: draws / triangles | Low: draws / triangles |
| -------------------------------------- | ------------------------- | ---------------------- |
| Wing: gallery from the hub door        | 87 / 47,750               | 87 / 47,750            |
| Wing: Kinematics, the station wall     | 159 / 62,366              | 159 / 62,366           |
| Wing: Kinematics, down the launch lane | 161 / 62,370              | 161 / 62,370           |
| Wing: Electricity from its door        | 361 / 104,232             | 353 / 102,528          |
| Wing: Electricity, the circuit wall    | 357 / 93,712              | 349 / 92,008           |
| Wing: the field booth                  | 75 / 41,808               | 74 / 41,664            |
| Wing: shelf MS close up                | 78 / 50,174               | 78 / 50,174            |
| Wing: a coming-soon front              | 36 / 46,164               | 36 / 46,164            |
| Old hall from the hub door             | 1,012 / 236,660           | 993 / 229,128          |
| Old hall down the range lane           | 990 / 235,458             | 971 / 227,926          |
| Old hall, lab ceiling view             | 384 / 111,882             | 376 / 110,166          |
| Old hall across the O-desk             | 795 / 202,304             | 778 / 195,556          |
| Old hall, tall-rig corner wall         | 52 / 54,726               | 52 / 54,726            |
| Old hall, the darkroom                 | 92 / 57,424               | 92 / 57,424            |

From the hub door the scene draws 12 times fewer calls and 5 times fewer triangles; Kinematics
about a sixth of the old hall's calls, Electricity about a third (its 38 circuit parts, 30 shelf
labels and two circuit benches are its cost). SwiftShader fps and the GPU bench (`npm run bench`)
were not run (the lead's single lane).

**Next (1b and the lead):** the e2e station helper (`movedWithStation` and `PHASE_N11_STATIONS`
give every station's frame) and the ~40 spec rewrites, the `@planned` tags; `resetStation`; the
NPC's demonstration on the room's `demo-bench`; the wall screen's canvas bound to the screen in the
player's room; the GPU bench views (gallery, K entrance, K lane end, E centre, booth).

---

## Phase 1b e2e (2026-12-13, branch `feat/n11-e2e`)

**The station helper (`e2e/station.ts`).** No spec writes world coordinates of the wing any more:
every point is worked out from the bundled placements and each open station's frame (its bench's
or floor rig's centre and turn, `PHASE_N11_STATIONS.now`). `LAUNCHER SPEED TOWER NEWTON OHM EMF
POWER RC FIELD` each give `id`, `room`, `code` (its shelf), `frame`, `at(x, y, z)` / `floor(x, z)`
(a point of the bench frame: x along it, z out to its front), `onApparatus` (from the apparatus'
box centre, as it stands at work), `stand`, `board` / `boardStand` (the boards hang on the wall
over the bench's back, out of reach from the stand: `readBoard` walks to before them), `shelf` /
`shelfStand`. Also `K_TEACHER` / `E_TEACHER` (whiteboard, demonstration bench frame, wall screen,
dock), `K_DOOR E_DOOR BOOTH_DOOR` (either side of each sliding door) and `walkTo(page, aim, room,
point)` through them, `HUB_DOOR`, `SOON_FRONTS`, `CIRCUIT_TABLE` (the free circuit bench, its
trainer's frame), `TRACK` / `onTrack` (the air track at work). byHand: a station shelf is taken
from at arm's length (`beforeStore`: 1.1 m, PM 0.8 m: the launcher is behind it), `wingHand(S,
fitAt)` is a HandStation of a wing station (straight to its shelf and back), TOWER_HAND and
LAUNCHER_HAND follow the new frames; circuitByHand works on a wing station's bench frame;
`labSave` writes v18 (unchanged shape: no `notices`).

**What the new stands changed.** From the launcher's front (towards the east wall) and other new
stands, the hands hold a piece a quarter turn off the apparatus: the launcher's camera is refused
across ("turn it a quarter turn") and its tape goes on skewed (it then reads R·cos 30°,
`tapeSkew`), so projectile-by-hand squares both with the wheel first (`squareHeld`), as the specs
of N8 already did for gates and boards.

**Retargeted** (the spec's intent kept, on an open station): progress → electrical power (a run
that ends by itself, K opened mid-run, a run left for the menu; the photogate rail's runs last
under a second, with no stop by hand); analysis → a cell's EMF (U = E − r·I over 4, 3, 2 Ω);
teacher → the air track's lecture and Kinematics' own board; teacher-demo → measuring speed;
explain → the launcher (its parts its own); climb, grab, game's physics check → Kinematics'
demonstration bench (its steel ball, its desk lamp); multiplayer-world's ball → Kinematics' floor;
free-bench → the air track carried onto the demonstration bench, the photogate rail onto the air
track's bench, turned, assembled and run there; wall-screen → free fall and the air track on
Kinematics' screen, Ohm's law on Electricity's (each lists its own room), a parked experiment locked;
cabinets.spec → station-shelves.spec (OL3, open); doors adds the coming-soon front's refusal;
room-sleep adds door-gated visibility (the debug panel's new Hidden line). Outside the spec's list
but touching the wing, ported too: inventory (the demonstration bench's ball), pause (the field
scan, 6 s, in place of the spring), history (its projectile and free-fall tests; its spring test
tagged @planned), settings (the FPS limit saved in the gallery; the ceiling's lighting from
Kinematics, its launch lane's middle ceiling panel where the old hall's fill light-2 was in the
view), mirror (the old-hall save shim dropped).

**@planned.** The 26 parked experiments' specs are wrapped in `test.describe(…, { tag: '@planned'
})`; playwright.config.ts leaves `@planned` out of the default run (`grepInvert`; `SIMLAB_PLANNED=1`
runs them). obench.spec.ts is deleted. Default list: 172 tests in 75 files (201 in 101 with the
planned).

**Game fixes found by the e2e.** The teacher's spoken tips at the nine open stations still named
the old hall's cabinets (the teacher demo at measuring speed: "Go to cabinet C2 and choose an
Angle block", the blocks on MS3 beside the rail): each now names its piece's own shelf
(`teacherTipsWing.test.ts`). The debug panel gained a `Hidden:` line (door-gated visibility).

**Results** (the lane runner: `npx playwright test <specs> --project=dev --no-deps --workers=1` against this
worktree's dev server on port 5371, headless Microsoft Edge with `SIMLAB_E2E_GPU=1`, renderer
`ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)` — not
SwiftShader; other agents measured performance on the machine meanwhile). The last run of every spec
in its final form, by run name:

| Run                                | Specs                                                                                    | Result                                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| n11-power2                         | electrical-power                                                                         | PASS 1/1                                                                                                                                                     |
| n11-elec1                          | cell-emf, capacitor                                                                      | PASS 2 (ohms-law failed there: the catalog's place line, fixed)                                                                                              |
| n11-k1                             | measuring-speed, newton                                                                  | PASS 2                                                                                                                                                       |
| n11-k2                             | free-fall, electric-field, projectile-landing                                            | PASS 3                                                                                                                                                       |
| n11-b3                             | circuit-bench (2), circuit-fire, ohms-law                                                | PASS 4                                                                                                                                                       |
| n11-b4                             | climb (2), hand-slide, assembly-pilots                                                   | PASS 4                                                                                                                                                       |
| n11-b5                             | projectile-by-hand, room-sleep (5), wall-screen (3), teacher (talk)                      | PASS 10                                                                                                                                                      |
| n11-b6                             | doors (5), station-shelves, teacher (2), teacher-demo                                    | PASS 9/9                                                                                                                                                     |
| n11-b7                             | experiment, measurement (2), results-view (2), run-history (2)                           | PASS 7/7                                                                                                                                                     |
| n11-b8                             | explain, multiplayer-world (4), tablet (2), vietnamese (2)                               | PASS 9/9                                                                                                                                                     |
| n11-b9                             | emergency (3), teacher-demo                                                              | PASS 4                                                                                                                                                       |
| n11-b10                            | free-bench, assembly-dnd, progress (3)                                                   | PASS 5                                                                                                                                                       |
| n11-b11                            | assembly-view, physics-benches, topics (5)                                               | PASS 12                                                                                                                                                      |
| n11-b12                            | history (5; its spring test @planned), inventory (2), pause (3)                          | PASS 10                                                                                                                                                      |
| n11-b13                            | analysis, draw-calls (12 views), mirror, settings (but its ceiling test: fixed, n11-b14) | PASS 20                                                                                                                                                      |
| n11-b14                            | settings, hub-city-walk, canvas                                                          | PASS 9/9                                                                                                                                                     |
| n11-t2 (`--project=dev-timed`)     | grab, game (3)                                                                           | PASS 4/4                                                                                                                                                     |
| n11-prod1 (`--project=production`) | production                                                                               | PASS 1/1                                                                                                                                                     |
| n11-b16                            | resources                                                                                | PASS 1/1 (n11-b15 failed it by one walk-through sample 1.1 m from the last, over the 1 m cap: a long frame on the shared machine; passed alone on the rerun) |

Draw calls of one frame (draw-calls.spec, the D3D11 GPU above, counts only): the gallery from the hub
door (spawn) 86; Kinematics down the lane 146 (Low 146), its station wall 98 (98); Electricity from
its door 167 (165); the field booth 60. Room sleep: buffers 1,233 with the booth asleep, 1,381 awake;
door-gated: 83 draws with Kinematics' and Electricity's doors shut (looking along the gallery), 372
with Kinematics' open looking in; with the setting off 368 draws, on 306. The wing's physics after
load: 100 bodies, 224 colliders (the old hall's 141 and 293).

`npx tsc --noEmit` PASS; `npx prettier --check .` PASS but for `src/gameplay/player/carryState.test.ts`
(unchanged here, as on main); `npx eslint .` PASS; `npx vitest run --maxWorkers=2 --testTimeout=30000` PASS,
494 files, 6,682 tests. NOT RUN: the 26 `@planned` specs (by design), the GPU
benches (`playwright.bench.config.ts`: their wing views are the lead's), `npm run test:app`.

**Still open (1b, not this branch):** `resetStation`, the NPC's demonstration on the room's
`demo-bench`, the wall screen's canvas bound to the screen in the player's room, the GPU bench views;
the 26 parked specs come back rewritten on their rooms' stations in phases 2–4.

---

## Phase 2a built: Dynamics (2026-12-14, branch `feat/n11-dynamics`)

What is in the branch, as §9's phase 2 says for Dynamics unless listed under _Deviations_. (Energy
& Momentum, the other half of phase 2, is not built.)

**World and content**

- `phys-dynamics` (12 × 14 × 5 m, x 5.25–17.25, z −16.25 to −2.25, vinyl, `starship-deck` like K
  and E) opens off the gallery's north wall at x 9.0, where Dynamics' coming-soon front stood: a
  real door (`starship-door-frame` + two `starship-door-leaf`, placed in the gallery, the outer
  room), its lit sign, an opening in both walls (the room's south wall, the gallery's north) and a
  green route stripe (#3fbf7f) along the gallery. The other five fronts are unchanged.
- Six stations, each apparatus **at work** (no take/place-base steps) with its own
  `station-shelf` 5 cm off its bench's end, a shelf sign and three labels:
  - south wall: Hooke's spring stand on its floor bay (x 8.4, shelf **HK** to its west), the
    Atwood machine on a `lab-bench-wide` (x 13, shelf **AT** at its west end); both with 3.2 m
    clear above (the room is 5 m high);
  - west wall: the inclined plane on a `lab-bench-wide` (z −11, shelf **IP** to its south);
  - east wall: circular motion (z −4.6), composition of forces (z −8.4), moment of a force
    (z −12.2), each on a `lab-bench-wide` facing west, shelves **CM FC MF** to their north.
  - Instruction boards on the wall above each bench (Hooke's beside its rig); their labels and
    descriptions name the shelf (old cabinet codes mapped: e.g. Hooke C4 → HK2, A1 → HK1, B4 → HK3).
- Teacher's area by the door: whiteboard + board lamp on the south wall (x 13), the demonstration
  `lab-bench` (`params.demo`) before it, the wall screen and tablet dock **TD** (three tablets) on
  the west wall, and the plaque "Newton's second law is in the next room → Kinematics (air track,
  shelf NL)" (en + vi).
- Lights: 1 key (light-1, the room's centre) + 1 fill (light-2), three unlit fixtures, two
  diffusers and a return grille. From the gallery between the hub door and Dynamics' door the
  hub, gallery, K, E and D are awake at once: 4 key + 8 other, the whole pool.
- topics.json: dynamics `open`, room `phys-dynamics`. scenes.json and laboratories.json list the
  room. Teacher tips name the new shelves (en "shelf XX1", vi "ngăn XX1"); the experiments'
  workspace slots follow; the four apparatus descriptions that named old stores now say they
  stand at work on their bench in Dynamics.
- Counts: placements gallery 42 (38 − the front + frame, 2 leaves, sign, stripe), Dynamics 147
  (139 lab + 8 core); the scene 519 (368 before); spawned entities after load 281 (210); physics
  bodies/colliders 122/360 (100/224; the ramp's tilting boxes are colliders of its body).

**Systems**

- `content.ts`: the per-scene and per-door-pair light sums are replaced by `checkLitAtOnce` (§9's
  "lit at once" check): on a 0.5 m grid over every room of each campus group, every door within
  `sleepM` taken as open, `awakeRooms` from that point; the room lights awake together must fit
  LIGHT_SLOTS {4 key, 8 other}. One problem per scene, naming the rooms and the point in the
  scene's own frame.
- Openings take an optional `accent` (`amber | electric | green`): the future gallery's LED door
  outline in the topic room's zone colour (`gallery-green` #3fbf7f in palette.ts); left out, the
  old rule (amber west of x 0, cyan east). `shelfZoneAccent('phys-dynamics')` is green #3FBF7F.
- Saves: **SAVE_VERSION 19**, `persistence/phaseN11Dynamics.ts` (`migrateDynamics`): the six
  stations' entity states (and state strings naming them), containers and carried stacks renamed
  from `pendulum-bay/…` / `physics-lab/…` to `phys-dynamics/…`; their saved poses (old-hall
  coordinates) dropped, so a piece goes back to its shelf and an apparatus to its bench; a base
  loses `stock.out`. `stationNow` maps their run history.

**Tests**

- Unit: wingContent (15 stations, 22 parked, codes + AT HK IP CM FC MF TD, light budget D 1/1,
  five fronts), stationZones (Dynamics zones: each apparatus with 3.2 m clear for Atwood and
  Hooke, the ramp up to its steepest, every e2e stand point; 519 placements), navGridWing (every
  Dynamics place reached from the hub door on 0.8 m aisles, and from Dynamics' door on
  **1.2 m** aisles), WingStations (the six attached, every part taken from its shelf and put back,
  the door opens on the walk up), stock, layoutSweep, apparatusExtents, dress (green outline, the
  occupants clear), shelfSigns, teacherTipsWing, persistence (v18 → v19), runHistory, content
  (lit at once), quality (lite budget, below), demoBuildWing (each of the six demonstrated on
  Dynamics' demo-bench, to its end).
- e2e: the six specs drop `@planned` and run on the Dynamics stations (e2e/station.ts:
  `ATWOOD HOOKE INCLINE WHIRL FORCES LEVER`, `D_DOOR`, `D_TEACHER`; byHand's spring helpers are
  the floor bay's), and with them `oscillation.spec` and history's spring test (same stand).
  doors.spec's coming-soon test uses Conservation laws' front; draw-calls.spec gains `d-centre`.

**Each experiment played to its end (owner, 2026-12-14)**

The six were checked against the Kinematics four (free-fall, projectile-motion, measuring-speed,
newtons-second-law) for what a student meets from the first step to the last:

- Content, already complete in the old hall and kept: each experiment JSON has the same sections as
  Kinematics' (procedure of 6–8 steps with guide notes, explain, worked examples, analyses, results,
  graphs, workspace, en + vi throughout); each has 20 quiz questions in en + vi
  (`questions/<id>.json`, as the Kinematics four); teacher tips 25–37 each; no placeholder text.
  Only the shelf names (old cabinet codes) and four apparatus descriptions that named old stores
  were stale; both were rewritten for the Dynamics shelves.
- Apparatus with its parts on the station shelf: every part of each station is on its own shelf
  (WingStations.test takes each from its shelf and puts it back); nothing was missing.
- Teacher demonstrations: each of the six now runs on Dynamics' demo-bench from copies of the
  station's parts and completes (demoBuildWing.test, new).
- e2e: each spec walks the whole experiment in the room — board read, every part fetched from the
  station's shelf and fitted, set up by hand, run, the reading at the instrument (Atwood's timer,
  the whirl's stopwatch, Hooke's rule, the incline's data logger; the force board and the lever have
  no instrument to read and give their results on a tablet, as their boards say), then (new) the
  run read again on a tablet from dock TD: the result beside its theory, the Runs tab, the Guide
  tab's steps; then reload and Continue: the assembly and the run come back. The force board and
  the lever had no results step before this (their specs stopped at the run); the incline spec had
  been written blind in the old hall and failed at the release stop (aimed at its middle, the block
  and its plate in front), now aimed at its end.

**Results (2026-12-14)**

e2e through the lane (one run at a time, `--project=dev`, GPU headless: ANGLE (NVIDIA GeForce RTX
5070 Laptop GPU, Direct3D11)): the six re-enabled specs PASS (atwood, hooke, inclined-plane, whirl,
force-board, lever, each with its tablet step); oscillation PASS; room-sleep PASS 6/6 (with the new
Dynamics test); resources, doors, draw-calls PASS (21/21 with the incline); station-shelves,
wall-screen, transitions PASS, topics PASS after its places named Dynamics; world, physics-benches,
hub-city-walk PASS (13/13 with topics); vietnamese 2/2 and history 6/6 PASS (its spring test back in the run).

Draw calls of one frame (medium, counts only, the GPU above; a temporary probe at the same points
on main 9359515 and on this branch): the gallery from the hub door 92 → 112; at Dynamics' door
33 → 53; the gallery's middle 41 → 41; Kinematics' stations 101 → 101; Dynamics from its door
looking at Atwood (`d-centre`) 425, its east wall 166. Live GL buffers ~1,910 → ~2,630–2,900.
draw-calls.spec on the branch: physics-lab spawn 112, k-lane 162, k-stations 107, e-centre 195,
booth 65, d-centre 425 (Low: k-stations 83, e-centre 118, k-lane 109). d-centre is the highest of
the wing's views (six stations, their shelves and the teacher's area in one view): not reduced on
this branch. Room sleep: the booth's first wake 2,911 → 2,913 buffers (only +2: ~130 of its
buffers stay resident after load until its first wake and sleep; cause not traced); its five
cycles 2,781 asleep, 2,913 awake (equal from the second); with the setting off 379 draws / 2,978
buffers, on 314 / 1,629.

`npx tsc --noEmit` PASS; eslint and prettier --check on the changed files PASS;
`npx vitest run --maxWorkers=2` PASS, 513 files, 6,933 tests. NOT RUN: `npm run test:app`, the
GPU benches, the `@planned` specs still parked (Energy & Momentum's and the later rooms').

**Deviations, and why**

1. Atwood and the inclined plane stand on `lab-bench-wide` (they were on `lab-bench` in the old
   hall): one bench type for every bench station in the room, and the ramp's 2 m length fits it.
2. The parked file is unchanged (the six stations stay in it, as phase 1a kept the whole hall):
   the six stations' by-hand unit tests (AtwoodStation.test and the others, ~4,000 lines) still
   run on `oldPhysicsHall()`; the wing's are checked by WingStations.test (attach, every part from
   its shelf and back) and the six e2e specs, not by retargeting those unit tests.
3. **Lite light budget** (processor GPUs at Medium: 2 key, 6 other): the Physics scene's five
   rooms together are now 3 key + 7 other, more than lite draws at once. The renderer already
   lights the player's room first and leaves the farthest out (placeRoomLights); quality.test now
   asserts each wing room with the gallery fits lite instead of the whole scene. Under the full
   pool nothing is left out (the lit-at-once check).
4. Dynamics' lights are 1 key + 1 fill, not more: from the gallery point between the hub door and
   its door the pool is exactly full (4 + 8).
5. The e2e specs also re-enabled: oscillation.spec and history's spring test, on Hooke's stand (they
   share it). room-sleep's first booth test waits for Dynamics asleep too before counting buffers
   (Dynamics falls asleep after the booth on load; its freed buffers were counted against the booth).

## Call Mr. Quang wall button (owner, N11 2026-12-14)

Every lab room where experiments are run (excluding sub-rooms entered only through another lab,
listed in `CALL_BUTTON_EXCLUDED_ROOMS` in `src/gameplay/npc/callButton.ts`: `phys-field-booth` and
`biology-annex`) has one `call-teacher-button` mounted on the inside wall beside its main door.

**Adding a button to a future topic room** (e.g. Energy & Momentum, Waves, Optics, Matter,
Magnetism):

1. Add a placement in `src/content/lab-placements.json` inside that room's `placements` array:
   ```json
   {
     "id": "call-teacher",
     "item": "call-teacher-button",
     "position": [x, 1.21, z],
     "rotationY": 0
   }
   ```
   - `y = 1.21` puts the 0.14 × 0.18 × 0.024 m panel centred at 1.30 m height.
   - Offset 0.012 m (half its depth) inward from the inside wall face, facing into the room (`0` for
     a north wall, `3.14159` for a south wall, `1.5708` for a west wall, `-1.5708` for an east
     wall).
   - Keep at least 1.5 m from a `starship-door-frame` centre (the frame is 2.6 m wide, half-width
     1.3 m) and clear of door leaf sweeps, signs and boards.
2. No code changes are needed: `roomEntryDoor` in `src/gameplay/npc/callButton.ts` discovers the
   room's main entrance automatically from its `openings` or walk-through `doorPairs`.
3. `labRoomsWithoutCallButton` (checked by `src/game/content.test.ts`) fails automatically if a
   newly opened lab room with experiment stations is missing its `call-teacher-button`.

## Phase 2b built: Energy & Momentum (2026-12-15, branch `feat/n11-energy`)

What is in the branch, following "Phase 2a built: Dynamics" step by step for the other half of §9's
phase 2 (topic `conservation-laws`: mechanical energy and collisions). Built alone in its worktree,
alongside the four other rooms of phases 2b–4; the lead merges and renumbers.

**World and content**

- `phys-energy` (9 × 12 × 5 m, x 17.5–26.5, z −14.25 to −2.25, vinyl, `starship-deck` like K, E
  and D) opens off the gallery's north wall at x 21.5, where Conservation laws' coming-soon front
  stood: a real door (`starship-door-frame` + two `starship-door-leaf`, placed in the gallery), its
  lit sign "ENERGY & MOMENTUM / NĂNG LƯỢNG & ĐỘNG LƯỢNG", an opening in both walls (the room's south
  wall, the gallery's north, `accent: "orange"`) and an orange route stripe (#e8892b, 25.1 m from
  the hub door's side to the door, z −0.3). The other four fronts are unchanged.
- Two stations against the north wall, each apparatus **at work** (no take/place-base steps) on a
  `lab-bench-wide` facing south (into the room) with its own `station-shelf` 5 cm off the bench's
  outer end (0.5 m off the side wall, clear of its dressing), a shelf sign and three labels, its
  instruction board on the wall above the bench:
  - the energy track (`energy`, bench x 20.25), shelf **ME** to its west: ME1 the timer, gates A and B,
    the motion sensor; ME2 the cart and the three card sails; ME3 the three steel bars;
  - the collision air track (`collision`, bench x 23.75), shelf **CO** to its east: CO1 gates 1 and 2,
    the timer, the motion sensor; CO2 the levelling foot, the launcher's spring, gliders A and B, the
    three slotted mass pairs; CO3 the four bumpers.
  - Station and piece placement ids are the parked file's (the parked file itself is unchanged).
- Teacher's area by the door: whiteboard + board lamp on the south wall east of the door (x 24.6),
  the demonstration `lab-bench` (`params.demo`) before it (z −4.6), the wall screen (z −6) and the
  tablet dock **TA** (three tablets, z −9) on the west wall, the lit room sign on the north wall
  over the benches. The call-teacher button is inside the south wall 1.7 m west of the door
  (x 19.8), as "Call Mr. Quang" asks.
- Lights: 1 key (light-1, over the benches' aisle, z −10.25) + 1 fill (light-2, over the teacher's
  area, z −5.5), two unlit fixtures, four housings, two diffusers and a return grille. From the
  gallery by its door only the gallery and this room are awake on this branch (the lit-at-once
  check passes unchanged).
- topics.json: conservation-laws `open`, room `phys-energy`. scenes.json and laboratories.json list
  the room. Teacher tips name the new shelves (en "shelf ME1", vi "ngăn ME1"); `take.base` now says
  the track is at work on its own bench; both experiments' workspace slots follow; the energy track's
  and the air track's descriptions say shelf ME / CO and "at work on its own bench in the Energy &
  Momentum room" (en + vi).
- Zone colour orange: `OpeningSchema.accent` gains `orange`, palette `gallery-orange` (#e8892b),
  `SHELF_ZONE_ACCENTS.energy` / `shelfZoneAccent('phys-energy')` #E8892B.
- Counts: placements gallery +4 (− the front, + frame, 2 leaves, sign, stripe), the room 63 (56 lab
  - 7 core); the scene 589 (522 before); physics bodies/colliders 133/433 (122/360).

**Systems**

- No engine change: room sleep, door-gated visibility, the wing-entry warm-up, the light pool,
  call-teacher discovery, the station rules and the demo bench are all content-driven and take the
  room as they took Dynamics. `WING_ROOMS` (parkedPhysics.ts) lists it.
- Saves: **SAVE_VERSION 20**, `persistence/phaseN11Energy.ts` (`migrateEnergy`, `{ from: 19 }`):
  the two stations' entity states (and state strings naming them), containers and carried stacks
  renamed from `physics-lab/…` to `phys-energy/…`; their saved poses (old-hall coordinates) dropped,
  so a piece goes back to its shelf and an apparatus to its bench; a base loses `stock.out`.
  `stationNow` maps their run history (`projectile-range/energy` → `phys-energy/energy`).

**Tests**

- Unit: wingContent (17 stations, 20 parked, codes + ME CO TA, light budget A 1/1, four fronts),
  stationZones (both tracks' working volume, every e2e stand point; 589 placements), navGridWing
  (every Energy place from the hub door on 0.8 m aisles and from its own door on **1.2 m**
  aisles), WingStations (both attached, every part from its shelf and back, its door opens on the
  walk up), stock, layoutSweep, apparatusExtents, dress (orange outline), shelfSigns,
  teacherTipsWing, persistence (v19 → v20; the v17 test's parked collision now follows to
  `phys-energy`), runHistory, demoBuildWing (both demonstrated on the room's demo-bench).
- e2e (written, NOT RUN on this branch): energy-track.spec and collisions.spec drop `@planned` and
  run on the room's stations (e2e/station.ts: `ENERGY_TRACK`, `COLLISION`, `A_DOOR`, `A_TEACHER`,
  `A_TABLET`); doors.spec's coming-soon test uses Fluids' front; topics.spec places the two in
  Energy & Momentum; game.spec and grab.spec expect bodies 133 · colliders 433; draw-calls.spec
  gains `a-centre` (from inside the door towards the benches) with the Medium ceiling 250.

**Results (2026-12-15)**

`npx tsc --noEmit` PASS; eslint and prettier --check on the changed files PASS; `npx vitest run
src/content src/game src/world src/physics src/persistence src/gameplay` + the render tests touched
(apparatusExtents, dress, shelfSigns, quality) with `--maxWorkers=1` PASS, 184 files, 2,556 tests.
NOT RUN: the whole vitest suite, playwright (any spec), the GPU benches.

**Not done, and why**

1. No e2e run (the lead's single lane), so no draw-call or GPU numbers for `a-centre` yet.
2. No room-sleep e2e test of its own and no tablet step in the two specs (Dynamics added both
   after its build): left for the lead's lane.
3. The lit-at-once check sees this room with the gallery only; with B (x 26.5 south) and E
   (x 14.25 south) opened, the gallery around x 21.5 will wake A, B and E together: the merge has to
   re-run content.test's light check.

## Phase 2b built: Optics (2026-12-15, branch `feat/n11-optics`)

Opens the **Optics** topic room (`phys-optics`, accent violet `#8a5cf0`) at the east end of the
Physics Gallery (`x[38.25, 50.25]`, `z[-7, 7]`, height `5 m`), unlocking `refraction`,
`reflection`, `converging-lens`, and `double-slit`.

**World & content**

- **Gallery east-end door**: replaced `soon-optics` (`x = 37.94, z = 0`) with a real sliding door
  (`door-optics-frame`, `door-optics-leaf-a/b`, `door-optics-sign`), violet LED door outline
  (`OpeningSchema.accent` += `'violet'`, `gallery-violet` `#8a5cf0` in `palette.ts`,
  `futureGallery.ts` outline enabled for east openings), and violet floor route stripe
  (`route-optics`, `route-stripe-optics`).
- **Darkroom & lighting**: `phys-optics` uses `style: "optics-darkroom"` and `dark: true` (matching
  the old booth's dark surfaces, blackout entry curtain, prism mural, laser zigzag, and darkroom
  emissive glow), with 1 dim fill light (`lux: 6`, `light-1`) plus 4 unlit ceiling housings
  (`light-2..5`), 2 diffusers, 1 return, and a wall `lab-light-switch` beside the door (`x = 38.258,
z = -1.9`) so the player can switch the fill light off for full blackout.
- **Four stations** (all on `optics-bench` with apparatus at work, instruction boards above, and
  violet-accented station shelves `RF`, `MR`, `CL`, `DS` beside each bench; `shelfZoneAccent`
  extended with `#8A5CF0`):
  - North wall (`z = -7`): `refraction` (`RF`: `RF1–RF2`) and `mirror` (`MR`: `MR1–MR2`).
  - South wall (`z = 7`): `lens` (`CL`: `CL1–CL2`) and `young` (`DS`: `DS1–DS3`).
- **Teacher area, call button & darkroom signs**: west wall holds `call-teacher` (`call-teacher-button`
  at `[38.262, 1.21, 1.55]`), `whiteboard` + `board-lamp` + `demo-bench` (`z = 4.2`), `wall-screen`
  (`z = -4`), and tablet dock `TO` with 3 tablets (`z = -6.25`); east wall holds `room-sign`,
  `spectrum-caption`, and `laser-sign`.
- **Experiments, items & teacher tips**: updated shelf codes and en+vi instructions/descriptions in
  `experiments/{refraction,reflection,converging-lens,double-slit}.json`, `items.json`, and
  `teacher-tips.json`. `src/content/lab-placements.parked.json` left untouched.

**Persistence & systems**

- `src/persistence/phaseN11Optics.ts`: `PHASE_N11_OPTICS`, `PHASE_N11_OPTICS_STATION_IDS`,
  `renamedOptics`, and `migrateOptics` (renaming `waves-optics/{refraction,mirror,lens,young}*` →
  `phys-optics/*`, dropping old poses, stripping `stock.out` from bases, leaving still-parked
  `waves-optics/ripple*` untouched). Registered as `{ from: 19, ... }` with `SAVE_VERSION = 20` in
  `src/persistence/saveData.ts`, and wired into `stationNow` in `src/persistence/runHistory.ts`.
- `src/game/parkedPhysics.ts`: added `'phys-optics'` to `WING_ROOMS`.
- Perf & room sleep: `phys-optics` participates automatically in `RoomSleep`, door-gated visibility,
  wing-entry warm-up, and Medium small-decor batching.

**Tests & e2e**

- Updated unit tests (`wingContent`, `content`, `stationZones` 606 placements, `navGridWing`,
  `stock`, `teacherTipsWing`, `WingStations` 343 entities + east door open test, `layoutSweep`
  `physics-lab` 140 bodies / 418 colliders + 4 east/west doorway wall probes, `persistence` v19 → v20,
  `runHistory`, `demoBuildWing` all 4 Optics demos, `dress`, `shelfSigns`, `apparatusExtents`).
- Re-enabled `e2e/refraction.spec.ts` and the 3 Optics tests in `e2e/optics-booth.spec.ts` on
  `e2e/station.ts` (`OPTICS`, `REFRACTION`, `MIRROR`, `LENS`, `YOUNG`, `O_DOOR`, `O_TEACHER`,
  `O_TABLET`), keeping `ripple-tank` under `@planned`. Added `o-centre` (Medium ceiling 250) to
  `e2e/draw-calls.spec.ts`, updated `WING_PHYSICS` (`bodies 140 · colliders 418`) in `e2e/game.spec.ts`
  and `e2e/grab.spec.ts`, added Optics places in `e2e/topics.spec.ts`, and added Optics room-sleep
  coverage in `e2e/room-sleep.spec.ts`. E2e not executed here (lead runs Playwright on one lane).

**Merged with Energy & Momentum (int/n11-rooms, 2026-12-15).** Optics' migration is renumbered to
v20 → v21 (`{ from: 20 }`, SAVE_VERSION 21) after Energy's v19 → v20; `stationNow` chains Dynamics,
Energy, then Optics. Merged counts: the Physics scene 673 placements, 381 entities after load,
151 bodies / 491 colliders; the lit-at-once check passes with both rooms. doors.spec's coming-soon
test uses Magnetism's front (south wall), still planned after A, C and D.

---

## Phase 2b built: Fluids, Heat & Gases (2026-12-15, branch `feat/n11-matter`)

What is in the branch for Room D (`phys-matter`), following the shared Phase 2b–4 contract.

**World and content**

- `phys-matter` (11 × 14 × 4 m, x 26.75–37.75, z −16.25 to −2.25, vinyl, `starship-deck`, blue
  accent `#3b82f6` / `gallery-blue` in `palette.ts` and `SHELF_ZONE_ACCENTS.matter` in
  `shelfSigns.ts`) opens off the gallery's north wall at x 31.75, replacing `soon-matter` with a
  real sliding door (`starship-door-frame` + two `starship-door-leaf` + `phys-door-sign-matter`),
  matching openings in both walls (`accent: "blue"`), and a blue route stripe (`route-stripe-matter`
  at z −1.1).
- Six benchtop stations, each apparatus **at work** on a `lab-bench-wide` with its own
  `station-shelf` 5 cm off the bench's end, a shelf sign, three tier chips and an instruction board
  above it (en + vi with full diacritics):
  - west wall (Fluids): density and buoyancy (`buoyancy`, z −9.2, shelf **BY**), liquid pressure
    (`pressure`, z −12.8, shelf **LP**);
  - north wall (Thermal physics): specific heat of water (`calorimeter`, x 30.7, shelf **SH**),
    latent heat of fusion (`ice`, x 33.8, shelf **LH**);
  - east wall (Ideal gases): Boyle's law (`boyle`, z −8.8, shelf **BL**), Charles's law (`charles`,
    z −12.6, shelf **CH**).
- Wet lab sink (`bio-sink-bench`, south wall west of the door at x 28.5, clear of doorway probes),
  `call-teacher-button` on the south wall beside the door (x 30.25, y 1.21, z −2.262), teacher area
  on the south-east side (whiteboard + board lamp + `demo-bench` at x 35.2), `phys-wall-screen` and
  tablet dock **TM** (three tablets) on the west wall south of the Fluids stations, and room sign
  `phys-room-sign-matter` centred on the north wall at y 3.0.
- Lights: 1 key (`light-1` at centre [32.25, 3.94, −9.25], 71.3° cone < 75° cap) + 1 fill (`light-2`
  over teacher area), three unlit ceiling fixtures, five housings, two diffusers and a return
  grille. Fits both `checkLitAtOnce` (4/8 full pool) and `LITE_LIGHTS` (2/6 with the gallery).
- `topics.json`: `fluids`, `thermal-physics` and `ideal-gases` set to `"open"`, `"room": "phys-matter"`.
  `scenes.json` and `laboratories.json` list `phys-matter`. Workspace `slot` values in the six
  experiment JSONs, the six apparatus and board descriptions, and `teacher-tips.json` updated for
  shelves BY, LP, SH, LH, BL, CH.
- Counts: placements gallery +4 (46), Matter 121 (113 lab + 8 core), Physics scene 647 (522
  before); spawned entities after load 357 (284); physics bodies/colliders 146/512 (122/360).

**Systems**

- Saves: **SAVE_VERSION 20**, `src/persistence/phaseN11Matter.ts` (`migrateMatter`, registered
  `from: 19` for the lead to renumber on merge): renames `physics-lab/{buoyancy,pressure,calorimeter,ice,boyle}`
  and `waves-optics/charles` (and all their pieces, containers, carried stacks and state-string
  references) to `phys-matter/<id>`, drops old-hall poses and base `stock.out`. `runHistory.ts`
  (`stationNow`) maps their run history through `PHASE_N11_MATTER_STATION_IDS`.
- Perf: `phys-matter` joins room sleep, door-gated visibility, Medium small-decor static batches
  and wing-entry warm-up automatically; no new lights beyond 1 key + 1 fill.

**Tests and e2e**

- Unit: updated `wingContent`, `WingStations`, `navGridWing` (0.8 m wing aisles + 1.2 m Matter
  aisles), `stationZones`, `stock`, `layoutSweep`, `apparatusExtents`, `dress`, `shelfSigns`,
  `teacherTipsWing`, `content` (call button), `demoBuildWing` (all six Matter demos complete on
  `phys-matter/demo-bench`), `persistence` (v19 → v20), `runHistory`.
- e2e (edited only, not run per contract): removed `@planned` wrapper and rewrote `buoyancy`,
  `liquid-pressure`, `specific-heat`, `latent-heat`, `boyle`, `charles` specs onto `e2e/station.ts`
  frames (`wingHand`, `M_TABLET`); added `m-centre` (Medium ceiling ≤ 250) to `draw-calls.spec.ts`,
  updated `WING_PHYSICS` to `146 / 512` in `game.spec.ts` and `grab.spec.ts`, updated `topics.spec.ts`
  and `room-sleep.spec.ts` (Matter asleep check + walk-in test).

**Merged with Energy & Momentum and Optics (int/n11-rooms, 2026-12-15).** Matter's migration is
renumbered to v21 → v22 (`{ from: 21 }`, SAVE_VERSION 22); `stationNow` chains Dynamics, Energy,
Optics, then Matter. Charles's law's shelf is **CH** (built as CL, which Optics' converging lens
already used): placements, shelf sign and tier chips (`station-shelf-sign-ch`, `-label-ch1…3`), the
workspace slots, the teacher's tips, the instruction board and e2e/station.ts follow. Merged counts:
the Physics scene 798 placements, 454 entities after load, 175 bodies / 643 colliders; the
lit-at-once check passes with all three rooms. Route stripes: Energy z −0.3 (to x 21.5), Matter
z −1.1 (to x 31.75), Optics z 0.5: no overlap. room-sleep.spec compares the sleeping rooms sorted
(their order is load order) and lists Energy, Optics and Matter as asleep from Electricity (not run).

## Phase 2b built: Oscillations & Waves (2026-12-15, branch `feat/n11-waves`)

What is in the branch, as §9's phase 3 says for Oscillations & Waves (Room B of the lead's
2026-12-15 contract), following "Phase 2a built: Dynamics" step by step, unless listed under
_Deviations_.

**World and content**

- `phys-waves` (17.75 × 9.75 × 5 m, x 20–37.75, z 2.25–12, vinyl, `starship-deck`) opens off the
  gallery's south wall at x 26.5, where its coming-soon front stood: a real door
  (`starship-door-frame` + two `starship-door-leaf` in the gallery), its lit sign
  `phys-door-sign-waves` (en "OSCILLATIONS & WAVES", vi "DAO ĐỘNG & SÓNG"), an opening in both walls
  with a **teal** LED outline (`accent: 'teal'`, `gallery-teal` #2bb5a8 in palette.ts) and a teal
  route stripe (`route-stripe-waves`, z 0.65, from the hub end to the door). The other four fronts
  are unchanged.
- The ripple-tank darkroom `phys-ripple-booth` (6 × 4 × 3 m, x 31.75–37.75, z 12.25–16.25,
  `optics-darkroom`, `dark: true`, one fill of lux 2) lies inside Room B's bounds, entered only
  from Waves through a sliding door in Waves' south wall at x 33.5 (its sign "DARKROOM · RIPPLE
  TANK" / "PHÒNG TỐI · CHẬU SÓNG" on Waves' side), as the field booth is from Electricity. The
  strip x 20–31.5 south of Waves stays unbuilt.
- Six stations, each apparatus **at work** with its own `station-shelf` 5 cm off its bench's end
  (the pendulum's beside its bay), a shelf sign and three labels; the old cabinet codes mapped to
  the new shelves in the workspace slots, teacher tips (en "shelf XX1", vi "ngăn XX1"), the six
  boards (label step 1 and description) and the six apparatus descriptions:
  - north wall, east of the door: resonance on a `lab-bench-wide` (x 31), shelf **RS** east of it;
  - south wall, west to east, each on a `lab-bench-wide` facing north: standing waves (x 22.75,
    **SW**), sound frequency (x 26.55, **SF**), speed of sound (x 30.35, **SS**), shelves at their
    west ends;
  - east wall: the pendulum's gantry on its floor bay (36.35, 7.2, turned −π/2 as in the old
    corner, swinging north–south: L 3 m at 60° reaches 2.66 m each way, z 4.4–10.0 kept clear), its
    shelf **PD** on the wall north of the swing (2.85 m from the gantry), its board south of it;
  - darkroom: the ripple tank on an `optics-bench` against its south wall (35.25, 15.85), shelf
    **RT** west of it; worked from 1.15 m out, 2.6 m from the door, which shuts behind (near 2.2).
- Teacher's area west of the door: whiteboard + board lamp on the north wall (x 22.75), the
  demonstration `lab-bench` (`params.demo`) before it, the wall screen and tablet dock **TW** (three
  tablets) on the west wall, the room sign on the south wall, the call-teacher button inside the
  north wall at x 28 (1.5 m from the door). The darkroom is in `CALL_BUTTON_EXCLUDED_ROOMS`.
- Lights: Waves 1 key (light-1, the room's centre) + 1 fill (light-2, over the teacher's area),
  three unlit fixtures, two diffusers and a return grille, five housings; the darkroom 1 fill and
  its housing. The lit-at-once check passes as built.
- topics.json: oscillations-and-waves `open`, room `phys-waves`. scenes.json, laboratories.json and
  `WING_ROOMS` list both rooms. `shelfZoneAccent` gives both rooms teal #2BB5A8.
- Counts: placements gallery 46 (42 less the front, plus the frame, 2 leaves, sign and stripe),
  Waves 105 (97 lab and 8 core), darkroom 18 (17 and 1); the scene 649 (522 before); spawned
  entities after load 361 (284); physics bodies/colliders 147/466 (122/360).

**Systems**

- No engine change: room sleep, door-gated visibility, Medium's small-decor batches and the wing
  entry's warm-up work per room from the content. Code touched: `OpeningSchema.accent` + `'teal'`,
  palette `gallery-teal`, `SHELF_ZONE_ACCENTS.waves`, `WING_ROOMS`, `CALL_BUTTON_EXCLUDED_ROOMS`.
- Saves: **SAVE_VERSION 20**, `persistence/phaseN11Waves.ts` (`migrateWaves`, registered as
  `{ from: 19 }`): the six stations' entity states (and state strings naming them), containers and carried
  stacks renamed from `pendulum-bay/…` / `waves-optics/…` to `phys-waves/…` (the ripple tank's to
  `phys-ripple-booth/…`); the pendulum's board `pendulum-bay/instructions` →
  `phys-waves/pendulum-instructions`; their saved poses dropped (home); a base loses `stock.out`.
  `stationNow` maps their run history. The lead renumbers when merging rooms A–E.

**Tests**

- Unit (vitest on src/content, src/world, src/physics, src/platform/render, src/game and
  src/persistence, one worker: 343 files, 5,413 tests PASS; `npx tsc --noEmit`, eslint and
  prettier on the changed files PASS): wingContent (21 stations, 16 parked, codes + PD RS SF SW SS RT TW, light budget W 1/1 and
  ripple 0/1, four fronts), stationZones (649 placements; the gantry's swing, each apparatus at
  work, every e2e stand), navGridWing (every Waves and darkroom place reached from the hub door on
  0.8 m aisles and from Waves' door on 1.2 m aisles), WingStations (the six attached, every part
  from its shelf and back, both new doors open on the walk up), layoutSweep (the doorway walls,
  147/466), apparatusExtents, dress (teal outline), shelfSigns, teacherTipsWing, content (the call
  button), persistence (v19 → v20; the v17/v18 fixtures' parked pendulum now ends in Waves),
  runHistory, demoBuildWing (each of the six demonstrated on Waves' demo-bench).
- e2e (written blind, NOT RUN here): pendulum, resonance, sound-frequency, standing-wave and
  speed-of-sound drop `@planned` and are retargeted to the Waves stations through e2e/station.ts
  (`PENDULUM RESONANCE SOUND STRING TUBE RIPPLE`, `W_DOOR`, `RIPPLE_DOOR`, `W_TEACHER`, `W_TABLET`);
  the ripple tank's by-hand test moves from optics-booth.spec into a new `ripple-tank.spec.ts`.
  draw-calls.spec gains `w-centre` (asserted ≤ 250 at Medium, not yet measured) and `ripple`;
  game.spec and grab.spec count 147 bodies, 466 colliders; topics.spec places the six.

**Deviations, and why**

1. The darkroom is inside Room B's bounds (the contract), south of Waves, not off its south wall
   as §9 sketched: Waves is 9.75 m deep instead of 14 (the pendulum's real swing, 5.3 m, fits; §2's
   9.4 m lane was a margin, not a need).
2. The four bench stations stand on `lab-bench-wide` (optics or lab benches in the old hall), as
   in Dynamics; the ripple tank on an `optics-bench` (2 m, the old one was 1.2 m) like the field
   booth's, so its shelf fits at the bench's end.
3. The parked file is unchanged; the six by-hand unit tests still run on `oldPhysicsHall()`.
4. The darkroom's north wall west of its door is 0.75 m: too narrow for layoutSweep's wall probe,
   so only its east side is probed from inside.
5. settings.spec's skipped "pendulum bay" lighting test stays skipped: it was skipped (2026-11-18)
   because the Medium level it compared against is gone, and its pixel points were chosen for the
   old corner's view; re-enabling it needs new points picked on a rendered frame of the Waves
   room, which this branch could not do (no browser).

**Merged after the 2b rooms (int/n11-rooms, 2026-12-15).** Waves' migration is renumbered to
v22 → v23 (`{ from: 22 }`, SAVE_VERSION 23); `stationNow` chains Dynamics, Energy, Optics, Matter,
then Waves. Its route stripe moves from z 0.65 to z 0.7 (Optics' is at z 0.5). optics-booth.spec
drops its parked ripple-tank test (ripple-tank.spec has it). Persistence fixtures that named a
"still parked" station now name an untouched wing station (`phys-kinematics/newton`). Merged
counts: the Physics scene 925 placements, 531 entities after load, 200 bodies / 749 colliders.

## Phase 2b built: Magnetism & Nuclear (2026-12-15, branch `feat/n11-magnetism`)

Room E of the shared contract for the five remaining rooms, built as "Phase 2a built: Dynamics"
lays out, unless listed under _Deviations_.

**World and content**

- `phys-magnetism` ("Magnetism & Nuclear Physics" / "Từ trường và Vật lí hạt nhân"; 10.5 × 12 ×
  4 m, x 9.25–19.75, z 2.25–14.25, vinyl, `starship-deck` like K, E and D) opens off the gallery's
  south wall at x 14.25, where Magnetism's coming-soon front stood: a real door
  (`starship-door-frame` + two `starship-door-leaf` in the gallery, the outer room), its lit sign
  "MAGNETISM · NUCLEAR" / "TỪ TRƯỜNG · HẠT NHÂN", an opening in both walls (the room's north wall,
  the gallery's south) with a **red** LED outline (`accent: "red"`, `gallery-red` #d94848 in
  palette.ts; the contract's accent, no clash with amber, cyan or green) and a red route stripe
  (z 0.5, x −3.6 to 14.25). Electricity's east wall (x 9) and this room's west wall (x 9.25) stand
  side by side with the usual 0.25 m between them: no overlap. The other four fronts are unchanged.
- Four stations, each apparatus **at work** on its own `lab-bench-wide` (at the bench's work
  position) with its own `station-shelf` 5 cm off the bench's end, a shelf sign (red zone accent)
  and three labels, its instruction board on the wall above the bench:
  - east wall, facing west: the current balance (magnetic force, z 6.2, shelf **MG** to its north)
    and the induction track (z 10.4, shelf **EI** to its north);
  - south wall, facing north: the AC generator (x 12.4, shelf **AG** to its west) and the decay
    counter (radioactive decay, x 16.6, shelf **RD** to its west).
  - Shelves (top first): MG1 balances + ammeter, MG2 U-magnet + loops, MG3 turntable + supply; EI1
    sensor + logger, EI2 coils + levelling foot, EI3 launcher, carriage, bar magnet; AG1 sensor +
    logger, AG2 magnet pairs + coil, AG3 motor; RD1 counter + timer, RD2 GM tube, RD3 tongs + source.
    Old codes mapped (e.g. magnetic force H4 → MG1/MG2/MG3, D4 → MG1; decay A1 → RD1, H2 → RD3).
- Teacher's area by the door: whiteboard + board lamp on the north wall (x 11), the demonstration
  `lab-bench` (`params.demo`) before it, the wall screen and tablet dock **TM** (three tablets) on
  the west wall, a radiation-safety poster (en + vi: the decay bench is a simulation; real sources
  with tongs only), the room sign on the south wall and the `call-teacher-button` on the north wall
  1.75 m east of the door.
- Lights: 1 key (light-1, the room's centre) + 1 fill (light-2), three unlit fixtures with their
  housings, two diffusers and a return grille. Lit at once (content.ts) passes: from the gallery
  near x 8 the gallery, K, E, D and M are awake (4 key + 7 other); near the hub door M is asleep.
- topics.json: magnetism and nuclear-physics `open`, room `phys-magnetism`. scenes.json,
  laboratories.json and `WING_ROOMS` list the room. Item descriptions of the four apparatus and
  their instruction boards (en + vi) name the room and shelf; the experiments' workspace slots and
  setup text ("from the shelf beside the bench"), and the teacher tips' take steps (en "shelf MG1",
  vi "ngăn MG1"; the apparatus "at work on its own bench") follow.
- Counts: placements gallery 35 (31 − the front + frame, 2 leaves, sign, stripe), the room 86 (78
  lab + 8 core); the scene's placements 612 (522 before).

**Saves**

- **SAVE_VERSION 20** (contract: `{ from: 19 }`; the lead renumbers on merge),
  `persistence/phaseN11Magnetism.ts` (`migrateMagnetism`): the four stations' entity states (and
  state strings naming them), containers and carried stacks renamed from `physics-lab/…` to
  `phys-magnetism/…`; their old-hall poses dropped (home); an apparatus loses `stock.out`.
  `stationNow` maps their run history after Dynamics'.

**Tests**

- Unit: wingContent (19 stations, 18 parked, codes + MG EI AG RD TM, light budget M 1/1, four
  fronts), content (call button in the room), teacherTipsWing (19 stations, the new codes),
  stationZones (each apparatus at work, every e2e stand point; 612 placements), navGridWing (every
  place reached from the hub door on 0.8 m aisles and from Magnetism's door on **1.2 m** aisles),
  persistence (v19 → v20), runHistory (the four come back in the room), dress (red outline; the
  south front list without 14.25), shelfSigns (red accent), WingStations, stock, layoutSweep,
  apparatusExtents, demoBuildWing (each of the four demonstrated on the room's demo-bench).
- e2e (written, NOT RUN: the lead runs e2e on one lane): magnetic-force, induction, ac-generator
  and radioactive-decay drop `@planned` and run on the room's stations (e2e/station.ts: `BALANCE
INDUCTION GENERATOR DECAY`, `MAGNETISM`, `M_DOOR`, `M_TEACHER`, `M_TABLET`; points from each
  apparatus' frame as it stands at work, pieces squared to its heading). draw-calls.spec gains
  `m-centre` (from inside the door towards the decay bench) with the same 250-draw Medium ceiling
  as Dynamics; room-sleep lists the room asleep from Electricity and gains a "Magnetism sleeps" test;
  topics.spec places the four in the room.

**Deviations, and why**

1. The room is 4 m high (Electricity's height), not 5: nothing in it is tall.
2. The four e2e specs keep their old steps; they do not yet read the run again on a tablet from
   dock TM (Dynamics' specs gained that step in phase 2a).
3. The parked file is unchanged (contract): the four stations' by-hand unit tests still run on
   `oldPhysicsHall()`.

**Merged last (int/n11-rooms, 2026-12-15).** Magnetism & Nuclear's migration is renumbered to
v23 → v24 (`{ from: 23 }`, SAVE_VERSION 24); `stationNow` chains every room. Its tablet dock is
**TG** (built as TM, which Matter's dock had) and its e2e names are `G_DOOR`, `G_TEACHER`,
`G_TABLET` and draw-calls' `g-centre` (M is Matter's). Its route stripe moves from z 0.5 (Optics')
to z 0.25 (Waves' is at z 0.7). Merged counts: the Physics scene 1,015 placements, 588 entities
after load, 217 bodies / 813 colliders; the lit-at-once check passes with every room. No topic is
planned any more and no coming-soon front is left.

**Every topic open (2026-12-15).** With Magnetism & Nuclear merged no physics topic is planned and
no coming-soon front is left; the grey route stripe to the planned rooms (`route-planned`) is
gone (placements 1,014, entities 587). The planned-topic rule stays in code and is held on
fixtures: `topicStatus.test` (topics set planned in a copy of the content: catalog, wall screen,
stations, experiments, teacher), `comingSoon.test` (a front spawned in the test),
`demoBuildWing.test` (nuclear physics planned in a copy of the content). The tests that named a
real planned topic or front now assert none: wingContent (no front, no planned topic), doors.spec
(no front), wall-screen.spec (nothing locked on Kinematics' screen), topics.spec (no planned
topic heading). The DOM of the lock (wall-screen and catalog buttons) has no unit test: vitest runs
without a DOM here and the bundled content has no planned topic for the e2e specs to show.
