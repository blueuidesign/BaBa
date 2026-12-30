import { supabase } from './supabase';
import { lineNet, type SyrupCfg, type WeighInput } from './weigh';

/**
 * Nấu nước đường (0120, làm lại ở 0193; Tùng 22/12 14:31, 14:54; thiết kế ND01–ND05): kế hoạch nấu → Đã nấu → kiểm phần còn dư
 * và nguyên liệu còn lại. Máy chủ trừ nguyên liệu theo công thức mẻ đang dùng, rồi chỉnh sổ về số vừa kiểm.
 */
export type SyrupItem = { ingredient_id: string; name: string; unit: string; /** lượng cho một mẻ công thức */ qty: number; book: number; /** đã dùng từ lần kiểm trước */ used: number; /** chưa có mốc để so */ first: boolean };
export type SyrupState = {
  kitchen: boolean; pct: number; min: number; avg_day: number; bottle: SyrupCfg;
  plan: { id: string; ml: number; at: string; by: string } | null;
  recipe_ml: number | null;
  syrup: { book: number; used: number; sold: number; sent: number };
  last: { at: string; after_ml: number; cups: number } | null;
  items: SyrupItem[];
};
const N = (x: unknown) => Number(x ?? 0);
export const r1 = (n: number) => Math.round(n * 10) / 10;

export async function fetchSyrupState(outletId: string): Promise<SyrupState> {
  const { data, error } = await supabase.rpc('fn_syrup_state', { p_outlet: outletId });
  if (error) throw error;
  return parseSyrupState(data);
}
export function parseSyrupState(data: unknown): SyrupState {
  const d = data as SyrupState;
  return {
    ...d, pct: N(d.pct), min: N(d.min), avg_day: N(d.avg_day), recipe_ml: d.recipe_ml == null ? null : N(d.recipe_ml),
    bottle: { bottle_ml: N((d.bottle as unknown as { ml: number }).ml) || 360, tare_g: N(d.bottle.tare_g), net_g: N(d.bottle.net_g) || 400 },
    plan: d.plan ? { ...d.plan, ml: N(d.plan.ml) } : null,
    syrup: { book: N(d.syrup.book), used: N(d.syrup.used), sold: N(d.syrup.sold), sent: N(d.syrup.sent) },
    last: d.last ? { ...d.last, after_ml: N(d.last.after_ml), cups: N(d.last.cups) } : null,
    items: (d.items || []).map((i) => ({ ...i, qty: N(i.qty), book: N(i.book), used: N(i.used) }))
  };
}
/** Kế hoạch nấu đang chạy (chỉ số ml), cho thẻ Hôm nay ở Trang chủ. */
export async function fetchSyrupPlan(outletId: string): Promise<{ ml: number } | null> {
  const { data, error } = await supabase.from('syrup_cooks').select('planned_ml').eq('outlet_id', outletId).eq('status', 'planned').limit(1);
  if (error) throw error;
  return parseSyrupPlan(data);
}
export function parseSyrupPlan(data: unknown): { ml: number } | null {
  const r = ((data || []) as { planned_ml: number }[])[0];
  return r ? { ml: Number(r.planned_ml) } : null;
}
export async function saveSyrupPlan(outletId: string, ml: number, clientId: string): Promise<string> {
  const { data, error } = await supabase.rpc('fn_save_syrup_plan', { p: { outlet_id: outletId, ml, client_id: clientId } });
  if (error) throw error;
  return (data as { id: string }).id;
}
export async function cancelSyrupPlan(id: string) {
  const { error } = await supabase.rpc('fn_cancel_syrup_plan', { p: { id } });
  if (error) throw error;
}
export type FinishSyrup = { id: string; left_ml: number; left_parts: unknown[]; cooked_ml: number; items: { ingredient_id: string; net: number; parts: unknown[] }[]; note: string };
export async function finishSyrup(p: FinishSyrup): Promise<{ over: number }> {
  const { data, error } = await supabase.rpc('fn_finish_syrup_cook', { p });
  if (error) throw error;
  return { over: N((data as { over?: number }).over) };
}
export async function reverseSyrup(id: string, reason: string) {
  const { error } = await supabase.rpc('fn_reverse_syrup', { p: { id, reason } });
  if (error) throw error;
}

