import { supabase } from './supabase';

/** Mẻ nấu ở bếp và mặt hàng "đã nấu" (migration 0096, thiết kế BC04). */
export type CookItem = { ingredient_id: string; name: string; unit: string; raw_on_hand: number; cooked_id: string | null; cooked_on_hand: number; ratio: number | null; batch_count: number };
/** cooking: đã cân hạt gốc, chưa có số cân sau khi nấu (0102). Khi đó cooked_qty và ratio rỗng. */
export type CookBatch = { id: string; name: string; unit: string; raw_qty: number; cooked_qty: number | null; ratio: number | null; cooking: boolean; cooked_on: string; note: string | null; status: 'active' | 'reversed'; reverse_reason: string | null; by: string; at: string; can_reverse: boolean };
export type CookData = { sell_days: number; items: CookItem[]; batches: CookBatch[] };

export async function fetchCookBatches(outletId: string): Promise<CookData> {
  const { data, error } = await supabase.rpc('fn_cook_batches', { p_outlet: outletId, p_since: null });
  if (error) throw error;
  const d = data as CookData;
  return {
    sell_days: d.sell_days,
    items: (d.items || []).map((i) => ({ ...i, raw_on_hand: Number(i.raw_on_hand), cooked_on_hand: Number(i.cooked_on_hand), ratio: i.ratio == null ? null : Number(i.ratio), batch_count: Number(i.batch_count) })),
    batches: (d.batches || []).map((b) => ({ ...b, cooking: !!b.cooking, raw_qty: Number(b.raw_qty), cooked_qty: b.cooked_qty == null ? null : Number(b.cooked_qty), ratio: b.ratio == null ? null : Number(b.ratio) }))
  };
}
export async function rpcCook(fn: 'fn_post_cook_batch' | 'fn_reverse_cook_batch' | 'fn_finish_cook_batch', p: Record<string, unknown>) {
  const { error } = await supabase.rpc(fn, { p });
  if (error) throw error;
}

/** Đọc ô số cân: nhận dấu phẩy thập phân; trả null khi trống hoặc không phải số dương. */
export function parseWeight(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
/** Tỷ lệ nấu: cân sau chia cân trước. 600 g sống ra 690 g chín là 1,15. */
export const cookRatio = (raw: number, cooked: number) => Math.round((cooked / raw) * 1000) / 1000;
export const ratioLabel = (r: number) => `1 : ${r.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`;
/** Ngày bán cuối của đồ nấu ngày d khi được bán thêm n ngày sau ngày nấu. */
export function sellUntil(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
