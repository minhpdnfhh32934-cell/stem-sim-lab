# Guide style: the "what to do now" card

Owner's request (2026-12-08): guidance must be simple enough that a total beginner can do an
experiment to the end and see the result. One card says what to do now — the same card in the
assembly view, on the HUD at the bench and in the task panel (`gameplay/experiment/guideCard.ts`,
drawn by `platform/ui/guideCardView.ts`).

```
BƯỚC 3/6                                   ← where you are
[Kéo chuột]  Kéo nam châm điện dọc thước tới độ cao h, ví dụ 1,5 m.   ← key chip + one action
Vì sao? ▾                                  ← folded; unfolds by itself after 20 s on one step
```

- The piece or place the action is about pulses on the model (assembly view: the socket outline,
  or the piece to finish / to slide / to turn, with a small label "Its place" / "This piece").
- When the step is done the card shows "✓ Done" with the finished action for a moment, then the
  next step.
- Everything else (specifications, the list of pieces, notices, the keys) is secondary: folded, or
  below the steps in the column.

## Writing a step

Vietnamese is the primary text; English mirrors it. Both are required.

1. **One action per step**, an imperative sentence: "Kéo cổng quang sang ngang tới khi thẳng
   ngay dưới nam châm điện." Not two actions joined with "and then".
2. **Short**: the action ≤ 15 words in English, ≤ 22 syllables in Vietnamese (one sentence;
   "e.g." is allowed). The "Why?" ≤ 20 words in English, ≤ 30 syllables in Vietnamese.
3. **Name the part as labelled in the game** (the workspace piece's `label`): "nam châm điện",
   "cổng quang", "chặn thả" — never a synonym the player cannot find.
4. **Say where**: "dọc thước", "ở chân tháp", "giữa hai ray", "dưới đầu nâng của máng".
5. **Give the target value or tolerance**: "tới độ cao h, ví dụ 1,5 m", "tới khi bọt thủy nằm
   giữa", "lệch trong ±5 mm".
6. **The key goes in the chip, not in the sentence** (`key`): the sentence says what to do, the
   chip says how. Write "Ngắt điện nam châm điện", not "Nhấn E để ngắt…".
7. **No unexplained jargon**: a symbol or a term the student may not know is explained in the
   "Why?" ("μs, hệ số ma sát nghỉ").
8. **The "Why?" says what it is for or what it means**, in one line: "Ngắt điện thì đồng hồ bắt
   đầu đếm; bi đi qua cổng quang thì đồng hồ dừng."
9. **Reading results** says what to look at and what it means: "So a đo được với a lý thuyết đặt
   bên cạnh: hai số phải bằng nhau."
10. **Notices** (an adjustment off) are one or two short sentences: what is wrong, what it does to
    the result.

## Data fields

All optional; an experiment without them still shows a card (its own instruction, a key inferred
from how the step is done), so experiments can adopt them one by one.

| Where                                              | Field                           | Meaning                                                                                                                                                                       |
| -------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `procedure[]`, `workspace.setup[]`, `guideNotes[]` | `key`                           | The chip: `interact` (E), `secondary` (G), `click`, `drag` (left button held), `wheel`, `look` (nothing to press). Setting it also marks the text as written for the card.    |
| same                                               | `why`, `vi.why`                 | The one-line "Why?".                                                                                                                                                          |
| `workspace.setup[]`                                | `target`                        | The workspace piece highlighted for a hand step (slide, turn, adjust); default `place`.                                                                                       |
| `workspace.setup[]`                                | `instruction`, `vi.instruction` | The action, written by the rules above.                                                                                                                                       |
| `procedure[]`                                      | `instruction`, `vi.instruction` | The HUD card's action for that procedure step. A procedure step ticked by a setup step (the assembly) needs no `key`: the card says the apparatus' own next action meanwhile. |

How the card picks its words (`guideCard.ts`):

- Assembly view: a fit or a hand step **with `key`** says its own instruction; fetching, bringing a
  piece over, setting the base down and finishing (plug a lead, tighten a screw) say the generic
  action, which knows where the piece is. A step without `key` falls back to the generic action.
- A piece slid by hand cannot be dragged inside the assembly view (a drag turns the view there): the
  card says "First leave this view (Esc)…" above the action.
- HUD at the bench: the procedure step (n of its total); while that step is the assembly, the
  apparatus' next action.
- Task panel (the wall screen's guide): a setup step, guide note, run or results step with `key`
  is shown as written, without the long generic sentence around it.

Pilots written by this guide: `free-fall`, `inclined-plane` (checked by
`src/content/guideStyle.test.ts`; add an experiment's id there once its texts are rewritten).
