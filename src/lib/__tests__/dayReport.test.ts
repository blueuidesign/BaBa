import { boxNow } from '../afterCount';
import { describe, expect, it } from 'vitest';
import { cashDiff, handoverLine, moneyBlock, pendingSteps, reportText, snapDiff, transferDiff, withLive, type DayReport } from '../dayReport';

// Số của ví dụ Tân Phú 11/12 trong thiết kế CN13: tiền đầu ngày 200k, bán tiền mặt 231k, đếm 431k, chuyển khoản 45k
const end = { id: 'e', created_at: '2026-12-11T05:38:00Z', created_by: 'u', cash_counted_vnd: 431000, transfer_counted_vnd: 45000, cash_open_vnd: 200000,
  expected_cash_vnd: 231000, expected_transfer_vnd: 45000, money_note: null, left_total: 1, waste_total: 1, day_end_lines: [{ product_id: 'p1', left_qty: 1, waste_qty: 0 }, { product_id: 'p2', left_qty: 0, waste_qty: 1 }] };
const rep: DayReport = { outletId: 'o', date: '2026-12-11', end, sales: { bottles: 14, revenue_vnd: 276000, orders_count: 13, gift_bottles: 0 }, cash: 231000, transfer: 45000,
  byProduct: [{ product_id: 'p1', qty: 3 }], att: [], handover: null, taken: [], damageVnd: 0, damageCount: 0, expenses: [{ name: 'Đá viên', amount: 20000 }], shiftExpenses: [] };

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
    expect(t).toContain('Lan ghi cuối ngày lúc 12:38');
    expect(t).toContain('→ KHỚP');
    expect(t).toContain('14 ly bán · 0 tặng');
    expect(t).toContain('Hủy 1: Bắp 1');
    // Tùng 11/12 15:44: báo cáo không có phần bàn giao tiền
    expect(t).not.toContain('GIAO TIỀN CHO CHỦ');
  });
  it('ngày chưa ghi cuối ngày thì nói rõ', () => {
    const t = reportText({ ...rep, end: null, att: [{ user_id: 'u', name: 'Lan', in_time: '06:00', out_time: null, work_minutes: 0 } as any] }, 'Tân Phú', () => 'x', () => null);
    expect(t).toContain('\nChưa ghi cuối ngày\n');
    expect(t).toContain('Đếm được: chưa đếm');
    expect(t).toContain('IV. CHAI HỦY · CHAI TỒN\nChưa ghi (ghi ở Ghi cuối ngày)');
    expect(t).toContain('V. CHƯA LÀM\nChấm ra · Ghi cuối ngày (chai hủy, chai tồn, đếm tiền)');
  });
  it('dòng giao tiền', () => {
    const h: any = { declared_vnd: 231000, keep_vnd: 200000, state: 'pending', events: [] };
    expect(handoverLine(h)).toBe('Giao chủ 231.000, để lại 200.000 · chờ chủ nhận');
    expect(handoverLine({ ...h, state: 'short', events: [{ received_vnd: 221000 }] })).toContain('thiếu 10.000');
    expect(handoverLine({ ...h, declared_vnd: 0, keep_vnd: 431000, state: 'skipped' })).toBe('Chưa giao, 431.000 nằm lại trong két');
  });
  it('báo cáo gọn theo Tùng 10/12 20:19: không chi tiết ly từng món, không Chi trong ngày, chấm công dưới phần Tiền', () => {
    const t = reportText({ ...rep, att: [{ user_id: 'u', name: 'Lan', in_time: '06:00', out_time: '11:00', work_minutes: 300 } as any] }, 'Gò Dầu', () => 'Đậu đỏ', () => 'Hà');
    expect(t).not.toContain('CHI TRONG NGÀY');
    expect(t).not.toContain('Đậu đỏ 3');
    expect(t).not.toContain('chuyển khoản (');
    expect(t.indexOf('II. CHẤM CÔNG')).toBeGreaterThan(t.indexOf('Lẽ ra trong hộp'));
    expect(t).not.toMatch(/\.\.\.|^[ \t\u00a0]+\S/m); // không dấu chấm dẫn dòng, không thụt dòng (Tùng 11/12 14:36)
  });
  it('phần tiền đánh số 1–5 theo ví dụ Tùng 10/12 19:38', () => {
    // két 200k, chi 5k (đá), bán tiền mặt 300k, chuyển khoản 80k
    const e2 = { ...end, cash_open_vnd: 200000, shift_expense_vnd: 5000, expected_cash_vnd: 300000, expected_transfer_vnd: 80000, cash_counted_vnd: 495000 };
    const r2 = { ...rep, end: e2, shiftExpenses: [{ name: 'Đá', amount: 5000 }] };
    expect(moneyBlock(r2)).toMatchObject({ open: 200000, spent: 5000, spentNote: 'Đá', after: 195000, cash: 300000, transfer: 80000, total: 495000 });
    const t = reportText(r2, 'Phan Văn Hớn', () => 'Món', () => 'Hà');
    for (const x of ['I. TIỀN MẶT\n1. Két đầu ca: 200.000', '2. Chi từ két: −5.000\n', '3. Bán tiền mặt: +300.000', '4. Lẽ ra trong hộp: 495.000', '5. Đếm được (12:38): 495.000 → KHỚP', 'Chuyển khoản (chỉ ghi ra): 80.000']) expect(t).toContain(x);
  });
  it('chủ giao tiền mặt: két đầu ca ghi rõ phần chủ giao, thêm dòng Chủ giao tiền mặt trong ca (GT06)', () => {
    const e3 = { ...end, cash_open_vnd: 300000, cash_given_open_vnd: 100000, cash_given_vnd: 50000, shift_expense_vnd: 5000, expected_cash_vnd: 100000, expected_transfer_vnd: 80000, cash_counted_vnd: 445000 };
    const r3 = { ...rep, end: e3, shiftExpenses: [{ name: 'Đá', amount: 5000 }] };
    expect(moneyBlock(r3)).toMatchObject({ after: 345000, total: 445000 });
    expect(cashDiff(e3)).toBe(0);
    const t = reportText(r3, 'Gò Dầu', () => 'Món', () => 'Hà');
    for (const x of ['1. Két đầu ca: 300.000 (gồm chủ cơ sở giao 100.000)', '2. Chủ giao trong ca: +50.000', '3. Chi từ két: −5.000', '5. Lẽ ra trong hộp: 445.000', '6. Đếm được']) expect(t).toContain(x);
  });
  it('giao chủ trong ca đứng sau Tiền bán hàng, trừ khỏi tổng cuối ca (KT04, Tùng 11/12 09:46)', () => {
    const h = (id: string, at: string, v: number, self: boolean) => ({ id, outlet_id: 'o', outlet_name: 'P', business_date: '2026-12-11', box_vnd: v, keep_vnd: 0, declared_vnd: v, self_received: self, note: null,
      in_shift: true, recorded_late: false, created_by: null, created_by_name: self ? 'Hà' : 'Loan', created_at: at, state: (self ? 'received' : 'pending') as 'received' | 'pending', can_manage: false, events: [] });
    const e4 = { ...end, cash_open_vnd: 200000, shift_expense_vnd: 5000, expected_cash_vnd: 450000, expected_transfer_vnd: 80000, cash_taken_vnd: 350000, cash_counted_vnd: 295000 };
    const r4 = { ...rep, end: e4, shiftExpenses: [{ name: 'Đá', amount: 5000 }], taken: [h('a', '2026-12-11T02:40:00Z', 250000, true), h('b', '2026-12-11T06:10:00Z', 100000, false)] };
    expect(moneyBlock(r4)).toMatchObject({ after: 195000, taken: 350000, total: 295000 });
    expect(cashDiff(e4)).toBe(0);
    const t = reportText(r4, 'Phan Văn Hớn', () => 'Món', () => 'Hà');
    for (const x of ['4. Giao chủ trong ca: −350.000 (09:40 250.000, 13:10 100.000)', '5. Lẽ ra trong hộp: 295.000', '6. Đếm được']) expect(t).toContain(x);
    expect(t.indexOf('4. Giao chủ trong ca')).toBeGreaterThan(t.indexOf('3. Bán tiền mặt'));
  });
  it('0171: Phan Văn Hớn 12/12 kết quả theo lúc đếm, bán thêm sau khi đếm ghi một dòng (Tùng 12/12 20:25)', () => {
    const snap = { ...end, cash_open_vnd: 200000, shift_expense_vnd: 70000, expected_cash_vnd: 165600, expected_transfer_vnd: 0, cash_counted_vnd: 296000, created_at: '2026-12-12T04:23:00Z' };
    // số tính lại đã có đơn 20.000 ghi sau khi đếm, nhưng kết quả vẫn so lúc đếm
    const e = withLive(snap, { cash_open_vnd: 200000, cash_given_open_vnd: 0, cash_given_vnd: 0, shift_expense_vnd: 70000, cash_taken_vnd: 0, expected_cash_vnd: 185600, expected_transfer_vnd: 0, box_vnd: 315600 });
    expect(snapDiff(e)).toBe(400);
    expect(cashDiff(e)).toBe(400);
    const after = { counted_at: '2026-12-12T04:23:00Z', counted_vnd: 296000, box_at_count_vnd: 295600, diff_at_count_vnd: 400, delta_vnd: 20000, handover_at: null, pending_vnd: 20000,
      items: [{ kind: 'new' as const, at: '2026-12-12T09:31:31Z', order_id: 'o10', seq: 10, edit_from: null, placed_at: '2026-12-12T09:31:30Z', amount_vnd: 20000 }],
      unpaid_at_count: { n: 1, vnd: 15300 }, unpaid_now: { n: 1, vnd: 15300 } };
    const t = reportText({ ...rep, end: e, cash: 185600, shiftExpenses: [{ name: 'Đá', amount: 70000 }], after }, 'Phan Văn Hớn', () => 'x', () => 'Loan', new Date('2026-12-12T11:30:00Z'));
    for (const x of ['3. Bán tiền mặt: +165.600', '4. Lẽ ra trong hộp: 295.600', '5. Đếm được (11:23): 296.000 → THỪA 400', 'Bán thêm sau khi đếm: +20.000']) expect(t).toContain(x);
    expect(t).not.toContain('THIẾU');
  });
  it('0173: sửa lần giao chủ trong ca sau khi đếm thì thay số, kết quả đổi theo, ghi trước khi sửa (Tùng 13/12 20:35, S8)', () => {
    // Gò Dầu 12/12 (ví dụ ST08): két đầu 200.000, chi 40.000, bán 234.000, giao chủ 387.000 sửa thành 339.000, đếm 0
    const snap = { ...end, cash_open_vnd: 200000, shift_expense_vnd: 40000, expected_cash_vnd: 234000, expected_transfer_vnd: 0, cash_taken_vnd: 387000, cash_counted_vnd: 0, created_at: '2026-12-12T07:14:00Z' };
    const live = { cash_open_vnd: 200000, cash_given_open_vnd: 0, cash_given_vnd: 0, shift_expense_vnd: 40000, cash_taken_vnd: 339000, expected_cash_vnd: 234000, expected_transfer_vnd: 0, box_vnd: 55000,
      fix: { cash_open_vnd: 0, cash_given_vnd: 0, cash_taken_vnd: -48000, note: null,
        edits: [{ id: 'x', kind: 'handover' as const, key: 'cash_taken_vnd' as const, record_id: 'h2', old_vnd: 387000, new_vnd: 339000, cancel: false, orig_at: '2026-12-12T03:50:00Z', at: '2026-12-13T13:40:00Z', by: 'Khánh Hà', reason: 'Gõ nhầm số' }] } };
    const e = withLive(snap, live);
    expect(e.cash_taken_vnd).toBe(339000);
    expect(e.snap?.cash_taken_vnd).toBe(387000);
    expect(snapDiff(e)).toBe(-7000);
    expect(cashDiff(e)).toBe(-55000);
    const t = reportText({ ...rep, end: e, cash: 234000, shiftExpenses: [{ name: 'Đá', amount: 40000 }], taken: [] }, 'Gò Dầu', () => 'x', () => 'Khánh Hà', new Date('2026-12-13T14:00:00Z'));
    for (const x of ['Giao chủ trong ca: −339.000 (đã sửa từ 387.000)', 'Lẽ ra trong hộp: 55.000', '→ THIẾU 55.000', 'Trước khi sửa: THIẾU 7.000']) expect(t).toContain(x);
    // không có lần sửa thì như cũ
    const e0 = withLive(snap, { ...live, fix: { ...live.fix, cash_taken_vnd: 0, edits: [] } });
    expect(e0.cash_taken_vnd).toBe(387000);
    expect(reportText({ ...rep, end: e0, taken: [] }, 'Gò Dầu', () => 'x', () => 'Hà')).not.toContain('đã sửa');
  });
  it('Bàn giao điền sẵn cả tiền thu sau lúc đếm (Tùng 22/12 13:47)', () => {
    expect(boxNow(387000, 15000, 0)).toBe(402000); // Gò Dầu 21/12: đếm 11:02, đơn #10 bán 11:06
    expect(boxNow(275000, 25000, 0)).toBe(300000); // Gò Dầu 22/12
    expect(boxNow(387000, 15000, 187000)).toBe(215000); // đã giao một phần sau lúc đếm
    expect(boxNow(100000, -20000, 0)).toBe(80000); // hủy đơn tiền mặt sau lúc đếm
    expect(boxNow(100000, 0, 150000)).toBe(0);
  });
  it('0201: nhân viên bù tiền thiếu: bản sao chép ghi cả số thiếu và số bù (Tùng 23/12 10:04)', () => {
    // Gò Dầu 22/12: lẽ ra 282.000, đếm 275.000
    const e = { ...end, cash_open_vnd: 200000, expected_cash_vnd: 82000, shift_expense_vnd: 0, cash_counted_vnd: 275000, cash_topup_vnd: 7000 };
    expect(cashDiff(e)).toBe(-7000);
    const t = reportText({ ...rep, end: e }, 'Gò Dầu', () => 'x', () => 'Hà');
    expect(t).toContain('275.000 → THIẾU 7.000');
    expect(t).toContain('Nhân viên bù: +7.000');
    expect(t).toContain('Trong hộp sau khi bù: 282.000');
    expect(reportText({ ...rep, end: { ...e, cash_topup_vnd: 0 } }, 'Gò Dầu', () => 'x', () => 'Hà')).not.toContain('bù');
  });
  it('ngày nghỉ bán không có mục Chưa làm', () => {
    expect(pendingSteps({ ...rep, end: null, att: [], sales: { bottles: 0, revenue_vnd: 0, orders_count: 0 } })).toEqual([]);
  });

  it('0168, 0177: chi không lấy từ két ghi dưới Chuyển khoản, không trừ két', () => {
    const t = reportText({ ...rep, offShiftExpenses: [{ name: 'Cây xanh', amount: 114000 }, { name: 'Cây xanh', amount: 170000 }] }, 'Gò Dầu', () => 'x', () => 'Khánh Hà', new Date('2026-12-11T07:30:00Z'));
    expect(t).toContain('Chuyển khoản (chỉ ghi ra): 45.000\nChi không lấy từ két (chỉ ghi ra): 284.000');
    expect(t).not.toContain('Cây xanh');
  });
});
