# Phase N contract — the Physics Lab as one real lab (2026-12-01)

Status: **DECIDED** 2026-12-01 — Phú's choices in §11 override §2–§9 where they differ; next step
N0 (paper: the hall to scale, the cabinets, the 37-experiment table) for his approval. Nothing
built.
Request (Phú, 2026-12-01): instead of a bench per topic, a lab like a real one — the apparatus kept
in cabinets, grouped sensibly; in the middle an O-shaped bench with a way in, where the player
brings the apparatus from the cabinets to work; one large room rather than several small ones.
Real interaction: an apparatus that must be assembled or adjusted is assembled and adjusted step by
step, as in a lab. In a corner a large screen lists the experiments; choosing one guides the player
through assembling and using the apparatus. Among the equipment, a small tablet: taken and opened,
it connects to an apparatus to show its readings and detailed graphs. Physics first.

Supersedes T-1b (`docs/phase-t1-physics-wing-plan.md` §3, approved, never built): its table of how
each setting is made by hand is reused here (§6), its "laptop on each bench" becomes the tablet.

## 1. Objective

The Physics wing's four rooms (the lab 24 × 15 m, the pendulum bay, the projectile range, the dark
waves-and-optics room; 37 experiments on fixed rigs, each with its dial desk, display and wall
monitor) become **one hall** where:

- every piece of apparatus lives in a labelled cabinet and is taken out, carried and set down;
- experiments are assembled on an **O-shaped bench** in the middle, at any free work position;
- each setting is made with the apparatus (a mass hung, a gate slid, a knob turned), each adjustment
  a lab makes (levelling a track, zeroing a meter, aligning a ray) is made, and RUN is the real
  trigger (the bob let go, the supply switched on) — the dial desks go;
- a **wall screen** in a corner lists the experiments and guides an assembly step by step;
- a **tablet** taken from the instruments cabinet connects to an apparatus: live readings, graphs,
  the runs, their comparison and CSV — the wall monitors go.

What does not change: the 37 models (`src/simulation/models`), their inputs, results, verification
and the honesty rules of `CLAUDE.md` (readings derived from the run, never adjusted; a run the room
cannot show refused with its reason); topics, questions, the teacher's worked examples; Chemistry
and Biology.

## 2. The hall

