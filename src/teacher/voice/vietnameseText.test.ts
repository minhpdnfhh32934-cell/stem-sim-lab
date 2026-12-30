import { describe, expect, it } from 'vitest';
import {
  readInteger,
  readLatex,
  readNumber,
  readUnit,
  splitForSpeech,
  toSpeech,
} from './vietnameseText';

describe('Vietnamese numbers', () => {
  it.each([
    ['0', 'không'],
    ['5', 'năm'],
    ['10', 'mười'],
    ['11', 'mười một'],
    ['14', 'mười bốn'],
    ['15', 'mười lăm'],
    ['21', 'hai mươi mốt'],
    ['24', 'hai mươi tư'],
    ['25', 'hai mươi lăm'],
    ['30', 'ba mươi'],
    ['105', 'một trăm linh năm'],
    ['110', 'một trăm mười'],
    ['1000', 'một nghìn'],
    ['1005', 'một nghìn không trăm linh năm'],
    ['2026', 'hai nghìn không trăm hai mươi sáu'],
    ['15000', 'mười lăm nghìn'],
    ['1000000', 'một triệu'],
    ['2500000000', 'hai tỷ năm trăm triệu'],
  ])('%s → %s', (n, words) => {
    expect(readInteger(n)).toBe(words);
  });

  it('reads the decimal comma like a teacher', () => {
    expect(readNumber('9,81')).toBe('chín phẩy tám mốt');
    expect(readNumber('3,14')).toBe('ba phẩy mười bốn');
    expect(readNumber('0,5')).toBe('không phẩy năm');
    expect(readNumber('0,05')).toBe('không phẩy không năm');
    expect(readNumber('9,8')).toBe('chín phẩy tám');
    expect(readNumber('1,4142')).toBe('một phẩy bốn một bốn hai');
    expect(readNumber('-5')).toBe('âm năm');
  });

  it('understands both Vietnamese and English digit grouping', () => {
    expect(readNumber('1.250.000')).toBe('một triệu hai trăm năm mươi nghìn');
    expect(readNumber('1.000')).toBe('một nghìn');
    expect(readNumber('2,5')).toBe('hai phẩy năm');
    expect(readNumber('3.5')).toBe('ba phẩy năm');
    expect(readNumber('1,000,000')).toBe('một triệu');
  });
});

describe('units', () => {
  it.each([
    ['m/s', 'mét trên giây'],
    ['m/s²', 'mét trên giây bình phương'],
    ['m/s^2', 'mét trên giây bình phương'],
    ['km/h', 'ki-lô-mét trên giờ'],
    ['m²', 'mét vuông'],
    ['cm³', 'xen-ti-mét khối'],
    ['kg', 'ki-lô-gam'],
    ['N', 'niu-tơn'],
    ['J/(kg·K)', 'jun trên ki-lô-gam ken-vin'],
    ['g/mol', 'gam trên mol'],
    ['kWh', 'ki-lô-oát giờ'],
    ['°C', 'độ xê'],
    ['Ω', 'ôm'],
    ['s⁻¹', 'giây mũ trừ một'],
  ])('%s → %s', (u, words) => {
    expect(readUnit(u)).toBe(words);
  });

  it('refuses words that are not units', () => {
    expect(readUnit('con')).toBeNull();
    expect(readUnit('xyz')).toBeNull();
  });
});

