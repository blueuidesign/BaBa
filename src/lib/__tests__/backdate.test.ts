import { describe, expect, it } from 'vitest';
import { cashOnSaleDay, dayState, lateOrderNote, paidPayload, saleTime, type SaleDay } from '../backdate';
import { afterLabel, onlyNewSales, type AfterItem } from '../afterCount';
import { cashEntries } from '../cashCount';
import { moneyBlock, reportText, type DayReport } from '../dayReport';
import { vnToday } from '../format';

const day = (x: Partial<SaleDay>): SaleDay => ({ date: '2026-12-22', ended: false, counted_at: null, handed: false, sold: false, ...x });

describe('chọn ngày bán (0219)', () => {
  it('tình trạng từng ngày ở bảng chọn', () => {
    expect(dayState(day({ counted_at: '2026-12-22T03:40:00Z', ended: true, handed: true }), '2026-12-24')).toBe('Đã kiểm két · đã bàn giao');
    expect(dayState(day({ ended: true }), '2026-12-24')).toBe('Không kiểm két');
    expect(dayState(day({ sold: true }), '2026-12-24')).toBe('Chưa ghi cuối ngày');
    expect(dayState(day({}), '2026-12-24')).toBe('Không có đơn');
    expect(dayState(day({ date: '2026-12-24', sold: true }), '2026-12-24')).toBe('Chưa kiểm két');
  });
  it('lúc khách trả gửi lên máy chủ', () => {
    expect(paidPayload('today')).toEqual({ paid_on: vnToday() });
    expect(paidPayload('before')).toEqual({ before_count: true });
    expect(paidPayload('after')).toEqual({});
  });
  it('đơn ghi bù không hiện giờ bán', () => {
    expect(saleTime({ placed_at: '2026-12-21T17:00:07Z', backdated: true })).toBe('Ghi bù');
    expect(saleTime({ placed_at: '2026-12-22T01:05:00Z' })).toBe('08:05');
  });
  it('tiền khách trả ngày khác không vào két ngày bán', () => {
    const xs = [{ total_vnd: 15000, payment_method: 'cash', paid_on: null }, { total_vnd: 30000, payment_method: 'cash', paid_on: '2026-12-24' }, { total_vnd: 9000, payment_method: 'transfer' }];
    expect(cashOnSaleDay(xs)).toBe(15000);
    const e = cashEntries({ open: 0, orders: xs.map((x, i) => ({ ...x, id: `${i}`, seq_in_day: i + 1, placed_at: '2026-12-22T01:05:00Z' })), old: [{ id: 'z', seq_in_day: 7, business_date: '2026-12-20', total_vnd: 5000, customer_name: null }], tills: [], gives: [], openAt: null, taken: [] });
    expect(e.map((x) => [x.label, x.vnd])).toEqual([['08:05 · Đơn số 1 tiền mặt', 15000], ['Đơn số 7 ngày 20/12 trả tiền mặt', 5000]]);
  });
  it('khoản sau khi đếm ghi rõ ngày bán', () => {
    const x: AfterItem = { kind: 'marked', at: null, order_id: 'a', seq: 7, edit_from: null, placed_at: '2026-12-22T01:05:00Z', amount_vnd: 15000, sale_date: '2026-12-22' };
    expect(afterLabel(x)).toBe('Đơn #7 ngày 22/12 · khách trả tiền mặt');
    expect(onlyNewSales({ items: [{ ...x, kind: 'new' }] } as never)).toBe(false);
  });
  it('dòng đơn ghi bù ở báo cáo của ngày bán', () => {
    const o = { id: 'a', seq_in_day: 7, total_vnd: 15000, is_gift: false, payment_method: 'cash', paid_on: '2026-12-24', backdated: true, created_at: '2026-12-24T07:30:00Z', created_by: 'u' };
    expect(lateOrderNote(o, 'Hà', () => '2026-12-24')).toBe('Hà ghi 14:30 ngày 24/12 · tiền mặt, khách trả ngày 24/12');
    expect(lateOrderNote({ ...o, backdated: false, paid_on: null, payment_method: 'transfer' }, null, () => '')).toBe('chuyển khoản');
  });
  it('báo cáo tách tiền thu của đơn ngày trước, tổng lẽ ra trong hộp gồm cả hai', () => {
    const r: DayReport = { outletId: 'o', date: '2026-12-24', end: null, sales: { bottles: 5, revenue_vnd: 77000, orders_count: 5 }, cash: 92000, transfer: 0, oldCash: [{ id: 'z', seq_in_day: 7, business_date: '2026-12-22', total_vnd: 15000, customer_name: null }],
      late: [], byProduct: [], att: [], handover: null, taken: [], damageVnd: 0, damageCount: 0, expenses: [], shiftExpenses: [], openNow: 200000 };
    const m = moneyBlock(r);
    expect([m.cash, m.cashOld, m.total]).toEqual([92000, 15000, 292000]);
    const t = reportText(r, 'Gò Dầu', (x) => x, () => null);
    expect(t).toContain('Bán tiền mặt: +77.000');
    expect(t).toContain('Thu tiền đơn ngày trước: +15.000 (đơn #7 ngày 22/12)');
    expect(t).toContain('Lẽ ra trong hộp: 292.000');
  });
});
