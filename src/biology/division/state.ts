import { useMemo } from 'react';
import { create } from 'zustand';
import type { LocalizedText } from '@/core/data/dataset';
import type { ScienceCardData } from '@/science-card/types';
import { BSRC, L } from '../common';
import { runDivision, type Division, type StageId, type StageState } from './division';
import { meiosisOptions } from './meiosisOptions';
import type { CellType } from './mitosis3d/timeline';

export const STAGE_NAME: Record<StageId, LocalizedText> = {
  g1: L('Kì trung gian (pha G1)', 'Interphase (G1)'),
  g2: L('Kì trung gian (sau pha S, G2)', 'Interphase (after S, G2)'),
  prophase: L('Kì đầu', 'Prophase'),
  metaphase: L('Kì giữa', 'Metaphase'),
  anaphase: L('Kì sau', 'Anaphase'),
  telophase: L('Kì cuối', 'Telophase'),
  prophase1: L('Kì đầu I', 'Prophase I'),
  metaphase1: L('Kì giữa I', 'Metaphase I'),
  anaphase1: L('Kì sau I', 'Anaphase I'),
  telophase1: L('Kì cuối I', 'Telophase I'),
  prophase2: L('Kì đầu II', 'Prophase II'),
  metaphase2: L('Kì giữa II', 'Metaphase II'),
  anaphase2: L('Kì sau II', 'Anaphase II'),
  telophase2: L('Kì cuối II', 'Telophase II'),
};

/**
 * The 2D lesson has no step of its own for the cytoplasm: the model lists telophase as the
 * daughter cells it ends in, so its picture and counts are those after the cell has divided (the
 * 3D views show both steps, with one cell of two nuclei in telophase). The name says so.
 */
export const STAGE_NAME_2D: Record<StageId, LocalizedText> = {
  ...STAGE_NAME,
  telophase: L('Kì cuối và phân chia tế bào chất', 'Telophase and cytokinesis'),
  telophase1: L('Kì cuối I và phân chia tế bào chất', 'Telophase I and cytokinesis'),
  telophase2: L('Kì cuối II và phân chia tế bào chất', 'Telophase II and cytokinesis'),
};

export const STAGE_NOTE: Record<StageId, LocalizedText> = {
  g1: L(
    'NST ở dạng sợi mảnh (dãn xoắn), mỗi NST là một phân tử DNA.',
    'Chromosomes are decondensed; each is one DNA molecule.',
  ),
  g2: L(
    'Pha S đã nhân đôi DNA: mỗi NST gồm 2 chromatid chị em dính ở tâm động.',
    'DNA replicated in S: each chromosome has two sister chromatids.',
  ),
  prophase: L(
    'NST co xoắn, màng nhân biến mất, thoi phân bào hình thành.',
    'Chromosomes condense, the nuclear envelope breaks down, the spindle forms.',
  ),
  metaphase: L(
    'NST kép co xoắn cực đại, xếp 1 hàng ở mặt phẳng xích đạo.',
    'Fully condensed double chromosomes line up in one row at the equator.',
  ),
  anaphase: L(
    'Hai chromatid chị em tách nhau ở tâm động, đi về hai cực.',
    'Sister chromatids separate at the centromere and move to the poles.',
  ),
  telophase: L(
    'Tạo 2 tế bào con, mỗi tế bào có bộ NST 2n giống tế bào mẹ.',
    'Two daughter cells, each with the same 2n set as the parent.',
  ),
  prophase1: L(
    'NST kép tương đồng tiếp hợp; có thể trao đổi chéo giữa 2 chromatid không chị em.',
    'Homologous double chromosomes pair; crossing over between non-sister chromatids.',
  ),
  metaphase1: L(
    'Các cặp NST tương đồng xếp 2 hàng ở mặt phẳng xích đạo; chiều sắp xếp mỗi cặp là ngẫu nhiên.',
    'Homologous pairs line up in two rows; each pair’s orientation is random.',
  ),
  anaphase1: L(
    'Mỗi NST kép trong cặp tương đồng đi về một cực (tâm động không tách).',
    'Each double chromosome of a pair goes to one pole (centromeres do not split).',
  ),
  telophase1: L(
    'Tạo 2 tế bào con, mỗi tế bào có n NST kép.',
    'Two cells, each with n double chromosomes.',
  ),
  prophase2: L(
    'NST kép co xoắn lại (không nhân đôi DNA trước giảm phân II).',
    'Double chromosomes condense again (no DNA replication before meiosis II).',
  ),
  metaphase2: L(
    'NST kép xếp 1 hàng ở mặt phẳng xích đạo trong mỗi tế bào.',
    'Double chromosomes line up in one row in each cell.',
  ),
  anaphase2: L(
    'Chromatid chị em tách nhau, đi về hai cực.',
    'Sister chromatids separate to the poles.',
  ),
  telophase2: L(
    'Tạo 4 tế bào con, mỗi tế bào có n NST đơn.',
    'Four cells, each with n single chromosomes.',
  ),
};