describe('toSpeech', () => {
  it.each([
    // Stars between operands are multiplication signs, as on the board; marks around words are not.
    ['W = 10*5*0,5 = 25 J', 'W = 10 · 5 · 0,5 = 25 J'],
    ['W = 10 * 5 * 0,5 = 25 J', 'W = 10 · 5 · 0,5 = 25 J'],
    ['v = a * t = 2 * 5 = 10 m/s', 'v = a · t = 2 · 5 = 10 m/s'],
    ['S = π*5*³√8 m²', 'S = π · 5 · ³√8 m²'],
    ['A = 100*cos60°*5 J', 'A = 100 · cos60° · 5 J'],
    ['R = 1,2*10⁻¹⁵ m', 'R = 1,2 · 10⁻¹⁵ m'],
    ['P = 0,5 kg * 9,8 m/s² = 4,9 N', 'P = 0,5 kg · 9,8 m/s² = 4,9 N'],
    ['F = 2 kg*5 m/s²', 'F = 2 kg · 5 m/s²'],
    ['n = 2 M * 0.05 L', 'n = 2 M · 0.05 L'],
    ['M = 5 N*m', 'M = 5 N·m'],
    ['F = 2 kg*a, P = 60 kg*g', 'F = 2 kg · a, P = 60 kg · g'],
    ['A = 5 N*cm, 2 kW*h, 2 kg*h', 'A = 5 N·cm, 2 kW·h, 2 kg · h'],
    ['P: AaBb * AaBb', 'P: AaBb · AaBb'],
    ['* Khối lượng 2 kg * Gia tốc 3 m/s²', 'Khối lượng 2 kg Gia tốc 3 m/s²'],
    ['**20**-25 °C (**≈ 293** K)', '20-25 °C (≈ 293 K)'],
    ['Đại lượng *vận tốc*(m/s)', 'Đại lượng vận tốc(m/s)'],
    ['Vật *đứng yên* trên bàn', 'Vật đứng yên trên bàn'],
    ['Lực **F** và *v*(t)', 'Lực F và v(t)'],
    ['2**3 = 8', '2^3 = 8'],
    ['E = m*c**2', 'E = m·c^2'],
    ['Khoảng **5**-10 m', 'Khoảng 5-10 m'],
    ['**Đáp án: 10**3 m**', 'Đáp án: 10^3 m'],
    ['Ba bước: * Tính gia tốc * Tính lực', 'Ba bước: Tính gia tốc Tính lực'],
    ['Đặc điểm: * Có màng nhân * Có ti thể', 'Đặc điểm: Có màng nhân Có ti thể'],
    ['m = n * Mr với n là số mol', 'm = n · Mr với n là số mol'],
    ['Nhiệt độ là**20 °C**-25 °C', 'Nhiệt độ là20 °C-25 °C'],
    ['Cho: * F = 10 N * Độ dài l = 3 m', 'Cho: F = 10 N Độ dài l = 3 m'],
    ['x = 2 * Δt và W = 3 * Wđ khi C = 2 * π r', 'x = 2 · Δt và W = 3 · Wđ khi C = 2 · π r'],
    ['Vận tốc đầu *v*<sub>0</sub> = 5 m/s', 'Vận tốc đầu v_0 = 5 m/s'],
    ['*v*<sup>2</sup> = 25', 'v^2 = 25'],
    ['Dài khoảng**5**-10 m.', 'Dài khoảng5-10 m.'],
    // Bold glued to a word, never a power.
    ['Ta có**2 + 3**-4 = 1', 'Ta có 2 + 3-4 = 1'],
    ['Dài khoảng**5 đến 6**-10 m.', 'Dài khoảng 5 đến 6-10 m.'],
    ['sin**2 x + cos**2 x = 1', 'sin^2 x + cos^2 x = 1'],
    ['**Đáp số**: 3**2 = 9', 'Đáp số: 3^2 = 9'],
    ['**Đáp án: x**2**', 'Đáp án: x^2'],
    ['**S = x**2 + y**2** nhé', 'S = x^2 + y^2 nhé'],
    ['**S = (a+b)**2**', 'S = (a+b)^2'],
    ['Vậy**x = 2**3 = 8**', 'Vậyx = 2^3 = 8'],
    [
      '| Kích thước | * 1-5 μm<br>* Không có màng nhân |',
      '| Kích thước | 1-5 μm Không có màng nhân |',
    ],
    ['| Công thức | * v = s/t<br>* a = Δv/Δt |', '| Công thức | v = s/t a = Δv/Δt |'],
  ])('reads %s like %s', (stars, plain) => {
    expect(toSpeech(stars)).toBe(toSpeech(plain));
  });

  it('keeps the unit and the whole number on both sides of a star', () => {
    expect(toSpeech('A = 10 N * 0,5 m')).toBe('a bằng mười niu-tơn nhân không phẩy năm mét');
    expect(toSpeech('2**0.5')).toBe('hai mũ không phẩy năm');
    expect(toSpeech('10^-4,7')).toBe('mười mũ trừ bốn phẩy bảy');
    expect(toSpeech('$10^{-4{,}7}$')).toBe('mười mũ trừ bốn phẩy bảy');
    expect(toSpeech('$e^{-1.5t}$')).toContain('mũ trừ một phẩy năm tê');
  });

  it('never takes the next factor or power into an exponent', () => {
    expect(toSpeech('2^2.10.60')).not.toContain('phẩy');
    expect(toSpeech('9.10^9.2.10^-6')).not.toContain('phẩy');
    expect(toSpeech('các số 10^2,10^3,10^4')).not.toContain('phẩy');
    expect(toSpeech('2.10^5,3.10^6')).not.toContain('phẩy');
    expect(toSpeech('10^2,10³ và 3^2,4²')).not.toContain('phẩy');
    expect(toSpeech('f(x) = x^2,0 < x < 5')).not.toContain('phẩy');
    expect(toSpeech('Vì 10^-4,7 > 10^-7 nên')).toContain('phẩy bảy');
    expect(toSpeech('e^0.5 > 1')).toContain('phẩy năm');
    expect(toSpeech('vmax**2 = 10**3')).toContain('mười mũ ba');
    expect(toSpeech('Wđ**2 = 10**3')).toContain('mười mũ ba');
    expect(toSpeech('x^2,2.y^2 và 10^0.3.10^2')).not.toContain('phẩy');
    expect(toSpeech('10^-4,7. Vậy')).toContain('phẩy bảy');
  });

  it.each([
    'x/2',
    '2x',
    '2 x',
    'x + 1',
    '3 − x',
    '|x|',
    '√x',
    '(x + 1)/2',
    '2 sin x',
    'Δt',
    'v_0/2',
    '[H+]',
  ])('a power, then where it holds: "x^2,1 < %s < 3" has no decimal exponent', (inside) => {
    for (const domain of [`1 < ${inside} < 3`, `3 ≥ ${inside} ≥ 1`, `0 < ${inside}`])
      expect(toSpeech(`f(x) = x^2,${domain}`)).toBe(toSpeech(`f(x) = x^2, ${domain}`));
  });

  it.each([
    '10^-7',
    '1,8·10^-5',
    '1,8 x 10^-5',
    '10^-2 M',
    '10^-7 > 10^-9',
    '10^-7 nên môi trường axit (pH < 7)',
    '2 + 3',
    '3·2 − 1',
    'x > 10^-9',
    '5 g',
  ])(
    'a comparison that starts with a power of a number keeps its exponent: "10^-4,7 > %s"',
    (o) => {
      expect(toSpeech(`Vì 10^-4,7 > ${o}`)).toContain('mười mũ trừ bốn phẩy bảy lớn hơn');
    },
  );

  it('a power compared with numbers only keeps its decimal exponent', () => {
    for (const s of ['x^2,5 > 2 + 3', 'x^2,5 > 3·2 − 1', 'x^2,5 > 8 khi x > 4'])
      expect(toSpeech(s)).toContain('mũ hai phẩy năm lớn hơn');
    // A function that ends in a power of a number still has its domain after the comma.
    for (const [f, domain] of [
      ['x + 2^2', '1 < x < 3'],
      ['2^2', '1 < x < 3'],
      ['x^2', '1 < 2 + 3 (x + 1)'],
      ['x^2', '0 < 2 sin(2x)'],
      ['x^2', '1 ≤ 2 α'],
      ['2x^3', '5 > 3 R²'],
    ] as const)
      expect(toSpeech(`f(x) = ${f},${domain}`)).toBe(toSpeech(`f(x) = ${f}, ${domain}`));
    // Every piece of a function has one (0.13.1 read "two to the power 3.1").
    for (const [head, domain] of [
      ['f(x) = x^2, 0 < x < 1; 2^3', '1 < x < 2'],
      ['f(x) = x^2, 0 < x < 1; 2^3, 1 < x < 2; 3^2', '2 < x < 4'],
      ['y = x^2, 0.5 < x < 1.5 và 2^3', '2 ≤ x ≤ 3'],
    ] as const)
      expect(toSpeech(`${head},${domain}`.replaceAll(', ', ','))).toBe(
        toSpeech(`${head}, ${domain}`),
      );
    for (const range of ['f(x) = x^2; 10^-4,7 < x < 10^-3', '10^-5,2 < x < 1; 10^-4,7 < y < 1'])
      expect(toSpeech(range)).toContain('mười mũ trừ bốn phẩy bảy nhỏ hơn');
    const long = `x^2,5 > ${'10·'.repeat(3000)}x`;
    const from = performance.now();
    toSpeech(long);
    expect(performance.now() - from).toBeLessThan(2000);
  });

  it('reads a physics sentence with numbers, units and a symbol', () => {
    expect(toSpeech('Gia tốc rơi tự do g = 9,81 m/s².')).toBe(
      'Gia tốc rơi tự do gờ bằng chín phẩy tám mốt mét trên giây bình phương.',
    );
    expect(toSpeech('Vận tốc v0 = 20 m/s, sau 2 s.')).toBe(
      'Vận tốc vê không bằng hai mươi mét trên giây, sau hai giây.',
    );
  });

  it('keeps Vietnamese words that only look like units', () => {
    expect(toSpeech('Sau 2 giờ, xe đi được 3 con dốc.')).toBe(
      'Sau hai giờ, xe đi được ba con dốc.',
    );
    expect(toSpeech('Ta có: Ba vật cùng rơi.')).toBe('Ta có: Ba vật cùng rơi.');
  });

  it('reads plain formulas and LaTeX', () => {
    expect(toSpeech('F = m·a')).toBe('ép bằng mờ nhân a');
    expect(toSpeech('$W_d = \\frac{1}{2}mv^2$')).toBe(
      'vê kép đê bằng một phần hai mờ vê bình phương',
    );
    expect(toSpeech('$v = \\sqrt{2gh}$')).toBe('vê bằng căn bậc hai của hai gờ hát');
    expect(toSpeech('$\\Delta t = 0{,}5\\,\\text{s}$')).toBe('đen-ta tê bằng không phẩy năm giây');
    expect(toSpeech('$g = 9{,}81\\,\\text{m/s}^2$')).toBe(
      'gờ bằng chín phẩy tám mốt mét trên giây bình phương',
    );
    expect(toSpeech('$\\vec{F}$')).toBe('véc-tơ ép');
  });

  it('reads powers of ten and scientific notation', () => {
    expect(toSpeech('c = 3 × 10^8 m/s')).toBe('xê bằng ba nhân mười mũ tám mét trên giây');
    // The Vietnamese dot before a power of ten is a multiplication, never a decimal point.
    expect(toSpeech('N_A = 6,02.10²³')).toBe(
      'nờ a bằng sáu phẩy không hai nhân mười mũ hai mươi ba',
    );
    expect(toSpeech('q = 1,6 × 10⁻¹⁹ C')).toBe(
      'quy bằng một phẩy sáu nhân mười mũ trừ mười chín cu-lông',
    );
  });

  it('reads chemistry formulas, coefficients, charges and reactions', () => {
    expect(toSpeech('H₂O')).toBe('hát hai ô');
    expect(toSpeech('2H2 + O2 → 2H2O')).toBe('hai hát hai cộng ô hai tạo thành hai hát hai ô');
    expect(toSpeech('NaCl tan trong nước')).toBe('nờ a xê lờ tan trong nước');
    expect(toSpeech('ion SO₄²⁻')).toBe('ion ét ô bốn hai trừ');
    expect(toSpeech('Fe³⁺')).toBe('ép e ba cộng');
  });

  it('reads Greek letters, percents, angles and dates', () => {
    expect(toSpeech('góc α = 30°')).toBe('góc an-pha bằng ba mươi độ');
    expect(toSpeech('hiệu suất 85%')).toBe('hiệu suất tám mươi lăm phần trăm');
    expect(toSpeech('ngày 12/10/2026')).toBe(
      'ngày mười hai tháng mười năm hai nghìn không trăm hai mươi sáu',
    );
    expect(toSpeech('lấy 1/2 cốc')).toBe('lấy một phần hai cốc');
  });

  it('cleans markdown and keeps headings as sentences', () => {
    expect(toSpeech('### Bước 1:\n**Đậm** và *nghiêng*\n- ý một')).toBe(
      'Bước một.\nĐậm và nghiêng\ný một',
    );
    expect(toSpeech('```python\nprint(1)\n```')).toBe('(đoạn mã trong tin nhắn)');
    expect(toSpeech('Xem [hình](http://x) và SGK')).toBe('Xem hình và sách giáo khoa');
  });

  it('removes known tags only: a comparison without spaces is read, not dropped', () => {
    expect(toSpeech('Ta có x<y khi y>0.')).toBe('Ta có ích nhỏ hơn i khi i lớn hơn không.');
    expect(toSpeech('a<b and c>d')).toBe('a nhỏ hơn bê and xê lớn hơn đê');
    expect(toSpeech('<b>Gia tốc</b> của nước H<sub>2</sub>O<br/>là gì')).toBe(
      'Gia tốc của nước hát hai ô là gì',
    );
  });

  it('never leaves raw digits or LaTeX for the voice', () => {
    const out = toSpeech(
      'Ta có $a = \\frac{F}{m} = \\frac{10}{2} = 5\\,\\text{m/s}^2$, tức là 5 m/s² (theo SGK).',
    );
    expect(out).not.toMatch(/[\d\\{}$^]/);
  });
});

