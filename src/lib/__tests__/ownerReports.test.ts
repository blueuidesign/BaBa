import { describe, expect, it } from 'vitest';
import { byDay, byItem, daysBetween, moneyTotals, pctOfUse, type CheckRow } from '../ownerReports';

const r = (o: Partial<CheckRow>): CheckRow => ({ date: '2026-12-11', ingredient_id: 'hd', name: 'Hạt điều', unit: 'g', expected: 760, net: 732, diff: -28, used: 190, limit: 10, over: true, reason: null, note: null, by: 'Lan', money: -3920, ...o });
describe('đối chiếu kho (BK04, BK05)', () => {
  it('phần trăm tính trên lượng dùng trong ngày', () => {
    expect(pctOfUse(-28, 190)).toBe(14.7);
    expect(pctOfUse(5, 0)).toBeNull();
  });
  it('tiền thiếu, thừa, chênh lệch cả ngày', () => {
    expect(moneyTotals([r({}), r({ ingredient_id: 'dd', diff: 40, money: 2860 })])).toEqual({ short: -3920, extra: 2860, net: -1060 });
  });
  it('cộng dồn: lệch nhỏ mỗi ngày dồn lại thành lớn, xếp theo tiền', () => {
    const rows = [r({ ingredient_id: 'hn', name: 'Hạnh nhân', diff: -2, used: 20, over: false, money: -360, date: '2026-12-09' }),
      r({ ingredient_id: 'hn', name: 'Hạnh nhân', diff: -2, used: 20, over: false, money: -360, date: '2026-12-10' }), r({})];
    const it0 = byItem(rows);
    expect(it0.map((x) => [x.name, x.diff, x.used, x.overs])).toEqual([['Hạt điều', -28, 190, 1], ['Hạnh nhân', -4, 40, 0]]);
    expect(byDay(rows).map((d) => [d.date, d.money, d.over])).toEqual([['2026-12-09', -360, false], ['2026-12-10', -360, false], ['2026-12-11', -3920, true]]);
  });
  it('đếm ngày giữa hai ngày', () => expect(daysBetween('2026-11-14', '2026-12-11')).toBe(27));
});
