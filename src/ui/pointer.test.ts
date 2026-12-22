import { describe, expect, it } from 'vitest';
import { touchWords } from './pointer';

describe('touchWords: a 3D hint for a finger (08/12/2026)', () => {
  it('pinches instead of scrolling and taps instead of clicking, in both languages', () => {
    expect(
      touchWords({
        vi: 'Kéo để xoay, cuộn để phóng to; bấm vào một bộ phận để xem tên.',
        en: 'Drag to rotate, scroll to zoom; click a part to see its name. Click again.',
      }),
    ).toEqual({
      vi: 'Kéo để xoay, chụm hai ngón để phóng to; bấm vào một bộ phận để xem tên.',
      en: 'Drag to rotate, pinch to zoom; tap a part to see its name. Tap again.',
    });
  });

  it('leaves a text without mouse words alone', () => {
    const text = { vi: 'Hết — bấm Phát để xem lại.', en: 'Done — press Play to watch again.' };
    expect(touchWords(text)).toEqual(text);
  });
});