describe('formulas a teacher reads aloud (0.7 fixes)', () => {
  it.each([
    // Letters glued to a coefficient are a product of symbols, not a unit (gram-hours, milligrams).
    ['v = √(2gh)', 'vê bằng căn bậc hai của (hai gờ hát)'],
    ['v = sqrt(2gh)', 'vê bằng căn bậc hai của (hai gờ hát)'],
    ['F = 2mg', 'ép bằng hai mờ gờ'],
    ['W = 2mgh', 'vê kép bằng hai mờ gờ hát'],
    // A real unit glued to its number stays a unit.
    ['Uống 500mg vitamin C', 'Uống năm trăm mi-li-gam vitamin xê'],
    ['m = 2kg', 'mờ bằng hai ki-lô-gam'],
    // A dash between two numbers is a range ("đến"); a spaced minus in an equation stays "trừ".
    [
      'Enzyme hoạt động mạnh nhất ở 35–40 °C',
      'Enzyme hoạt động mạnh nhất ở ba mươi lăm đến bốn mươi độ xê',
    ],
    ['pH 6-8', 'pê hát sáu đến tám'],
    ['Tế bào dài 10–20 µm', 'Tế bào dài mười đến hai mươi mi-crô-mét'],
    ['5 - 3 = 2', 'năm trừ ba bằng hai'],
    ['5-3 = 2', 'năm trừ ba bằng hai'],
    // A dot decimal with a leading zero is never grouped thousands.
    ['0.125 s', 'không phẩy một hai năm giây'],
    ['x = 0.250', 'ích bằng không phẩy hai năm không'],
    // A unit power written as a plain digit.
    ['V = 1 m3', 'vê bằng một mét khối'],
    ['D = 1000 kg/m3', 'đê bằng một nghìn ki-lô-gam trên mét khối'],
    ['p = 10 N/m2', 'pê bằng mười niu-tơn trên mét vuông'],
    ['a = 2 m/s2', 'a bằng hai mét trên giây bình phương'],
    // …but an index of a symbol used as such stays an index.
    ['m1 = 2 m2', 'mờ một bằng hai mờ hai'],
    // An unspaced plus after a power.
    ['x²+y²', 'ích bình phương cộng i bình phương'],
    ['a²+b²=c²', 'a bình phương cộng bê bình phương bằng xê bình phương'],
    ['x^2+y^2', 'ích bình phương cộng i bình phương'],
    // DNA strand direction (reading to confirm, DATA_REVIEW).
    ["Mạch ADN chạy theo chiều 5' → 3'", 'Mạch a đê nờ chạy theo chiều năm phẩy đến ba phẩy'],
    ["$5' \\to 3'$", 'năm phẩy đến ba phẩy'],
    ["đầu 3' của mạch", 'đầu ba phẩy của mạch'],
  ])('%s → %s', (text, reading) => {
    expect(toSpeech(text)).toBe(reading);
  });

  it('reads a leading-zero dot decimal as a decimal', () => {
    expect(readNumber('0.125')).toBe('không phẩy một hai năm');
    expect(readNumber('0.500')).toBe('không phẩy năm không không');
  });
});

