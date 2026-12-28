import { supabase } from './supabase';
import { sumNet, type NetReport } from './profit';

/** Tổng quan chuỗi (thiết kế BK01, BK03; migration 0112). */
export type ChainBranch = {
  id: string; name: string; kitchen: false; revenue: number; cogs: number; parts: number; gift_qty: number; waste_qty: number; gift_cost: number; waste_cost: number;
  /** 0228: quà tặng mỗi đơn, mục riêng ngoài giá vốn */ gift_pack_qty?: number; gift_pack_cost?: number;
  sell_days: number; cash_diff: number; ended: number; ended_at: string | null; weigh_over: number; /** 0218: ly chia sẵn thiếu khi kiểm */ cup_short?: number; checked_in: number; late_in: number; diff_vnd: number;
};
export type ChainKitchen = { id: string; name: string; kitchen: true; deliveries: number; to_receive: number; waste_vnd: number; plan_at: string | null; diff_vnd: number };
export type ChainOverview = { from: string; to: string; prev_revenue: number; outlets: (ChainBranch | ChainKitchen)[] };

const N = (x: unknown) => Number(x ?? 0);
export async function fetchChain(from: string, to: string, scope: string | null): Promise<ChainOverview> {
  const { data, error } = await supabase.rpc('fn_chain_overview', { p_from: from, p_to: to, p_scope: scope });
  if (error) throw error;
  const d = data as ChainOverview;
  return { ...d, prev_revenue: N(d.prev_revenue), outlets: (d.outlets || []).map((o: any) => {
    const r: any = { ...o };
    for (const k of Object.keys(r)) if (!['id', 'name', 'kitchen', 'ended_at', 'plan_at'].includes(k)) r[k] = N(r[k]);
    return r;
  }) };
}
export const branches = (c: ChainOverview) => c.outlets.filter((o): o is ChainBranch => !o.kitchen);
export const kitchens = (c: ChainOverview) => c.outlets.filter((o): o is ChainKitchen => o.kitchen);

/** Doanh thu, số ly, so với kỳ trước (phần trăm, làm tròn) */
export function chainSales(c: ChainOverview) {
  const b = branches(c);
  const revenue = b.reduce((a, x) => a + x.revenue, 0);
  const cogs = b.reduce((a, x) => a + x.cogs, 0);
  return {
    packs: b.reduce((a, x) => a + (x.gift_pack_qty || 0), 0), packCost: b.reduce((a, x) => a + (x.gift_pack_cost || 0), 0),
    revenue, cogs, gross: revenue - cogs, grossPct: revenue ? Math.round(((revenue - cogs) / revenue) * 100) : null,
    parts: b.reduce((a, x) => a + x.parts, 0), gift: b.reduce((a, x) => a + x.gift_qty, 0), waste: b.reduce((a, x) => a + x.waste_qty, 0),
    vsPrev: c.prev_revenue ? Math.round(((revenue - c.prev_revenue) / c.prev_revenue) * 100) : null
  };
}

/**
 * Lãi ròng từng cơ sở và cả chuỗi (BK03). Mỗi cơ sở: lãi gộp − quà tặng mỗi đơn − tặng − hủy chai − hủy nguyên liệu − chênh lệch khi cân − vận hành − khấu hao.
 * Bếp không có doanh thu nên lãi ròng của bếp là số âm của chi phí bếp. Cộng các cơ sở ra đúng lãi ròng cả chuỗi.
 */
export function chainNet(c: ChainOverview, nets: Record<string, NetReport>) {
  const rows = c.outlets.map((o) => {
    const s = nets[o.id] ? sumNet(nets[o.id].months) : null;
    const gross = o.kitchen ? 0 : o.revenue - o.cogs;
    const packs = o.kitchen ? 0 : o.gift_pack_cost || 0;
    const gift = o.kitchen ? 0 : o.gift_cost;
    const bottle = o.kitchen ? 0 : o.waste_cost;
    const ing = s?.ing_waste_cost || 0;
    const opex = s?.opex_total || 0;
    const depr = s?.depreciation || 0;
    return { id: o.id, name: o.name, kitchen: o.kitchen, gross, packs, gift, waste: bottle + ing, diff: o.diff_vnd, opex, depr,
      net: gross - packs - gift - bottle - ing - o.diff_vnd - opex - depr };
  });
  const sum = (k: 'gross' | 'packs' | 'gift' | 'waste' | 'diff' | 'opex' | 'depr' | 'net', kitchen?: boolean) =>
    rows.filter((r) => kitchen === undefined || r.kitchen === kitchen).reduce((a, r) => a + r[k], 0);
  return { rows, gross: sum('gross'), packs: sum('packs'), gift: sum('gift'), waste: sum('waste'), diff: sum('diff'), loss: sum('gift') + sum('waste') + sum('diff'),
    opexBranch: sum('opex', false), opexKitchen: sum('opex', true), depr: sum('depr'), net: sum('net') };
}
/** "598k", "6,2tr" như thiết kế */
export function short(n: number) {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1_000_000) return `${s}${(Math.round(a / 100_000) / 10).toLocaleString('vi-VN')}tr`;
  if (a >= 1000) return `${s}${Math.round(a / 1000)}k`;
  return `${s}${Math.round(a)}`;
}
