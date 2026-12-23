import { supabase } from './supabase';

/** Hao hụt (BK07) và Giá trị hàng tồn (BK09), migration 0110. */
export type Shrinkage = {
  from: string; to: string; outlets: number; revenue: number; gift: number; bottle_waste: number; ingredient_waste: number;
  diff_kinds: { kind: string; vnd: number; by_outlet: { name: string; vnd: number }[] | null }[];
  places: { id: string; name: string; kitchen: boolean; diff: number }[];
  cash_diff: number;
};
const N = (x: unknown) => Number(x ?? 0);
/** scope: chi nhánh, bếp (cả cụm) hoặc null là cả chuỗi (0124) */
export async function fetchShrinkage(from: string, to: string, scope: string | null): Promise<Shrinkage> {
  const { data, error } = await supabase.rpc('fn_shrinkage', { p_from: from, p_to: to, p_outlet: null, p_scope: scope });
  if (error) throw error;
  const d = data as Shrinkage;
  return { ...d, revenue: N(d.revenue), gift: N(d.gift), bottle_waste: N(d.bottle_waste), ingredient_waste: N(d.ingredient_waste), cash_diff: N(d.cash_diff),
    diff_kinds: (d.diff_kinds || []).map((k) => ({ ...k, vnd: N(k.vnd), by_outlet: (k.by_outlet || []).map((o) => ({ ...o, vnd: N(o.vnd) })) })),
    places: (d.places || []).map((p) => ({ ...p, diff: N(p.diff) })) };
}
export const DIFF_LABEL: Record<string, { label: string; sub?: string }> = {
  day_end: { label: 'Cân cuối ngày ở chi nhánh' },
  syrup: { label: 'Kiểm khi nấu nước đường', sub: 'Nước đường còn dư, đường thốt nốt, hoa nhài' },
  count: { label: 'Kiểm kho ở chi nhánh' },
  transfer: { label: 'Lệch giao nhận, bếp chịu', sub: 'Chủ chốt lấy số chi nhánh cân' },
  kitchen_count: { label: 'Kiểm kê ở bếp' },
  return: { label: 'Lệch khi bếp nhận hàng trả về' }
};
/** Ba phần của hao hụt và tỷ lệ trên doanh thu. Chênh lệch là số tiền mất (dương), cân thừa thì âm. */
export function shrinkTotals(s: Shrinkage) {
  const waste = s.bottle_waste + s.ingredient_waste;
  const diff = s.diff_kinds.reduce((t, k) => t + k.vnd, 0);
  const total = s.gift + waste + diff;
  return { gift: s.gift, waste, diff, total, pct: s.revenue ? Math.round((total / s.revenue) * 1000) / 10 : null };
}
/** "− 45.000" khi mất, "+ 12.000" khi thừa */
export const lossLabel = (v: number) => `${v >= 0 ? '−' : '+'} ${Math.abs(Math.round(v)).toLocaleString('vi-VN')}`;

export type StockValue = {
  date: string; total: number; no_price: number;
  places: { id: string | null; name: string; vnd: number }[];
  groups: { grp: string; vnd: number }[];
  items: { outlet_id: string | null; grp: string; name: string; qty: number; unit: string; vnd: number }[];
};
export async function fetchStockValue(date: string, scope: string | null): Promise<StockValue> {
  const { data, error } = await supabase.rpc('fn_stock_value', { p_date: date, p_scope: scope });
  if (error) throw error;
  const d = data as StockValue;
  return { ...d, total: N(d.total), no_price: N(d.no_price), places: (d.places || []).map((p) => ({ ...p, vnd: N(p.vnd) })),
    groups: (d.groups || []).map((g) => ({ ...g, vnd: N(g.vnd) })), items: (d.items || []).map((i) => ({ ...i, qty: N(i.qty), vnd: N(i.vnd) })) };
}
export const GROUP_LABEL: Record<string, string> = {
  cup: 'Ly chia sẵn',
  packaging: 'Vật tư: chai, tem, card, ly, túi', raw: 'Hạt khô', frozen: 'Đồ cấp đông', additive: 'Bột, syrup', cooked: 'Đồ đã nấu'
};
