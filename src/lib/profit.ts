import { supabase } from './supabase';

/** Báo cáo lãi gộp, lãi ròng (migration 0051–0053). Chỉ chủ cơ sở và quản trị gọi được (RPC kiểm tra quyền). */
export type CostDetail = {
  total: number | null;
  reason?: string;
  ingredients?: number;
  syrup?: number;
  syrup_ml?: number;
  packaging?: number;
  packaging_breakdown?: { name: string; cost: number }[];
  items?: { ingredient_id: string; name: string; qty: number; unit: string; cost_per_unit: number | null; cost: number | null; /** 0174: gam sẵn dùng ra từ 1 g gốc */ ratio?: number }[];
};
export type ProfitReport = {
  from: string; to: string;
  revenue: number; orders: number; parts: number; cogs: number; bag_cost?: number; /** túi giữ nhiệt, đã nằm trong bag_cost và cogs (0235) */ cool_bag_qty?: number; cool_bag_cost?: number; parts_no_cost: number;
  gift_qty: number; gift_cost: number; waste_qty: number; waste_cost: number;
  /** quà tặng mỗi đơn (0228), mục riêng, không nằm trong cogs */ gift_pack_qty?: number; gift_pack_cost?: number;
  by_day: { d: string; revenue: number; parts: number; cogs: number; gift_pack_cost?: number }[];
  by_product: { product_id: string; container: string; qty: number; revenue: number; cogs: number | null; detail: CostDetail | null }[];
};
export type NetMonth = {
  month: string; revenue: number; orders: number; parts: number; cogs: number; bag_cost?: number; cool_bag_qty?: number; cool_bag_cost?: number; parts_no_cost: number;
  /** tiền hủy nguyên liệu trong tháng (0071), gộp vào Hao hụt */ ing_waste_cost?: number; ing_waste_count?: number;
  gift_qty: number; gift_cost: number; waste_qty: number; waste_cost: number;
  /** quà tặng mỗi đơn (0228), mục riêng, không nằm trong cogs */ gift_pack_qty?: number; gift_pack_cost?: number;
  opex: { code: string; name: string; amount: number }[]; opex_total: number; depreciation: number;
  cash: { nguyen_lieu: number; vat_tu: number; van_hanh: number; dau_tu: number };
  historical_revenue: number;
};
export type NetReport = {
  depr_months: number; depr_start: string | null; invest_total: number;
  /** Phần đầu tư có khấu hao, và tiền cọc (không khấu hao, nhận lại sau) (0076) */ invest_depr_total?: number; deposit_total?: number;
  invest_by_cat: { name: string; amount: number }[];
  opex_cats: { code: string; name: string }[];
  months: NetMonth[];
};

