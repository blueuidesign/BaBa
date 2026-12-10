import { supabase } from './supabase';

/** Kho theo loại (0136, thiết kế KH07, KH10): mỗi loại hạt có Khô · Đã ngâm · Đã nấu · Cấp đông; null là chưa có mặt hàng loại đó. */
export type StateItem = { ingredient_id: string; name: string; unit: string; needs_soak: boolean; soaked_id: string | null; cooked_id: string | null; frozen_id: string | null;
  dry: number; soaked: number | null; cooked: number | null; frozen: number | null };
export type StateDirect = { state: 'soaked' | 'cooked' | 'frozen'; name: string; qty: number };
export type KitchenStates = { items: StateItem[]; direct: StateDirect[] };

const n = (x: unknown) => (x == null ? null : Number(x));
export async function fetchKitchenStates(outletId: string): Promise<KitchenStates> {
  const { data, error } = await supabase.rpc('fn_kitchen_states', { p_outlet: outletId });
  if (error) throw error;
  const d = data as KitchenStates;
  return { items: (d.items || []).map((i) => ({ ...i, dry: Number(i.dry), soaked: n(i.soaked), cooked: n(i.cooked), frozen: n(i.frozen) })),
    direct: (d.direct || []).map((x) => ({ ...x, qty: Number(x.qty) })) };
}
export const STATE_LABEL: Record<StateDirect['state'], string> = { soaked: 'Sơ chế', cooked: 'Sẵn dùng', frozen: 'Cấp đông' };
/** Nhập thẳng gom theo loại: tổng gam và danh sách từng hạt (KH07). */
export function directByState(d: StateDirect[]) {
  return (['soaked', 'cooked', 'frozen'] as const).map((s) => {
    const rows = d.filter((x) => x.state === s);
    return { state: s, label: STATE_LABEL[s], total: rows.reduce((t, x) => t + x.qty, 0), rows };
  });
}
