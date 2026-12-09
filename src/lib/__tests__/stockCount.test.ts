import { describe, expect, it } from 'vitest';
import { countDiffs } from '../stockCount';

describe('kiểm kho (BK21, BK22)', () => {
  const stock = [{ ingredient_id: 'chai', name: 'Chai 330 ml', unit: 'cai', qty_on_hand: 212 }, { ingredient_id: 'tem', name: 'Tem dán chai', unit: 'cai', qty_on_hand: 198 },
    { ingredient_id: 'nap', name: 'Nắp', unit: 'cai', qty_on_hand: 230 }, { ingredient_id: 'ly', name: 'Ly giấy', unit: 'cai', qty_on_hand: 140 }];
  it('bỏ dòng chưa đếm và số sai; tiền theo giá chuẩn; lệch lớn đứng trước', () => {
    const d = countDiffs(stock, { chai: '205', tem: '190', nap: '230', ly: '', x: '5' }, { chai: 2852, tem: 325 });
    expect(d.map((x) => [x.name, x.diff, x.money])).toEqual([['Chai 330 ml', -7, -19964], ['Tem dán chai', -8, -2600], ['Nắp', 0, null]]);
  });
  it('số âm hoặc chữ không tính là đã đếm', () => expect(countDiffs(stock, { chai: '-1', tem: 'abc' }, {})).toEqual([]));
});

import { bottleTotal } from '../stockCount';
describe('đối chiếu chai lúc kiểm kho', () => {
  it('số đếm chai = chai rỗng + chai còn sữa + chai sữa dư', () => {
    expect(bottleTotal({ empty: '40', full: '3', leftover: '2' })).toBe('45');
    expect(bottleTotal({ empty: '40' })).toBe('40');
  });
  it('chưa gõ gì thì chưa đếm; số lẻ hoặc âm thì không nhận', () => {
    expect(bottleTotal({})).toBe('');
    expect(bottleTotal({ empty: '1.5' })).toBeNull();
    expect(bottleTotal({ full: '-1' })).toBeNull();
  });
});