export async function fetchProfit(outletId: string, from: string, to: string): Promise<ProfitReport> {
  const { data, error } = await supabase.rpc('fn_profit_report', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return data as ProfitReport;
}
export async function fetchNet(outletId: string, from: string, to: string): Promise<NetReport> {
  const [{ data, error }, w] = await Promise.all([
    supabase.rpc('fn_net_report', { p_outlet: outletId, p_from: from, p_to: to }),
    supabase.rpc('fn_ingredient_waste_report', { p_outlet: outletId, p_from: from, p_to: to })
  ]);
  if (error) throw error;
  const r = data as NetReport;
  // Hủy nguyên liệu (0071) cộng vào Hao hụt theo tháng; DB chưa có hàm thì bỏ qua
  const wm = new Map<string, { amount: number; count: number }>(((w.data as any)?.by_month || []).map((x: any) => [String(x.month).slice(0, 7), { amount: Number(x.amount), count: Number(x.count) }]));
  r.months.forEach((m) => { const x = wm.get(String(m.month).slice(0, 7)); m.ing_waste_cost = x?.amount || 0; m.ing_waste_count = x?.count || 0; });
  return r;
}

/** Cộng nhiều tháng thành một kỳ: lãi gộp, quà tặng, hao hụt, vận hành theo loại, khấu hao, lãi ròng. */
export function sumNet(months: NetMonth[]) {
  const s = { revenue: 0, parts: 0, cogs: 0, parts_no_cost: 0, gift_qty: 0, gift_cost: 0, waste_qty: 0, waste_cost: 0, ing_waste_cost: 0, ing_waste_count: 0, opex_total: 0, depreciation: 0, historical_revenue: 0, gift_pack_qty: 0, gift_pack_cost: 0, cool_bag_qty: 0, cool_bag_cost: 0 };
  const opex = new Map<string, number>();
  months.forEach((m) => {
    (Object.keys(s) as (keyof typeof s)[]).forEach((k) => (s[k] += Number(m[k]) || 0));
    m.opex.forEach((o) => opex.set(o.code, (opex.get(o.code) || 0) + Number(o.amount)));
  });
  const gross = s.revenue - s.cogs;
  const loss = s.gift_cost + s.waste_cost + s.ing_waste_cost;
  return { ...s, opex, gross, loss, net: gross - s.gift_pack_cost - loss - s.opex_total - s.depreciation, recovered: gross - s.gift_pack_cost - loss - s.opex_total };
}
export const netOfMonth = (m: NetMonth) => m.revenue - m.cogs - (m.gift_pack_cost || 0) - m.gift_cost - m.waste_cost - (m.ing_waste_cost || 0) - m.opex_total - m.depreciation;
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const daysInMonth = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

/** Chi tiết giá vốn hàng đã bán (0068, fn_cogs_detail). Đơn tặng không tính (nằm ở Hao hụt). */
export type CogsSegment = { unit: number; qty: number; less: boolean; first: string; last: string };
export type CogsDetail = {
  from: string; to: string; parts: number;
  /** giá vốn món đã chốt lúc bán */ mon: number;
  /** tiền túi theo đơn */ bag: number;
  /** nguyên liệu + syrup + bao bì tính lại từ công thức, đơn giá chuẩn ngày bán */ recomputed: number;
  by_product: { product_id: string; container: string; custom: boolean; qty: number; amount: number; segments: CogsSegment[] }[];
  by_item: { kind: 'nl' | 'syrup' | 'pack'; ingredient_id: string | null; name: string; unit: string; price: number | null; /** 0175: giá gốc lúc mua và tỷ lệ; price = raw_price ÷ ratio */ raw_price?: number | null; ratio?: number; qty: number; amount: number; first: string; last: string }[];
  bags: { code: string; name: string; price: number | null; qty: number; amount: number; first: string; last: string }[];
  no_cost: { product_id: string; qty: number; first: string; last: string }[];
  gift_note: { orders: number };
};
export async function fetchCogsDetail(outletId: string, from: string, to: string): Promise<CogsDetail> {
  const { data, error } = await supabase.rpc('fn_cogs_detail', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return data as CogsDetail;
}

/** 0185: mã món dùng khi báo cáo theo món. Món đã gộp (products.merged_into) trả về món được gộp vào. */
export function reportProductId(products: { id: string; merged_into?: string | null }[] | undefined, pid: string): string {
  const seen = new Set<string>();
  let cur = pid;
  while (!seen.has(cur)) {
    seen.add(cur);
    const next = products?.find((p) => p.id === cur)?.merged_into;
    if (!next) break;
    cur = next;
  }
  return cur;
}

/** Gộp các dòng lãi gộp theo món (fn_profit_report.by_product) của món đã gộp vào món đích, cùng loại chai/cốc. */
export function mergeProfitRows(rows: ProfitReport['by_product'], target: (pid: string) => string): ProfitReport['by_product'] {
  const out = new Map<string, ProfitReport['by_product'][number]>();
  rows.forEach((r) => {
    const pid = target(r.product_id);
    const k = `${pid}:${r.container}`;
    const x = out.get(k);
    if (!x) { out.set(k, { ...r, product_id: pid }); return; }
    // Chi phí một chai lấy theo dòng của chính món đích (công thức hiện hành), nếu có
    const detail = r.product_id === pid && r.detail ? r.detail : x.detail ?? r.detail;
    out.set(k, { ...x, qty: x.qty + r.qty, revenue: x.revenue + r.revenue, cogs: x.cogs == null || r.cogs == null ? null : x.cogs + r.cogs, detail });
  });
  return [...out.values()].sort((a, b) => (b.revenue - (b.cogs || 0)) - (a.revenue - (a.cogs || 0)));
}

/** Gộp các dòng giá vốn theo món (fn_cogs_detail.by_product) của món đã gộp vào món đích. */
export function mergeCogsRows(rows: CogsDetail['by_product'], target: (pid: string) => string): CogsDetail['by_product'] {
  const out = new Map<string, CogsDetail['by_product'][number]>();
  rows.forEach((r) => {
    const pid = target(r.product_id);
    const k = `${pid}-${r.container}`;
    const x = out.get(k);
    if (!x) { out.set(k, { ...r, product_id: pid, segments: [...r.segments] }); return; }
    const segments = [...x.segments, ...r.segments].sort((a, b) => a.first.localeCompare(b.first));
    out.set(k, { ...x, custom: x.custom || r.custom, qty: x.qty + r.qty, amount: x.amount + r.amount, segments });
  });
  return [...out.values()].sort((a, b) => b.amount - a.amount);
}