export interface DivisionState {
  pairs: number;
  index: number;
  playing: boolean;
  crossover: boolean;
  seed: number;
  /** Mitosis 3D view: cell type, 3D on/off (2D fallback stays available), playback speed. */
  cellType: CellType;
  view3d: boolean;
  speed: number;
  /** Meiosis 3D view on/off (its own choice; the speed is shared with mitosis). */
  meiosisView3d: boolean;
}

/** Playback speeds offered by the 3D view. */
export const SPEEDS = [0.5, 1, 2] as const;

/**
 * Homologous pairs offered by the 2n selector (2n = 2 … 8). The 3D picture is drawn for these
 * only: with large sets (2n = 46) its chromosomes would overlap. Counts of any 2n are tested.
 */
export const PAIR_CHOICES = [1, 2, 3, 4] as const;

export const useDivisionStore = create<DivisionState>()(() => ({
  pairs: 2,
  index: 0,
  playing: false,
  crossover: true,
  seed: 1,
  cellType: 'animal',
  view3d: true,
  speed: 1,
  meiosisView3d: true,
}));

/** Stages of the current division (deterministic for a given seed). */
export function useStages(kind: Division): StageState[] {
  const { pairs, crossover, seed } = useDivisionStore();
  return useMemo(
    () => runDivision(kind, pairs, meiosisOptions(pairs, crossover, seed)),
    [kind, pairs, crossover, seed],
  );
}

export function cardFor(kind: Division): ScienceCardData {
  return {
    title: kind === 'mitosis' ? L('Nguyên phân', 'Mitosis') : L('Giảm phân', 'Meiosis'),
    // Each division states only its own rules (the mitosis card once listed meiosis I's too).
    model:
      kind === 'mitosis'
        ? L(
            'Mô hình đếm NST: mỗi kì được suy ra từ kì trước theo quy tắc (nhân đôi ở pha S, tách chromatid chị em ở kì sau). Số liệu trong bảng được đếm từ mô hình.',
            'Chromosome bookkeeping: every stage is derived from the previous one (replication in S, sister chromatids separate in anaphase). The table counts the model.',
          )
        : L(
            'Mô hình đếm NST: mỗi kì được suy ra từ kì trước theo quy tắc (nhân đôi ở pha S, tiếp hợp và trao đổi chéo ở kì đầu I, phân li cặp tương đồng ở kì sau I, tách chromatid chị em ở kì sau II). Số liệu trong bảng được đếm từ mô hình.',
            'Chromosome bookkeeping: every stage is derived from the previous one (replication in S, synapsis and crossing over in prophase I, homologues separate in anaphase I, sister chromatids separate in anaphase II). The table counts the model.',
          ),
    equations:
      kind === 'meiosis'
        ? [
            {
              tex: 'N_{\\text{gt}} = 2^n',
              label: L(
                'Số loại giao tử khi không trao đổi chéo',
                'Number of gamete types without crossing over',
              ),
            },
          ]
        : [
            {
              tex: 'N_k = 2^k',
              label: L('Số tế bào sau k lần nguyên phân', 'Cells after k mitotic divisions'),
            },
          ],
    assumptions: [
      L(
        'Hình vẽ minh họa (hình dạng, vị trí NST); số lượng là chính xác.',
        'Pictures are illustrative (shapes, positions); counts are exact.',
      ),
      L(
        'Kì cuối: số liệu tính cho mỗi tế bào con sau khi tế bào chất phân chia.',
        'Telophase: counts are per daughter cell after cytokinesis.',
      ),
      ...(kind === 'meiosis'
        ? [
            L(
              'Trao đổi chéo minh họa ở cặp NST số 1, tại một điểm.',
              'Crossing over shown on pair 1 at one point.',
            ),
          ]
        : []),
    ],
    confidence: 'exact',
    confidenceNote: L(
      'Test tự động: số NST, chromatid, tâm động ở mọi kì khớp bảng SGK với 2n = 4, 8, 46.',
      'Automated test: chromosome, chromatid and centromere counts match the textbook table for 2n = 4, 8, 46.',
    ),
    userIntervened: false,
    sources: [BSRC.sgk10, BSRC.campbell],
  };
}
