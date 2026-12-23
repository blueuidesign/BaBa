/** Một dòng sổ kho "Khách trả card" của một đơn (0200). */
export type CardMove = { qty_delta: number | string; created_at: string; created_by: string | null };
export type CardFix = { at: string; by: string | null; from: number; to: number };

/** Các lần sửa số card cộng kho sau khi lưu đơn. Dòng ghi cùng lúc với đơn là số ban đầu, không phải lần sửa. */
export function cardFixes(moves: CardMove[], orderAt: string): CardFix[] {
  const out: CardFix[] = [];
  let cur = 0;
  moves.forEach((m) => {
    const from = cur;
    cur += Number(m.qty_delta);
    if (m.created_at !== orderAt) out.push({ at: m.created_at, by: m.created_by, from, to: cur });
  });
  return out;
}
