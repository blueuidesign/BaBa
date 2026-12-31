import { describe, expect, it } from 'vitest';
import { birthDigits, birthMask, birthText, byMonth, orderItems, periodName, periodOf, pickOrders, sumOrders, type CustomerOrder, formError, groupByCustomer, missingInfo, pairReason, phoneOf, phoneText, sameName, searchCustomers, suggestPairs, type Customer } from '../customers';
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
  it('ô ngày sinh một dòng tự chèn dấu gạch (25/12)', () => {
    let v = '';
    const seen = [...'05031990'].map((k) => birthMask((v = birthDigits(birthMask(v) + k, true))));
    expect(seen).toEqual(['0', '05', '05/0', '05/03', '05/03/1', '05/03/19', '05/03/199', '05/03/1990']);
    expect(birthDigits('05/03/19901')).toBe('05031990');
    expect(birthDigits('5/3/1990', true)).toBe('05031990');
    expect(birthDigits('05/')).toBe('05');
    expect(birthDigits('1/03')).toBe('103'); // đang xóa số giữa chừng: không tự thêm số 0
    const f = { name: 'Lan', phone: '', birth: '050319', consent: true };
    expect(formError(f, '2026-12-24')).toMatch(/Năm sinh 19/);
    expect(formError({ ...f, birth: '0503' }, '2026-12-24')).toBeNull();
    expect(formError({ ...f, birth: '0513' }, '2026-12-24')).toMatch(/Không có ngày/);
  });
  it('ngày sinh', () => {
    expect(birthText({ birth_day: 5, birth_month: 3, birth_year: null })).toBe('05/03');
    const f = { name: 'Lan', phone: '', birth: '', consent: false };
    expect(formError(f, '2026-12-24')).toBeNull();
    expect(formError({ ...f, birth: '2902', consent: true }, '2026-12-24')).toBeNull();
    expect(formError({ ...f, birth: '29022025', consent: true }, '2026-12-24')).toMatch(/Không có ngày/);
    expect(formError({ ...f, birth: '05', consent: true }, '2026-12-24')).toMatch(/2 số tháng/);
    expect(formError({ ...f, birth: '25122026', consent: true }, '2026-12-24')).toMatch(/Năm sinh/);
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

describe('các đơn của một khách (0238, KQ18–KQ21)', () => {
  const o = (id: string, d: string, x: Partial<CustomerOrder> = {}): CustomerOrder => ({ id, outlet_id: 'a', outlet: 'A', business_date: d, placed_at: `${d}T01:00:00Z`, backdated: false, customer_name: 'Lan', total_vnd: 20000, discount_vnd: 0, is_gift: false, lines: [{ qty: 1, container: 'chai', name: 'Đỏ', dish: 'Đỏ' }], ...x });
  const list = [
    o('1', '2026-12-31', { lines: [{ qty: 2, container: 'chai', name: 'Buffet', dish: 'Buffet' }, { qty: 1, container: 'coc', name: 'Buffet', dish: 'Buffet' }, { qty: 1, container: 'chai', name: 'Buffet', dish: 'Buffet' }], total_vnd: 78000 }),
    o('2', '2026-12-01', { is_gift: true, total_vnd: 0 }),
    o('3', '2026-11-30', { outlet_id: 'b', outlet: 'B', lines: [{ qty: 1, container: 'chai', name: 'Trí Tuệ cũ', dish: 'Trí Tuệ' }] }),
    o('4', '2026-11-20', { lines: [{ qty: 1, container: 'chai', name: 'Trí Tuệ', dish: 'Trí Tuệ' }] })
  ];
  const dec = { from: '2026-12-01', to: '2027-01-01' };
  it('lọc kỳ (ngày cuối không tính), chi nhánh', () => {
    expect(pickOrders(list, dec, null).map((x) => x.id)).toEqual(['1', '2']);
    expect(pickOrders(list, { from: '2026-11-30', to: '2026-12-01' }, null).map((x) => x.id)).toEqual(['3']);
    expect(pickOrders(list, null, 'b').map((x) => x.id)).toEqual(['3']);
  });
  it('đơn tặng không tính; món đã gộp cộng chung', () => {
    expect(sumOrders(pickOrders(list, dec, null))).toEqual({ orders: 1, parts: 4, vnd: 78000, dishes: [{ name: 'Buffet', qty: 4, note: '3 chai, 1 ly' }] });
    expect(sumOrders(list).dishes[1]).toEqual({ name: 'Trí Tuệ', qty: 2, note: '2 chai' });
  });
  it('món trong đơn', () => expect(orderItems(list[0])).toBe('3 chai Buffet, 1 ly Buffet'));
  it('tên kỳ, kỳ trên địa chỉ sai thì bỏ', () => {
    expect(periodName(dec, '2026-12-31')).toBe('Tháng 12');
    expect(periodName(dec, '2027-01-02')).toBe('Tháng 12/2026');
    expect(periodName({ from: '2026-12-31', to: '2027-01-01' })).toBe('Ngày 31/12');
    expect(periodName({ from: '2026-12-28', to: '2027-01-04' })).toBe('28/12–03/01');
    expect(periodName({ from: '2026-11-01', to: '2027-01-01' })).toBe('01/11–31/12');
    expect(periodOf('2026-12-01', '2027-01-01')).toEqual(dec);
    for (const [f, t] of [[null, null], ['x', '2027-01-01'], ['2026-13-01', '2027-01-01'], ['2027-01-01', '2026-12-01']]) expect(periodOf(f, t)).toBeNull();
  });
  it('chia tháng: đếm đủ cả tháng dù mới hiện một phần', () => {
    expect(byMonth(list, 3, '2026-12-31').map((g) => [g.name, g.orders, g.rows.length])).toEqual([['Tháng 12', 1, 2], ['Tháng 11', 2, 1]]);
  });
});
