import { describe, expect, it } from 'vitest';
import { mustAskReason, stockMark, type ProductStock, pendingSize, toAsk, type PendingTransfer } from '../saleStock';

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

describe('Phiếu giao chưa nhận ở màn Bán (NH04, NH05, 0220)', () => {
  const p = (x: Partial<PendingTransfer>): PendingTransfer => ({ id: 'a', code: 'PG-1', from_name: 'Bếp', created_at: '', lines: 1, cups: 0, foods: 0, packs: 0, acked: false, sold: 0, ...x });
  it('hỏi mỗi phiếu một lần, phiếu chỉ có vật tư thì không hỏi', () => {
    const l = [p({ id: 'ly', cups: 12, packs: 3 }), p({ id: 'vt', packs: 2 }), p({ id: 'da', foods: 1, acked: true }), p({ id: 'moi', foods: 1 })];
    expect(toAsk(l, []).map((t) => t.id)).toEqual(['ly', 'moi']);
    expect(toAsk(l, ['ly']).map((t) => t.id)).toEqual(['moi']);
  });
  it('kể phiếu gồm những gì', () => {
    expect(pendingSize(p({ cups: 12, packs: 3 }))).toBe('12 ly, 3 loại vật tư');
    expect(pendingSize(p({ foods: 2 }))).toBe('2 loại nguyên liệu');
  });
});
