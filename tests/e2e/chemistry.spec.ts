import { expect, test, type Page } from '@playwright/test';
import { openingRunOver, openLab, timeBar } from './nav';

const TOPICS = [
  'Thành phần của nguyên tử',
  'Nguyên tố hóa học và đồng vị',
  'Bảng tuần hoàn',
  'Oxide và hydroxide trong chu kì 3',
  'Cấu hình electron',
  'Mô hình Bohr',
  'Hình dạng orbital',
  'Phân tử 3D',
  'Hình học phân tử (VSEPR)',
  'Độ phân cực liên kết',
  'Thư viện phản ứng đã kiểm chứng',
  'Cân bằng phương trình',
  'Phản ứng oxi hóa – khử',
  'Biến thiên enthalpy của phản ứng',
  'Thuyết va chạm',
  'Phân bố Maxwell–Boltzmann',
  'Cân bằng hóa học & Le Chatelier',
  'Cân bằng trong dung dịch nước',
  'Chuẩn độ acid – base',
  'Nitrogen và sulfur',
  'Nhóm chức, công thức phân tử, đồng phân',
  'Tách biệt và tinh chế hợp chất hữu cơ',
  'Alkane, alkene, alkyne, arene',
  'Dẫn xuất halogen, alcohol, phenol',
  'Hợp chất carbonyl, carboxylic acid',
  'Nhóm halogen',
  'Hydrogen halide · Muối halide',
  'Tinh thể kim loại và NaCl',
  'Ester và chất béo',
  'Xà phòng và chất giặt rửa',
  'Carbohydrate. Glucose và fructose',
  'Saccharose và maltose',
  'Tinh bột và cellulose',
  'Amine',
  'Amino acid và peptide',
  'Protein và enzyme',
  'Đại cương về polymer',
  'Vật liệu polymer',
  'Thế điện cực và nguồn điện hóa học',
  'Điện phân',
  'Tính chất vật lí và tính chất hóa học của kim loại',
  'Kim loại trong tự nhiên và phương pháp tách kim loại',
  'Hợp kim',
  'Sự ăn mòn kim loại',
  'Nguyên tố nhóm IA',
  'Nguyên tố nhóm IIA',
  'Đại cương về kim loại chuyển tiếp dãy thứ nhất',
  'Sơ lược về phức chất',
  'Một số tính chất và ứng dụng của phức chất',
  'Quy tắc octet',
  'Liên kết ion',
  'Liên kết cộng hóa trị',
  'Liên kết hydrogen và tương tác van der Waals',
];

async function openChemistry(page: Page) {
  await openLab(page);
  await page.getByRole('radio', { name: 'Hóa học' }).click();
}

test('every chemistry topic opens without errors and publishes a Science Card', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openChemistry(page);
  for (const name of TOPICS) {
    await page.getByRole('button', { name, exact: true }).click();
    // Each topic is a lazy module the dev server compiles on first use.
    await expect(page.locator('.science-card')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);
  }
  expect(errors).toEqual([]);
});

test('electron configuration shows the Cr exception from the data table', async ({ page }) => {
  await openChemistry(page);
  await page.getByRole('button', { name: 'Cấu hình electron', exact: true }).click();
  await page.getByLabel('Nguyên tố').selectOption('24');
  await expect(page.getByText('[Ar] 3d⁵ 4s¹').first()).toBeVisible();
  await expect(page.getByText(/Ngoại lệ/)).toBeVisible();
});

test('balancer: balances, and warns for reactions outside the library', async ({ page }) => {
  await openChemistry(page);
  await page.getByRole('button', { name: 'Cân bằng phương trình', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Nhập phương trình' });
  await input.fill('Al + O2 -> Al2O3');
  await expect(page.getByText('4Al + 3O₂ → 2Al₂O₃')).toBeVisible();
  await expect(page.getByText(/chưa có trong cơ sở dữ liệu đã kiểm chứng/)).toBeVisible();
  await input.fill('CH4 + O2 -> CO2 + H2O');
  await expect(page.getByText(/Có trong thư viện đã kiểm chứng/)).toBeVisible();
  await input.fill('H2O -> H2O2');
  await expect(page.getByText(/Không thể cân bằng/)).toBeVisible();
});

test('reaction mechanism: stepping shows bond changes and the illustrative label', async ({
  page,
}) => {
  await openChemistry(page);
  await page.getByRole('button', { name: 'Thư viện phản ứng đã kiểm chứng', exact: true }).click();
  await page.getByRole('option', { name: /SN2/ }).click();
  await expect(page.getByText('Đứt: C1–Br2', { exact: true })).toBeVisible();
  await timeBar(page).slider.fill('0.5');
  await expect(
    page
      .locator('.rx-status')
      .getByText('Chuyển tiếp minh họa — không phải quỹ đạo nguyên tử thực'),
  ).toBeVisible();
});

test('3D molecule: picking atoms measures the H–O–H angle of water', async ({ page }) => {
  await openChemistry(page);
  await page.getByRole('button', { name: 'Hình học phân tử (VSEPR)', exact: true }).click();
  await page.getByRole('button', { name: 'H₂O', exact: true }).click();
  await expect(page.getByText('AX₂E₂')).toBeVisible();
  await expect(page.getByText('Gấp khúc (chữ V)')).toBeVisible();
});

test('unknown SMILES: RDKit checks it and shows 2D only, with a warning', async ({ page }) => {
  await openChemistry(page);
  await page.getByRole('button', { name: 'Phân tử 3D', exact: true }).click();
  await page.getByRole('searchbox', { name: /Tìm phân tử/ }).fill('CC(C)CC(=O)O');
  await expect(
    page.getByText(/chưa có trong thư viện đã kiểm chứng — chỉ hiển thị cấu trúc 2D/),
  ).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/C₅H₁₀O₂/)).toBeVisible();
});

