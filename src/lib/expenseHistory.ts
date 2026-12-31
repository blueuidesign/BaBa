import { supabase } from './supabase';
import type { ExpenseRow } from './expenses';
import { ddmm, num, unitLabel, vnd } from './format';

/**
 * Xem khoản chi đã sửa, đã hủy (Tùng 31/12/2026 19:05, 21:09; thiết kế DS01–DS04). Chỉ đọc.
 * Sửa một khoản = bản cũ `reversed` + dòng đảo (`reversal_of`, ghi ai sửa, lúc nào, lý do) + bản mới (`replaces_id`).
 * Sửa nhiều lần thì các bản nối nhau bằng `replaces_id`.
 */
export const EXPENSE_SELECT = '*,in_till,move:expense_move';

export type Reversal = Pick<ExpenseRow, 'id' | 'reversal_of' | 'reversal_reason' | 'created_by' | 'created_at'>;
/** versions: các bản đọc được, cũ nhất trước; revOf: dòng đảo theo id bản bị thay */
export type ExpenseChain = { versions: ExpenseRow[]; revOf: Record<string, Reversal> };

/** moved: đã chuyển sang cơ sở khác; edited: đã có bản thay; cancelled: hủy hẳn */
export type GoneKind = 'moved' | 'edited' | 'cancelled';

/** hasNew: có bản mới thay nó, kể cả khi bản mới nằm ngoài kỳ đang xem */
export function goneKind(r: Pick<ExpenseRow, 'reversal_reason' | 'move'>, hasNew: boolean): GoneKind {
  const why = r.reversal_reason || '';
  // "Chuyển sang cơ sở …" là cách ghi trước 0191, lúc đó chưa có cột nơi chuyển đến
  if (r.move?.to || why.startsWith('Chuyển sang ')) return 'moved';
  // Sửa phiếu nhập (0130) hủy cả phiếu cũ rồi ghi phiếu mới, khoản chi mới không nối bằng replaces_id
  return hasNew || why === 'Sửa khoản chi' || why.startsWith('Sửa phiếu') ? 'edited' : 'cancelled';
}

const MAX_STEPS = 30;

export async function fetchExpenseChain(row: ExpenseRow): Promise<ExpenseChain> {
  const versions = [row];
  for (let i = 0; i < MAX_STEPS && versions[0].replaces_id; i++) {
    const { data, error } = await supabase.from('expenses').select(EXPENSE_SELECT).eq('id', versions[0].replaces_id).maybeSingle();
    if (error) throw error;
    if (!data) break; // bản trước ở cơ sở mình không xem được
    versions.unshift(data as unknown as ExpenseRow);
  }
  for (let i = 0; i < MAX_STEPS && versions[versions.length - 1].status === 'reversed'; i++) {
    const { data, error } = await supabase.from('expenses').select(EXPENSE_SELECT).eq('replaces_id', versions[versions.length - 1].id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    if (!data) break;
    versions.push(data as unknown as ExpenseRow);
  }
  const { data, error } = await supabase.from('expenses').select('id,reversal_of,reversal_reason,created_by,created_at').in('reversal_of', versions.map((v) => v.id));
  if (error) throw error;
  return { versions, revOf: Object.fromEntries(((data || []) as Reversal[]).map((x) => [x.reversal_of as string, x])) };
}

export type Names = {
  cat: (id: string | null) => string;
  outlet: (id: string) => string;
  source: (r: ExpenseRow) => string;
  /** Đơn vị kho và hệ số đổi từ đơn vị mua của một mặt hàng */
  unit: (id: string | null) => { unit: string; factor: number } | null;
};
export type Change = { label: string; from: string; to: string };

/** Số lượng lưu theo đơn vị mua (kg…); hiện theo đơn vị kho như lúc gõ */
export function qtyText(r: ExpenseRow, n: Names): string {
  if (r.qty == null) return 'không ghi';
  const u = n.unit(r.ingredient_id);
  return u ? `${num(Number(r.qty) * u.factor, 2)} ${unitLabel(u.unit)}` : num(Number(r.qty), 2);
}
const month = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const periodText = (r: ExpenseRow) => (!r.period_from ? 'không chia tháng'
  : month(r.period_from) === month(r.period_to || r.period_from) ? month(r.period_from) : `${month(r.period_from)} – ${month(r.period_to || r.period_from)}`);
export const dayText = (d: string, withYear: boolean) => (withYear ? `${ddmm(d)}/${d.slice(0, 4)}` : ddmm(d));

/** Những gì khác nhau giữa hai bản liền nhau, thứ quan trọng trước */
export function expenseChanges(a: ExpenseRow, b: ExpenseRow, n: Names): Change[] {
  const out: Change[] = [];
  const add = (label: string, from: string, to: string) => { if (from !== to) out.push({ label, from, to }); };
  if (a.outlet_id !== b.outlet_id) add('Cơ sở', n.outlet(a.outlet_id), n.outlet(b.outlet_id));
  const y = a.spent_on.slice(0, 4) !== b.spent_on.slice(0, 4);
  add('Ngày chi', dayText(a.spent_on, y), dayText(b.spent_on, y));
  add('Số tiền', vnd(a.amount_vnd), vnd(b.amount_vnd));
  add('Tên', a.item_name || 'không ghi', b.item_name || 'không ghi');
  if (a.category_id !== b.category_id) add('Loại chi', n.cat(a.category_id), n.cat(b.category_id));
  add('Số lượng', qtyText(a, n), qtyText(b, n));
  add('Cộng vào kho', a.purchase_id ? 'có' : 'không', b.purchase_id ? 'có' : 'không');
  add('Nguồn tiền', n.source(a), n.source(b));
  if (a.fund_place && b.fund_place) add('Trừ quỹ', a.fund_skip ? 'không' : 'có', b.fund_skip ? 'không' : 'có');
  if (a.before_count != null && b.before_count != null) add('Lấy tiền', a.before_count ? 'trước khi kiểm két' : 'sau khi kiểm két', b.before_count ? 'trước khi kiểm két' : 'sau khi kiểm két');
  add('Tính cho tháng', periodText(a), periodText(b));
  add('Ghi chú', a.note?.trim() || 'không ghi', b.note?.trim() || 'không ghi');
  return out;
}
