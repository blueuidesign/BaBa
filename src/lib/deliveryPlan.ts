import { supabase } from './supabase';

/** Kế hoạch giao của bếp (migration 0101, thiết kế BC02, BC03): số ly từng món cho từng chi nhánh → gam từng loại cần giao và cần nấu. */
export type PlanIngredient = { ingredient_id: string; raw_id: string; name: string; unit: string; kitchen_cooked: number; kitchen_raw: number };
export type PlanProduct = { product_id: string; name: string; sold_recent: number; items: { ingredient_id: string; qty: number }[] };
export type PlanOutlet = { id: string; name: string; stock: Record<string, number>; products: PlanProduct[] };
export type DeliveryPlan = { cups_per_day: number; days: number; ingredients: PlanIngredient[]; outlets: PlanOutlet[] };
/** Số ly bếp nhập: cups[chi nhánh][món]. Chưa nhập thì lấy mức mặc định. */
export type PlanCups = Record<string, Record<string, number>>;

export async function fetchDeliveryPlan(kitchenId: string): Promise<DeliveryPlan> {
  const { data, error } = await supabase.rpc('fn_delivery_plan', { p_kitchen: kitchenId });
  if (error) throw error;
  const d = data as DeliveryPlan;
  return {
    cups_per_day: d.cups_per_day, days: d.days,
    ingredients: (d.ingredients || []).map((i) => ({ ...i, kitchen_cooked: Number(i.kitchen_cooked), kitchen_raw: Number(i.kitchen_raw) })),
    outlets: (d.outlets || []).map((o) => ({ ...o, stock: Object.fromEntries(Object.entries(o.stock || {}).map(([k, v]) => [k, Number(v)])),
      products: (o.products || []).map((p) => ({ ...p, sold_recent: Number(p.sold_recent), items: (p.items || []).map((x) => ({ ...x, qty: Number(x.qty) })) })) }))
  };
}

export const defaultCups = (plan: DeliveryPlan) => plan.cups_per_day * plan.days;
export const cupsOf = (plan: DeliveryPlan, cups: PlanCups, outletId: string, productId: string) => cups[outletId]?.[productId] ?? defaultCups(plan);

/** Gam từng mặt hàng đã nấu một chi nhánh cần cho số ly đã nhập. */
export function outletNeed(plan: DeliveryPlan, cups: PlanCups, o: PlanOutlet): Record<string, number> {
  const need: Record<string, number> = {};
  for (const p of o.products) {
    const n = cupsOf(plan, cups, o.id, p.product_id);
    for (const it of p.items) need[it.ingredient_id] = (need[it.ingredient_id] || 0) + it.qty * n;
  }
  return need;
}
/** Cần giao = cần cho số ly − phần chi nhánh đang còn trên sổ (sổ âm thì coi như không còn; không giao số âm). */
export function outletDeliver(plan: DeliveryPlan, cups: PlanCups, o: PlanOutlet): Record<string, number> {
  const need = outletNeed(plan, cups, o);
  const out: Record<string, number> = {};
  for (const [id, g] of Object.entries(need)) {
    const give = Math.max(0, Math.round(g - Math.max(0, o.stock[id] || 0)));
    if (give > 0) out[id] = give;
  }
  return out;
}
export type PlanTotal = PlanIngredient & { deliver: number; cook: number };
/** Cả chuỗi: tổng cần giao từng loại, và cần nấu thêm = cần giao − đồ đã nấu bếp đang có. Hạt gốc tạm tính 1:1. */
export function planTotals(plan: DeliveryPlan, cups: PlanCups): PlanTotal[] {
  const sum: Record<string, number> = {};
  for (const o of plan.outlets) for (const [id, g] of Object.entries(outletDeliver(plan, cups, o))) sum[id] = (sum[id] || 0) + g;
  return plan.ingredients.map((i) => {
    const deliver = sum[i.ingredient_id] || 0;
    return { ...i, deliver, cook: Math.max(0, Math.round(deliver - Math.max(0, i.kitchen_cooked))) };
  }).filter((t) => t.deliver > 0);
}
