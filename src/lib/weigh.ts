import { supabase } from './supabase';

/** Cân nguyên liệu đã nấu lúc ghi cuối ngày và đối chiếu (migration 0099, thiết kế CN09, CN11). */
/** returns: lô mới nhất đã hết hạn bán hôm nay, số cân được sẽ trả về bếp lúc lưu (0104). */
export type WeighItem = { ingredient_id: string; name: string; unit: string; cooked_on?: string | null; sell_until?: string | null; kitchen?: string | null; returns?: boolean };
/**
 * Một lần cân: tổng cân, khối lượng một hộp, số hộp cân cùng lúc (Tùng 10/12 08:56: cân nhiều hộp một lần, trừ bì = hộp × số hộp).
 * Một nguyên liệu đóng nhiều hộp thì cân nhiều lần: lần đầu ở gross, tare, n; các lần sau ở more. App cộng lại rồi gửi tổng cân, tổng bì.
 */
export type WeighPart = { gross: string; tare: string; n?: string };
export type WeighInput = { gross: string; tare: string; n?: string; more?: WeighPart[]; empty?: boolean; reason?: string; note?: string;
  /** 0138: nước đường, số chai nguyên; gross, tare (vỏ), n, more là các lần cân chai dở */ full?: string };
/** Quy đổi nước đường (Tùng 10/12 10:38, 13:48): chai đầy 360 ml, nước đường trong chai cân 400 g (không tính vỏ), vỏ 19,9 g; nằm ở Thiết lập. */
export type SyrupCfg = { bottle_ml: number; tare_g: number; net_g: number };
export const SYRUP_DEFAULT: SyrupCfg = { bottle_ml: 360, tare_g: 19.9, net_g: 400 };
/**
 * Nước đường đếm được (ml) = chai nguyên × ml mỗi chai + (cân chai dở − vỏ × số chai dở) × ml mỗi chai ÷ gam nước đường mỗi chai.
 * Trả null khi chưa nhập gì hoặc nhập sai (số chai không phải số nguyên, cân nhẹ hơn vỏ).
 */
export function syrupNetOf(w: WeighInput | undefined, cfg: SyrupCfg = SYRUP_DEFAULT): number | null {
  if (!w) return null;
  if (w.empty) return 0;
  const f = (w.full || '').trim();
  if (f !== '' && !/^\d+$/.test(f)) return null;
  const full = f === '' ? 0 : Number(f);
  const parts = partsOf({ ...w, tare: String(cfg.tare_g) }).filter((p, i) => i === 0 ? (p.gross || '').trim() !== '' : true);
  let g = 0;
  for (const p of parts) { const x = partOf({ ...p, tare: String(cfg.tare_g) }); if (!x) return null; g += x.gross - x.tare; }
  if (f === '' && !parts.length) return null;
  return Math.round((full * cfg.bottle_ml + (g * cfg.bottle_ml) / cfg.net_g) * 10) / 10;
}
export type WeighCheck = { ingredient_id: string; name: string; unit: string; net_qty: number; expected_qty: number; diff_qty: number; used_qty: number; limit_qty: number; over: boolean };

// Tùng 10/12 13:25: thêm lý do 'Do app và đang thử nghiệm'
export const WEIGH_REASONS = ['Đổ, rơi', 'Múc tay nhiều hơn công thức', 'Chưa ghi hủy', 'Chưa ghi đơn', 'Do app và đang thử nghiệm', 'Khác'] as const;