One room replacing `physics-lab`, `pendulum-bay`, `projectile-range` and `waves-optics`: about
**36 × 24 m, 5 m high** (D1) (today's four rooms: 762 m² in all), its west wall and the hub door where
they are (the hub, the corridor and the campus untouched). Sketch (north up, not to scale; the
drawing to scale is N0's first deliverable):

```
  ┌──────────────────────────── north wall: cabinets B C C D D ───────────────────────────┐
  │ ▣ wall screen                                                              ┌─────────┐│
  │   (NW corner)                                                              │  dark   ││
  │                 ┌───────────────────────────────────────────┐              │  booth  ││
  │  A  instruments │ ▭ ▭ ▭ ▭ ▭ ▭ ▭ ▭   O-bench (outer side)    │              │ optics, ││
  │  + tablet dock  │   ┌───────────────────────────────────┐   │   tall-rig   │ waves   ││
 hub│                 │ ▭ │   inner court (work both sides)   │ ▭ │   corner:    │  (G, F) ││
 door                 │   └─────────────────────    ────────┘   │   free fall, └─────────┘│
  │  sink, teacher  │ ▭ ▭ ▭ ▭ ▭ ▭ ▭ ▭          gap ↑ (way in)  │   pendulum,              │
  │  zone           └───────────────────────────────────────────┘   Atwood     E  heat,   │
  │                                                                            gases,    │
  │   open floor: circular motion, projectile landing zone                    fluids     │
  └──────────────────────────── south wall: cabinets D E H, a sink ─────────────────────────┘
```

- **O-bench**: about 14 × 7 m outside, 0.9 m deep, 0.9 m high, a 1.2 m gap on one long side to the
  inner court; usable from outside and inside (decision D4). **Work positions** marked on its top
  (a mat, a socket strip, a rod socket), each about 1.6 m: some 30 in all. An apparatus is assembled
  on a free position; a long one (the air track, the optical bench) takes two.
- **Tall-rig corner**: floor stands and a ceiling rail for what a bench cannot hold — the free-fall
  tower (to 3 m), the pendulum (string to 3 m), the Atwood machine.
- **Open floor**: the whirling apparatus (a marked safety circle), the projectile's landing zone
  (D2).
- **Dark booth** (D3): a curtained corner with its own bench for optics, the ripple tank and the
  double slit; its curtain drawn makes it dark as the optics room is today.
- **Wall screen** in a corner (§4); the teacher zone (board, sink) kept by the hub wall.
- Aisles ≥ 1.2 m, lit for its size (lux per m² as now), every e2e stand point clear (zone tests).

## 3. Cabinets and what is in them

Glass-fronted cabinets along the walls, each labelled (letter, name) and each shelf labelled (A2 …),
so the player sees what is inside and the guide can name a shelf. Grouped as a school lab groups
them; pieces used by many experiments (stands, masses, leads, timers) live once, in A and B:

| Cabinet | Name                      | Holds (from today's 37 rigs, split into their pieces)                                                                                      |
| ------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A       | Measuring and timing      | rulers, tape measure, stopwatches, digital timers, photogates, force meters, thermometers, meters, the data loggers, **the tablets' dock** |
| B       | Stands and fittings       | retort stands, bosses, clamps, rods, pulleys, string, hooks, slotted mass sets and hangers, G-clamps                                       |
| C       | Mechanics                 | air track, gliders and blower, ramps and surface strips, carts, springs box, bobs, the launcher and balls, bumpers, lever, force board     |
| D       | Electricity and magnetism | power supplies, cells, resistor box, rheostats, lamps, switches, fuses, leads, capacitors, coils and magnets, current balance, generator   |
| E       | Heat, gases and fluids    | calorimeters, joulemeter and heater, ice funnels, Boyle's syringe, gas column, pressure tank and probe, buoyancy cubes, beakers            |
| F       | Waves and sound           | signal generator, vibrator, strings, resonance tube, tuning forks, ripple tank parts, oscilloscope, microphone, speaker                    |
| G       | Optics                    | ray box, blocks, lenses, mirrors, optical bench, screen, lamp, double slit, laser (in the dark booth)                                      |
| H       | Radioactivity             | decay counter and tube; the source in its lead box (simulated, labelled so)                                                                |

Exact contents come from N0's per-experiment table (§6): a cabinet holds what its experiments need,
in the counts a lab would have (several timers, stands and mass sets, so pieces can be shared).

**Drawn as stock, real when taken**: a shelf's pieces are drawn together (instanced, as decor is
today) until one is taken; it then becomes a real entity (a body, held, set down: the existing
`take` / dispenser and `parts-return` behaviours, `Hands`, `ObjectHolder`), and back on its shelf it
is stock again. Hundreds of stored pieces then cost a few draws, not hundreds (§8).

## 4. Assembling, adjusting, running

Built on what Chemistry's bench-by-hand already has (`docs/physical-lab-architecture.md`: setup
steps, seats, clamps, `setupGate.ts`, StationSystem as the only rule authority), extended for
physics:

- **Work positions are stations.** Each work position is an entity with a station role
  (`physics-hall/bench-07`); setting an experiment's base piece on it (a stand base, the air track,
  a power supply) makes that position that experiment's station. Its states (pieces, steps,
  settings) are entity states, saved as stations' are today. One player works a position at a time
  (as `Peers.holder` today).
- **Pieces snap to mount points**: each piece declares named points (a stand's rod at any height, a
  track's two ends and its slots, a board's terminals); a step puts a piece kind onto a mount. New
  step kinds beside today's `set-down / transfer / invert / clamp / raise`: **attach** (a photogate
  on the rail, a pulley on the track's end), **hang** (masses on a hanger, a bob on a string),
  **connect** (a lead between two terminals: Phase P's circuit system), **slide** (along a scale: the
  existing HandleSystem), **turn** (a knob, a protractor, a screw foot), **switch**.
- **Adjustments are real steps**: level (the air track's screw feet until the glider stops
  drifting, a bubble centred), zero (a force meter, a balance), align (a ray, a lens on its axis),
  set a length on a scale. Each is checked against a tolerance; until it is in, RUN is refused with
  the reason ("the track is not level"). Whether a bad adjustment also changes the reading is D5.
