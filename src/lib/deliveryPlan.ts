import { supabase } from './supabase';

/** Kế hoạch nấu-giao của bếp (migration 0101, thiết kế BC02, BC03): số ly từng món cho từng chi nhánh → gam từng loại cần giao và cần nấu. */
/** 0136: needs_soak loại cần ngâm (nấu từ đã ngâm, cook_ratio tính từ đã ngâm), soak_ratio gam đã ngâm từ 1 g khô, kitchen_soaked đã ngâm bếp có. */
export type PlanIngredient = { ingredient_id: string; raw_id: string; name: string; unit: string; kitchen_cooked: number; kitchen_raw: number; /** gam đã nấu từ 1 g gốc (0122) */ cook_ratio?: number;
  needs_soak?: boolean; soak_ratio?: number; kitchen_soaked?: number };
/** items: phần do bếp nấu (theo mặt hàng đã nấu). extras: bột chuyển kho không nấu. */
/** 0136: sold_bottles_7, sold_cups_7 bán 7 ngày qua; bottles_left chai tồn ở lần ghi cuối ngày gần nhất. */
export type PlanProduct = { product_id: string; name: string; sold_recent: number; syrup_ml?: number; sold_bottles_7?: number; sold_cups_7?: number; bottles_left?: number | null; items: { ingredient_id: string; qty: number }[]; /** 0174: qty là gam gốc (gam công thức ÷ tỷ lệ), ready_qty là gam công thức */ extras: { ingredient_id: string; qty: number; ready_qty?: number }[] };
/** fresh: nguyên liệu tươi không nấu (thanh long, cà rốt…; 0132): bếp chọn giao hoặc để chi nhánh tự dùng hàng có sẵn. Không fresh: bột, phụ gia. */
export type PlanExtra = { ingredient_id: string; name: string; unit: string; kitchen_on_hand: number; fresh?: boolean };
/** Nguyên liệu tươi bếp không giao cho chi nhánh: khóa `${outlet_id}:${ingredient_id}`. */
export type FreshSkip = Record<string, boolean>;
/** Vật tư (0136): chi nhánh còn, bếp còn. */
export type PlanPack = { ingredient_id: string; name: string; unit: string; on_hand: number; kitchen_on_hand: number };
export type PlanOutlet = { id: string; name: string; stock: Record<string, number>; products: PlanProduct[]; pack?: PlanPack[] };
/** Vật tư bếp gõ tay: khóa `${outlet_id}:${ingredient_id}` → số lượng (chuỗi gõ). */
export type PackChoice = Record<string, string>;
/** Nước đường (0120): công thức mẻ syrup đang dùng và tồn ở bếp. */
export type PlanSyrup = { ingredient_id: string; name: string; output_qty: number; kitchen_on_hand: number; items: { ingredient_id: string; name: string; unit: string; qty: number; kitchen_on_hand: number }[] };
export type SyrupChoice = Record<string, { mode: 'raw' | 'syrup'; ml?: number }>;
export type DeliveryPlan = { syrup?: PlanSyrup | null; cups_per_day: number; days: number; ingredients: PlanIngredient[]; extras: PlanExtra[]; outlets: PlanOutlet[]; active_plan: { id: string; created_at: string; by: string } | null };
/** Số ly bếp nhập: cups[chi nhánh][món]. Chưa nhập thì lấy mức mặc định. */
export type PlanCups = Record<string, Record<string, number>>;

export async function fetchDeliveryPlan(kitchenId: string): Promise<DeliveryPlan> {
  const { data, error } = await supabase.rpc('fn_delivery_plan', { p_kitchen: kitchenId });
  if (error) throw error;
  const d = data as DeliveryPlan;
  return {
    cups_per_day: d.cups_per_day, days: d.days, active_plan: d.active_plan || null,
    syrup: d.syrup ? { ...d.syrup, output_qty: Number(d.syrup.output_qty), kitchen_on_hand: Number(d.syrup.kitchen_on_hand),
      items: (d.syrup.items || []).map((i) => ({ ...i, qty: Number(i.qty), kitchen_on_hand: Number(i.kitchen_on_hand) })) } : null,
    extras: (d.extras || []).map((e) => ({ ...e, kitchen_on_hand: Number(e.kitchen_on_hand) })),
    ingredients: (d.ingredients || []).map((i) => ({ ...i, kitchen_cooked: Number(i.kitchen_cooked), kitchen_raw: Number(i.kitchen_raw), cook_ratio: Number(i.cook_ratio || 1), soak_ratio: Number(i.soak_ratio || 1), kitchen_soaked: Number(i.kitchen_soaked || 0) })),
    outlets: (d.outlets || []).map((o) => ({ ...o, pack: (o.pack || []).map((x) => ({ ...x, on_hand: Number(x.on_hand), kitchen_on_hand: Number(x.kitchen_on_hand) })), stock: Object.fromEntries(Object.entries(o.stock || {}).map(([k, v]) => [k, Number(v)])),
      products: (o.products || []).map((p) => ({ ...p, syrup_ml: Number(p.syrup_ml || 0), sold_recent: Number(p.sold_recent), sold_bottles_7: Number(p.sold_bottles_7 || 0), sold_cups_7: Number(p.sold_cups_7 || 0), bottles_left: p.bottles_left == null ? null : Number(p.bottles_left), items: (p.items || []).map((x) => ({ ...x, qty: Number(x.qty) })), extras: (p.extras || []).map((x) => ({ ...x, qty: Number(x.qty), ready_qty: x.ready_qty == null ? undefined : Number(x.ready_qty) })) })) }))
  };
}

