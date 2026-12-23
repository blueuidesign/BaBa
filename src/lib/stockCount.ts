import type { CupCount, WeighInput } from './weigh';

/** Kiểm kho (0194, thiết kế KO01–KO06). count: phần thiếu, thừa vào Hao hụt; reset: kiểm lại từ đầu, chỉ chủ cơ sở và admin. */
export type CountMode = 'count' | 'reset';
export type CountReason = 'broken' | 'missed' | 'other';
/** line là mã lý do của từng dòng trong stock_count_lines (bảng chỉ nhận các mã cũ). */
export const COUNT_REASONS: { id: CountReason; label: string; line: 'shrink' | 'purchase_missed' | 'other' }[] = [
  { id: 'broken', label: 'Rơi, hỏng', line: 'shrink' },
  { id: 'missed', label: 'Quên ghi nhập', line: 'purchase_missed' },
  { id: 'other', label: 'Khác', line: 'other' }
];

/** Một dòng xem trước từ fn_count_preview. baseline: loại này đếm lần đầu, không tính thừa thiếu. */
export type PreviewRow = { ingredient_id: string; name: string; unit: string; grp: string; book: number; actual: number; money: number; priced: boolean; baseline: boolean; /** 0206: dòng ly chia sẵn */ product_id?: string | null; cup_state?: 'fresh' | 'frozen' | null };
/** Chia các dòng xem trước: thiếu, thừa, đúng số, đếm lần đầu; loss = tiền ghi vào Hao hụt (âm là thừa nhiều hơn thiếu). */
export function reviewOf(rows: PreviewRow[]) {
  const first = rows.filter((r) => r.baseline), rest = rows.filter((r) => !r.baseline);
  const d = (r: PreviewRow) => r.actual - r.book;
  const by = (a: PreviewRow, b: PreviewRow) => Math.abs(b.money) - Math.abs(a.money);
  const lack = rest.filter((r) => d(r) < -0.05).sort(by), extra = rest.filter((r) => d(r) > 0.05).sort(by);
  return { lack, extra, first, same: rest.filter((r) => Math.abs(d(r)) <= 0.05), loss: -[...lack, ...extra].reduce((t, r) => t + r.money, 0) || 0 };
}
/** Các dòng vật tư đã gõ số. Trả câu lỗi khi có số không hợp lệ. */
export function countLines(rows: { ingredient_id: string; name: string }[], vals: Record<string, string>): { ingredient_id: string; qty_actual: number }[] | string {
  const out: { ingredient_id: string; qty_actual: number }[] = [];
  for (const r of rows) {
    const v = (vals[r.ingredient_id] ?? '').trim();
    if (v === '') continue;
    const n = Number(v.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return `Số đếm của ${r.name} chưa đúng. Gõ một số từ 0 trở lên.`;
    out.push({ ingredient_id: r.ingredient_id, qty_actual: n });
  }
  return out;
}

/**
 * Đối chiếu chai (Hà 07/12: chai mang đi − bán = chai rỗng + chai tồn + chai sữa dư).
 * Sổ chỉ trừ chai khi bán hoặc hủy, nên chai còn sữa nguyên và chai đựng sữa dư vẫn nằm trên sổ: số đếm của chai = cộng ba phần.
 */
export const BOTTLE_CODE = 'chai_330';
export const BOTTLE_PARTS: { key: 'empty' | 'full' | 'leftover'; label: string; sub?: string }[] = [
  { key: 'empty', label: 'Chai rỗng' },
  { key: 'full', label: 'Chai còn sữa', sub: 'Chưa bán, còn nguyên' },
  { key: 'leftover', label: 'Chai đựng sữa dư' }
];
export type BottleParts = Partial<Record<'empty' | 'full' | 'leftover', string>>;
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

/** Xếp vật tư theo nhóm để đếm: chai trước, rồi card và dây, ly và đồ kèm ly, túi. */
export function packGroups<T extends { ingredient_id: string; name: string }>(rows: T[], codes: Record<string, string>): { name: string; bottle: boolean; rows: T[] }[] {
  const of = (r: T) => (codes[r.ingredient_id] === BOTTLE_CODE ? 0 : /^(card|dây)/i.test(r.name) ? 1 : /^túi/i.test(r.name) ? 3 : 2);
  return ['Chai', 'Card và dây', 'Ly và đồ kèm ly', 'Túi'].map((name, i) => ({ name, bottle: i === 0, rows: rows.filter((r) => of(r) === i) })).filter((x) => x.rows.length);
}

export type CountDraft = { date: string; mode: CountMode | null; vals: Record<string, string>; bottle: BottleParts; weigh: Record<string, WeighInput>; /** 0206: ly chia sẵn đã đếm. Bản cũ không có. */ cups?: Record<string, CupCount> };
export const countDraftKey = (outletId: string) => `baba.count.draft2.${outletId}`;
/** Số đang gõ dở trên máy; chỉ dùng trong ngày, vì hôm sau số trên sổ đã khác. */
export function readCountDraft(outletId: string, today: string): CountDraft | null {
  try { const d = JSON.parse(localStorage.getItem(countDraftKey(outletId)) || 'null') as CountDraft | null; return d && d.date === today ? d : null; } catch { return null; }
}
