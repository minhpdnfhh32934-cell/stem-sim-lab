import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import raw from '../../../data/elements.json';
import { ElementDetails } from './ElementDetails';
import { usePeriodicStore } from './store';

afterEach(() => {
  cleanup();
});

describe('ElementDetails source line (#192)', () => {
  it('names the mendeleev version the data was generated with', () => {
    // "mendeleev 1.3.0 (L. M. Mentel): …" as written by scripts/data/gen_elements.py.
    const [name, version] = raw.source.citation.split(' ');
    expect(name).toBe('mendeleev');
    expect(version).toMatch(/^\d+\.\d+/);
    const { container } = render(<ElementDetails />);
    const line = container.querySelector('.el-card__source')?.textContent ?? '';
    expect(line).toContain(`mendeleev ${version ?? ''} `);
  });
});

describe('ElementDetails Aufbau exception (#402: a finger has no hover)', () => {
  afterEach(() => {
    usePeriodicStore.setState({ selected: 6 });
  });

  it('writes the note out for chromium, not only in a tooltip', () => {
    usePeriodicStore.setState({ selected: 24 });
    const { container } = render(<ElementDetails />);
    expect(container.querySelector('.el-card__note')?.textContent).toContain(
      'Cấu hình thực nghiệm khác với dự đoán theo quy tắc Aufbau',
    );
  });

  it('darmstadtium: the configuration is from theory, never called measured', () => {
    usePeriodicStore.setState({ selected: 110 });
    const { container } = render(<ElementDetails />);
    const note = container.querySelector('.el-card__note')?.textContent;
    expect(note).toContain('tính theo lý thuyết');
    expect(note).not.toContain('thực nghiệm');
  });

  it('has no note for carbon', () => {
    const { container } = render(<ElementDetails />);
    expect(container.querySelector('.el-card__note')).toBeNull();
  });
});
