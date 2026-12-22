import { describe, expect, it } from 'vitest';
import { countLines, packGroups, reviewOf, type PreviewRow } from '../stockCount';

const row = (p: Partial<PreviewRow>): PreviewRow => ({ ingredient_id: 'x', name: 'x', unit: 'cai', grp: 'packaging', book: 0, actual: 0, money: 0, priced: true, baseline: false, ...p });
describe('kiểm kho (0194, KO04–KO06)', () => {
  const rows = [{ ingredient_id: 'chai', name: 'Chai 330 ml + nắp' }, { ingredient_id: 'day', name: 'Dây gai buộc card' }, { ingredient_id: 'ly', name: 'Ly giấy' }, { ingredient_id: 'tui', name: 'Túi 1 ly' }, { ingredient_id: 'card', name: 'Card mới' }];
  it('chỉ gửi loại đã gõ số, nhận số lẻ có dấu phẩy; số sai thì báo tên loại', () => {
    expect(countLines(rows, { chai: '205', day: '12,5', ly: '' })).toEqual([{ ingredient_id: 'chai', qty_actual: 205 }, { ingredient_id: 'day', qty_actual: 12.5 }]);
    expect(countLines(rows, { ly: '1.2.3' })).toContain('Ly giấy');
  });
  it('xem lại: chia thiếu, thừa, đúng số, đếm lần đầu; tiền chỉ cộng loại đã có mốc', () => {
    const r = reviewOf([row({ name: 'túi', book: 150, actual: 147, money: -1050 }), row({ name: 'tem', book: 300, actual: 296, money: -1300 }), row({ name: 'nắp', book: 10, actual: 12, money: 200 }), row({ name: 'ly', book: 5, actual: 5 }), row({ name: 'chai', book: -142, actual: 180, money: 900000, baseline: true })]);
    expect(r.lack.map((x) => x.name)).toEqual(['tem', 'túi']);
    expect([r.extra.length, r.same.length, r.first.length, r.loss]).toEqual([1, 1, 1, 2150]);
    expect(reviewOf([]).loss).toBe(0);
  });
  it('xếp nhóm: chai, card và dây, ly, túi', () => {
    const g = packGroups(rows, { chai: 'chai_330' });
    expect(g.map((x) => [x.name, x.rows.length])).toEqual([['Chai', 1], ['Card và dây', 2], ['Ly và đồ kèm ly', 1], ['Túi', 1]]);
    expect(g[0].bottle).toBe(true);
  });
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
