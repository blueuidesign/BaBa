import { cardOff, otherDisc } from './discount';

export type DiscOrder = { discount_vnd: number; discount_kind: string | null; card_count: number; card_unit_vnd: number; card_returned?: number };
export type DiscSummary = { total: number; cardOrders: number; cards: number; back: number; card: number; pctOrders: number; pct: number; moneyOrders: number; money: number };

/** Gộp tiền giảm trong kỳ theo loại. Đơn vừa có card vừa giảm cách khác tính ở cả hai loại, mỗi loại đúng phần tiền của nó.
 *  Đơn cũ không ghi kiểu giảm (trước 0063): xếp vào giảm theo tiền, trừ khi dòng đơn cho biết là giảm %. */
export function sumDiscounts(rows: (DiscOrder & { lines_pct?: boolean })[]): DiscSummary {
  const s: DiscSummary = { total: 0, cardOrders: 0, cards: 0, back: 0, card: 0, pctOrders: 0, pct: 0, moneyOrders: 0, money: 0 };
  rows.forEach((o) => {
    if (o.discount_vnd <= 0) return;
    s.total += o.discount_vnd;
    if (o.card_count > 0) { s.cardOrders++; s.cards += o.card_count; s.back += o.card_returned || 0; s.card += cardOff({ count: o.card_count, unit: o.card_unit_vnd }); }
    const other = otherDisc(o);
    if (other <= 0) return;
    if (o.discount_kind === 'pct' || (!o.discount_kind && o.lines_pct)) { s.pctOrders++; s.pct += other; } else { s.moneyOrders++; s.money += other; }
  });
  return s;
}
