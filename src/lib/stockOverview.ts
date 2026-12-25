import { supabase } from './supabase';
import type { StockRow } from './data';
import { normLots, type Lot } from './dueStock';
import { STATE_LABEL, byState, type WeighInput, type WeighItem, type WeighSchedule, type WeighState } from './weigh';

/** Tồn kho chung cho chi nhánh và bếp (0194, thiết kế TK07, TK10–TK19). Nguyên liệu lấy ở fn_stock_overview; bột, vật tư lấy ở v_stock_status. */
export type OverviewItem = {
  ingredient_id: string; name: string; unit: string;
  /** Gốc phải làm gì; sơ chế là đã làm gì; còn phải làm gì; sẵn dùng là đã làm gì (Tùng 22/12 21:07). null = loại đó không có bước này. */
  raw_label: string | null; prep_label: string | null; prep_next: string | null; ready_label: string | null; has_ready: boolean;
  soaked_id: string | null; ready_id: string | null; frozen_id: string | null;
  dry: number; soaked: number; ready: number | null; frozen: number;
  /** ratio: gam sẵn dùng ra từ 1 g gốc; total_raw, use_raw: tổng còn và dùng mỗi ngày, quy về gam gốc. */
  ratio: number; total_raw: number; use_raw: number; low: boolean;
  /** 0207: phần sẵn dùng còn lại thuộc đợt giao nào (chỉ chi nhánh). */ lots: Lot[];
};
/** Ly chia sẵn của một món (0207): sổ riêng, không cộng vào gam nguyên liệu. held: số chai tồn đang tính là làm từ ly. */
export type CupStock = { product_id: string; name: string; fresh: number; frozen: number; held: number; fresh_id: string | null; frozen_id: string | null; lots: Lot[]; frozen_since: string | null };
/** 0224: nồi mang đi nấu mà chưa cân: đã trừ kho gốc hoặc sơ chế, chưa cộng sẵn dùng. */
export type Pot = { id: string; raw_id: string; name: string; qty: number; at: string };
export type StockOverview = {
  cooking?: Pot[];
  kitchen: boolean; weighed: { date: string; at: string } | null; schedule: WeighSchedule | null;
  cups: CupStock[]; counted: string[]; items: OverviewItem[];
};

export async function fetchStockOverview(outletId: string): Promise<StockOverview> {
  const { data, error } = await supabase.rpc('fn_stock_overview', { p_outlet: outletId });
  if (error) throw error;
  const d = data as StockOverview;
  return { ...d, cooking: (d.cooking || []).map((p) => ({ ...p, qty: Number(p.qty) })), cups: (d.cups || []).map((c) => ({ ...c, lots: normLots(c.lots) })), counted: d.counted || [], items: (d.items || []).map((i) => ({ ...i, lots: normLots(i.lots), dry: Number(i.dry), soaked: Number(i.soaked), ready: i.ready == null ? null : Number(i.ready), frozen: Number(i.frozen),
    ratio: Number(i.ratio) || 1, total_raw: Number(i.total_raw), use_raw: Number(i.use_raw) })) };
}

/** Một dòng bột hoặc vật tư. unknown: chi nhánh chưa đếm lần nào mà sổ không dương, nên số trên sổ không có nghĩa. */
export type SupplyRow = { ingredient_id: string; name: string; unit: string; qty: number; low: boolean; unknown: boolean };
export function supplyRows(stock: StockRow[], o: StockOverview, grp: 'packaging' | 'other'): SupplyRow[] {
  const known = new Set(o.counted), main = new Set(o.items.flatMap((i) => [i.ingredient_id, i.soaked_id, i.ready_id, i.frozen_id]));
  const rows = stock.filter((s) => s.enabled && !main.has(s.ingredient_id) && s.grp !== 'main' && (grp === 'packaging') === (s.grp === 'packaging'))
    .map((s) => { const unknown = !o.kitchen && !known.has(s.ingredient_id) && s.qty_on_hand <= 0; return { ingredient_id: s.ingredient_id, name: s.name, unit: s.unit, qty: s.qty_on_hand, unknown, low: !unknown && s.needs_order }; });
  return lowFirst(rows);
}
/** Loại sắp thiếu đứng trước, giữ thứ tự cũ trong mỗi nhóm. */
export const lowFirst = <T extends { low: boolean }>(l: T[]): T[] => [...l.filter((x) => x.low), ...l.filter((x) => !x.low)];
/** Bếp: sắp thiếu theo mức tối thiểu của hàng gốc (như trước). Chi nhánh: máy chủ tính theo quy tắc không đủ bán 2 ngày. */
export function withLow(o: StockOverview, stock: StockRow[]): OverviewItem[] {
  if (!o.kitchen) return o.items;
  const need = new Set(stock.filter((s) => s.enabled && s.needs_order).map((s) => s.ingredient_id));
  return o.items.map((i) => ({ ...i, low: need.has(i.ingredient_id) }));
}