- **Settings by hand** (T-1b's table, §6): each model input comes from the apparatus — the masses
  hung, the gate's place on its scale, the spring chosen from the box (its k on its label), the
  supply's knob. Only values the model offers: a set's pieces are the model's presets or steps of
  its range, never another value.
- **RUN is the trigger**: the bob let go, the glider released, the supply switched on, the ray box
  switched on. STOP and RESET are what a student does (catch it, switch off, put it back).
- **Ghost of the next step** while guided: the next piece shown translucent at its mount, its shelf
  outlined, a floor path to its cabinet (Phase A's outline and path).
- **Taking it apart**: pieces come off in reverse order and go back to their shelves (a held piece
  aimed at its shelf: put back, as `parts-return` does for the circuit parts).

## 5. The wall screen and the tablet

**Wall screen** (a large panel in a corner; aimed at, E opens it full screen as a DOM panel, the
world screen mirroring what is chosen):

- the experiments by topic and grade (`topics.json`), each with its aim, its equipment list (each
  piece with its cabinet and shelf: "B2 — retort stand ×1") and its steps;
- **Guide me**: a guided task generated from the experiment's assembly data (not written by hand
  per experiment): go to the shelf, take the piece, set it on a free position, attach, adjust …;
  each step ticks from the real state, so doing it unguided ticks it too;
- which work positions are free, and which experiment is set up where.

**Tablet** (a handheld in cabinet A's dock, held like the phone; opened, a DOM panel like the
laptop's, its own screen showing a small live view while held):

- **Connect**: the apparatus within reach that has something to read (a timer, a photogate, a meter,
  a sensor), connected with a tap; then its live readings, as the instrument shows them (§ honesty:
  the run's own values at the instrument's resolution, `measurement.ts`);
- **Graph**: the live graph and each finished run's graphs — the existing results panel (`plot.ts`,
  `results.ts`, `LiveGraph`), moved here, not rewritten;
- **Runs**: the run history, comparison, analysis and CSV (as today, `runHistory.ts`);
- **Guide**: the same steps as the wall screen, for the position it is connected to;
- **Simulation** (D6): what no real lab sets — g on the Moon or Mars — marked as a simulation.

## 6. The 37 experiments, by wave

N0 writes, per experiment, its pieces (and cabinet), its assembly and adjustment steps, how each
input is set by hand, its trigger and what the tablet reads — T-1b's §3 table extended to all 37 —
for Phú's approval before any is built. The waves:

| Wave | Experiments                                                                                                                                                                                                                                                                |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N2   | the slice: **pendulum** (stand, clamp, string set on the scale, bob, protractor, timer), **newtons-second-law** (air track levelled, gates, pulley, masses: the existing hand slides), **ohms-law** (supply, resistors, meters, leads)                                     |
| N3   | mechanics: free-fall, hookes-law, inclined-plane, mechanical-energy, collisions, measuring-speed, atwood-machine, force-composition, moment-of-force, buoyancy, projectile-motion, circular-motion, resonance                                                              |
| N4   | electricity and magnetism: electrical-power, cell-emf, capacitor, magnetic-force, induction, ac-generator                                                                                                                                                                  |
| N5   | heat, gases, fluids: specific-heat, latent-heat, boyle, charles, liquid-pressure; waves and optics in the dark booth: refraction, reflection, converging-lens, double-slit, ripple-tank, standing-wave, speed-of-sound, sound-frequency, electric-field; radioactive-decay |

## 7. Delivery

Each step ends with `npm run check`, its e2e, the bench, Phú's QA on his display and a commit per
logical part; the game works after each.

| Step | What                                                                                                                                                                                                                                                                                                                                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| N0   | Paper only: the hall to scale (an SVG top view like `docs/plans/physics-wing.svg`), the cabinets and shelves, the 37-experiment table of §6. Phú approves.                                                                                                                                                                                                   |
| N1   | The hall built: walls, light, O-bench, tall-rig corner, dark booth, cabinets (stocked, closed), the wall screen (list only). Today's 37 rigs moved onto the work positions **with their present desks**, so everything works as today in the new room. Save migration (SAVE_VERSION 13: station ids mapped, run history relabelled). Phú's look at the room. |
| N2   | The engine: stock taken and put back, work-position stations, mount points and the new step kinds, adjustments with tolerances, ghost and guide from the wall screen, the tablet (Connect, Graph, Runs, Guide). The three slice experiments by hand, end to end; their desks removed. Phú's QA decides the rest.                                             |
| N3   | Mechanics by hand (13).                                                                                                                                                                                                                                                                                                                                      |
| N4   | Electricity and magnetism by hand (6).                                                                                                                                                                                                                                                                                                                       |
| N5   | Heat, gases, fluids; waves and optics; radioactivity (15).                                                                                                                                                                                                                                                                                                   |
| N6   | The last desks and wall monitors removed, the old rooms' content and code gone, docs and report, a full e2e run, the bench against today's numbers.                                                                                                                                                                                                          |

## 8. Constraints

- Layers and authorities as in `CLAUDE.md`: StationSystem the only rule authority (steps, refusals,
  RUN), physics moves bodies, the renderer only reads `stations.view()`; content as data (pieces,
  mounts, steps in the experiment and item JSON), no branching on ids; every text through `Texts`,
  in English and Vietnamese.
- Performance: the hall at High no heavier than today's Physics Lab on the bench (main thread and
  draw calls, renderer named); stored pieces as instanced stock; no per-frame allocation.
- Phone and touch (Phase K §5): every step doable by touch at 844 × 390 — a tap on the ghost places
  the held piece, adjustments by the same held-drag as today's hand slides.
