import { z } from 'zod';
import raw from '@data/hydrides.json';
import { loadDataset, ReviewStatusSchema, type Source } from '@/core/data/dataset';

/** A boiling point as its source gives it (scripts/data/gen_hydrides.py; book first). */
const BoilingPointSchema = z.object({
  value: z.number(),
  uncertainty: z.number().positive().optional(),
  unit: z.enum(['K', '°C']),
  as_given: z.string().min(1),
  /** sgk: SGK Hóa học 10 KNTT (Bảng 13.1, 22.2), used wherever the book gives a value. */
  source: z.enum(['sgk', 'nist', 'pubchem']),
  url: z.url(),
  reference: z.string().min(1),
  note: z.string().min(1),
});
const HydrideSchema = z.object({
  id: z.string().min(1),
  formula: z.string().min(1),
  element: z.string().min(1),
  cas: z.string().min(1),
  pubchem_cid: z.number().int().positive(),
  /** null: neither NIST nor PubChem gives one (`missing` says so). */
  boiling_point: BoilingPointSchema.nullable(),
  /** NIST or PubChem value of a hydride whose shown value is the textbook's. */
  second: BoilingPointSchema.optional(),
  missing: z.string().optional(),
  review_status: ReviewStatusSchema,
});
export type BoilingPoint = z.infer<typeof BoilingPointSchema>;
export type Hydride = z.infer<typeof HydrideSchema>;

const dataset = loadDataset('hydrides', HydrideSchema, raw);
export const HYDRIDES: readonly Hydride[] = dataset.items;
export const HYDRIDES_SOURCE: Source = {
  ...dataset.source,
  en: 'Normal boiling points: the textbook SGK Hóa học 10 Kết nối tri thức (Table 13.1 p. 65; Table 22.2 p. 113) for the substances it lists; for the others: NIST Chemistry WebBook, SRD 69 (P. J. Linstrom, W. G. Mallard, eds.), or PubChem (NCBI), Boiling Point entries of the Hazardous Substances Data Bank, with the original document of each value. NIST/PubChem are also given as a second source for the substances in the book. Read on 15–16/11/2026.',
};
