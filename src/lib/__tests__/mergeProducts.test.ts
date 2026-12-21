import { describe, expect, it } from 'vitest';
import { mergeCogsRows, mergeProfitRows, reportProductId } from '../profit';

// 0185: Mầm Sáng Trí Tuệ (cu) gộp vào Mầm Lành Trí Tuệ (moi) khi báo cáo theo món
const products = [
  { id: 'cu', merged_into: 'moi' },
  { id: 'moi', merged_into: null },
  { id: 'khac' }
];
const target = (pid: string) => reportProductId(products, pid);

describe('reportProductId', () => {
  it('món đã gộp trả về món đích, món khác giữ nguyên', () => {
    expect(target('cu')).toBe('moi');
    expect(target('moi')).toBe('moi');
    expect(target('khac')).toBe('khac');
    expect(target('khong-co')).toBe('khong-co');
    expect(reportProductId(undefined, 'cu')).toBe('cu');
  });
  it('không lặp vô hạn khi dữ liệu trỏ vòng', () => {
    expect(reportProductId([{ id: 'a', merged_into: 'b' }, { id: 'b', merged_into: 'a' }], 'a')).toBe('a');
  });
});

describe('mergeProfitRows', () => {
  const detail = (total: number) => ({ total });
  it('cộng số chai, doanh thu, giá vốn cùng loại chai; chi phí một chai theo món đích', () => {
    const rows = mergeProfitRows([
      { product_id: 'cu', container: 'chai', qty: 2, revenue: 50000, cogs: 20000, detail: detail(1) },
      { product_id: 'moi', container: 'chai', qty: 3, revenue: 75000, cogs: 30000, detail: detail(2) },
      { product_id: 'cu', container: 'coc', qty: 1, revenue: 25000, cogs: null, detail: null },
      { product_id: 'khac', container: 'chai', qty: 1, revenue: 15000, cogs: 5000, detail: detail(3) }
    ], target);
    expect(rows).toEqual([
      { product_id: 'moi', container: 'chai', qty: 5, revenue: 125000, cogs: 50000, detail: detail(2) },
      { product_id: 'moi', container: 'coc', qty: 1, revenue: 25000, cogs: null, detail: null },
      { product_id: 'khac', container: 'chai', qty: 1, revenue: 15000, cogs: 5000, detail: detail(3) }
    ]);
  });
  it('tổng doanh thu và số chai không đổi sau khi gộp', () => {
    const src = [
      { product_id: 'moi', container: 'chai', qty: 4, revenue: 100000, cogs: 1, detail: null },
      { product_id: 'cu', container: 'chai', qty: 6, revenue: 155000, cogs: 2, detail: null }
    ];
    const out = mergeProfitRows(src, target);
    expect(out.reduce((s, r) => s + r.revenue, 0)).toBe(255000);
    expect(out.reduce((s, r) => s + r.qty, 0)).toBe(10);
    expect(out).toHaveLength(1);
  });
});

describe('mergeCogsRows', () => {
  it('cộng phần, tiền, nối các mức giá theo ngày', () => {
    const rows = mergeCogsRows([
      { product_id: 'moi', container: 'chai', custom: false, qty: 3, amount: 30000, segments: [{ unit: 10000, qty: 3, less: false, first: '2026-12-10', last: '2026-12-20' }] },
      { product_id: 'cu', container: 'chai', custom: false, qty: 2, amount: 18000, segments: [{ unit: 9000, qty: 2, less: false, first: '2026-12-01', last: '2026-12-09' }] }
    ], target);
    expect(rows).toHaveLength(1);
    expect(rows[0].product_id).toBe('moi');
    expect(rows[0].qty).toBe(5);
    expect(rows[0].amount).toBe(48000);
    expect(rows[0].segments.map((s) => s.first)).toEqual(['2026-12-01', '2026-12-10']);
  });
});
