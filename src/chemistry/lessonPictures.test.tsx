import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { setAmine, setAminoAcid } from './amine/store';
import { AminoAcidStage } from './amine/aminoAcidViews';
import { AmineStage } from './amine/views';
import { PH_RANGES } from './aqueous/model';
import { setAqueous } from './aqueous/store';
import { AqueousStage } from './aqueous/views';
import { setCa, setHap } from './derivatives/store';
import { CaBottom, HapBottom, HapStage } from './derivatives/views';
import { setMetal } from './electrochem/metalStore';
import { MetalBottom, MetalStage } from './electrochem/metalViews';
import { setElectrochem } from './electrochem/store';
import { ElectrochemStage } from './electrochem/views';
import { setEster } from './ester/store';
import { EsterBottom } from './ester/views';
import { setIa, setIia, setTm } from './groups/store';
import { IaBottom, IaStage, IiaBottom, IiaStage } from './groups/sblockViews';
import { TmBottom, TmStage } from './groups/transitionViews';
import { MEMBERS } from './hydrocarbons/model';
import { setHc } from './hydrocarbons/store';
import { HcStage } from './hydrocarbons/views';
import { GROUPS } from './organic/model';
import { setOrganic } from './organic/store';
import { OrganicBottom, OrganicStage } from './organic/views';
import { PeriodicStage } from './periodic/PeriodicStage';

// The structure pictures need the RDKit WebAssembly file; no test here looks at them.
vi.mock('./molecule/rdkit', () => ({ inspectSmiles: () => new Promise(() => undefined) }));

/** The stage at 1366 × 768: 808 px wide, the padding taken off. */
const WIDTH = 776;

interface Call {
  op: string;
  args: unknown[];
  lineWidth: number;
}
let calls: Call[] = [];
const texts = () => calls.filter((c) => c.op === 'fillText');
const written = () => texts().map((c) => String(c.args[0]));
const xOf = (text: string) => Number(texts().find((c) => c.args[0] === text)?.args[1]);
const lowestText = () => Math.max(...texts().map((c) => Number(c.args[2])));