/** Chốt kế hoạch (0103): gửi số ly của mọi món ở mọi chi nhánh, kể cả món đang để mặc định. Chốt mới thay kế hoạch đang chạy. */
export async function lockDeliveryPlan(kitchenId: string, plan: DeliveryPlan, cups: PlanCups, clientId: string, syrup: SyrupChoice = {}, skip: FreshSkip = {}, editOf?: string | null, pack: PackChoice = {}) {
  const pk = packLines(pack);
  const rows = plan.outlets.flatMap((o) => o.products.map((p) => ({ outlet_id: o.id, product_id: p.product_id, cups: cupsOf(plan, cups, o.id, p.product_id) })));
  const sy = plan.syrup ? plan.outlets.map((o) => ({ outlet_id: o.id, mode: syrupMode(syrup, o.id), ml: syrupMl(plan, cups, syrup, o) })).filter((x) => x.ml > 0) : [];
  const sk = Object.keys(skip).filter((k) => skip[k]).map((k) => { const [outlet_id, ingredient_id] = k.split(':'); return { outlet_id, ingredient_id }; });
  const { error } = await supabase.rpc('fn_lock_delivery_plan', { p: { kitchen_id: kitchenId, client_id: clientId, cups: rows, syrup: sy, skip: sk, edit_of: editOf || null, pack: pk } });
  if (error) throw error;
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

/** Chi nhánh còn làm được mấy ly món này theo sổ đồ đã nấu (nguyên liệu ít nhất quyết định; sổ âm coi như 0). Món không có phần bếp nấu thì trả null. */
export function cupsLeft(o: PlanOutlet, p: PlanProduct): number | null {
  if (!p.items.length) return null;
  return Math.max(0, Math.min(...p.items.map((it) => Math.floor(Math.max(0, o.stock[it.ingredient_id] || 0) / it.qty))));
}
/** Tổng số ly của một chi nhánh trong kế hoạch đang nhập. */
export const outletCups = (plan: DeliveryPlan, cups: PlanCups, o: PlanOutlet) => o.products.reduce((t, p) => t + cupsOf(plan, cups, o.id, p.product_id), 0);
/** Bột chuyển kho không nấu: cần cho số ly, trừ phần chi nhánh còn trên sổ (sổ âm coi như 0). */
export function outletExtras(plan: DeliveryPlan, cups: PlanCups, o: PlanOutlet): Record<string, number> {
  const need: Record<string, number> = {};
  for (const p of o.products) {
    const n = cupsOf(plan, cups, o.id, p.product_id);
    for (const it of p.extras) need[it.ingredient_id] = (need[it.ingredient_id] || 0) + it.qty * n;
  }
  const out: Record<string, number> = {};
  for (const [id, g] of Object.entries(need)) {
    const give = Math.max(0, Math.round(g - Math.max(0, o.stock[id] || 0)));
    if (give > 0) out[id] = give;
  }
  return out;
}
/** Bảng bước 2 (BC03): mỗi dòng một loại hạt, một cột cho mỗi chi nhánh, cột cuối là cần nấu. */
export function cookTable(plan: DeliveryPlan, cups: PlanCups) {
  const per = plan.outlets.map((o) => outletDeliver(plan, cups, o));
  return planTotals(plan, cups).map((t) => {
    // Hạt gốc cần lấy = gam đã nấu cần nấu ÷ tỷ lệ nấu của loại đó (0122; mặc định 1:1)
    const raw = Math.round(t.cook / (t.cook_ratio && t.cook_ratio > 0 ? t.cook_ratio : 1));
    // 0136: loại cần ngâm nấu từ đã ngâm. raw là gam đã ngâm cần lấy; trừ phần đã ngâm bếp có ra cần ngâm thêm; khô cần ngâm = cần ngâm thêm ÷ tỷ lệ ngâm
    if (t.needs_soak) {
      const soakMore = Math.max(0, raw - Math.max(0, t.kitchen_soaked || 0));
      const dry = Math.round(soakMore / (t.soak_ratio && t.soak_ratio > 0 ? t.soak_ratio : 1));
      return { ...t, byOutlet: per.map((d) => d[t.ingredient_id] || 0), raw, soakMore, dry, short: Math.max(0, dry - Math.max(0, t.kitchen_raw)) };
    }
    return { ...t, byOutlet: per.map((d) => d[t.ingredient_id] || 0), raw, soakMore: 0, dry: raw, short: Math.max(0, raw - Math.max(0, t.kitchen_raw)) };
  });
}

/** Nước đường app gợi ý cho một chi nhánh: số ly × ml syrup mỗi ly, trừ syrup chi nhánh còn (sổ âm coi như 0). Làm tròn tới 10 ml. */
export function syrupSuggest(plan: DeliveryPlan, cups: PlanCups, o: PlanOutlet): number {
  if (!plan.syrup) return 0;
  const need = o.products.reduce((t, p) => t + cupsOf(plan, cups, o.id, p.product_id) * (p.syrup_ml || 0), 0);
  return Math.max(0, Math.round((need - Math.max(0, o.stock[plan.syrup.ingredient_id] || 0)) / 10) * 10);
}
/** Mặc định giao nguyên liệu để chi nhánh tự nấu khi vắng khách (Tùng 09/12 15:57). */
export const syrupMode = (c: SyrupChoice, outletId: string) => c[outletId]?.mode || 'raw';
export const syrupMl = (plan: DeliveryPlan, cups: PlanCups, c: SyrupChoice, o: PlanOutlet) => c[o.id]?.ml ?? syrupSuggest(plan, cups, o);
/** Nguyên liệu nước đường cho số ml, cùng phép tính với fn_lock_delivery_plan (làm tròn tới gam). */
export const syrupRaw = (s: PlanSyrup, ml: number) => s.items.map((i) => ({ ...i, need: Math.round(i.qty * ml / s.output_qty) }));

/** Sửa kế hoạch (0132, Tùng 09/12 21:10): số ly đã chốt của một kế hoạch. Món không có trong kế hoạch coi như 0 ly. */
export async function fetchPlanCups(planId: string, plan: DeliveryPlan): Promise<PlanCups> {
  const { data, error } = await supabase.from('delivery_plan_cups').select('outlet_id,product_id,cups').eq('plan_id', planId);
  if (error) throw error;
  const out: PlanCups = {};
  for (const o of plan.outlets) out[o.id] = Object.fromEntries(o.products.map((p) => [p.product_id, 0]));
  for (const r of (data || []) as { outlet_id: string; product_id: string; cups: number }[]) (out[r.outlet_id] ||= {})[r.product_id] = Number(r.cups);
  return out;
}
/** Xóa kế hoạch (0132): bắt buộc lý do; máy chủ chặn khi kế hoạch đã có phiếu giao chưa hủy. */
export async function deletePlan(planId: string, reason: string) {
  const { error } = await supabase.rpc('fn_delete_delivery_plan', { p_id: planId, p_reason: reason });
  if (error) throw error;
}

/** Mặc định một chi nhánh (Tùng 10/12 09:38, KH01): số ngày × số chai mỗi món mỗi ngày, áp cho mọi món của chi nhánh. */
export function applyDefault(cups: PlanCups, o: PlanOutlet, days: number, perDay: number): PlanCups {
  const n = Math.max(0, Math.round(days)) * Math.max(0, Math.round(perDay));
  return { ...cups, [o.id]: Object.fromEntries(o.products.map((p) => [p.product_id, n])) };
}
/** Gợi ý nhỏ dưới mỗi món (KH01): bán trung bình mỗi ngày trong 7 ngày qua, chai tồn lần ghi cuối ngày gần nhất. */
export function productHint(p: PlanProduct): string {
  const f = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
  return `TB 7 ngày: ${f((p.sold_bottles_7 || 0) / 7)} chai · ${f((p.sold_cups_7 || 0) / 7)} ly/ngày · còn ${p.bottles_left ?? 0} chai`;
}
/** Vật tư gõ tay → dòng gửi máy chủ; bỏ ô trống và số 0. */
export function packLines(pack: PackChoice): { outlet_id: string; ingredient_id: string; qty: number }[] {
  return Object.entries(pack).map(([k, v]) => { const [outlet_id, ingredient_id] = k.split(':'); return { outlet_id, ingredient_id, qty: Number((v || '').trim()) }; })
    .filter((x) => Number.isFinite(x.qty) && x.qty > 0);
}
