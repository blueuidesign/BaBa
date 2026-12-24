import { describe, expect, it } from 'vitest';
import { cardDay, moveLabel, type StockCard } from '../stockCard';

const card: StockCard = { name: 'Hạt điều đã nấu', unit: 'g', date: '2026-12-11', unit_cost: 140, start: 943, end: 0,
  day: [{ reason: 'sale_packaging', ref: 'orders', qty: -140, refs: 8 }, { reason: 'waste', ref: 'day_ends', qty: -23, refs: 1 }, { reason: 'count_adjust', ref: 'day_ends', qty: -28, refs: 1 }, { reason: 'transfer_out', ref: 'stock_transfers', qty: -732, refs: 1 }],
  weigh: { gross: 842, tare: 110, net: 732, expected: 760, diff: -28, used: 163, limit: 8, over: true, reason: 'múc tay nhiều hơn công thức', note: null, at: '', by: 'Lan', vnd: -3920, book: 780 },
  since: null, history: [] };

describe('thẻ kho (BK06)', () => {
  it('phần trước lúc cân bỏ dòng chỉnh theo số cân; chai tồn = sổ lúc cân − lẽ ra còn', () => {
    const d = cardDay(card);
    expect(d.before.map((x) => x.reason)).toEqual(['sale_packaging', 'waste']);
    expect(d.book).toBe(780);
    expect(d.inBottles).toBe(20);
  });
  it('chưa cân thì sổ cuối ngày lấy theo phát sinh', () => {
    expect(cardDay({ ...card, weigh: null, day: card.day.slice(0, 2) }).book).toBe(943 - 140 - 23);
  });
  it('ngày kiểm theo nguyên liệu: dòng chỉnh theo số cân nằm trong ngày, sổ cuối ngày nối được với sổ đầu ngày sau (0215)', () => {
    const d = cardDay({ ...card, weigh: null, group: { id: 'g', at: '', by: null, over: false }, end: 20 });
    expect(d.before.map((x) => x.reason)).toEqual(['sale_packaging', 'waste', 'count_adjust', 'transfer_out']);
    expect(d.book).toBe(20);
  });
  it('tên dòng sổ', () => {
    expect(moveLabel('freeze_out', 'stock_freezes')).toBe('Cất vào tủ đông');
    expect(moveLabel('sale_packaging', 'orders', 8)).toBe('Bán · 8 đơn');
    expect(moveLabel('waste', 'day_ends')).toBe('Chai hủy cuối ngày');
    expect(moveLabel('count_adjust', 'stock_counts')).toBe('Kiểm kho');
  });
});