/** Draws the element with a canvas that keeps every call, at the given height. */
function draw(element: ReactElement, height = 400) {
  calls = [];
  const state: Record<string, unknown> = { lineWidth: 1, font: '12px sans-serif' };
  const ctx = new Proxy(state, {
    get: (s, op: string) =>
      op in s
        ? s[op]
        : op === 'measureText'
          ? (t: string) => ({ width: t.length * 6 })
          : (...args: unknown[]) => {
              calls.push({ op, args, lineWidth: Number(s.lineWidth) });
            },
    set: (s, key: string, value) => {
      s[key] = value;
      return true;
    },
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
  return render(element);
}

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi', uiMode: 'basic' });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('what the canvases write', () => {
  it('pH scale: every name the marker of the chosen pH crosses is drawn over it', () => {
    setAqueous({ given: 'pH', pH: 7.4 });
    draw(<AqueousStage />);
    const marker = calls.findIndex((c) => c.op === 'stroke' && c.lineWidth === 3);
    expect(marker).toBeGreaterThan(1);
    const markerTop = Number(calls[marker - 2]?.args[1]);
    const before = calls.slice(0, marker).filter((c) => c.op === 'fillText');
    for (const c of before) expect(Number(c.args[2]), String(c.args[0])).toBeLessThan(markerTop);
    expect(texts().length).toBeGreaterThan(before.length);
  });

  it('pH scale: a band keeps its row at every pH, and no name meets another band or name', () => {
    const rows = [1, 3.4, 5, 7, 7.4, 9, 12].map((pH) => {
      setAqueous({ given: 'pH', pH });
      const { unmount } = draw(<AqueousStage />);
      const at = PH_RANGES.map(({ name, low, high }) => {
        const c = texts().find((x) => x.args[0] === name.vi);
        const X = (p: number) => 52 + (p / 14) * (WIDTH - 104);
        const x = Number(c?.args[1]);
        return {
          y: Number(c?.args[2]),
          from: Math.min(x, X(low)),
          to: Math.max(x + name.vi.length * 6, X(high)),
        };
      });
      at.forEach((a, i) => {
        for (const b of at.slice(0, i))
          expect(a.y !== b.y || a.to < b.from || b.to < a.from).toBe(true);
      });
      unmount();
      return at.map((a) => a.y);
    });
    for (const r of rows) expect(r).toEqual(rows[0]);
  });

  it('boiling points of amines: the longest value ends inside the picture', () => {
    for (const locale of ['vi', 'en'] as const) {
      useSettingsStore.setState({ locale });
      setAmine({ tab: 'properties' });
      const { unmount } = draw(<AmineStage />);
      const note = texts().find((c) => / (thơm|aromatic amine)$/.test(String(c.args[0])));
      const end = Number(note?.args[1]) + String(note?.args[0]).length * 6;
      expect(end).toBeLessThanOrEqual(WIDTH);
      unmount();
    }
  });

  it('IR bands: every band has its bond, a group without data says so', () => {
    setOrganic({ tab: 'groups' });
    draw(<OrganicStage />);
    const without = GROUPS.filter((g) => g.ir.length === 0).length;
    expect(without).toBeGreaterThan(0);
    expect(written().filter((t) => t === 'Bảng 10.2 không ghi')).toHaveLength(without);
    for (const g of GROUPS) for (const b of g.ir) expect(written()).toContain(b.bond);
  });

  it('hydrocarbons: the chosen member is ringed on both curves and named with its values', () => {
    setHc({ cls: 'alkane', n: 3 });
    draw(<HcStage />);
    const propane = MEMBERS.find((r) => r.class === 'alkane' && r.carbons === 3);
    expect(calls.filter((c) => c.op === 'arc' && c.args[2] === 8)).toHaveLength(2);
    const shown = (v = NaN) => formatNumber('vi', v);
    expect(written()).toContain(propane?.name);
    expect(written().join(' | ')).toContain(shown(propane?.bp_C));
    expect(written().join(' | ')).toContain(shown(propane?.mp_C));
  });

  it('halogen derivatives, alcohols: a solubility has its unit', () => {
    setHap({ tab: 'compare' });
    draw(<HapStage />);
    expect(written().some((t) => /tan [\d,]+ g\/100 g nước$/.test(t))).toBe(true);
  });

  it('the temperature line: each substance is in the state of its own points at every t°', () => {
    setHc({ cls: 'alkane', temperatureC: 0 });
    draw(<HcStage />);
    // C1–C4 have boiled (butane at −0,5 °C), C5–C10 have melted.
    expect(written().filter((w) => w === 'khí')).toHaveLength(4);
    expect(written().filter((w) => w === 'lỏng')).toHaveLength(6);
    expect(screen.getByText('propane, 0 °C: khí')).toBeInTheDocument();
    cleanup();
    setHap({ tab: 'compare', temperatureC: -30 });
    draw(<HapStage />);
    expect(written().filter((w) => / sôi$/.test(w))).toEqual(['đã sôi', 'chưa sôi', 'chưa sôi']);
    cleanup();
    setAmine({ tab: 'properties', temperatureC: -10 });
    draw(<AmineStage />);
    expect(written().filter((w) => w === 'lỏng')).toHaveLength(6);
    expect(
      written().filter((w) => w === 'rắn'),
      'aniline melts at −6 °C',
    ).toHaveLength(1);
    cleanup();
    setIa({ prop: 'mp', temperatureC: 100 });
    render(<IaStage />);
    expect(screen.getByText('97,8 °C · lỏng')).toBeInTheDocument();
    expect(screen.getByText('180,5 °C · rắn')).toBeInTheDocument();
    expect(screen.getByText('t° = 100 °C')).toBeInTheDocument();
  });

  it('glycine: the ion that moves is named above the strip', () => {
    for (const [pH, form] of [
      [1, 'ion di chuyển là ⁺H₃N–CH₂–COOH'],
      [6, 'chủ yếu là ion lưỡng cực ⁺H₃N–CH₂–COO⁻'],
      // At pH 7 the zwitterion still predominates: only the ion that moves is named.
      [7, 'ion di chuyển là H₂N–CH₂–COO⁻'],
      [12, 'ion di chuyển là H₂N–CH₂–COO⁻'],
    ] as const) {
      setAminoAcid({ tab: 'aminoAcids', pH });
      draw(<AminoAcidStage />);
      expect(
        screen.getByRole('heading', { name: new RegExp(`: ${form.replace('+', '\\+')}$`) }),
      ).toBeInTheDocument();
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it('Galvanic cell: both electrodes are named on the side away from the salt bridge', () => {
    setElectrochem({ tab: 'cell', x: 'Zn', y: 'Cu' });
    draw(<ElectrochemStage />, 324);
    expect(xOf('Zn')).toBeLessThan(WIDTH * 0.28 - 11);
    expect(xOf('Cu')).toBeGreaterThan(WIDTH * 0.72 + 11);
    expect(lowestText()).toBeLessThanOrEqual(324 - 4);
  });

  it('the α rule fits its canvas (electrochem.css: 236 px)', () => {
    setMetal({ tab: 'reactions', metal: 'Fe', reagent: 'acid' });
    draw(<MetalStage />, 236);
    expect(written()).toContain('Fe²⁺');
    expect(lowestText()).toBeLessThanOrEqual(236 - 4);
  });
});

describe('the bottom table belongs to the open tab', () => {
  const text = (el: ReactElement) => {
    const { container } = render(el);
    const s = container.textContent;
    cleanup();
    return s;
  };

  it('metals: E° for the reactions, densities for the physical properties', () => {
    setMetal({ tab: 'reactions' });
    expect(text(<MetalBottom />)).toMatch(/^Bảng 15\.1.*Bán phản ứng/);
    setMetal({ tab: 'physical' });
    const t = text(<MetalBottom />);
    expect(t).toContain('Li0,534nhẹ180,524.2');
    expect(t).toContain('Fe7,86nặng1.53527.2');
    expect(t).not.toContain('Bán phản ứng');
  });

  it('group IA: numbers first, the reaction with water in a table of its own', () => {
    render(<IaBottom />);
    const [numbers, water] = screen.getAllByRole('table');
    expect(numbers).not.toHaveTextContent('Với nước');
    expect(water).toHaveTextContent('Bảng 24.3');
    expect(water).toHaveTextContent('Mẫu kim loại cháy, kèm tiếng nổ nhẹ.tím nhạt');
  });

  it('group IIA and transition metals: one table per tab', () => {
    setIia({ tab: 'trends' });
    expect(text(<IiaBottom />)).toContain('Bảng 25.1, 25.2');
    setIia({ tab: 'solubility' });
    expect(text(<IiaBottom />)).toContain('Bảng 25.3');
    setIia({ tab: 'thermal' });
    expect(text(<IiaBottom />)).toContain('Ca179,2369,5');
    setTm({ tab: 'trends' });
    expect(text(<TmBottom />)).toContain('Bảng 27.1, 27.2');
    setTm({ tab: 'ions' });
    expect(text(<TmBottom />)).toContain('Bảng 27.1');
    setTm({ tab: 'titration' });
    expect(text(<TmBottom />)).toContain('Mn+2, +4, +7');
  });

  it('organic, derivatives, carboxylic acids, esters', () => {
    const differ = (el: ReactElement, tabs: readonly (() => void)[]) => {
      const seen = tabs.map((open) => {
        act(open);
        return text(el);
      });
      expect(new Set(seen).size).toBe(tabs.length);
    };
    differ(<OrganicBottom />, [
      () => {
        setOrganic({ tab: 'groups' });
      },
      () => {
        setOrganic({ tab: 'formula' });
      },
    ]);
    differ(<HapBottom />, [
      () => {
        setHap({ tab: 'compare' });
      },
      () => {
        setHap({ tab: 'alcohols' });
      },
      () => {
        setHap({ tab: 'zaitsev' });
      },
    ]);
    differ(<CaBottom />, [
      () => {
        setCa({ tab: 'compare' });
      },
      () => {
        setCa({ tab: 'series' });
      },
    ]);
    differ(<EsterBottom />, [
      () => {
        setEster({ tab: 'names' });
      },
      () => {
        setEster({ tab: 'reactions' });
      },
      () => {
        setEster({ tab: 'fats' });
      },
    ]);
  });
});

it('ΔrH°298 has real subscripts in the thermal-stability heading', () => {
  setIia({ tab: 'thermal' });
  const { container } = render(<IiaStage />);
  const head = container.querySelector('.groups-view__head');
  expect(head).toHaveTextContent(/^ΔrH°298 của phản ứng/);
  expect([...(head?.querySelectorAll('sub') ?? [])].map((s) => s.textContent)).toEqual([
    'r',
    '298',
  ]);
});

it('the caption of the Be line names the colour the bars have', () => {
  setTm({ tab: 'trends', prop: 'mp' });
  render(<TmStage />);
  expect(screen.getByText(/Thanh màu cam: khó nóng chảy hơn Be/)).toBeInTheDocument();
});

it('periodic table: the colour legend lies in the table, outside the ARIA grid', () => {
  const { container } = render(<PeriodicStage />);
  expect(container.querySelector('.pt__grid > .pt__legend')).not.toBeNull();
  expect(screen.getByRole('grid').querySelector('.pt__legend')).toBeNull();
});
