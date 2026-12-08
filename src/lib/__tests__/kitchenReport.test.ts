import { describe, expect, it } from 'vitest';
import { flowParts, kitchenDayText, type KitchenDay } from '../kitchenReport';

describe('báo cáo bếp (BK08, BK20)', () => {
  it('năm phần cộng lại đúng phần nấu ra; phần còn lại lấy bằng phép trừ', () => {
    const r = flowParts({ made_g: 26800, made_vnd: 2716000, sold_g: 11800, sold_vnd: 1195000, returned_g: 10200, returned_vnd: 1032000, wasted_g: 1100, wasted_vnd: 109000, lost_g: 800, lost_vnd: 81000 });
    expect(r.parts.map((p) => [p.key, p.g, p.pct])).toEqual([['sold', 11800, 44], ['returned', 10200, 38], ['rest', 2900, 11], ['wasted', 1100, 4], ['lost', 800, 3]]);
    expect(r.over).toBe(0);
  });
  it('phần đã đi lớn hơn phần nấu ra trong kỳ thì báo không khớp', () => {
    expect(flowParts({ made_g: 100, made_vnd: 0, sold_g: 150, sold_vnd: 0, returned_g: 0, returned_vnd: 0, wasted_g: 0, wasted_vnd: 0, lost_g: 0, lost_vnd: 0 }).over).toBe(50);
  });
  it('chữ báo cáo ngày bếp có đủ các mục', () => {
    const d: KitchenDay = { date: '2026-12-08', name: 'Bếp chính 01', returns: [{ id: 't', code: 'TV-0812-01', from_name: 'Gò Dầu', kind: 'return_expired', grams: 1420 }], frozen_in: 1420,
      cook: { batches: 4, kinds: 8, raw: 7938, cooked: 7962, cooking: 0 }, deliveries: [{ id: 'p', code: 'PG-0812-01', to_name: 'Gò Dầu', state: 'sent', lines: 11, grams: 3715 }],
      stock: { cooked: 25, frozen: 2760, raw: 31400 }, purchases: { count: 0, total: 0 }, waste: [] };
    const t = kitchenDayText(d);
    expect(t).toContain('BÁO CÁO NGÀY 08/12 · BẾP CHÍNH 01');
    expect(t).toContain('Gò Dầu · TV-0812-01: 1.420 g');
    expect(t).toContain('4 mẻ, 8 loại hạt · tỷ lệ đang đặt 1:1');
    expect(t).toContain('Gò Dầu · PG-0812-01 · 11 dòng: 3.715 g · chờ chi nhánh xác nhận');
    expect(t).toContain('Hạt gốc: 31,4 kg');
    expect(t).toContain('Mua: không có · Hủy: không có');
  });
});
