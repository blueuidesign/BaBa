import { supabase } from './supabase';

/** Mẻ ngâm ở bếp (0136, thiết kế KH04): khô → đã ngâm, cân khô trước, cân đã ngâm sau. */
export type SoakItem = { ingredient_id: string; name: string; unit: string; soak_ratio: number; cook_ratio: number; dry_on_hand: number; soaked_on_hand: number;
  /** gam đã ngâm kế hoạch đang chạy còn cần (đã trừ phần lấy ra nấu); null khi chưa có kế hoạch */ plan_soaked: number | null;
  soaking: { id: string; raw_qty: number; at: string; by: string }[]; ratio: number | null };
export type SoakBatch = { id: string; name: string; raw_qty: number; soaked_qty: number | null; ratio: number | null; soaking: boolean; soaked_on: string; status: 'active' | 'reversed'; reverse_reason: string | null; by: string; at: string; can_reverse: boolean };
export type SoakData = { items: SoakItem[]; batches: SoakBatch[]; has_plan: boolean };

const N = (x: unknown) => Number(x || 0);
export async function fetchSoak(outletId: string): Promise<SoakData> {
  const { data, error } = await supabase.rpc('fn_soak_batches', { p_outlet: outletId });
  if (error) throw error;
  const d = data as SoakData;
  return {
    has_plan: !!d.has_plan,
    items: (d.items || []).map((i) => ({ ...i, soak_ratio: N(i.soak_ratio) || 1, cook_ratio: N(i.cook_ratio) || 1, dry_on_hand: N(i.dry_on_hand), soaked_on_hand: N(i.soaked_on_hand),
      plan_soaked: i.plan_soaked == null ? null : N(i.plan_soaked), ratio: i.ratio == null ? null : N(i.ratio), soaking: (i.soaking || []).map((s) => ({ ...s, raw_qty: N(s.raw_qty) })) })),
    batches: (d.batches || []).map((b) => ({ ...b, raw_qty: N(b.raw_qty), soaked_qty: b.soaked_qty == null ? null : N(b.soaked_qty), ratio: b.ratio == null ? null : N(b.ratio) }))
  };
}
export async function rpcSoak(fn: 'fn_post_soak_batch' | 'fn_finish_soak_batch' | 'fn_reverse_soak_batch', p: Record<string, unknown>) {
  const { error } = await supabase.rpc(fn, { p });
  if (error) throw error;
}

/**
 * Cần ngâm thêm (Tùng 09:47: lấy từ kho có sẵn, chỉ ngâm phần thiếu, ngâm dư được):
 * cần = kế hoạch cần đã ngâm − đã ngâm kho có − phần đang ngâm (quy ra đã ngâm theo tỷ lệ); khô gợi ý = cần ÷ tỷ lệ ngâm.
 */
export function soakNeed(i: SoakItem) {
  const pending = i.soaking.reduce((t, s) => t + s.raw_qty * i.soak_ratio, 0);
  const need = i.plan_soaked ?? 0;
  const more = Math.max(0, Math.round(need - Math.max(0, i.soaked_on_hand) - pending));
  return { need, have: Math.max(0, i.soaked_on_hand), pending: Math.round(pending), more, dry: Math.round(more / (i.soak_ratio || 1)) };
}