const fmt = (n: number) => `${n < 0 ? '−' : ''}${(Math.round(Math.abs(n) * 10) / 10).toLocaleString('vi-VN')}`;
/** "224 g", "156 m", "180" (cái thì chỉ ghi số), "hết", "chưa đếm". */
export const supplyQty = (r: Pick<SupplyRow, 'qty' | 'unit' | 'unknown'>) => (r.unknown ? 'chưa đếm' : Math.abs(r.qty) < 0.05 ? 'hết' : `${fmt(r.qty)}${r.unit === 'cai' ? '' : ` ${r.unit}`}`);

/** Đủ bán mấy ngày, tính trên phần sẵn dùng và cấp đông của chi nhánh, theo trung bình 14 ngày. */
export function coverText(i: OverviewItem): string {
  const use = i.use_raw * i.ratio; // gam sẵn dùng mỗi ngày
  if (use <= 0) return 'chưa dùng trong 14 ngày qua';
  const per = `mỗi ngày dùng ${fmt(Math.round(use))} g`;
  const ready = Math.max(0, i.ready ?? 0), all = ready + Math.max(0, i.frozen);
  if (ready <= 0) return per;
  const d = all / use;
  if (d < 1) return `chưa đủ 1 ngày, ${per}`;
  if (d > 14) return 'đủ hơn 14 ngày';
  return `đủ khoảng ${Math.floor(d)} ngày`;
}

const sum = (l: number[]) => l.reduce((t, x) => t + Math.max(0, x), 0);
/** Số tóm tắt cho thẻ Thông tin kho ở Trang chủ chi nhánh (TK07). */
export function overviewTotals(o: StockOverview, stock: StockRow[]) {
  const items = withLow(o, stock), other = supplyRows(stock, o, 'other'), pack = supplyRows(stock, o, 'packaging');
  return {
    low: [...items, ...other, ...pack].filter((x) => x.low).map((x) => x.name),
    raw: items.filter((i) => i.dry > 0).length + other.filter((x) => x.qty > 0).length,
    pack: pack.filter((x) => x.qty > 0).length, packUnknown: pack.filter((x) => x.unknown).length,
    ready: sum(items.map((i) => i.ready ?? 0)), frozen: sum(items.map((i) => i.frozen)), cups: o.cups.reduce((t, c) => t + c.fresh + c.frozen, 0)
  };
}

/** Kiểm kho lấy đúng số đã cân của cả loại: phần nào app đang ghi có mà không cân thì về 0. Trả câu nhắc, vd "Gốc 1.321 g, Sơ chế 500 g"; null khi không có. */
export function missingStates(i: OverviewItem | undefined, w: WeighInput | undefined): string | null {
  if (!i || !w || w.empty) return null;
  const got = new Set(byState(w).map(([s]) => s));
  const have: [WeighState, number][] = [['goc', i.dry], ['ngam', i.soaked], ['san', i.ready ?? 0], ['dong', i.frozen]];
  return have.filter(([s, v]) => v >= 0.5 && !got.has(s)).map(([s, v]) => `${STATE_LABEL[s]} ${fmt(Math.round(v))} g`).join(', ') || null;
}

/** Danh sách nguyên liệu cho màn Kiểm kho: hạt, củ quả cân theo từng trạng thái; bột, đường, syrup chỉ một loại. */
export function countItems(o: StockOverview, stock: StockRow[]): WeighItem[] {
  const main = o.items.map((i): WeighItem => {
    const states: WeighState[] = ['goc'];
    if (i.prep_label || i.soaked_id) states.push('ngam');
    if (i.has_ready) states.push('san', 'dong');
    return { ingredient_id: i.ingredient_id, name: i.name, unit: i.unit, grp: 'main', states, ready_label: i.ready_label, raw_label: i.raw_label, ratio: i.ratio };
  });
  // supplyRows đã bỏ các mặt hàng sơ chế, sẵn dùng, cấp đông (nằm trong từng loại hạt ở trên)
  const grp = new Map(stock.map((x) => [x.ingredient_id, x.grp])), order = new Map(stock.map((x, i) => [x.ingredient_id, i]));
  const rest = supplyRows(stock, o, 'other').sort((a, b) => order.get(a.ingredient_id)! - order.get(b.ingredient_id)!).filter((s) => s.unit === 'g' || s.unit === 'ml')
    .map((s): WeighItem => ({ ingredient_id: s.ingredient_id, name: s.name, unit: s.unit, grp: grp.get(s.ingredient_id), states: ['goc'] }));
  return [...main, ...rest];
}
