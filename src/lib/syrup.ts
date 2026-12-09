import { supabase } from './supabase';

/** Nước đường (migration 0120, Tùng 09/12/2026): ghi theo số ml nấu ra; app trừ nguyên liệu theo công thức mẻ đang dùng. */
export type SyrupItem = { ingredient_id: string; name: string; unit: string; qty: number; on_hand: number };
export type SyrupBatch = { id: string; ml: number; date: string; at: string; by: string; status: 'active' | 'reversed'; reason: string | null; mine: boolean };
export type SyrupData = { recipe: { output_qty: number; note: string | null; items: SyrupItem[]; on_hand: number } | null; batches: SyrupBatch[] };

export async function fetchSyrup(outletId: string): Promise<SyrupData> {
  const { data, error } = await supabase.rpc('fn_syrup_batches', { p_outlet: outletId, p_days: 7 });
  if (error) throw error;
  const d = data as any;
  return {
    recipe: d.recipe ? { ...d.recipe, output_qty: Number(d.recipe.output_qty), on_hand: Number(d.recipe.on_hand),
      items: (d.recipe.items || []).map((i: any) => ({ ...i, qty: Number(i.qty), on_hand: Number(i.on_hand) })) } : null,
    batches: (d.batches || []).map((b: any) => ({ ...b, ml: Number(b.ml) }))
  };
}
/** Lượng nguyên liệu dùng cho số ml nấu ra, cùng phép tính với fn_post_syrup (làm tròn 2 số lẻ). */
export const syrupUse = (item: { qty: number }, ml: number, outputQty: number) => Math.round((item.qty * ml / outputQty) * 100) / 100;

export async function postSyrup(outletId: string, ml: number, clientId: string) {
  const { data, error } = await supabase.rpc('fn_post_syrup', { p: { outlet_id: outletId, ml, client_id: clientId } });
  if (error) throw error;
  return data as { id: string };
}
export async function reverseSyrup(id: string, reason: string) {
  const { error } = await supabase.rpc('fn_reverse_syrup', { p: { id, reason } });
  if (error) throw error;
}
