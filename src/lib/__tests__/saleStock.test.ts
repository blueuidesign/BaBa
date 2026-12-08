import { describe, expect, it } from 'vitest';
import { mustAskReason, stockMark, type ProductStock } from '../saleStock';

const s: ProductStock = { product_id: 'p', cups: 2, ingredient_id: 'i', name: 'Đậu đen', need: 50, on_hand: 100 };

describe('màn Bán: nhãn sắp hết và hết nguyên liệu', () => {
  it('không có dữ liệu sổ thì không gắn nhãn', () => expect(stockMark(undefined, 0, 3)).toBeNull());
  it('còn ít ly thì báo sắp hết, trừ cả số đang có trong đơn', () => {
    expect(stockMark(s, 0, 3)).toEqual({ kind: 'low', text: 'Còn ~2 ly', cupsLeft: 2 });
    expect(stockMark(s, 1, 3)?.text).toBe('Còn ~1 ly');
    expect(stockMark({ ...s, cups: 9 }, 0, 3)).toBeNull();
  });
  it('hết thì ghi tên nguyên liệu đang thiếu', () => {
    expect(stockMark(s, 2, 3)).toEqual({ kind: 'out', text: 'Hết đậu đen', cupsLeft: 0 });
    expect(stockMark({ ...s, cups: 0 }, 0, 3)?.kind).toBe('out');
  });
  it('chỉ hỏi lý do khi sổ không đủ, hôm nay chưa hỏi nguyên liệu đó, và không đang chờ nhận hàng', () => {
    expect(mustAskReason(s, 1, [], false)).toBe(false);
    expect(mustAskReason(s, 2, [], false)).toBe(true);
    expect(mustAskReason(s, 2, ['i'], false)).toBe(false);
    expect(mustAskReason(s, 2, [], true)).toBe(false);
    expect(mustAskReason(undefined, 5, [], false)).toBe(false);
  });
});