- Multiplayer (D9): positions held by one player; their steps reach the others as station commands.

## 9. Risks

- **Size**: 37 experiments, each with new pieces, steps and an e2e rewritten; hence the slice (N2)
  and Phú's QA before the waves. 34 of the 65 e2e specs name a physics room.
- **Tedium**: real assembly can be slow with a mouse; the ghost, snapping to mounts and the guide
  carry it; D7 keeps the guide optional.
- **Freedom vs. rules**: free positions and shared pieces make more states than fixed rigs (a
  stand used by two experiments at once; a piece left on another position); the station refuses
  what is not its own and says why.
- **Saves**: every station's id changes (N1's migration and its test, the run history's relabel
  map), and N2 changes what a station saves.
- **Long ranges**: today's projectile reaches 23 m at 15 m/s; a bench-top launcher in a 30 m hall
  cannot show all of it (D2).

## 10. Decisions for Phú

- **D1 — the room.** (a) **Recommended:** one hall of about 30 × 20 m, 5 m high, as §2. (b) Another
  size or shape (Phú's).
- **D2 — the projectile.** (a) **Recommended:** a launcher clamped at the bench's end firing across
  the open floor into a landing tray, as a school lab does; a run that would land beyond the hall is
  refused with its reason (the rule of today). (b) A 26 m range lane kept along one wall of the hall.
- **D3 — darkness for optics and waves.** (a) **Recommended:** a curtained dark booth inside the
  hall. (b) A separate dark room behind a door (a small room after all).
- **D4 — the O-bench.** (a) **Recommended:** worked from both sides, an open 1.2 m gap (walked
  through with a piece in hand). (b) Outside only; the inside for storage or the teacher. (c) A
  lift-up flap in the gap.
- **D5 — a bad adjustment.** (a) **Recommended first:** adjustments gate RUN only (not level: refused,
  with why). (b) A bad adjustment also changes the reading (a tilted track, a meter not zeroed) —
  needs those as model inputs, verified analytically, one experiment at a time.
- **D6 — what no real lab can set** (g on the Moon, Mars, Jupiter; a radioactive source; the field
  display). (a) **Recommended:** kept, on the tablet's Simulation tab, marked as simulated, Earth by
  default. (b) Removed: Earth only.
- **D7 — free or guided.** (a) **Recommended:** the player may assemble without the guide; RUN needs
  the assembly right either way. (b) The guide always on.
- **D8 — tidying up.** (a) **Recommended:** putting pieces back is possible and counted, not required.
  (b) Required before leaving or before the next experiment.
- **D9 — multiplayer.** (a) **Recommended:** N2 single-player; assembly shared in N3. (b) Shared from
  N2.
- **D10 — the order.** (a) **Recommended:** N1 (the hall with today's rigs) first, for an early look,
  then the slice. (b) The engine first, in today's rooms, the hall after.

## 11. Decisions (Phú, 2026-12-01)

- **D1** — about **36 × 24 m**, 5 m high (larger than proposed).
- **D2** — **the launcher is a piece like any other**: carried and set down anywhere (a bench, the
  floor). It fires as today; where the ball first touches the ground a straight line is drawn from
  the launcher to that point, with its distance. In flight the ball follows the model's path until it
  meets anything; a wall or object met first is bounced off as physics would, and the distance is
  then shown with a **red note** (it met something before landing); likewise a landing at another
  height than the launcher's (a red note: the height changed). The model's range (level ground, at
  the launch height) stays beside it, unchanged; the measured distance is that of the real landing
  point, never adjusted. No run is refused for its range any more.
- **D3** — a curtained dark booth inside the hall (as proposed).
- **D4** — the O-bench's way in has a **lift-up flap**, raised to go in or out.
- **D5** — **a bad adjustment does not stop the run**: it runs, and a notice says which adjustment
  is off. The model is unchanged, so its values are those of an adjusted apparatus; the notice says
  so, and the run's record keeps the flag (on the tablet's runs and in the CSV).
- **D6** — kept on the tablet's Simulation tab, marked as simulated, Earth by default (as proposed).
- **D7** — free assembly, the guide optional (as proposed).
- **D8** — putting pieces back possible and counted, not required (as proposed).
- **D9** — N2 single-player; assembly shared from N3 (as proposed).
- **D10** — N1 (the hall with today's rigs) first, then the engine and the slice (as proposed).

D2 and D5 change what is measured and shown, so N0's table states for each experiment what its
notice says and what its record flags. D2 also changes the projectile's station: no fixed range,
no refusal by range, the ball handed to physics at its first contact. Both are checked against the
model in N2/N3 tests (the landing point lies on the model's path; the flag is in the record and the
CSV).
