/** Kiểm kho (thiết kế BK21, BK22): so số đếm với số trên sổ, ra lệch và tiền. */
export type CountReason = 'broken' | 'non_sale' | 'miscount' | 'other';
/** Lý do theo thiết kế BK22. line là mã lý do của từng dòng trong sổ kiểm kê (bảng stock_count_lines chỉ nhận các mã cũ). */
export const COUNT_REASONS: { id: CountReason; label: string; line: 'spoiled' | 'other' }[] = [
  { id: 'broken', label: 'Vỡ, hỏng chưa ghi hủy', line: 'spoiled' },
  { id: 'non_sale', label: 'Dùng ngoài bán', line: 'other' },
  { id: 'miscount', label: 'Đếm nhầm lần trước', line: 'other' },
  { id: 'other', label: 'Khác', line: 'other' }
];
export type CountDiff = { ingredient_id: string; name: string; unit: string; book: number; counted: number; diff: number; money: number | null };
/** Chỉ các dòng đã gõ số hợp lệ (số không âm). Tiền = lệch × giá chuẩn; không có giá thì để trống. Dòng lệch lớn (theo tiền, rồi theo số) đứng trước. */
export function countDiffs(stock: { ingredient_id: string; name: string; unit: string; qty_on_hand: number }[], vals: Record<string, string>, cost: Record<string, number>): CountDiff[] {
  const out: CountDiff[] = [];
  for (const s of stock) {
    const raw = (vals[s.ingredient_id] ?? '').trim();
    if (raw === '') continue;
    const n = Number(raw.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) continue;
    const diff = Math.round((n - s.qty_on_hand) * 1000) / 1000;
    out.push({ ingredient_id: s.ingredient_id, name: s.name, unit: s.unit, book: s.qty_on_hand, counted: n, diff, money: cost[s.ingredient_id] == null ? null : Math.round(diff * cost[s.ingredient_id]) });
  }
  return out.sort((a, b) => Math.abs(b.money ?? 0) - Math.abs(a.money ?? 0) || Math.abs(b.diff) - Math.abs(a.diff));
}
