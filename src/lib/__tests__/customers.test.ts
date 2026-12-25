import { describe, expect, it } from 'vitest';
import { birthText, formError, groupByCustomer, missingInfo, pairReason, phoneOf, phoneText, sameName, searchCustomers, suggestPairs, type Customer } from '../customers';
import { isWriteFn } from '../supabase';

const c = (id: string, name: string, o: Partial<Customer> = {}): Customer => ({ id, name, phone: null, birth_day: null, birth_month: null, birth_year: null, shared: false, orders: 1, last: null, outlets: [], ids: [id], merged: [], ...o });
const p = (a: string, b: string) => pairReason(c('1', a), c('2', b))?.why ?? null;

describe('khách hàng (0217)', () => {
  it('phần hồ sơ còn thiếu (KQ13, KQ17)', () => {
    expect(missingInfo(c('1', 'Lan'))).toEqual(['số điện thoại', 'ngày sinh']);
    expect(missingInfo(c('1', 'Lan', { phone: '0901234567' }))).toEqual(['ngày sinh']);
    expect(missingInfo(c('1', 'Lan', { phone: '0901234567', birth_day: 12, birth_month: 3 }))).toEqual([]);
  });

  it('số điện thoại', () => {
    expect(phoneOf('+84 901 234 567')).toBe('0901234567');
    expect(phoneOf('0901.234.567')).toBe('0901234567');
    expect(phoneOf('090123')).toBeNull();
    expect(phoneText('0901234567')).toBe('0901 234 567');
  });
  it('ngày sinh', () => {
    expect(birthText({ birth_day: 5, birth_month: 3, birth_year: null })).toBe('05/03');
    const f = { name: 'Lan', phone: '', day: '', month: '', year: '', consent: false };
    expect(formError(f, '2026-12-24')).toBeNull();
    expect(formError({ ...f, day: '29', month: '2', consent: true }, '2026-12-24')).toBeNull();
    expect(formError({ ...f, day: '29', month: '2', year: '2025', consent: true }, '2026-12-24')).toMatch(/Không có ngày/);
    expect(formError({ ...f, day: '5', consent: true }, '2026-12-24')).toMatch(/cả ngày và tháng/);
    expect(formError({ ...f, day: '25', month: '12', year: '2026', consent: true }, '2026-12-24')).toMatch(/Năm sinh/);
    expect(formError({ ...f, phone: '0901234567' }, '2026-12-24')).toMatch(/đồng ý/);
  });
  it('tìm theo tên không dấu, tên đã gộp, số điện thoại', () => {
    const l = [c('1', 'Cô Lân'), c('2', 'Lan', { phone: '0901234567' }), c('3', 'Thầy', { merged: [{ id: '4', name: 'Thầy Lanh' }] })];
    expect(searchCustomers(l, 'lan').map((x) => x.id)).toEqual(['2', '1', '3']);
    expect(searchCustomers(l, '234 5').map((x) => x.id)).toEqual(['2']);
    expect(sameName(l, ' THẦY  lanh ').map((x) => x.id)).toEqual(['3']);
    expect(sameName(l, 'Khách lẻ')).toEqual([]);
  });
  it('gợi ý cặp có thể trùng', () => {
    expect(p('Thầy', 'thầy')).toBe('Trùng tên');
    expect(p('Thuý', 'Thúy')).toBe('Chỉ khác dấu');
    expect(p('C trúc', 'C trúc cafe')).toBe('Tên gần giống');
    expect(p('anh sửa xe', 'Khách sửa xe')).toBe('Tên gần giống');
    expect(p('Anh tiệm tóc', 'Chị tiệm tóc cafe mang đi')).toBeNull();
    expect(p('Thầy', 'mẹ thầy')).toBeNull();
    expect(p('Anh', 'Anh sửa xe')).toBeNull();
    expect(pairReason(c('1', 'Lan', { phone: '0901234567' }), c('2', 'Lan', { phone: '0901234568' }))).toBeNull();
    const rows = [c('1', 'Loan', { orders: 2 }), c('2', 'Loan bán', { orders: 10 }), c('3', 'Yến')];
    expect(suggestPairs(rows, []).map((x) => [x.a.id, x.b.id])).toEqual([['2', '1']]);
    expect(suggestPairs(rows, [['1', '2']])).toEqual([]);
  });
  it('báo cáo: gộp cộng số đơn, tổng không đổi', () => {
    const orders = [['a', 'thầy'], ['a', 'thầy'], ['b', 'Thầy'], ['b', 'Thầy'], [null, null]].map(([customer_id, customer_name]) => ({ customer_id, customer_name, parts: 1 })) as any[];
    const before = groupByCustomer(orders, [c('a', 'thầy'), c('b', 'Thầy')]);
    expect([...before.rows.values()].map((r) => r.orders)).toEqual([2, 2]);
    const after = groupByCustomer(orders, [c('b', 'Thầy', { ids: ['b', 'a'], merged: [{ id: 'a', name: 'thầy' }] })]);
    expect([...after.rows.values()].map((r) => [r.name, r.orders, r.merged])).toEqual([['Thầy', 4, ['thầy']]]);
    expect(after.walkOrders).toBe(1);
  });
  it('xem như người khác: chặn hàm ghi khách, không chặn hàm đọc', () => {
    for (const f of ['fn_save_customer', 'fn_save_customer_merge', 'fn_save_customer_split', 'fn_mark_customers_not_same']) expect(isWriteFn(f)).toBe(true);
    for (const f of ['fn_customers', 'fn_customer', 'fn_customer_by_phone']) expect(isWriteFn(f)).toBe(false);
  });
});
