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

/**
 * Đối chiếu chai lúc kiểm kho cuối tháng (Hà 07/12: chai mang đi − bán = chai rỗng + chai tồn + chai sữa dư; Tùng 09/12 17:4x: làm cuối tháng, khi kiểm kho).
 * Sổ chỉ trừ chai khi bán hoặc hủy, nên chai còn sữa nguyên và chai đựng sữa dư vẫn nằm trên sổ: số đếm của chai = cộng ba phần.
 */
export const BOTTLE_CODE = 'chai_330';
export const BOTTLE_PARTS = [
  { key: 'empty', label: 'Chai rỗng' },
  { key: 'full', label: 'Chai còn sữa nguyên' },
  { key: 'leftover', label: 'Chai đựng sữa dư' }
] as const;
export type BottleParts = Partial<Record<(typeof BOTTLE_PARTS)[number]['key'], string>>;
/** Tổng ba phần; chưa gõ phần nào thì '' (dòng chai coi như chưa đếm); có phần không phải số nguyên không âm thì null. */
export function bottleTotal(p: BottleParts): string | null {
  const vs = BOTTLE_PARTS.map((x) => (p[x.key] ?? '').trim());
  if (vs.every((v) => v === '')) return '';
  let t = 0;
  for (const v of vs) {
    if (v === '') continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) return null;
    t += n;
  }
  return String(t);
}
