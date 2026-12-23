# Phase N0 (Biology) — the Biology hall on paper (2026-12-01)

Status: **PROPOSED** 2026-12-01, for Phú's approval. The Physics contract
(`docs/phase-n-physics-hall-contract.md`) applies to Biology in spirit, with Phú's decisions D1–D10
(its §11) carried over: one large hall; a closed area beside it only where something needs it (here
the greenhouse, as the dark booth is for optics); an O-bench with a lift-up flap; free assembly, the
guide optional; putting pieces back counted, not required; what no real lab sets kept on the
tablet's Simulation tab, marked as simulated; a bad adjustment runs with a notice and a flag;
single-player first. Drawing to scale: `docs/plans/biology-hall.svg` (1 m = 25 px, north up,
labels in Vietnamese). N1 (the hall built with today's stations) is in
`docs/phase-n-biology-report.md`.

## 1. The hall and the greenhouse

Today Biology has two rooms of 20 × 15 m each (the lab, x −15…5, and the practice room,
x −35.25…−15.25; 600 m²), 21 experiments on fixed rigs. They become:

- **the hall** (`biology-lab`): x −20…5, z −7.5…10.5 — **25 × 18 m, 5.5 m high** (450 m²). Sized
  to the content as Physics was (Physics: 864 m² for 37 experiments, 23 m² each; Biology: 21
  experiments, 21 m² each, plus the greenhouse). The east wall and the hub door (z 0) stay where
  they are; the north wall stays at z −7.5 (the Chemistry practice room lies 1.75 m beyond it);
  the hall grows 3 m south and 5 m west, where nothing else stands on the campus.
- **the greenhouse** (`biology-annex`, renamed): x −28.25…−20.25, z −1.5…8.5 — **8 × 10 m,
  4.5 m high**, glazed, entered from the hall through today's glass double door (z 3.5).

The height: a room's key light must reach its corners at bench height within its 75° cone
(`world/lighting.ts`, the lighting tests); a 25 × 18 m room needs 5.5 m for that (5 m would need a
room of at most about 26 × 15 m).

**Why a greenhouse, and why beside the hall rather than inside it.** Six of the 21 experiments need
living plants: pondweed (photosynthesis, the microscope's Elodea leaf, plasmolysis), leafy shoots
(transpiration), pea plants (the Mendel cross), seedlings (tropism), onion bulbs (the microscope,
plasmolysis). A school keeps them where they grow — daylight, warmth, humidity — and brings them to
the bench when needed. The experiments themselves are not run in the greenhouse: photosynthesis and
transpiration control their light by a lamp's distance and their air by a fan and a humidity tent,
which daylight through glass would upset. So the greenhouse is the hall's living store (its plant
shelves are "cabinets" whose pieces are alive), plus the one experiment that lives there: the
tropism seedlings, which bend over hours to days under one-sided light. A glazed corner inside the
hall would bring the greenhouse's light and humidity into the room where light is a controlled
variable; a separate room behind a glass door keeps them apart (decision Q1).

| Zone                  | Where (world m)                         | What                                                                                                                                                                                           |
| --------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O-bench               | x −15…−3, z −1.5…6.5                    | 12 × 8 m outside, top 0.8 m deep and 0.9 m high; a lift-up flap (1.8 m) in the west side; 16 work positions outside (1–16), 14 inside (T1–T14), each 2 m: a mat, a socket strip, a rod socket  |
| Cabinets A–F          | north wall, x −19.4…−6.9                | closed cabinets, 2 m wide, 0.6 m deep, 2.1 m high, every shelf labelled (§2); C is open glassware shelving; E (reagents) has a hazard label                                                    |
| Fridge G, incubator H | south wall, x −14.25…−12.4              | G at 4 °C, H at 25–37 °C (§2)                                                                                                                                                                  |
| Specimens I, sink     | south wall, x −10.2…−6                  | today's specimen cabinet (decor) and sink, moved with the south wall                                                                                                                           |
| Wall work places      | north, west and south walls             | the four workspace experiments of today (microscope, osmosis, enzyme, photosynthesis) on their own benches against a wall, each with its board on that wall (N1); to work positions in N2 (Q2) |
| Microscopy display    | north wall x −6.2…−3.2; island (0.5, 6) | today's decor microscopes (a wall bench and the island with stools), kept                                                                                                                      |
| Wall screen           | SE corner, (5, 7.7) to (2.2, 10.5)      | 4 m across the corner, a standing area in front of it (N2: the list, then the guide)                                                                                                           |
| Teacher zone          | east wall, z 3.2…4.8                    | today's whiteboard and its lamp; the extinguisher by the door                                                                                                                                  |
| Greenhouse            | x −28.25…−20.25, z −1.5…8.5             | four plant shelves (west and south walls), a potting sink, the tropism seedling box against the north wall                                                                                     |
| Open floor            | between cabinets and bench              | aisles ≥ 1.2 m everywhere: desks to the north cabinets 4.7 m, to the south wall 3.3 m (2.6 m to the fridge), to the west wall 4.3 m, to the hub door 7.3 m                                     |

Work positions are numbered as Phú chose for Physics (Q2 there): outside north 1–6 and south 7–12
(west to east), east 13–14, west 15–16 (the flap between them); inside T1–T6 (north), T7–T12
(south), T13–T14 (east).

## 2. Cabinets and shelves

Counts are for a class working at several positions; a piece used by many experiments lives once.
Shelf labels: cabinet letter and shelf (top 1 … bottom 4).

| Shelf | Pieces (count)                                                                                                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1    | light microscopes with covers (8)                                                                                                                                                 |
| A2    | digital microscopes and camera leads (2), stage micrometers (2), eyepiece graticules (4)                                                                                          |
| A3    | microscope lamps (4), lens tissue, hand lenses (10)                                                                                                                               |
| A4    | haemocytometers and their coverslips (2) — the culture count (logistic growth)                                                                                                    |
| B1    | prepared slides, two boxes each: onion epidermis, cheek cells, Elodea leaf, root-tip squash (mitosis), anther squash (meiosis), karyotype spreads                                 |
| B2    | blank slides (100), cavity slides (10), coverslips (200)                                                                                                                          |
| B3    | stains in dropping bottles: iodine solution (4), methylene blue (4)                                                                                                               |
| B4    | mounting needles (10), forceps (10), scalpels (6), dropping pipettes (20), filter paper, white tiles (8), razor blades for the seedlings' tips (4)                                |
| C1    | beakers 50–500 mL (20), measuring cylinders 10–100 mL (10), boiling tubes (30) and racks (6)                                                                                      |
| C2    | conical flasks (10), Petri dishes (20), cork borers (2), filter funnels (6), glass rods (6)                                                                                       |
| C3    | potometer kits (2), respirometer kits with their graduated pipettes 0.01/0.02/0.05 mL (2), photosynthometer capillaries with scales 0.01/0.05/0.2 mL (2)                          |
| C4    | gas-syringe rigs with tubes, bungs and delivery tubes (2), syringes 1–20 mL (20), funnels and test tubes for pondweed (2)                                                         |
| D1    | electronic balances 0.001, 0.01 and 0.1 g (2 each), thermometers (10), stopwatches (8), tally counters (4)                                                                        |
| D2    | thermostatic water baths (3), bench lamps (3), metre rules (6), protractors (4), lux meters (2), hygrometers (2), anemometer (1), desk fans (2), humidity tents (2)               |
| D3    | data loggers (4); sensors: O₂ (2), CO₂ (2), temperature (4), pulse (4)                                                                                                            |
| D4    | **the tablets' dock (6 tablets)**                                                                                                                                                 |
| E1    | food-test reagents: iodine solution, Benedict's, biuret A and B, Sudan III                                                                                                        |
| E2    | sucrose solutions 0–1.2 mol/L in 0.1 mol/L steps, distilled water                                                                                                                 |
| E3    | sodium hydrogencarbonate 0.002–0.05 mol/L, hydrogen peroxide 0.05–1 mol/L, buffers pH 4–10, dilute hydrochloric acid (agar cubes)                                                 |
| E4    | potassium hydroxide solution (corrosive: goggles), washing-up liquid, table salt, glucose, petroleum jelly                                                                        |
| F1    | pea seed packets of each cross and parent (Mendel); the bean jar, beans and marker pens                                                                                           |
| F2    | the beetle tray and two colours of beads (drift); the meadow board with rabbit and fox counters                                                                                   |
| F3    | the gene board, codon and mutation cards; chromosome models (2 sets, to 46); karyogram case sheets (7), scissors                                                                  |
| F4    | the heart model; the agar cutter and its ruler; seedling boxes with window, caps and sleeves (4)                                                                                  |
| G     | catalase extract (yeast suspension), pineapple juice (protease), ice-cold ethanol, dried yeast, indicator agar blocks, potatoes (cylinders), strawberries (DNA), food samples A–F |
| H     | germinating peas and sunflower seeds, boiled peas (control), yeast cultures in flasks                                                                                             |
| I     | preserved specimens (decor today: no experiment uses them)                                                                                                                        |
| GH1–4 | the greenhouse's shelves: the pondweed tank, leafy shoots in water, pea plants, oat seedlings, onion bulbs                                                                        |

As in Physics, a shelf's pieces are drawn together (instanced) until one is taken (contract §3).
Living pieces taken from the greenhouse are pieces like the others; they do not grow or die in N2
(the models' inputs are not their state).

## 3. Rules for every experiment (proposed)

1. **A reading needs its instrument** (Physics Q1): the tablet shows a quantity only from what
   measures it on the apparatus — the balance, the gas syringe, the capillary's scale, the
   thermometer, a logger's sensor, the digital microscope's camera. Counts and colours a student
   makes by eye (seeds, beans, food-test colours) are typed into the tablet by the student, or read
   from the tablet's camera photo of the tray.
2. **Sets offer only the model's values**: a solution is a labelled bottle of a model preset (or a
   step of its range), a genotype a labelled packet, a slide a labelled slide; a bath's dial and a
   lamp's distance move in the model's steps.
3. **Living material is not a variable**: the pondweed, the shoots, the seeds behave as the model
   says; nothing about the piece itself (its age, its health) changes a result.
4. **Adjustments (D5)**: listed per experiment; when one is off the run goes ahead, a notice names
   it and says the values are those of an adjusted apparatus, and the run's record keeps the flag
   (tablet runs, CSV).
5. **Simulation tab (D6)**: what no school lab sets by hand — the rates of a model population
   (logistic growth r and K, predator–prey α and γ), a drift population above what a tray holds
   (N = 2000), the heart-rate volunteer's age and resting rate, the generations of a cross that the
   greenhouse would take a season to grow. Each is marked as simulated.
6. **Time**: osmosis soaks for up to 4 h, tropism for a day, a culture for days. The run's clock is
   compressed as today, and the tablet says so ("4 h shown in 40 s"); measured values are the
   model's at the run's own time, never at the compressed time.
7. **Safety as a lab teaches it**: goggles for potassium hydroxide, hydrochloric acid, Benedict's in
   the boiling bath and Sudan III; the bath before the reagent; scalpels cut on a tile.
8. **Steps**: the kinds of the contract §4 — set-down, attach, clamp, hang, connect, slide, turn,
   switch — plus three a biology bench needs: **pour** (a volume into a vessel: today's chemistry
   transfer), **mount** (a specimen on a slide, a coverslip lowered) and **cut** (a cylinder bored,
   a cube cut, a tip removed). RUN is the trigger named below.

## 4. The 21 experiments

Format: _pieces_ (shelf) · _assembly and adjustment_ · _set by hand_ · _run_ · _tablet reads_ ·
_notice when off_. Models, inputs and results are today's (`src/content/experiments/<id>.json`).

### Cells and microscopy

- **microscope** — _pieces_: digital microscope (A2) or light microscope (A1), lamp (A3), a slide
  made or prepared (B1/B2; onion from G, cheek cells by swab, Elodea leaf from the greenhouse),
  coverslip (B2), stain (B3), stage micrometer and graticule (A2). _Assembly_: microscope on a
  position, lamp plugged; a drop of water or stain, the specimen, the coverslip lowered at an angle
  (mount); the slide clipped on the stage. _Adjust_: lowest objective first, coarse then fine
  focus; the graticule calibrated against the stage micrometer. _By hand_: specimen (the slide),
  stain (the bottle: none, iodine, methylene blue), objective (the turret: 4×, 10×, 40×), focus (the
  fine knob, −100…100 µm in the model's steps). _Run_: Observe. _Reads_ (camera connected): the
  image, magnification, field of view (µm), depth of field (µm), sharpness, contrast, cells
  counted, a measured length (µm). _Notice_: graticule not calibrated (lengths are those of a
  calibrated eyepiece).
- **plasmolysis** — _pieces_: red onion epidermis (G) or an Elodea leaf (greenhouse), slide,
  coverslip, filter paper (B), sucrose solutions (E2), microscope (A1). _Assembly_: tissue mounted
  in water; the solution drawn under the coverslip with filter paper (irrigate). _Adjust_: the
  solution drawn right through (three times the coverslip's volume). _By hand_: concentration
  (the bottle, 0–1.2 mol/L in 0.1). _Run_: irrigate, then wait (compressed). _Reads_: cell volume
  (%), cells plasmolysed (%), water potential ψ (MPa). _Notice_: solution not drawn through.
- **osmosis** — _pieces_: potato (G), cork borer, scalpel, tile (C2, B4), sucrose solutions (E2),
  boiling tubes and rack (C1), balance (D1), paper towel. _Assembly_: cylinders bored and cut to
  mass, blotted, weighed, one in each labelled tube. _Adjust_: balance tared. _By hand_:
  concentration (the bottle: 0, 0.2, 0.5, 1 mol/L), soaking time (the clock: 0.5, 1, 2, 4 h),
  starting mass (cut to 2, 3, 5 g on the balance), balance resolution (the balance chosen: 0.001,
  0.01, 0.1 g). _Run_: the cylinder into its solution. _Reads_: final mass, % change, direction;
  the % change against concentration. _Notice_: balance not tared.
- **cell-division** — _pieces_: chromosome models (F3), root-tip and anther squash slides (B1) under
  a microscope (A1). _Assembly_: the models laid out on the mat as the cell's chromosomes; the slide
  for comparison. _Adjust_: none. _By hand_: division (the card: mitosis, meiosis), 2n (the set
  laid out: 4, 8 fruit fly, 16 onion, 46 human). _Run_: step through the stages (a model, not a
  living cell: labelled so). _Reads_: cells, chromosomes per cell, DNA content (C), identical or
  not. _Notice_: none.
- **karyotype** — _pieces_: a karyogram case sheet (F3) or a karyotype spread slide (B1), scissors.
  _Assembly_: chromosomes cut out and paired by size and banding on the mat. _By hand_: the case
  (sheet 46,XX … 47,XXY). _Run_: pair them (the station checks). _Reads_: chromosome count,
  autosomes, X, Y. _Notice_: none.

### Molecules and enzymes

- **food-tests** — _pieces_: food samples A–F (G), boiling tubes and rack (C1), reagents (E1),
  dropping pipettes (B4), boiling water bath (D2), white tile. _Assembly_: 2 mL of sample in a
  tube; the reagent added; Benedict's tube into the boiling bath. _Adjust_: a clean pipette per
  reagent. _By hand_: sample (the bottle), test (the reagent), water bath (off or boiling). _Run_:
  the reagent added (and heated). _Reads_: colour, positive or not (the student's observation; the
  tablet's photo). _Notice_: pipette shared between reagents. Goggles before the bath.
- **enzyme-activity** — _pieces_: gas-syringe rig on a stand (C4), boiling tube, bung and delivery
  tube (C4), hydrogen peroxide (E3), buffer (E3), catalase extract (G), 1–2 mL syringe (C4), water
  bath and thermometer (D2, D1), stopwatch (D1). _Assembly_: tube clamped in the bath, bung and tube
  to the gas syringe; buffer and peroxide in, left to reach the bath's temperature. _Adjust_: gas
  syringe at zero; the bath at its temperature (the thermometer reads the set value). _By hand_:
  substrate (the bottle, 0.05–1 mol/L), temperature (the bath's dial, 5–65 °C in 1 °C), pH (the
  buffer, 4–10 in 0.5), enzyme volume (the syringe, 0.25–2 mL). _Run_: enzyme squirted in, bung on.
  _Reads_: O₂ volume against time, initial rate, the window's rate, conversion, the
  Lineweaver–Burk points. _Notice_: syringe not at zero; bath not at temperature.
- **dna-extraction** — _pieces_: strawberries (G), zip bag (C2), washing-up liquid and salt (E4),
  pineapple juice (G), ice-cold ethanol (G), filter funnel and paper, boiling tube, glass rod (C).
  _Assembly_: fruit mashed with detergent and salt, filtered into the tube; protease added; ethanol
  poured down the side to a layer. _Adjust_: ethanol layered, not mixed. _By hand_: detergent,
  salt, protease, ethanol (each added or not). _Run_: the ethanol layered. _Reads_: DNA freed (%),
  DNA seen (%). _Notice_: ethanol not layered.
- **protein-synthesis** — _pieces_: gene board, codon and mutation cards (F3). _Assembly_: the DNA
  strand laid on the board, mRNA cards matched, tRNA cards read along. _By hand_: the mutation card
  (none; three substitutions; one insertion). _Run_: transcribe and translate (step). _Reads_:
  protein length, changed or not, the effect. _Notice_: none. A model, labelled so.

### Plants

- **photosynthesis** — _pieces_: pondweed (greenhouse), funnel and tube or photosynthometer
  capillary with scale (C3, C4), bench lamp and metre rule (D2), sodium hydrogencarbonate (E3), a
  beaker as water bath and thermometer (D1), stopwatch. _Assembly_: pondweed cut end up under the
  funnel in hydrogencarbonate solution, capillary over it, the lamp facing at a distance on the
  rule. _Adjust_: gas column at the scale's zero; 5 min at the new distance before timing
  (equilibrate). _By hand_: lamp distance (the rule, 0.05–0.5 m), hydrogencarbonate (the bottle),
  temperature (the bath, 5–40 °C), scale resolution (the capillary chosen). _Run_: lamp on, timing.
  _Reads_: O₂ volume, bubbles, rate, 1/d², the limiting factor. _Notice_: not equilibrated.
- **transpiration** — _pieces_: potometer kit (C3), leafy shoot (greenhouse, cut under water),
  petroleum jelly (E4), bench lamp and lux meter, desk fan and anemometer, humidity tent and
  hygrometer (D2), stopwatch. _Assembly_: the potometer filled under water, the shoot fitted under
  water, joints sealed, a bubble let in, the reservoir's tap. _Adjust_: joints sealed (no air
  leaks); bubble reset to zero from the reservoir. _By hand_: illuminance (the lamp's distance until
  the lux meter reads the preset: 0, 5 000, 10 000, 20 000 lux), humidity (the tent with a damp or a
  dry tray until the hygrometer reads 30–90 %), air speed (the fan's setting read by the
  anemometer: still, 1, 3 m/s), scale resolution (the scale chosen). _Run_: reservoir tap closed,
  timing. _Reads_: distance, uptake, transpiration rate, vapour deficit, stomatal and boundary
  conductances, stomatal share. _Notice_: a joint not sealed.
- **tropism** (greenhouse) — _pieces_: oat seedlings (greenhouse), seedling box with window, caps
  and sleeves (F4), razor blade (B4), protractor (D2). _Assembly_: seedlings in the box; cap, sleeve
  or tip cut for the condition; the box's window to the light (left, above, right) or the box laid
  on its side in the dark. _Adjust_: lid closed (light only through the window). _By hand_:
  condition (intact, tip capped, base sleeved, tip cut, laid on its side), light direction (the box
  turned). _Run_: left to grow (a day, compressed). _Reads_: bending angle (the protractor on the
  tablet's photo). _Notice_: lid not closed.
- **seed-respiration** — _pieces_: respirometer kit and its pipette (C3), germinating or boiled
  seeds (H), potassium hydroxide solution or water (E4), water bath and thermometer (D2, D1).
  _Assembly_: absorber under the gauze, seeds on it, bung with the capillary; seed and control tubes
  in the bath, screw clips open for 10 min. _Adjust_: the drop set at zero with the syringe; clips
  closed; the control tube fitted. _By hand_: seeds (peas, sunflower, boiled peas), temperature (the
  bath, 15–30 °C), absorber (KOH or water), pipette graduation (0.01, 0.02, 0.05 mL). _Run_: clips
  closed, timing. _Reads_: gas taken up, uptake rate per g per h. _Notice_: not equilibrated;
  control missing. Goggles before KOH.

### Genetics and evolution

- **mendelian-cross** — _pieces_: pods of the cross (from the greenhouse's labelled pea plants, or
  the packets F1), seed tray (F1), tally counter (D1). _Assembly_: pods opened, seeds sorted into
  the tray's four compartments. _By hand_: parents (the labelled plants or packets of the cross),
  seeds counted (pods taken: 16, 100, 556, 1000 seeds), sample (the batch of pods, 1–5). _Run_:
  count. _Reads_: the four counts, ratios, χ², p, the smallest expected count. _Notice_: none.
  Simulated: growing a cross takes a season, so its seeds come from the model's seeded harvest
  (Simulation tab names it).
- **population-genetics** — _pieces_: beetle tray and beads of two colours (F2), cup. _Assembly_:
  the tray filled with N beads, a share p₀ of colour A. _Adjust_: beads mixed before each draw. _By
  hand_: N (the beads counted: 10, 50, 200), p₀ (the mix, 0.1–0.9), generations (rounds drawn,
  10–100), population number (the draw, 1–20). N = 2000 on the Simulation tab (no tray holds it).
  _Run_: draw the generations. _Reads_: p over generations, heterozygosity, the Hardy–Weinberg
  expectation. _Notice_: beads not mixed.
- **mark-recapture** — _pieces_: bean jar, beans, marker pen (F1), scoop. _Assembly_: M beans
  marked and returned. _Adjust_: jar shaken (mixed) before the catch. _By hand_: marked M (30, 50,
  80), caught C (the scoop: 30, 50, 80, 100), catch number (shaken again, 1–6). _Run_: the scoop.
  _Reads_: recaptured, marked share, Lincoln–Petersen, Chapman and its error. _Notice_: jar not
  shaken.

### Ecology and physiology

- **agar-diffusion** — _pieces_: indicator agar block (G), agar cutter and ruler (F4), scalpel and
  tile (B4), dilute hydrochloric acid (E3), beaker (C1), stopwatch (D1), forceps. _Assembly_: three
  cubes cut to the model's sizes, dropped into the acid. _Adjust_: cubes cut true (the ruler). _By
  hand_: soaking time (the stopwatch, 120–1800 s in 60 s). _Run_: cubes into the acid. _Reads_:
  depth (mm), the share of each cube coloured. _Notice_: a cube not cut to size. Goggles.
- **fermentation** — _pieces_: conical flask, bung and delivery tube to a gas syringe (C2, C4),
  dried yeast (G), glucose (E4), balance (D1), water bath and thermometer (D2, D1), stopwatch.
  _Assembly_: glucose weighed into warm water in the flask, the flask in the bath, the delivery tube
  to the syringe. _Adjust_: balance tared; bath at temperature. _By hand_: glucose (1–10 g weighed),
  yeast (0.5–3 g weighed), temperature (the bath, 10–60 °C in 5). _Run_: yeast in, bung on. _Reads_:
  CO₂ volume against time, ethanol formed (g), glucose used (%), rate. _Notice_: balance not tared;
  bath not at temperature.
- **logistic-growth** — _pieces_: a yeast culture flask (H), haemocytometer and microscope (A4,
  A1), pipette. _Assembly_: inoculum counted on the haemocytometer and added to the flask; the flask
  in the incubator; samples counted each (compressed) day. _By hand_: starting population N₀ (the
  inoculum, 1–50). Simulated: growth rate r (0.2–2 per day) and carrying capacity K (100–1000)
  — the species and the medium in a real flask, here set on the Simulation tab. _Run_: incubate.
  _Reads_: N against time, the half-way day, the peak growth rate. _Notice_: none.
- **predator-prey** — _pieces_: the meadow board with rabbit and fox counters (F2). _By hand_: the
  starting rabbits (10–300) and foxes (5–150) as counters. Simulated: birth rate α and death rate γ
  (Simulation tab: no lab keeps foxes). _Run_: start. _Reads_: both populations against time, their
  peaks and lows. _Notice_: none. A model, labelled so.
- **heart-rate** — _pieces_: pulse sensor and logger (D3) or stopwatch (D1), a step and metronome
  (the heart model shows the heart). _Assembly_: the sensor clipped on the volunteer's finger, the
  logger connected. _Adjust_: the resting rate read steady before exercise. _By hand_: intensity
  (the step test's pace, 30–90 % of the reserve). Simulated: the volunteer's age (10–70) and resting
  rate (50–90 /min) — a student cannot set their own. _Run_: exercise starts. _Reads_: heart rate
  against time, peak, after recovery, cardiac output (estimated). _Notice_: no steady resting rate
  first.

## 5. Open questions for Phú

- **Q1 — the greenhouse.** (a) **Recommended:** a glazed room of 8 × 10 m beside the hall through
  today's glass double door; the plants grow there, the tropism box stays there, the other
  experiments run in the hall (§1). (b) A glazed corner inside the hall. (c) None: plant shelves in
  the hall.
- **Q2 — the four workspace experiments in N1** (microscope, osmosis, enzyme, photosynthesis: no
  desk, a workspace panel, a board on a wall). (a) **Recommended:** on their own benches against the
  hall's walls in N1, each with its board (moved as one piece, so they work as today); onto the
  O-bench's work positions in N2 with the engine. (b) Onto the O-bench in N1, their boards on
  stands.
- **Q3 — what no school lab sets by hand** (§3.5: population rates, a 2000-bead population, the
  heart-rate volunteer, a season's cross). (a) **Recommended:** kept on the Simulation tab, marked
  as simulated, beside the real pieces (beads, counters, cards, the sensor). (b) Removed.
- **Q4 — compressed time** (§3.6). (a) **Recommended:** as today, the compression shown on the
  tablet. (b) Real waits for the short ones (under 10 min), compressed beyond.
- **Q5 — the hall's height** 5.5 m (the lighting rule, §1). (a) **Recommended:** 5.5 m. (b) 5 m with
  a hall of 26 × 15 m (the south wall where it is).

## 6. N1 in one paragraph

Today's rigs moved, each as one rigid piece with its desk, dials, monitor and board, so everything
works as today: the sixteen desk stations onto the O-bench's outside positions (quarter turns,
desks outside), the four workspace stations to the walls (translations, boards with them), the
tropism station within the greenhouse; the cabinets A–F and the incubator placed closed (decor);
the room shells, lights and the campus checked; the practice room's eleven other stations change
room (`biology-annex/…` → `biology-lab/…`), so the save migrates (v15) and the run history is
relabelled. Details and results: `docs/phase-n-biology-report.md`.