test('titration: dragging the NaOH volume changes the pH and the indicator, fits 1366×768', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openChemistry(page);
  await page.getByRole('button', { name: 'Chuẩn độ acid – base', exact: true }).click();
  const readout = page.locator('.tit-readout');
  await expect(readout).toBeVisible({ timeout: 20_000 });
  await openingRunOver(page);
  await page.getByRole('slider', { name: /Thể tích NaOH/ }).fill('0');
  await expect(readout.getByText('1,00', { exact: true })).toBeVisible();
  await expect(readout.getByText(/không màu/)).toBeVisible();
  await page.getByRole('slider', { name: /Thể tích NaOH/ }).fill('12');
  await expect(readout.getByText(/hồng tím/)).toBeVisible();
  await expect(readout.getByText(/NaOH dư/)).toBeVisible();
  await expect(page.getByText('Hình và màu minh họa, không theo tỉ lệ')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('equilibrium: the energy diagram follows Eₐ and is labelled qualitative, fits 1366×768', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openChemistry(page);
  await page.getByRole('button', { name: 'Cân bằng hóa học & Le Chatelier', exact: true }).click();
  const diagram = page.getByRole('img', { name: /Giản đồ năng lượng/ });
  await expect(diagram).toHaveAttribute('aria-label', /ΔH = −20 kJ\/mol \(tỏa nhiệt\)/, {
    timeout: 20_000,
  });
  await expect(page.getByText('Hình dạng đường cong: minh họa định tính')).toBeVisible();
  await page.getByLabel('Eₐ thuận (kJ/mol)').fill('80');
  await expect(diagram).toHaveAttribute('aria-label', /ΔH = 10 kJ\/mol \(thu nhiệt\)/);
  await expect(page.getByText(/ΔH = Eₐ\(thuận\) − Eₐ\(nghịch\) = 10 kJ\/mol/)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('periodic table: the last row stands above the time bar, the legend clear of the group numbers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    const key = 'stemsim.settings';
    const saved = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":3}') as {
      state: object;
    };
    localStorage.setItem(
      key,
      JSON.stringify({ ...saved, state: { ...saved.state, locale: 'en' } }),
    );
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Virtual Lab/ }).click();
  await page.getByRole('radio', { name: 'Chemistry' }).click();
  await page.getByRole('button', { name: /^Periodic table/ }).click();
  const legend = page.locator('.pt__legend');
  await expect(legend).toBeVisible({ timeout: 20_000 });
  // The app is drawn in Windows' Segoe UI; the fallback of the Linux runner is far wider and breaks the
  // lines above the table. Arial has the same widths on both (Liberation Sans on Linux).
  await page.addStyleTag({ content: ':root { --font-sans: Arial, sans-serif !important; }' });
  const { last, bar, touching } = await page.evaluate(() => {
    /** The boxes of its lines of text: 16 px high around signs of about 9 px. */
    const lines = (e: Element) => {
      const range = document.createRange();
      const words = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      const all: DOMRect[] = [];
      while (words.nextNode()) {
        range.selectNodeContents(words.currentNode);
        all.push(...range.getClientRects());
      }
      return all;
    };
    const numbers = [...document.querySelectorAll('.pt *')]
      .filter((e) => !e.children.length && /^([3-9]|1[0-2])$/.test(e.textContent.trim()))
      .flatMap(lines);
    const top = Math.min(...numbers.map((n) => n.top));
    const names = [...document.querySelectorAll('.pt__legend-item')].flatMap(lines);
    const lr = [...document.querySelectorAll('main button')].find((e) =>
      /103\s*Lr/.test(e.textContent),
    );
    return {
      last: lr?.getBoundingClientRect().bottom ?? Infinity,
      bar: document.querySelector('input[type="range"]')?.getBoundingClientRect().top ?? 0,
      touching: Math.max(
        ...numbers
          .filter((n) => n.top < top + 4)
          .flatMap((n) =>
            names
              .filter((a) => a.left < n.right && a.right > n.left && a.bottom > n.top)
              .map((a) => n.bottom - a.top),
          ),
      ),
    };
  });
  expect(last).toBeLessThanOrEqual(bar);
  expect(touching).toBeLessThan(3);
});
