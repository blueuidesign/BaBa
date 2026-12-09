import { describe, expect, it } from 'vitest';
import { cashDiff, handoverLine, reportText, transferDiff, type DayReport } from '../dayReport';

// Số của ví dụ Tân Phú 11/12 trong thiết kế CN13: tiền đầu ngày 200k, bán tiền mặt 231k, đếm 431k, chuyển khoản 45k
const end = { id: 'e', created_at: '2026-12-11T05:38:00Z', created_by: 'u', cash_counted_vnd: 431000, transfer_counted_vnd: 45000, cash_open_vnd: 200000,
  expected_cash_vnd: 231000, expected_transfer_vnd: 45000, money_note: null, left_total: 1, waste_total: 1, day_end_lines: [{ product_id: 'p1', left_qty: 1, waste_qty: 0 }, { product_id: 'p2', left_qty: 0, waste_qty: 1 }] };
const rep: DayReport = { outletId: 'o', date: '2026-12-11', end, sales: { bottles: 14, revenue_vnd: 276000, orders_count: 13, gift_bottles: 0 }, cash: 231000, transfer: 45000,
  byProduct: [{ product_id: 'p1', qty: 3 }], att: [], handover: null, damageVnd: 0, damageCount: 0, expenses: [{ name: 'Đá viên', amount: 20000 }] };

describe('báo cáo cuối ngày', () => {
  it('két khớp khi đếm được = tiền đầu ngày + bán tiền mặt', () => {
    expect(cashDiff(end)).toBe(0);
    expect(cashDiff({ ...end, cash_counted_vnd: 411000 })).toBe(-20000);
    expect(cashDiff({ ...end, cash_counted_vnd: null })).toBe(null);
    expect(transferDiff(end)).toBe(0);
  });
  it('bản chữ có đủ các phần và ghi giờ theo giờ Việt Nam', () => {
    const t = reportText(rep, 'Tân Phú', (id) => (id === 'p1' ? 'Đậu đỏ' : 'Bắp'), () => 'Lan');
    expect(t).toContain('BÁO CÁO CUỐI NGÀY 11/12 · TÂN PHÚ');
    expect(t).toContain('Lan ghi lúc 12:38');
    expect(t).toContain('431.000 (khớp)');
    expect(t).toContain('14 ly bán · 0 tặng');
    expect(t).toContain('Hủy 1: Bắp 1');
    expect(t).toContain('Chưa báo giao tiền');
  });
  it('ngày chưa ghi cuối ngày thì nói rõ', () => {
    expect(reportText({ ...rep, end: null }, 'Tân Phú', () => 'x', () => null)).toContain('CHƯA GHI CUỐI NGÀY');
  });
  it('dòng giao tiền', () => {
    const h: any = { declared_vnd: 231000, keep_vnd: 200000, state: 'pending', events: [] };
    expect(handoverLine(h)).toBe('Giao chủ 231.000, để lại 200.000 · chờ chủ nhận');
    expect(handoverLine({ ...h, state: 'short', events: [{ received_vnd: 221000 }] })).toContain('thiếu 10.000');
    expect(handoverLine({ ...h, declared_vnd: 0, keep_vnd: 431000, state: 'skipped' })).toBe('Chưa giao, 431.000 nằm lại trong két');
  });
  it('báo cáo có phần Chi trong ngày (Tùng 09/12 17:04)', () => {
    const t = reportText(rep, 'Gò Dầu', () => 'Món', () => 'Hà');
    expect(t).toContain('CHI TRONG NGÀY');
    expect(t).toContain('Đá viên');
    expect(t).toContain('Tổng chi');
  });
});
