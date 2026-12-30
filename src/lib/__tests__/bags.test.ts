import { describe, expect, it } from 'vitest';
import { autoBags, bagChange, bagsOf, bagsText, bagsVnd } from '../bags';
import { sumNet, type NetMonth } from '../profit';

describe('Túi theo đơn (0235)', () => {
  it('có sẵn: 1 ly luôn túi 1 ly, từ 2 ly mới có túi 2 ly', () => {
    expect([1, 2, 3, 5].map(autoBags)).toEqual([{ one: 1, two: 0 }, { one: 0, two: 1 }, { one: 1, two: 1 }, { one: 1, two: 2 }]);
  });
  it('số tự chọn chỉ giữ khi số ly chưa đổi (T6)', () => {
    const pick = { one: 2, two: 0, parts: 2 };
    expect(bagsOf(2, pick)).toEqual({ one: 2, two: 0 });
    expect(bagsOf(3, pick)).toEqual({ one: 1, two: 1 });
    expect(bagsOf(1, { one: 0, two: 0, parts: 1 })).toEqual({ one: 0, two: 0 });
  });
  it('Chi tiết đơn: chữ và tiền túi, nhân viên không có tiền', () => {
    const b = [{ code: 'tui_2', qty: 1, vnd: 350 }, { code: 'tui_giu_nhiet', qty: 1, vnd: 10000 }];
    expect(bagsText(b)).toBe('1 túi 2 ly, 1 túi giữ nhiệt');
    expect(bagsVnd(b)).toBe(10350);
    expect(bagsVnd(b.map((x) => ({ ...x, vnd: null })))).toBe(0);
  });
  it('lịch sử sửa chỉ ghi khi có đổi túi', () => {
    const a = { bag_1: 0, bag_2: 1, bag_cool: 0 };
    expect(bagChange(a, a)).toBe('');
    expect(bagChange({ ...a, bag_cool: 2 }, a)).toBe(' · 1 túi 2 ly, 2 túi giữ nhiệt');
    expect(bagChange({ bag_1: 0, bag_2: 0, bag_cool: 0 }, a)).toBe(' · không túi');
    expect(bagChange(a, {})).toBe('');
  });
  it('tiền túi giữ nhiệt đã nằm trong giá vốn, cộng kỳ không trừ lần nữa', () => {
    const m = { revenue: 100_000, cogs: 40_000, cool_bag_qty: 2, cool_bag_cost: 20_000, opex: [], opex_total: 0, depreciation: 0 } as unknown as NetMonth;
    const s = sumNet([m, m]);
    expect([s.cool_bag_qty, s.cool_bag_cost, s.gross, s.net]).toEqual([4, 40_000, 120_000, 120_000]);
  });
});
