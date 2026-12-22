import { supabase } from './supabase';
import { num, unitLabel } from './format';

/**
 * Chuyển khoản chi sang cơ sở khác (0191; Tùng duyệt C1–C6 22/12/2026 14:04; thiết kế CX01–CX09).
 * "Chi phí của ai" và "tiền lấy từ két nào" là hai chuyện: chuyển sang bếp thì két đã trả giữ nguyên,
 * chuyển giữa hai chi nhánh thì người chuyển phải chọn két đã trả tiền.
 */
export type MoveTarget = { id: string; name: string; kitchen: boolean; block: string | null; day_total: number; stock: Record<string, number> };
export type MoveItem = { id: string; name: string; unit: string; qty: number; stock: number };
export type MoveInfo = {
  src?: 'till' | 'outside';
  /** Két đang trả khoản này; null = Không lấy từ két */
  till?: { id: string; name: string } | null;
  day_total?: number;
  items?: MoveItem[];
  targets: MoveTarget[];
};
/** Dấu vết chuyển của một khoản chi (cột tính sẵn expense_move): tên cơ sở chuyển đi, chuyển đến, két đã trả */
export type ExpenseMove = { from: string | null; to: string | null; till: string | null; by: string | null; at: string | null };
/** Một khoản đã lấy từ két của cơ sở (fn_till_expenses); for_outlet = chi phí đã chuyển sang cơ sở nào */
export type TillExpense = { name: string; amount_vnd: number; for_outlet: string | null };

export async function fetchMoveInfo(id: string): Promise<MoveInfo> {
  const { data, error } = await supabase.rpc('fn_expense_move_info', { p_id: id });
  if (error) throw error;
  return data as MoveInfo;
}

export async function fetchTillExpenses(outletId: string, date: string): Promise<TillExpense[]> {
  const { data, error } = await supabase.rpc('fn_till_expenses', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return (data || []) as TillExpense[];
}

export const tillExpenseName = (x: TillExpense) => (x.for_outlet ? `${x.name} (cho ${x.for_outlet})` : x.name);

/** Khoản lấy từ két, chuyển sang chi nhánh có két riêng và két đó chưa phải két đã trả: phải hỏi. */
export const needTill = (info: MoveInfo, to: MoveTarget | undefined) => !!to && !to.kitchen && info.src === 'till' && !!info.till && info.till.id !== to.id;

/** Hàng đi cùng tiền: tồn hai nơi trước và sau. Nơi chuyển đi thiếu hàng thì tồn âm, vẫn cho chuyển (C4). */
export function stockRows(info: MoveInfo, to: MoveTarget) {
  return (info.items || []).map((i) => ({
    ...i, qty: Number(i.qty), fromBefore: Number(i.stock), fromAfter: Number(i.stock) - Number(i.qty),
    toBefore: Number(to.stock[i.id] || 0), toAfter: Number(to.stock[i.id] || 0) + Number(i.qty)
  }));
}
/** Số tồn kèm đơn vị, số âm viết dấu trừ thật */
export const qtyText = (v: number, unit: string) => `${v < 0 ? '−' : ''}${num(Math.abs(v), 1)} ${unitLabel(unit)}`;
