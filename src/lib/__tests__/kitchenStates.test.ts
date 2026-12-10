import { describe, expect, it } from 'vitest';
import { directByState } from '../kitchenStates';

describe('nhập thẳng hàng trung gian (KH07)', () => {
  it('gom theo loại, đủ ba loại kể cả loại chưa có', () => {
    const r = directByState([{ state: 'soaked', name: 'Đậu đỏ', qty: 1200 }, { state: 'soaked', name: 'Hạt điều', qty: 800 }, { state: 'cooked', name: 'Hạnh nhân', qty: 550 }]);
    expect(r.map((x) => [x.label, x.total])).toEqual([['Sơ chế', 2000], ['Sẵn dùng', 550], ['Cấp đông', 0]]);
  });
});
