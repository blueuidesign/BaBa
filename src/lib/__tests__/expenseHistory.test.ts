import { describe, expect, it, vi } from 'vitest';
import type { ExpenseRow } from '../expenses';

const db: { rows: any[] } = { rows: [] };
vi.mock('../supabase', () => ({
  supabase: {
    from: () => {
      let list = db.rows;
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => { list = list.filter((r) => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { list = list.filter((r) => v.includes(r[k])); return q; },
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: list[0] || null, error: null }),
        then: (ok: (x: unknown) => void) => ok({ data: list, error: null })
      };
      return q;
    }
  }
}));
import { expenseChanges, fetchExpenseChain, goneKind, type Names } from '../expenseHistory';

const row = (x: Partial<ExpenseRow>): ExpenseRow => ({
  id: 'a', outlet_id: 'bep', spent_on: '2026-12-29', amount_vnd: 20000, category: 'x', category_id: 'c1', item_name: 'Bút long', note: null, source: 'manual',
  status: 'active', ingredient_id: null, qty: null, purchase_id: null, replaces_id: null, import_ref: null, reversal_reason: null, created_at: '2026-12-29T14:31:00Z', ...x
});
const names: Names = { cat: (id) => id || '', outlet: (id) => id, source: (r) => (r.in_till ? 'Tiền két' : 'Không lấy từ két'), unit: (id) => (id ? { unit: 'g', factor: 1000 } : null) };

describe('nhãn khoản gạch ngang', () => {
  it('có bản mới thì là đã sửa, dù lý do ghi khác', () => {
    expect(goneKind({ reversal_reason: 'Đổi loại chi: AI' }, true)).toBe('edited');
    expect(goneKind({ reversal_reason: 'Sửa khoản chi' }, false)).toBe('edited');
    expect(goneKind({ reversal_reason: 'Sửa phiếu: thiếu 100 g' }, false)).toBe('edited');
  });
  it('không có bản mới thì là đã hủy, kể cả lý do gõ tay chữ "Sửa"', () => {
    expect(goneKind({ reversal_reason: 'Trùng' }, false)).toBe('cancelled');
    expect(goneKind({ reversal_reason: 'Sửa' }, false)).toBe('cancelled');
    expect(goneKind({ reversal_reason: null }, false)).toBe('cancelled');
  });
  it('chuyển cơ sở, cả cách ghi cũ trước 0191', () => {
    expect(goneKind({ reversal_reason: 'Chuyển sang cơ sở Tân Phú' }, false)).toBe('moved');
    expect(goneKind({ reversal_reason: 'x', move: { from: null, to: 'Phan Văn Hớn', till: null, by: null, at: null } }, false)).toBe('moved');
  });
});

describe('đổi gì giữa hai bản', () => {
  it('chỉ liệt kê thứ đã đổi', () => {
    expect(expenseChanges(row({}), row({ spent_on: '2026-12-05' }), names)).toEqual([{ label: 'Ngày chi', from: '29/12', to: '05/12' }]);
    expect(expenseChanges(row({}), row({ id: 'b' }), names)).toEqual([]);
  });
  it('khác năm thì ghi cả năm', () => {
    expect(expenseChanges(row({ spent_on: '2027-01-02' }), row({ spent_on: '2026-01-02' }), names)[0]).toEqual({ label: 'Ngày chi', from: '02/01/2027', to: '02/01/2026' });
  });
  it('số lượng hiện theo đơn vị kho; nguồn tiền; cơ sở', () => {
    const d = expenseChanges(row({ ingredient_id: 'i', qty: 1.5, purchase_id: 'p' }), row({ ingredient_id: 'i', qty: 2, purchase_id: 'q', in_till: true, outlet_id: 'gd' }), names);
    expect(d.map((x) => x.label)).toEqual(['Cơ sở', 'Số lượng', 'Nguồn tiền']);
    expect(d[1]).toMatchObject({ from: '1.500 g', to: '2.000 g' });
  });
});

describe('nối các lần sửa', () => {
  const du = [
    row({ id: '1', amount_vnd: 880000, status: 'reversed' }),
    row({ id: '2', amount_vnd: 860000, status: 'reversed', replaces_id: '1' }),
    row({ id: '3', amount_vnd: 960000, replaces_id: '2' }),
    { ...row({ id: 'r1', status: 'reversal' }), reversal_of: '1' },
    { ...row({ id: 'r2', status: 'reversal' }), reversal_of: '2' }
  ];
  it('bấm bản nào cũng ra đủ chuỗi, cũ trước', async () => {
    db.rows = du;
    for (const i of [0, 1]) {
      const c = await fetchExpenseChain(du[i]);
      expect(c.versions.map((v) => v.id)).toEqual(['1', '2', '3']);
      expect(Object.keys(c.revOf).sort()).toEqual(['1', '2']);
    }
  });
  it('khoản đã hủy: chỉ có chính nó', async () => {
    db.rows = [du[0], du[3]];
    const c = await fetchExpenseChain(du[0]);
    expect(c.versions).toHaveLength(1);
    expect(c.revOf['1'].id).toBe('r1');
  });
  it('bản trước ở cơ sở không xem được thì bắt đầu từ bản đọc được', async () => {
    db.rows = du.slice(1);
    expect((await fetchExpenseChain(du[1])).versions.map((v) => v.id)).toEqual(['2', '3']);
  });
});
