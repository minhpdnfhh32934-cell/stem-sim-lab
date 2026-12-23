import { describe, expect, it } from 'vitest';
import placementsByRoom from './lab-placements.json';
import rawTips from './teacher-tips.json';

// Phase N11 (docs/phase-n11-physics-wing.md): the teacher's spoken tips of the Physics wing's open
// stations name where each part is now — the shelf beside the station's bench (MS3, OL1, …), or the
// bench itself for the apparatus — never the old hall's cabinets, racks and deep shelves, which are
// gone (a demonstration said "Go to cabinet C2" with the angle blocks on MS3 beside the rail).

interface RawPlacement {
  readonly id: string;
  readonly params?: Record<string, unknown>;
}
type Tips = Record<string, Record<string, Record<string, { en: string; vi: string }>>>;

const WING = [
  'phys-kinematics',
  'phys-electricity',
  'phys-field-booth',
  'phys-dynamics',
  'phys-energy',
  'phys-optics',
  'phys-matter',
  'phys-waves',
  'phys-ripple-booth',
  'phys-magnetism',
];
const rooms = (placementsByRoom as { room: string; placements: RawPlacement[] }[]).filter((r) =>
  WING.includes(r.room),
);
const tips = rawTips as Tips;
/** A store named in a tip: "cabinet C2", "rack L1", "shelf S3" (en); "tủ C2", "giá L1", "kệ S3", "ngăn MS3" (vi). */
const NAMED_EN = /\b(cabinet|rack|shelf) ([A-Z]{1,2}\d)\b/g;
const NAMED_VI = /\b(tủ|giá|kệ|ngăn) ([A-Z]{1,2}\d)\b/g;

const stations = rooms.flatMap(({ room, placements }) =>
  placements
    .filter((p) => typeof p.params?.experimentId === 'string')
    .map((station) => {
      const shelfOf = new Map<string, string>();
      for (const p of placements) {
        if (p.params?.station !== station.id || typeof p.params.shelf !== 'string') continue;
        if (!shelfOf.has(String(p.params.piece)))
          shelfOf.set(String(p.params.piece), p.params.shelf);
      }
      return { room, experiment: String(station.params?.experimentId), shelfOf };
    }),
);

describe('the teacher’s tips at the Physics wing’s open stations (Phase N11)', () => {
  it('finds the thirty-seven open stations and their shelves (2b: Energy, Optics, Matter, Magnetism; 3: Waves)', () => {
    expect(stations.map((s) => s.experiment).sort()).toEqual(
      [
        'capacitor',
        'cell-emf',
        'electric-field',
        'electrical-power',
        'free-fall',
        'measuring-speed',
        'newtons-second-law',
        'ohms-law',
        'projectile-motion',
        'atwood-machine',
        'hookes-law',
        'inclined-plane',
        'circular-motion',
        'force-composition',
        'moment-of-force',
        'mechanical-energy',
        'collisions',
        'refraction',
        'reflection',
        'converging-lens',
        'double-slit',
        'buoyancy',
        'liquid-pressure',
        'specific-heat',
        'latent-heat',
        'boyle',
        'charles',
        'pendulum',
        'resonance',
        'sound-frequency',
        'ripple-tank',
        'standing-wave',
        'speed-of-sound',
        'magnetic-force',
        'induction',
        'ac-generator',
        'radioactive-decay',
      ].sort(),
    );
    for (const s of stations) expect(s.shelfOf.size, s.experiment).toBeGreaterThan(0);
  });

  it.each(stations.map((s) => [s.experiment, s] as const))(
    '%s: each part taken from the shelf beside the bench, in English and Vietnamese',
    (experiment, { shelfOf }) => {
      const steps = tips[experiment] ?? {};
      for (const [step, lines] of Object.entries(steps)) {
        const piece = /^take\.(.+)$/.exec(step)?.[1];
        for (const [kind, { en, vi }] of Object.entries(lines)) {
          const where = `${experiment} ${step} ${kind}`;
          const shelves = [...en.matchAll(NAMED_EN)].map((m) => [m[1], m[2]]);
          const shelvesVi = [...vi.matchAll(NAMED_VI)].map((m) => [m[1], m[2]]);
          if (piece === undefined || piece === 'base') {
            // No store named but the room's own (its shelves, its tablet dock): the apparatus stands
            // at work on its bench.
            for (const [, code] of [...shelves, ...shelvesVi]) {
              expect(code, where).toMatch(
                /^(PM|MS|FF|NL|OL|CE|EP|CP|EF|TK|TE|AT|HK|IP|CM|FC|MF|TD|ME|CO|TA|RF|MR|CL|DS|TO|BY|LP|SH|LH|BL|CH|TM|PD|RS|SF|SW|SS|RT|TW|MG|EI|AG|RD|TG)\d$/,
              );
            }
            continue;
          }
          const own = shelfOf.get(piece);
          expect(own, `${where}: a piece of the station`).toBeDefined();
          for (const [store, code] of shelves) expect([store, code], where).toEqual(['shelf', own]);
          for (const [store, code] of shelvesVi)
            expect([store, code], where).toEqual(['ngăn', own]);
        }
      }
    },
  );
});