/** Số gõ tay: nhận 2500, 2.500 và 2500,5. Dấu chấm đứng trước đúng 3 chữ số cuối là dấu ngăn nghìn. Trống hoặc sai thì null. */
export function parseMl(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
/** Lượng nguyên liệu cho số ml, cùng phép tính với fn_post_syrup (làm tròn 2 số lẻ). */
export const syrupUse = (item: { qty: number }, ml: number, recipeMl: number) => Math.round((item.qty * ml / recipeMl) * 100) / 100;

export type Diff = { kind: 'first' | 'no_stock' | 'diff'; expected: number; diff: number; pct: number | null; over: boolean };
/**
 * So số kiểm với lẽ ra còn, cùng luật với fn_finish_syrup_cook: lần đầu chỉ lấy mốc; sổ âm nghĩa là chưa ghi hàng vào nên không coi là lệch;
 * còn lại vượt mức khi |lệch| > max(pct% lượng đã dùng, mức tối thiểu).
 */
export function diffOf(net: number, expected: number, used: number, first: boolean, pct: number, min: number): Diff {
  const e = r1(expected), diff = r1(r1(net) - e);
  const p = used > 0 ? Math.round((Math.abs(diff) / used) * 100) : null;
  if (first) return { kind: 'first', expected: e, diff, pct: p, over: false };
  if (expected < 0) return { kind: 'no_stock', expected: e, diff, pct: p, over: false };
  return { kind: 'diff', expected: e, diff, pct: p, over: Math.abs(diff) > r1(Math.max((used * pct) / 100, min)) };
}
/** Tổng số cân của các hộp; bấm Hết là 0; chưa cân hoặc nhập sai thì null. */
export function boxesNet(w: WeighInput | undefined): number | null {
  if (!w) return null;
  if (w.empty) return 0;
  if (!w.lines?.length) return null;
  let t = 0;
  for (const l of w.lines) { const n = lineNet(l); if (n == null) return null; t += n; }
  return r1(t);
}

/* ===== Lịch sử (ND04) ===== */
export type CookCheck = { name: string; unit: string; syrup: boolean; prev: number | null; expected: number; net: number; diff: number; used: number; recipe: number | null; baseline: boolean; no_stock: boolean; over: boolean };
export type SyrupCook = { id: string; at: string; date: string; ml: number; planned_ml: number | null; by: string; status: 'active' | 'reversed'; reason: string | null; note: string | null; cups: number | null; can_undo: boolean; checks: CookCheck[] };
export type SyrupHistory = { kitchen: boolean; out_ml: number; cooks: SyrupCook[] };
export async function fetchSyrupHistory(outletId: string, from: string, to: string): Promise<SyrupHistory> {
  const { data, error } = await supabase.rpc('fn_syrup_history', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  const d = data as SyrupHistory;
  return { ...d, out_ml: N(d.out_ml), cooks: (d.cooks || []).map((c) => ({ ...c, ml: N(c.ml), planned_ml: c.planned_ml == null ? null : N(c.planned_ml),
    checks: (c.checks || []).map((k) => ({ ...k, prev: k.prev == null ? null : N(k.prev), expected: N(k.expected), net: N(k.net), diff: N(k.diff), used: N(k.used), recipe: k.recipe == null ? null : N(k.recipe) })) })) };
}
/** Cộng các lần nấu còn hiệu lực trong kỳ. Lệch và thực dùng chỉ tính những lần có mốc để so. */
export function historyTotals(h: SyrupHistory) {
  const on = h.cooks.filter((c) => c.status === 'active');
  const real = on.flatMap((c) => c.checks).filter((k) => !k.baseline && !k.no_stock);
  const sy = real.filter((k) => k.syrup);
  const diff = r1(sy.reduce((t, k) => t + k.diff, 0)), used = sy.reduce((t, k) => t + k.used, 0);
  const names = [...new Set(real.filter((k) => !k.syrup).map((k) => k.name))];
  return {
    count: on.length, ml: r1(on.reduce((t, c) => t + c.ml, 0)), checked: sy.length, diff, pct: used > 0 ? Math.round((Math.abs(diff) / used) * 100) : null,
    items: names.map((name) => { const ks = real.filter((k) => k.name === name); const recipe = r1(ks.reduce((t, k) => t + k.used, 0));
      return { name, unit: ks[0].unit, recipe, actual: r1(recipe - ks.reduce((t, k) => t + k.diff, 0)) }; })
  };
}
const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
/** "Thiếu 320 ml", "Thừa 0,6 g", "Khớp" */
export const diffText = (diff: number, unit: string) => (diff === 0 ? 'Khớp' : `${diff < 0 ? 'Thiếu' : 'Thừa'} ${f1(Math.abs(diff))} ${unit}`);

/* ===== Số đang gõ dở: giữ trên máy để thoát ra vào lại không mất ===== */
export type SyrupDraft = { step: 2 | 3; left: WeighInput; cooked: string; items: Record<string, WeighInput>; note: string };
const KEY = (planId: string) => `baba.syrup.${planId}`;
export const loadDraft = (planId: string): SyrupDraft | null => { try { return JSON.parse(localStorage.getItem(KEY(planId)) || 'null'); } catch { return null; } };
export const saveDraft = (planId: string, d: SyrupDraft) => { try { localStorage.setItem(KEY(planId), JSON.stringify(d)); } catch { /* máy không cho lưu thì chỉ mất số gõ dở khi thoát */ } };
export const dropDraft = (planId: string) => { try { localStorage.removeItem(KEY(planId)); } catch { /* bỏ qua */ } };
