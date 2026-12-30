import { supabase } from './supabase';

/** Kho bếp theo lô (migration 0105, thiết kế BC11) và số tóm tắt cho Trang chủ bếp (BC01). */
export type Lot = { date: string; expires?: string | null; qty: number };
export type LotItem = { ingredient_id: string; name: string; unit: string; qty: number; lots: Lot[] };
export type KitchenStock = {
  today: string;
  cooked: LotItem[];
  frozen: LotItem[];
  in_transit: { id: string; code: string; to_name: string; grams: number; lines: number }[];
  branches: { id: string; name: string; ended_at: string | null }[];
};

const nItem = (x: LotItem): LotItem => ({ ...x, qty: Number(x.qty), lots: (x.lots || []).map((l) => ({ ...l, qty: Number(l.qty) })) });
export async function fetchKitchenStock(kitchenId: string): Promise<KitchenStock> {
  const { data, error } = await supabase.rpc('fn_kitchen_stock', { p_kitchen: kitchenId });
  if (error) throw error;
  return parseKitchenStock(data);
}
export function parseKitchenStock(data: unknown): KitchenStock {
  const d = data as KitchenStock;
  return { ...d, cooked: (d.cooked || []).map(nItem), frozen: (d.frozen || []).map(nItem), branches: d.branches || [],
    in_transit: (d.in_transit || []).map((t) => ({ ...t, grams: Number(t.grams), lines: Number(t.lines) })) };
}

/** Lô còn hạn bán: ngày bán cuối chưa qua (hôm nay vẫn bán được). Lô không có hạn coi như còn hạn. */
export const lotFresh = (l: Lot, today: string) => !l.expires || l.expires >= today;
/** Gam đồ đã nấu còn hạn trong bếp: chỉ cộng lô còn hạn, sổ âm không cộng. */
export const freshGrams = (s: KitchenStock) => s.cooked.reduce((t, i) => t + i.lots.filter((l) => lotFresh(l, s.today)).reduce((a, l) => a + l.qty, 0), 0);
export const frozenGrams = (s: KitchenStock) => s.frozen.reduce((t, i) => t + Math.max(0, i.qty), 0);
/** Lô cấp đông cũ nhất còn trong kho (ngày cấp đông). */
export const oldestFrozen = (s: KitchenStock) => s.frozen.flatMap((i) => i.lots.map((l) => l.date)).sort()[0] || null;

/** Lịch sử kế hoạch nấu-giao (0105, thiết kế BC02 "Lịch sử"). */
export type PlanHistory = { id: string; status: 'active' | 'replaced' | 'open' | 'done'; done_at?: string | null; done_by?: string | null; /** ngày lập, chỉ kế hoạch kiểu mới (0224) có */ for_date?: string | null; created_at: string; by: string; date: string; cups: number; outlets: { name: string; cups: number }[];
  cook_g: number; cooked_g: number; transfers: { id: string; code: string; to_name: string; state: string }[] };
export async function fetchPlanHistory(kitchenId: string): Promise<PlanHistory[]> {
  const { data, error } = await supabase.rpc('fn_delivery_plans', { p_kitchen: kitchenId });
  if (error) throw error;
  return ((data as PlanHistory[]) || []).map((p) => ({ ...p, cups: Number(p.cups), cook_g: Number(p.cook_g), cooked_g: Number(p.cooked_g) }));
}

/** Chi tiết một kế hoạch đã chốt (Tùng 09/12 19:58): số ly từng món, cần nấu và đã nấu từng loại, giao từng chi nhánh. Đọc thẳng các bảng, RLS theo bếp. */
export type PlanDetail = {
  cups: { outlet_id: string; product_id: string; cups: number }[];
  cook: { raw_ingredient_id: string; cooked_ingredient_id: string; need_qty: number; deliver_qty: number; cooked: number; cooking: number }[];
  lines: { outlet_id: string; ingredient_id: string; qty: number }[];
  names: Record<string, { name: string; unit: string }>;
  outletNames: Record<string, string>;
};
export async function fetchPlanDetail(planId: string): Promise<PlanDetail> {
  const [c, k, l, b] = await Promise.all([
    supabase.from('delivery_plan_cups').select('outlet_id,product_id,cups').eq('plan_id', planId),
    supabase.from('delivery_plan_cook').select('raw_ingredient_id,cooked_ingredient_id,need_qty,deliver_qty').eq('plan_id', planId),
    supabase.from('delivery_plan_lines').select('outlet_id,ingredient_id,qty').eq('plan_id', planId),
    supabase.from('cook_batches').select('raw_ingredient_id,cooked_qty').eq('plan_id', planId).eq('status', 'active')
  ]);
  const err = c.error || k.error || l.error || b.error;
  if (err) throw err;
  const batches = (b.data || []) as { raw_ingredient_id: string; cooked_qty: number | null }[];
  const cook = (k.data || []).map((r: any) => ({
    ...r, need_qty: Number(r.need_qty), deliver_qty: Number(r.deliver_qty),
    cooked: batches.filter((x) => x.raw_ingredient_id === r.raw_ingredient_id && x.cooked_qty != null).reduce((a, x) => a + Number(x.cooked_qty), 0),
    cooking: batches.filter((x) => x.raw_ingredient_id === r.raw_ingredient_id && x.cooked_qty == null).length
  }));
  const lines = (l.data || []).map((r: any) => ({ ...r, qty: Number(r.qty) }));
  const cups = (c.data || []).map((r: any) => ({ ...r, cups: Number(r.cups) }));
  const ingIds = [...new Set([...cook.map((r) => r.raw_ingredient_id), ...lines.map((r) => r.ingredient_id)])];
  const outIds = [...new Set([...cups.map((r) => r.outlet_id), ...lines.map((r) => r.outlet_id)])];
  const [ing, out] = await Promise.all([
    ingIds.length ? supabase.from('ingredients').select('id,name,unit').in('id', ingIds) : Promise.resolve({ data: [] as any[] }),
    outIds.length ? supabase.from('outlets').select('id,name').in('id', outIds) : Promise.resolve({ data: [] as any[] })
  ]);
  return {
    cups, cook, lines,
    names: Object.fromEntries((ing.data || []).map((i: any) => [i.id, { name: i.name, unit: i.unit }])),
    outletNames: Object.fromEntries((out.data || []).map((o: any) => [o.id, o.name]))
  };
}

/** Nhãn và đường sửa của một kế hoạch trong lịch sử. Kế hoạch kiểu mới (0224) chạy tới khi bấm Hoàn thành; kiểu nào thì sửa bằng màn kiểu đó. */
export function planState(p: Pick<PlanHistory, 'id' | 'status' | 'for_date'>, flow: boolean): { label: string; on: boolean; edit: string | null } {
  if (p.for_date) { const on = p.status === 'open'; return { label: on ? 'Đang chạy' : p.status === 'done' ? 'Đã hoàn thành' : 'Đã thay', on, edit: on && flow ? '/bep/ke-hoach' : null }; }
  return { label: p.status === 'active' ? 'Đang chạy' : 'Đã thay', on: p.status === 'active', edit: flow ? null : `/bep/ke-hoach?sua=${p.id}` };
}
