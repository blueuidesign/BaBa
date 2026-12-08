import { supabase } from './supabase';

/** Báo cáo ngày của bếp (BK20) và Báo cáo bếp theo kỳ (BK08), migration 0109. */
export type KitchenDay = {
  date: string; name: string;
  returns: { id: string; code: string; from_name: string; kind: string; grams: number }[];
  frozen_in: number;
  cook: { batches: number; kinds: number; raw: number; cooked: number; cooking: number };
  deliveries: { id: string; code: string; to_name: string; state: string; lines: number; grams: number }[];
  stock: { cooked: number; frozen: number; raw: number };
  purchases: { count: number; total: number };
  waste: { name: string; unit: string; qty: number }[];
};
const N = (x: unknown) => Number(x ?? 0);
export async function fetchKitchenDay(kitchenId: string, date: string): Promise<KitchenDay> {
  const { data, error } = await supabase.rpc('fn_kitchen_day_report', { p_kitchen: kitchenId, p_date: date });
  if (error) throw error;
  const d = data as KitchenDay;
  return { ...d, frozen_in: N(d.frozen_in), returns: (d.returns || []).map((r) => ({ ...r, grams: N(r.grams) })),
    cook: { batches: N(d.cook?.batches), kinds: N(d.cook?.kinds), raw: N(d.cook?.raw), cooked: N(d.cook?.cooked), cooking: N(d.cook?.cooking) },
    deliveries: (d.deliveries || []).map((t) => ({ ...t, lines: N(t.lines), grams: N(t.grams) })),
    stock: { cooked: N(d.stock?.cooked), frozen: N(d.stock?.frozen), raw: N(d.stock?.raw) },
    purchases: { count: N(d.purchases?.count), total: N(d.purchases?.total) }, waste: (d.waste || []).map((w) => ({ ...w, qty: N(w.qty) })) };
}

const g = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} g`;
const kg = (n: number) => (Math.abs(n) >= 10000 ? `${(Math.round(n / 100) / 10).toLocaleString('vi-VN')} kg` : g(n));
const ST: Record<string, string> = { sent: 'chờ chi nhánh xác nhận', received: 'đã nhận', disputed: 'chờ chốt khối lượng', cancelled: 'đã hủy' };
/** Chữ của báo cáo ngày bếp để xem và sao chép (thiết kế BK20). */
export function kitchenDayText(r: KitchenDay): string {
  const dm = `${r.date.slice(8, 10)}/${r.date.slice(5, 7)}`;
  const L: string[] = [`BÁO CÁO NGÀY ${dm} · ${r.name.toUpperCase()}`, 'App tự tạo, không ai phải bấm', ''];
  L.push('NHẬN TRẢ VỀ');
  if (r.returns.length) { r.returns.forEach((t) => L.push(`${t.from_name} · ${t.code}: ${g(t.grams)}`)); L.push(`Cấp đông ${g(r.frozen_in)}`); } else L.push('Không có');
  L.push('', 'NẤU');
  if (r.cook.batches) {
    L.push(`Hạt gốc lấy ra: ${g(r.cook.raw)}`, `Nấu ra, cân sau khi nấu: ${g(r.cook.cooked)}`);
    L.push(`${r.cook.batches} mẻ, ${r.cook.kinds} loại hạt${r.cook.cooking ? ` · ${r.cook.cooking} mẻ chưa cân sau` : ''} · tỷ lệ đang đặt 1:1`);
  } else L.push('Không nấu');
  L.push('', 'GIAO');
  if (r.deliveries.length) r.deliveries.forEach((t) => L.push(`${t.to_name} · ${t.code} · ${t.lines} dòng: ${g(t.grams)} · ${ST[t.state] || t.state}`)); else L.push('Không giao');
  L.push('', 'KHO BẾP CUỐI NGÀY', `Đã nấu, còn ở bếp: ${g(r.stock.cooked)}`, `Cấp đông: ${g(r.stock.frozen)}`, `Hạt gốc: ${kg(r.stock.raw)}`);
  L.push('', 'MUA HÀNG · HỦY');
  L.push(`Mua: ${r.purchases.count ? `${r.purchases.count} lần, ${r.purchases.total.toLocaleString('vi-VN')} đ` : 'không có'} · Hủy: ${r.waste.length ? r.waste.map((w) => `${w.name} ${Math.round(w.qty).toLocaleString('vi-VN')} ${w.unit === 'cai' ? 'cái' : w.unit}`).join(', ') : 'không có'}`);
  return L.join('\n');
}

export type KitchenPeriod = {
  from: string; to: string; name: string;
  flows: { made_g: number; made_vnd: number; sold_g: number; sold_vnd: number; returned_g: number; returned_vnd: number; wasted_g: number; wasted_vnd: number; lost_g: number; lost_vnd: number };
  work: { purchase_vnd: number; batches: number; deliveries: number; returns: number };
  kitchen_loss: { waste_vnd: number; diff_vnd: number };
  ratios: { name: string; raw: number; cooked: number }[];
};
export async function fetchKitchenPeriod(kitchenId: string, from: string, to: string): Promise<KitchenPeriod> {
  const { data, error } = await supabase.rpc('fn_kitchen_report', { p_kitchen: kitchenId, p_from: from, p_to: to });
  if (error) throw error;
  const d = data as KitchenPeriod;
  const num = <T extends object>(o: T) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, N(v)])) as T;
  return { ...d, flows: num(d.flows), work: num(d.work), kitchen_loss: num(d.kitchen_loss), ratios: (d.ratios || []).map((r) => ({ ...r, raw: N(r.raw), cooked: N(r.cooked) })) };
}
/** Chia đồ nấu ra thành năm phần (BK08). Phần "còn trong kho và đang giao" là phần còn lại sau khi trừ bốn phần kia, không âm. */
export function flowParts(f: KitchenPeriod['flows']) {
  const rest = Math.max(0, f.made_g - f.sold_g - f.returned_g - f.wasted_g - f.lost_g);
  const restVnd = Math.max(0, f.made_vnd - f.sold_vnd - f.returned_vnd - f.wasted_vnd - f.lost_vnd);
  const parts = [
    { key: 'sold', label: 'Đã bán ở chi nhánh', g: f.sold_g, vnd: f.sold_vnd, color: '#296241' },
    { key: 'returned', label: 'Trả về bếp, đang cấp đông', g: f.returned_g, vnd: f.returned_vnd, color: '#6C8FB8' },
    { key: 'rest', label: 'Còn trong kho và đang giao', g: rest, vnd: restVnd, color: '#B9C9BF' },
    { key: 'wasted', label: 'Hủy', g: f.wasted_g, vnd: f.wasted_vnd, color: '#D08A3C' },
    { key: 'lost', label: 'Chênh lệch khi cân', g: f.lost_g, vnd: f.lost_vnd, color: '#C0392B' }
  ];
  const sum = parts.reduce((t, p) => t + p.g, 0);
  // Nấu ra ít hơn phần đã đi (đồ nấu từ kỳ trước còn được bán trong kỳ này) thì phép cộng không khớp: báo ngay tại đây
  const over = f.made_g > 0 && sum - f.made_g > 1 ? sum - f.made_g : 0;
  const base = Math.max(f.made_g, sum) || 1;
  return { parts: parts.map((p) => ({ ...p, pct: Math.round((p.g / base) * 100) })), over };
}