describe('splitForSpeech', () => {
  it('cuts into phrases with longer pauses between paragraphs than sentences', () => {
    const chunks = splitForSpeech('Câu một. Câu hai!\nĐoạn mới: ý đầu; ý sau');
    expect(chunks.map((c) => c.text)).toEqual([
      'Câu một.',
      'Câu hai!',
      'Đoạn mới:',
      'ý đầu;',
      'ý sau',
    ]);
    const [a, b, c, d, e] = chunks;
    expect(b?.pauseMs).toBeGreaterThan(a?.pauseMs ?? 0);
    expect(c?.pauseMs).toBeLessThan(a?.pauseMs ?? 0);
    expect(d?.pauseMs).toBeGreaterThan(0);
    expect(e?.pauseMs).toBe(0);
  });

  it('splits very long sentences at commas, never over the limit', () => {
    const long = Array.from({ length: 30 }, (_, i) => `phần ${String(i)}`).join(', ');
    const chunks = splitForSpeech(long, 60);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.text.length <= 60)).toBe(true);
  });
});

describe('readLatex', () => {
  it('separates products of single letters but keeps words', () => {
    expect(readLatex('mv').trim()).toBe('mờ vê');
    expect(readLatex('v_{max}').replace(/\s+/g, ' ').trim()).toBe('vê cực đại');
  });
});