export async function fetchWeighItems(outletId: string, date: string): Promise<WeighItem[]> {
  const { data, error } = await supabase.rpc('fn_day_end_weigh_items', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return (data as WeighItem[]) || [];
}
export async function checkWeighs(p: { outlet_id: string; business_date: string; lines: unknown[]; weighs: unknown[] }): Promise<WeighCheck[]> {
  const { data, error } = await supabase.rpc('fn_day_end_weigh_check', { p });
  if (error) throw error;
  return ((data as WeighCheck[]) || []).map((c) => ({ ...c, net_qty: Number(c.net_qty), expected_qty: Number(c.expected_qty), diff_qty: Number(c.diff_qty), used_qty: Number(c.used_qty), limit_qty: Number(c.limit_qty) }));
}

const num = (s: string | undefined) => { const n = Number((s || '').trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
/** Các lần cân của một dòng. */
export const partsOf = (w: WeighInput): WeighPart[] => [{ gross: w.gross, tare: w.tare, n: w.n }, ...(w.more || [])];
/** Số hộp của một lần cân: trống là 1; phải là số nguyên từ 1. Trả NaN nếu sai. */
export const boxCount = (n: string | undefined) => { const t = (n || '').trim(); if (t === '') return 1; return /^\d+$/.test(t) && Number(t) >= 1 ? Number(t) : NaN; };
/** Một lần cân: tổng cân và tổng bì (hộp × số hộp). null khi chưa nhập hoặc sai. */
export function partOf(p: WeighPart): { gross: number; tare: number } | null {
  if ((p.gross || '').trim() === '') return null;
  const g = num(p.gross), t1 = (p.tare || '').trim() === '' ? 0 : num(p.tare), k = boxCount(p.n);
  if (!(g >= 0) || !(t1 >= 0) || !(k >= 1)) return null;
  const t = t1 * k;
  if (t > g) return null;
  return { gross: g, tare: t };
}
/** Số thực còn lại = tổng các lần cân trừ tổng khối lượng hộp. Bấm Hết thì bằng 0. Trả null khi còn lần cân chưa nhập hoặc nhập sai. */
export function netOf(w: WeighInput | undefined): number | null {
  if (!w) return null;
  if (w.empty) return 0;
  const t = totalsOf(w);
  return t ? Math.round((t.gross - t.tare) * 10) / 10 : null;
}
/** Tổng cân, tổng bì của mọi lần cân một dòng. */
export function totalsOf(w: WeighInput): { gross: number; tare: number } | null {
  let gross = 0, tare = 0;
  for (const p of partsOf(w)) { const x = partOf(p); if (!x) return null; gross += x.gross; tare += x.tare; }
  return { gross: Math.round(gross * 10) / 10, tare: Math.round(tare * 10) / 10 };
}
/** Dòng gửi máy chủ. Trả lỗi bằng lời khi còn dòng chưa cân hoặc nhập sai. */
export function buildWeighs(items: WeighItem[], input: Record<string, WeighInput>, cfg: SyrupCfg = SYRUP_DEFAULT): { weighs: { ingredient_id: string; gross: number; tare: number; reason?: string; note?: string }[]; error: string | null } {
  const weighs: { ingredient_id: string; gross: number; tare: number; reason?: string; note?: string }[] = [];
  for (const it of items) {
    const w = input[it.ingredient_id];
    if (it.unit === 'ml') {
      // 0138: nước đường đếm chai nguyên và cân chai dở, gửi số ml như một lần cân không bì
      const ml = syrupNetOf(w, cfg);
      if (ml == null) return { weighs: [], error: w && ((w.full || '').trim() || (w.gross || '').trim()) ? `Số nước đường chưa đúng: số chai là số nguyên, chai dở cân nặng hơn vỏ ${cfg.tare_g.toLocaleString('vi-VN')} g mỗi chai.` : `Chưa đếm ${it.name}. Nhập số chai nguyên, cân chai dở, hoặc bấm Hết.` };
      weighs.push({ ingredient_id: it.ingredient_id, gross: ml, tare: 0, reason: w!.reason, note: w!.note });
      continue;
    }
    const net = netOf(w);
    if (net == null) {
      const ps = w ? partsOf(w) : [];
      const blank = ps.findIndex((p) => (p.gross || '').trim() === '');
      if (!w || blank === 0 && ps.length === 1) return { weighs: [], error: `Chưa cân ${it.name}. Cân rồi nhập số, hoặc bấm Hết nếu đã dùng hết.` };
      if (blank >= 0) return { weighs: [], error: `${it.name} còn lần cân thứ ${blank + 1} chưa nhập số. Nhập số cân hoặc bỏ lần cân đó.` };
      return { weighs: [], error: `Số cân của ${it.name} chưa đúng: phải là số dương, số hộp từ 1, và khối lượng hộp không lớn hơn tổng cân.` };
    }
    const t = w!.empty ? { gross: 0, tare: 0 } : totalsOf(w!)!;
    weighs.push({ ingredient_id: it.ingredient_id, gross: t.gross, tare: t.tare, reason: w!.reason, note: w!.note });
  }
  return { weighs, error: null };
}
/** Lệch ghi bằng lời: "thiếu 28 g", "thừa 40 g", "khớp". */
export const diffLabel = (d: number, unit = 'g') => (d === 0 ? 'khớp' : `${d < 0 ? 'thiếu' : 'thừa'} ${Math.abs(Math.round(d * 10) / 10).toLocaleString('vi-VN')} ${unit}`);

/** Phần sẽ trả về bếp lúc lưu (thiết kế CN12): mặt hàng có lô đã hết hạn bán, lấy đúng số vừa cân. */
export function returnSummary(items: WeighItem[], input: Record<string, WeighInput>) {
  const rows = items.filter((i) => i.returns).map((i) => ({ name: i.name, qty: netOf(input[i.ingredient_id]) || 0, kitchen: i.kitchen || 'bếp' })).filter((r) => r.qty > 0);
  return { rows, total: rows.reduce((t, r) => t + r.qty, 0), kitchen: rows[0]?.kitchen || null };
}
