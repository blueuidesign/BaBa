import { describe, expect, it } from 'vitest';
import { leftoverLines, unhandled } from '../../components/MilkLeftover';
import { attentionIn, type AttentionItem } from '../ownerReports';

describe('sữa lẻ (0125)', () => {
  it('phần sữa lẻ hôm trước chưa chọn đổ thêm hay hủy thì còn thiếu', () => {
    const prev = [{ from_day_end_id: 'd', date: '2026-12-08', product_id: 'a', ml: 120 }, { from_day_end_id: 'd', date: '2026-12-08', product_id: 'b', ml: 80 }];
    expect(unhandled(prev, { a: 'topup' }).map((x) => x.product_id)).toEqual(['b']);
    expect(unhandled(prev, { a: 'topup', b: 'discard' })).toEqual([]);
  });
  it('chỉ gửi món có ml lớn hơn 0', () => {
    expect(leftoverLines({ a: 120, b: 0 })).toEqual([{ product_id: 'a', ml: 120 }]);
  });
});

describe('Đã xem ở Cần xử lý', () => {
  const it0 = (o: Partial<AttentionItem>) => ({ kind: 'tien', level: 3, outlet_id: 'x', outlet: 'X', title: 't', sub: '', link: '/', at: '', ...o }) as AttentionItem;
  it('mặc định bỏ việc đã xem; màn Cần xử lý lấy cả hai', () => {
    const items = [it0({ key: '1' }), it0({ key: '2', seen: true }), it0({ key: '3', outlet_id: 'y' })];
    expect(attentionIn(items, ['x']).map((i) => i.key)).toEqual(['1']);
    expect(attentionIn(items, ['x'], true).map((i) => i.key)).toEqual(['1', '2']);
  });
});
