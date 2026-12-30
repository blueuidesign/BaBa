import { supabase } from './supabase';
import { ddmm } from './format';

/** Hàng tươi theo đợt giao, việc chủ nhờ làm với hàng sắp hết hạn (0207, thiết kế PG12–PG19). */
/** qty: phần còn của đợt giao đó. transfer_id null: phần không rõ của đợt giao nào (đếm dư, chi nhánh tự làm). */
export type Lot = { transfer_id: string | null; code: string | null; received_on: string | null; cooked_on: string | null; sell_until: string | null; delivered: number | null; qty: number };
export const normLots = (l: Lot[] | null | undefined): Lot[] => (l || []).map((x) => ({ ...x, qty: Number(x.qty), delivered: x.delivered == null ? null : Number(x.delivered) }));

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
const plus1 = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
export type Due = 'over' | 'today' | 'soon' | 'ok' | 'none';
export const dueOf = (until: string | null, today: string): Due => (!until ? 'none' : until < today ? 'over' : until === today ? 'today' : until === plus1(today) ? 'soon' : 'ok');
export const DUE_COLOR: Record<Due, string> = { over: 'var(--danger)', today: 'var(--danger)', soon: 'var(--warn)', ok: 'var(--ink-muted)', none: 'var(--ink-muted)' };
/** "Hết hạn hôm nay", "Hết hạn ngày mai", "Đã quá hạn 22/12", "Bán đến hết 25/12" */
export const dueText = (until: string | null, today: string): string => {
  const d = dueOf(until, today);
  return d === 'none' ? 'Chưa rõ hạn' : d === 'today' ? 'Hết hạn hôm nay' : d === 'soon' ? 'Hết hạn ngày mai' : d === 'over' ? `Đã quá hạn ${ddmm(until!)}` : `Bán đến hết ${ddmm(until!)}`;
};
/** Dòng hạn ghi dưới tên món (Tùng 23/12 16:39: không chia nhóm): chỉ phần quá hạn, hết hạn hôm nay hoặc ngày mai. */
export function dueNotes(lots: Lot[], unit: string, today: string): { text: string; color: string }[] {
  const m = new Map<Due, number>();
  for (const l of lots) { const d = dueOf(l.sell_until, today); if (d === 'over' || d === 'today' || d === 'soon') m.set(d, (m.get(d) || 0) + l.qty); }
  return (['over', 'today', 'soon'] as Due[]).filter((d) => m.get(d)).map((d) => ({ text: `${f1(m.get(d)!)} ${unit} ${d === 'over' ? 'đã quá hạn' : d === 'today' ? 'hết hạn hôm nay' : 'hết hạn ngày mai'}`, color: DUE_COLOR[d] }));
}

export type DueItem = { item_id: string; product_id: string | null; name: string; unit: string; qty: number; cooked_on: string | null; sell_until: string; code: string | null; asked: boolean };
export async function fetchDueStock(outletId: string): Promise<DueItem[]> {
  const { data, error } = await supabase.rpc('fn_due_stock', { p_outlet: outletId });
  if (error) throw error;
  return ((data as DueItem[]) || []).map((x) => ({ ...x, qty: Number(x.qty) }));
}

export type ItemLots = {
  item_id: string; product_id: string | null; name: string; label: string | null; unit: string; frozen: boolean; qty: number; book: number; lots: Lot[]; since: string;
  moves: { opening: number; got: number; sold: number; orders: number; wasted: number; counted: number; frozen: number; returned: number };
  frozen_since: string | null; in: { id: string; code: string; at: string; date: string; qty: number }[]; freezes: { id: string; at: string; qty: number; by: string }[];
};
export async function fetchItemLots(outletId: string, itemId: string): Promise<ItemLots> {
  const { data, error } = await supabase.rpc('fn_stock_item_lots', { p_outlet: outletId, p_item: itemId });
  if (error) throw error;
  const d = data as ItemLots;
  return { ...d, qty: Number(d.qty), book: Number(d.book), lots: normLots(d.lots), moves: Object.fromEntries(Object.entries(d.moves || {}).map(([k, v]) => [k, Number(v)])) as ItemLots['moves'],
    in: (d.in || []).map((x) => ({ ...x, qty: Number(x.qty) })), freezes: (d.freezes || []).map((x) => ({ ...x, qty: Number(x.qty) })) };
}

export type TaskAction = 'sell' | 'freeze' | 'return';
export const ACTION_LABEL: Record<TaskAction, string> = { sell: 'Bán nốt', freeze: 'Cấp đông', return: 'Mang về bếp' };
export type StockTask = {
  id: string; item_id: string; product_id: string | null; name: string; label: string | null; unit: string; action: TaskAction; qty: number; cooked_on: string | null; note: string | null;
  status: 'open' | 'done'; done_qty: number | null; transfer_id: string | null; by: string; at: string; done_by: string | null; done_at: string | null; on_hand: number;
};
export async function fetchStockTasks(outletId: string): Promise<StockTask[]> {
  const { data, error } = await supabase.rpc('fn_stock_tasks', { p_outlet: outletId });
  if (error) throw error;
  return parseStockTasks(data);
}
export function parseStockTasks(data: unknown): StockTask[] {
  return ((data as StockTask[]) || []).map((x) => ({ ...x, qty: Number(x.qty), on_hand: Number(x.on_hand), done_qty: x.done_qty == null ? null : Number(x.done_qty) }));
}
/** "Cấp đông 2 ly Mầm Lành Trí Tuệ", "Mang 120 g đậu đỏ đã hấp về bếp" */
export function taskTitle(t: Pick<StockTask, 'action' | 'qty' | 'unit' | 'name' | 'label' | 'product_id'>): string {
  const what = `${f1(t.qty)} ${t.unit} ${t.product_id ? t.name : `${t.name.toLowerCase()}${t.label ? ` ${t.label}` : ''}`}`;
  return t.action === 'return' ? `Mang ${what} về bếp` : `${ACTION_LABEL[t.action]} ${what}`;
}
/** Đường dẫn lập phiếu trả về bếp, điền sẵn một đợt hàng. */
export const returnLink = (x: { item_id: string; cooked_on?: string | null; qty: number; task_id?: string }) =>
  `/giao-hang/moi?${new URLSearchParams({ hang: x.item_id, sl: String(Math.floor(x.qty)), ...(x.cooked_on ? { lam: x.cooked_on } : {}), ...(x.task_id ? { viec: x.task_id } : {}) })}`;
export async function rpcStock(fn: 'fn_post_freeze' | 'fn_post_stock_tasks' | 'fn_finish_stock_task', p: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) throw error;
  return data as { id?: string };
}
