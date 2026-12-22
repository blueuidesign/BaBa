import { describe, expect, it } from 'vitest';
import { needTill, qtyText, stockRows, tillExpenseName, type MoveInfo, type MoveTarget } from '../moveExpense';
import { isWriteFn } from '../supabase';

const kitchen: MoveTarget = { id: 'k', name: 'Bếp', kitchen: true, block: null, day_total: 0, stock: { bap: 1895 } };
const branch: MoveTarget = { id: 'b', name: 'Chi nhánh B', kitchen: false, block: null, day_total: 0, stock: {} };
const info: MoveInfo = { src: 'till', till: { id: 'a', name: 'Chi nhánh A' }, day_total: 60000, items: [{ id: 'bap', name: 'Bắp', unit: 'g', qty: 1100, stock: 0 }], targets: [kitchen, branch] };

describe('chuyển khoản chi sang cơ sở khác (0191)', () => {
  it('chỉ hỏi két khi chuyển sang chi nhánh có két khác với két đã trả', () => {
    expect(needTill(info, branch)).toBe(true);
    expect(needTill(info, kitchen)).toBe(false);
    expect(needTill({ ...info, till: { id: 'b', name: 'Chi nhánh B' } }, branch)).toBe(false);
    expect(needTill({ ...info, src: 'outside', till: null }, branch)).toBe(false);
    expect(needTill(info, undefined)).toBe(false);
  });
  it('hàng đi cùng tiền, thiếu thì tồn âm', () => {
    const [r] = stockRows(info, kitchen);
    expect([r.fromBefore, r.fromAfter, r.toBefore, r.toAfter]).toEqual([0, -1100, 1895, 2995]);
    expect(stockRows(info, branch)[0].toAfter).toBe(1100);
    expect(qtyText(r.fromAfter, 'g')).toBe('−1.100 g');
  });
  it('Kiểm tiền ghi khoản chi hộ cơ sở nào', () => {
    expect(tillExpenseName({ name: 'Dây gai', amount_vnd: 60000, for_outlet: 'Bếp' })).toBe('Dây gai (cho Bếp)');
    expect(tillExpenseName({ name: 'Đá', amount_vnd: 5000, for_outlet: null })).toBe('Đá');
  });
  it('xem như người khác: chặn hàm chuyển, vẫn đọc được thông tin', () => {
    expect(isWriteFn('fn_move_expense')).toBe(true);
    expect(isWriteFn('fn_expense_move_info')).toBe(false);
    expect(isWriteFn('fn_till_expenses')).toBe(false);
  });
});
