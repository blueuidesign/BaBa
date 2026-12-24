import { describe, expect, it } from 'vitest';
import { beforeProblem, goesOver, resultRow, stateRow, type BeforeInfo } from '../beforeCount';
import { buVnd, cashDiff, fixChanged, fixVerb, snapDiff, withLive, type CashFix, type CashLive } from '../dayReport';
import { afterLabel, type AfterItem } from '../afterCount';
import { isWriteFn } from '../supabase';

// Ca Phan Văn Hớn 21/12: lẽ ra 377.300, đếm 317.000, nhớ ra Dây gai 60.000 (việc 24)
const info: BeforeInfo = { counted_at: '2026-12-21T05:37:00Z', outlet: 'Phan Văn Hớn', ignore_vnd: 1000, diff_vnd: -60300, topup_vnd: 0, net_vnd: -60300,
  after_diff_vnd: -300, after_net_vnd: -300, excess_vnd: 0, from_owner: true, handover_at: null, box_vnd: 317000, answer: null, reason: null };

describe('câu hỏi trước hay sau khi đếm', () => {
  it('chưa đếm két thì không hỏi; đã đếm mà chưa chọn thì chặn', () => {
    expect(beforeProblem(null, null)).toBeNull();
    expect(beforeProblem(info, null)).toContain('trước hay sau');
    expect(beforeProblem(info, true)).toBeNull();
    expect(beforeProblem(info, false)).toBeNull();
  });
  it('chọn Trước mà két thành thừa quá mức thì báo, vẫn cho lưu (0212)', () => {
    const over = { ...info, diff_vnd: 0, net_vnd: 0, after_diff_vnd: 60000, after_net_vnd: 60000 };
    expect(goesOver(over)).toBe(true);
    expect(beforeProblem(over, true)).toBeNull();
  });
  it('nhân viên không bị hỏi, không bị chặn (Tùng 24/12 10:46)', () => {
    expect(beforeProblem({ ...info, can_pick: false }, null)).toBeNull();
    expect(beforeProblem({ ...info, can_pick: true }, null)).toContain('trước hay sau');
  });
  it('chữ trong bảng tính', () => {
    expect(stateRow(-60300)[0]).toBe('Két lúc đếm đang thiếu');
    expect(stateRow(0)).toEqual(['Két lúc đếm', 'khớp']);
    expect(resultRow(-300, 1000)[0]).toBe('Còn thiếu');
    expect(resultRow(60000, 1000)[0]).toBe('Két thành thừa');
  });
});

describe('báo cáo sau khi ghi bù', () => {
  const end = { cash_open_vnd: 327000, expected_cash_vnd: 50300, shift_expense_vnd: 0, cash_given_vnd: 0, cash_taken_vnd: 0, cash_counted_vnd: 317000, cash_topup_vnd: 0 };
  const fix = (o: Partial<CashFix>): CashFix => ({ cash_open_vnd: 0, cash_given_vnd: 0, cash_taken_vnd: 0, edits: [], note: null, ...o });
  const late = [{ id: 'e', name: 'Dây gai', vnd: 60000, at: '2026-12-21T05:38:00Z', by: 'Loan', reason: null }];
  const live = (f: CashFix) => ({ fix: f }) as unknown as CashLive;
  it('khoản ghi bù vào Chi từ két lúc đếm, vẫn giữ kết quả trước khi ghi bù', () => {
    const e = withLive(end, live(fix({ shift_expense_vnd: 60000, late, bu_vnd: 0 })));
    expect(cashDiff(e as never)).toBe(-300);
    expect(snapDiff(e)).toBe(-60300);
    expect(fixChanged(e)).toBe(true);
    expect(fixVerb(e.fix!)).toBe('ghi bù');
  });
  it('bù dư: lấy số bù thật của máy chủ, không lấy số nhân viên bỏ vào', () => {
    const e = withLive({ ...end, cash_topup_vnd: 60300 }, live(fix({ shift_expense_vnd: 60000, late, bu_vnd: 300, excess_vnd: 60000 })));
    expect(buVnd(e, -300, [])).toBe(300);
  });
  it('không có ghi bù thì như cũ', () => {
    const e = withLive({ ...end, cash_topup_vnd: 40000 }, live(fix({ shift_expense_vnd: 0, late: [], bu_vnd: 60300 })));
    expect(e.fix).toBeUndefined();
    expect(buVnd(e, -60300, [{ topup_vnd: 20300 }])).toBe(60300);
  });
});

it('nhãn khoản sau khi đếm và hàm ghi bị chặn khi xem như người khác', () => {
  const i = (kind: AfterItem['kind'], name: string): AfterItem => ({ kind, at: null, order_id: null, seq: null, edit_from: null, placed_at: null, amount_vnd: -1, name });
  expect(afterLabel(i('expense', 'Đá'))).toBe('Chi từ két: Đá');
  expect(afterLabel(i('topup_back', 'Loan'))).toBe('Loan lấy lại phần bù dư');
  expect(isWriteFn('fn_return_topup')).toBe(true);
  expect(isWriteFn('fn_topup_due')).toBe(false);
});
