import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { crystalAt, crystalClock, crystalStory } from './clock';
import { countLine } from './count';
import { CRYSTALS, sitesByTerm, unitCell, type CrystalId, type SiteKind } from './lattice';
import { crystalStructure } from './modules';
import { selectCrystal, useCrystalStore } from './store';
import { CrystalPanel } from './views';

afterEach(() => {
  act(() => {
    useCrystalStore.setState({ id: 'bcc' });
  });
});

describe('crystal panel (#54 item 8)', () => {
  it('shows the counts the textbook way, the coordination and the packing fraction', () => {
    const { container } = render(<CrystalPanel />);
    expect(screen.getByRole('radio', { name: 'Tâm khối' })).toBeChecked();
    expect(container).toHaveTextContent('8 × 1/8 + 1 = 2 nguyên tử kim loại');
    expect(container).toHaveTextContent('Số phối trí8');
    expect(container).toHaveTextContent('68,0 %');
    fireEvent.click(screen.getByRole('radio', { name: 'NaCl' }));
    expect(container).toHaveTextContent('12 × 1/4 + 1 = 4 ion Na⁺');
    expect(container).toHaveTextContent('8 × 1/8 + 6 × 1/2 = 4 ion Cl⁻');
    expect(container).toHaveTextContent('6 : 6');
    expect(container).toHaveTextContent('cần bán kính hai ion');
    fireEvent.click(screen.getByRole('radio', { name: 'Lục phương' }));
    expect(container).toHaveTextContent('12 × 1/6 + 2 × 1/2 + 3 = 6');
    expect(container).toHaveTextContent('74,0 %');
  });

  it('a saved file with an unknown structure is ignored', () => {
    selectCrystal('diamond');
    expect(useCrystalStore.getState().id).toBe('bcc');
    selectCrystal('fcc');
    expect(useCrystalStore.getState().id).toBe('fcc');
  });

  it('the count adds up term by term with the particles shown, and a choice shows it whole', () => {
    const line = (id: CrystalId, course: number | null, kind: SiteKind = 'M') =>
      countLine(id, kind, Math.floor(crystalAt(id, course).shown + 1e-9));
    expect([0, 0.5, 1, 2, 3].map((c) => line('bcc', c))).toEqual([
      '0',
      '4 × 1/8 = 1/2',
      '8 × 1/8 = 1',
      '8 × 1/8 + 1 = 2',
      '8 × 1/8 + 1 = 2',
    ]);
    expect(line('hcp', 1.5)).toBe('12 × 1/6 + 1 × 1/2 = 5/2');
    expect(line('nacl', 2, 'Na')).toBe('0');
    for (const id of CRYSTALS) {
      const n = crystalStory(id).length;
      expect(crystalAt(id, n - 1)).toEqual({ shown: unitCell(id).sites.length, cut: 0 });
      expect(crystalAt(id, null)).toEqual({ shown: unitCell(id).sites.length, cut: 1 });
      expect(sitesByTerm(unitCell(id))).toHaveLength(unitCell(id).sites.length);
      for (const s of crystalStory(id)) expect(s.text.vi).not.toContain(' : ');
    }
    act(() => {
      crystalClock.seek(0.5);
    });
    expect(useCrystalStore.getState().course).toBe(0.5);
    expect(crystalStructure.state?.get()).toEqual({ id: 'bcc' });
    act(() => {
      selectCrystal('nacl');
    });
    expect(useCrystalStore.getState()).toMatchObject({ id: 'nacl', course: null });
  });
});
