import { supabase } from './supabase';

/** Báo cáo cho chủ (migration 0108): Đối chiếu kho (BK04, BK05), Cần xử lý (BK02), Hạn dùng (BK10). */
export type CheckRow = { date: string; ingredient_id: string; name: string; unit: string; expected: number; net: number; diff: number; used: number; limit: number; /** 0207: dòng ly chia sẵn, tính theo ly */ cup?: boolean; extra?: number;
  over: boolean; /** 0218: số khởi đầu sau khi đặt kho về 0, tiền lệch = 0 */ baseline?: boolean; reason: string | null; note: string | null; by: string; money: number };
export type StockCheck = { rows: CheckRow[]; sell_days: number; end_days: number; late_end_days: number; cogs: number;
  returns: { id: string; code: string; state: string; grams: number }[]; incoming: { id: string; code: string; from_name: string }[] };
const N = (x: unknown) => Number(x ?? 0);

export async function fetchStockCheck(outletId: string, from: string, to: string): Promise<StockCheck> {
  const { data, error } = await supabase.rpc('fn_stock_check', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  const d = data as StockCheck;
  return { ...d, sell_days: N(d.sell_days), end_days: N(d.end_days), late_end_days: N(d.late_end_days), cogs: N(d.cogs),
    rows: (d.rows || []).map((r) => ({ ...r, expected: N(r.expected), net: N(r.net), diff: N(r.diff), used: N(r.used), limit: N(r.limit), money: N(r.money) })),
    returns: (d.returns || []).map((r) => ({ ...r, grams: N(r.grams) })), incoming: d.incoming || [] };
}

/** Phần trăm lệch trên lượng dùng; không dùng gì thì không có phần trăm. */
export const pctOfUse = (diff: number, used: number) => (used > 0 ? Math.round((Math.abs(diff) / used) * 1000) / 10 : null);

/** Cộng dồn theo mặt hàng (BK05): đã dùng, lệch dồn, tiền, số lần vượt mức. Xếp theo tiền lệch lớn nhất trước. */
export function byItem(rows: CheckRow[]) {
  const m = new Map<string, { ingredient_id: string; name: string; unit: string; used: number; diff: number; money: number; overs: number }>();
  for (const r of rows) {
    const x = m.get(r.ingredient_id) || { ingredient_id: r.ingredient_id, name: r.name, unit: r.unit, used: 0, diff: 0, money: 0, overs: 0 };
    x.used += r.used; x.diff += r.baseline ? 0 : r.diff; x.money += r.money; x.overs += r.over ? 1 : 0;
    m.set(r.ingredient_id, x);
  }
  return [...m.values()].sort((a, b) => Math.abs(b.money) - Math.abs(a.money) || Math.abs(b.diff) - Math.abs(a.diff));
}
/** Theo ngày (BK05): tiền lệch của từng ngày và ngày đó có dòng vượt mức không. Ngày cũ trước. */
export function byDay(rows: CheckRow[]) {
  const m = new Map<string, { date: string; money: number; over: boolean }>();
  for (const r of rows) {
    const x = m.get(r.date) || { date: r.date, money: 0, over: false };
    x.money += r.money; x.over = x.over || r.over;
    m.set(r.date, x);
  }
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}
/** Tiền thiếu, thừa và chênh lệch cả kỳ (BK04). */
export function moneyTotals(rows: CheckRow[]) {
  const short = rows.filter((r) => r.money < 0).reduce((t, r) => t + r.money, 0);
  const extra = rows.filter((r) => r.money > 0).reduce((t, r) => t + r.money, 0);
  return { short, extra, net: short + extra };
}

export type AttentionKind = 'tien' | 'kho' | 'cong' | 'anh' | 'han' | 'van_de';
/** key: khóa ổn định của việc (0125); seen: chủ đã bấm Đã xem */
export type AttentionItem = { kind: AttentionKind; level: number; outlet_id: string; outlet: string; title: string; sub: string; link: string; at: string;
  key?: string; seen?: boolean; seen_by?: string | null; seen_at?: string | null };
export const KIND_LABEL: Record<AttentionKind, string> = { tien: 'Tiền', kho: 'Kho', cong: 'Công', anh: 'Ảnh', han: 'Hạn dùng', van_de: 'Vấn đề' };
/** outletIds: chỉ tính các cơ sở màn đang xem (0237); bỏ trống là mọi cơ sở được xem. */
export async function fetchAttention(date?: string, outletIds?: string[]): Promise<{ date: string; items: AttentionItem[] }> {
  const { data, error } = await supabase.rpc('fn_attention_in', { p_date: date ?? null, p_outlets: outletIds ?? null });
  if (error) throw error;
  const d = data as { date: string; items: AttentionItem[] };
  return { date: d.date, items: (d.items || []).map((i) => ({ ...i, level: N(i.level), seen: !!i.seen })) };
}
/** Chủ bấm Đã xem (true) hoặc Bỏ đã xem (false) một việc ở Cần xử lý (thiết kế BK02, Tùng 09/12 17:47). */
export async function markAttention(outletId: string, key: string, seen: boolean) {
  const { error } = await supabase.rpc('fn_mark_attention', { p_outlet: outletId, p_key: key, p_seen: seen });
  if (error) throw error;
}

export type ExpiryBoard = {
  date: string;
  due: { outlet_id: string; name: string; cooked_on: string; sell_until: string; items: number; grams: number; cups?: number }[];
  frozen: { outlet_id: string; name: string; grams: number; oldest: string | null }[];
  return_rates: { outlet_id: string; name: string; rates: { code: string; delivered: number; returned: number; pct: number | null }[] }[];
};
export async function fetchExpiry(scope: string | null, date?: string): Promise<ExpiryBoard> {
  const { data, error } = await supabase.rpc('fn_expiry_board', { p_date: date ?? null, p_scope: scope });
  if (error) throw error;
  const d = data as ExpiryBoard;
  return { date: d.date, due: (d.due || []).map((x) => ({ ...x, items: N(x.items), grams: N(x.grams) })),
    frozen: (d.frozen || []).map((x) => ({ ...x, grams: N(x.grams) })),
    return_rates: (d.return_rates || []).map((o) => ({ ...o, rates: (o.rates || []).map((r) => ({ ...r, delivered: N(r.delivered), returned: N(r.returned), pct: r.pct == null ? null : N(r.pct) })) })) };
}
/** Số ngày giữa hai ngày dạng YYYY-MM-DD. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Việc của đúng một cơ sở (Tùng 09/12 14:29: ở chi nhánh Phan Văn Hớn đừng hiện việc của Gò Dầu). null thì giữ cả chuỗi. */
/** Việc của các cơ sở trong phạm vi đang xem (0124) */
export const attentionIn = (items: AttentionItem[], ids: string[], withSeen = false) => items.filter((i) => ids.includes(i.outlet_id) && (withSeen || !i.seen));
export function attentionFor(items: AttentionItem[], outletId: string | null, alsoOutlets: string[] = []) {
  return outletId ? items.filter((i) => i.outlet_id === outletId || alsoOutlets.includes(i.outlet_id)) : items;
}
