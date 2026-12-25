import { supabase } from './supabase';

/**
 * Cân nguyên liệu lúc ghi cuối ngày và đối chiếu theo TỔNG mỗi nguyên liệu (0099, làm lại ở 0181; thiết kế KT01–KT04).
 * Mỗi nguyên liệu gốc cân được nhiều phần: trạng thái (gốc, đã ngâm, sẵn dùng, cấp đông), hộp, số hộp, tổng cân.
 * Phần đã đong sẵn cho từng ly chỉ đếm số ly sẵn dùng, cấp đông theo món.
 * Từ 0194 (Tùng 22/12 20:46, 21:07): ít nhất 2 ngày kiểm một lần; từng loại bấm Bỏ qua được, app tự tính theo sổ (0220). Máy chủ quy mọi phần về gam gốc rồi so với lẽ ra còn.
 */
export type WeighState = 'goc' | 'ngam' | 'san' | 'dong';
export const STATE_LABEL: Record<WeighState, string> = { goc: 'Gốc', ngam: 'Sơ chế', san: 'Sẵn dùng', dong: 'Cấp đông' };
/** Nhãn phần trong đối chiếu, gồm cả phần đong theo ly. */
export const PART_LABEL: Record<string, string> = { ...STATE_LABEL, ly_tuoi: 'Theo ly · sẵn dùng', ly_dong: 'Theo ly · cấp đông', het: 'Hết' };

/** returns: lô đã nấu mới nhất đã hết hạn bán hôm nay, phần sẵn dùng vừa cân sẽ trả về bếp lúc lưu (0104). Từ 0195 luôn false trừ khi bật auto_return_expired. */
export type WeighItem = {
  ingredient_id: string; name: string; unit: string; grp?: string; states?: WeighState[]; ready_label?: string | null; ratio?: number; required?: boolean;
  cooked_on?: string | null; sell_until?: string | null; kitchen?: string | null; returns?: boolean;
  /** 0194: việc cần làm với hàng gốc, lần cân thật gần nhất, số lần liên tiếp bỏ qua, số trên sổ theo từng trạng thái. */
  raw_label?: string | null; last_date?: string | null; skipped?: number; estimate?: { item_id: string; state: WeighState; qty: number }[];
  /** 0220: sổ hôm nay theo gam gốc: đầu ngày, nhận thêm, đã bán, khoản khác (hủy, chỉnh sổ). */
  today?: { open: number; got: number; sold: number; other: number } | null;
};
/** Một phần cân: trạng thái, hộp (mã hộp, 'bag' túi nilon 0 g, 'custom' tự gõ, '' chưa chọn), khối lượng một hộp, số hộp, tổng cân. */
export type WeighLine = { state: WeighState; box: string; boxLabel?: string; tare: string; n: number; gross: string };
/** Một lần cân chai dở nước đường. */
export type WeighPart = { gross: string; tare: string; n?: string };
export type WeighInput = {
  lines?: WeighLine[]; empty?: boolean; /** Bỏ qua: không cân, app lấy số trên sổ đã trừ phần bán (0220; trước đó là số hôm qua). */ skip?: boolean; reason?: string; note?: string;
  /** Nước đường (0138): số chai nguyên; gross, n, more là các lần cân chai dở (vỏ lấy ở Thiết lập). */
  full?: string; gross?: string; tare?: string; n?: string; more?: WeighPart[];
};
/** Số ly đếm được của một món. Có mặt trong danh sách nghĩa là đã đếm, kể cả 0/0 (0207). reason: vì sao thiếu ly. */
export type CupCount = { fresh: number; frozen: number; reason?: string; note?: string };
/** So ly với ly (0207, R3): thiếu là lệch, cần lý do; dư là chi nhánh tự chia thêm, app trừ gam. */
export type CupCheck = { product_id: string; name: string; expected: number; fresh: number; frozen: number; left: number; extra: number; short: number; money: number; default_reason: string | null };
/** damaged: số ly ghi hủy ở bước Hủy hàng hỏng mà máy chủ chưa biết, vì chưa lưu. */
export async function checkCups(p: { outlet_id: string; business_date: string; lines: unknown[]; weighs: unknown[]; weighed_at?: string | null; edit_id?: string }, damaged: Record<string, number> = {}): Promise<CupCheck[]> {
  const { data, error } = await supabase.rpc('fn_day_end_cup_check', { p });
  if (error) throw error;
  return ((data as CupCheck[]) || []).map((c) => withDamaged(c, damaged[c.product_id] || 0));
}
export function withDamaged(c: CupCheck, n: number): CupCheck {
  if (!n) return c;
  const unit = c.short ? c.money / c.short : 0, expected = c.expected - n, d = c.fresh + c.frozen + c.left - Math.max(expected, 0);
  return { ...c, expected, extra: Math.max(d, 0), short: Math.max(-d, 0), money: Math.round(unit * Math.max(-d, 0)) };
}
/** Quy đổi nước đường (Tùng 10/12 10:38, 13:48): chai đầy 360 ml, nước đường trong chai cân 400 g (không tính vỏ), vỏ 19,9 g; nằm ở Thiết lập. */
export type SyrupCfg = { bottle_ml: number; tare_g: number; net_g: number };
export const SYRUP_DEFAULT: SyrupCfg = { bottle_ml: 360, tare_g: 19.9, net_g: 400 };
export type WeighCheckPart = { state: string; net: number; raw: number };
export type WeighCheck = {
  ingredient_id: string; name: string; unit: string; net_qty: number; expected_qty: number; diff_qty: number; used_qty: number; limit_qty: number; over: boolean; /** 0218: lần cân đầu sau khi đặt kho về 0, phần thừa không tính lệch */ baseline?: boolean;
  parts: WeighCheckPart[]; money: number; default_reason: string | null;
  /** 0220: gam gốc nằm trong sữa lẻ để sang mai và số ml, đã trừ khỏi lẽ ra còn. */
  milk_qty?: number; milk_ml?: number;
  /** 0194: loại này bấm Bỏ qua, app tự tính; tính từ lần cân thật gần nhất: số lần trước, nhận thêm, thay đổi khác. */
  estimated?: boolean; since_date?: string | null; since_at?: string | null; prev_qty?: number | null; in_qty?: number | null; other_qty?: number | null;
};
/** Lịch kiểm (0194): due = hôm nay bắt buộc; last_* = lần kiểm trước. */
export type WeighSchedule = { enabled: boolean; due: boolean; every_days: number; last_date: string | null; last_at: string | null; next_date: string };
export async function fetchWeighSchedule(outletId: string, date: string): Promise<WeighSchedule | null> {
  const { data, error } = await supabase.rpc('fn_weigh_schedule', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return (data as WeighSchedule) || null;
}
const opt = (x: unknown) => (x == null ? null : Number(x));

// Tùng 10/12 13:25: thêm lý do 'Do app và đang thử nghiệm'
export const WEIGH_REASONS = ['Đổ, rơi', 'Múc tay nhiều hơn công thức', 'Chưa ghi hủy', 'Chưa ghi đơn', 'Do app và đang thử nghiệm', 'Khác'] as const;

export async function fetchWeighItems(outletId: string, date: string): Promise<WeighItem[]> {
  const { data, error } = await supabase.rpc('fn_day_end_weigh_items', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return ((data as WeighItem[]) || []).map((i) => ({ ...i, ratio: Number(i.ratio ?? 1) || 1, skipped: Number(i.skipped || 0), estimate: (i.estimate || []).map((e) => ({ ...e, qty: Number(e.qty) })), today: i.today ? { open: Number(i.today.open), got: Number(i.today.got), sold: Number(i.today.sold), other: Number(i.today.other) } : null, states: i.states?.length ? i.states : ['goc'] }));
}
export async function checkWeighs(p: { outlet_id: string; business_date: string; lines: unknown[]; weighs: unknown[]; weighed_at?: string | null; edit_id?: string; /** 0214: hàng hỏng vừa ghi, chưa trừ sổ */ damage?: unknown[]; /** 0220: sữa lẻ để sang mai và cách xử lý sữa lẻ hôm trước */ leftovers?: unknown[]; leftover_uses?: unknown[] }): Promise<WeighCheck[]> {
  const { data, error } = await supabase.rpc('fn_day_end_weigh_check', { p });
  if (error) throw error;
  return ((data as WeighCheck[]) || []).map((c) => ({
    ...c, net_qty: Number(c.net_qty), expected_qty: Number(c.expected_qty), diff_qty: Number(c.diff_qty), used_qty: Number(c.used_qty), limit_qty: Number(c.limit_qty),
    milk_qty: Number(c.milk_qty || 0), milk_ml: Number(c.milk_ml || 0),
    money: Number(c.money || 0), prev_qty: opt(c.prev_qty), in_qty: opt(c.in_qty), other_qty: opt(c.other_qty), parts: (c.parts || []).map((x) => ({ ...x, net: Number(x.net), raw: Number(x.raw) }))
  }));
}
// ===== Giờ đong (0196; Tùng đồng ý 22/12 21:46): đơn bán sau giờ này tự trừ khỏi số vừa đong =====
/** Dấu của các số cân, để biết người ghi vừa đổi số hay chỉ mở dòng, chọn lý do. */
export const weighSig = (items: WeighItem[], input: Record<string, WeighInput>) => JSON.stringify(items.map((it) => [itemNet(it, input[it.ingredient_id]), !!input[it.ingredient_id]?.skip, input[it.ingredient_id]?.full || '']));
/** Đổi giờ, phút người ghi chọn thành mốc giờ của ngày đong (giờ Việt Nam). */
export const atOf = (date: string, hm: string) => (/^\d{2}:\d{2}$/.test(hm) ? new Date(`${date}T${hm}:00+07:00`).toISOString() : null);
export const vnDateOf = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);
export type SoldAfter = { at: string; qty: number; names: string[] };
/** Đơn của ngày đó bán sau giờ đong. */
export async function fetchSoldAfter(outletId: string, date: string, at: string, nameOf: (id: string) => string): Promise<SoldAfter[]> {
  const { data, error } = await supabase.from('orders').select('placed_at,order_lines(product_id,qty)').eq('outlet_id', outletId).eq('business_date', date).eq('status', 'active').gt('placed_at', at).order('placed_at');
  if (error) throw error;
  return ((data || []) as { placed_at: string; order_lines: { product_id: string; qty: number }[] }[]).map((o) => ({
    at: o.placed_at, qty: o.order_lines.reduce((a, l) => a + l.qty, 0), names: o.order_lines.map((l) => (l.qty > 1 ? `${l.qty} ${nameOf(l.product_id)}` : nameOf(l.product_id)))
  }));
}
/** Mọi hộp đang dùng trong chuỗi (0181: Gò Dầu dùng được hộp Phan Văn Hớn). */
export type WeighBox = { id: string; name: string; tare_g: number };
export async function fetchWeighBoxes(outletId: string): Promise<WeighBox[]> {
  const { data, error } = await supabase.rpc('fn_weigh_boxes', { p_outlet: outletId });
  if (error) throw error;
  return ((data as WeighBox[]) || []).map((b) => ({ ...b, tare_g: Number(b.tare_g) }));
}

const num = (s: string | undefined) => { const n = Number((s || '').trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Các lần cân chai dở nước đường. */
export const partsOf = (w: WeighInput): WeighPart[] => [{ gross: w.gross || '', tare: w.tare || '', n: w.n }, ...(w.more || [])];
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
  return r1(full * cfg.bottle_ml + (g * cfg.bottle_ml) / cfg.net_g);
}

/** Số thực của một phần cân = tổng cân − hộp × số hộp. null khi chưa nhập hoặc sai. */
export function lineNet(l: WeighLine): number | null {
  if ((l.gross || '').trim() === '') return null;
  const g = num(l.gross), t = (l.tare || '').trim() === '' ? 0 : num(l.tare);
  if (!(g >= 0) || !(t >= 0) || !(l.n >= 1) || !Number.isInteger(l.n)) return null;
  if (t * l.n > g) return null;
  return r1(g - t * l.n);
}
/** Quy một phần về gam gốc: gốc, đã ngâm 1:1 (tỷ lệ ngâm chưa có, D4); sẵn dùng, cấp đông chia tỷ lệ sẵn dùng/gốc. */
export const toRaw = (state: string, v: number, ratio = 1) => (state === 'goc' || state === 'ngam' ? v : v / (ratio || 1));
/** Số app tự tính khi bấm Bỏ qua (gam gốc): đầu ngày + nhận thêm − đã bán + khoản khác. Màn cân thay bằng số máy chủ tính, có trừ chai tồn và hàng hỏng vừa ghi. */
export const estimateOf = (it: WeighItem) => (it.today ? r1(it.today.open + it.today.got - it.today.sold + it.today.other) : 0);
/** Từng dòng của phép tính cho nhân viên xem (NH06). left: số app tính còn. */
export function skipSum(it: WeighItem, left: number) {
  const t = it.today || { open: 0, got: 0, sold: 0, other: 0 };
  return { ...t, other: r1(left - (t.open + t.got - t.sold)), left };
}
/** Tổng số cân (theo đơn vị cân) của một nguyên liệu; null khi còn phần chưa nhập hoặc sai. Bấm Hết là 0. */
export function itemNet(it: WeighItem, w: WeighInput | undefined, cfg: SyrupCfg = SYRUP_DEFAULT): number | null {
  if (it.unit === 'ml') return syrupNetOf(w, cfg);
  if (!w) return null;
  if (w.skip) return estimateOf(it);
  if (w.empty) return 0;
  if (!w.lines?.length) return null;
  let t = 0;
  for (const l of w.lines) { const n = lineNet(l); if (n == null) return null; t += n; }
  return r1(t);
}
/** Số cân theo từng trạng thái (bỏ trạng thái bằng 0). */
export function byState(w: WeighInput | undefined): [WeighState, number][] {
  const m = new Map<WeighState, number>();
  for (const l of w?.lines || []) { const n = lineNet(l); if (n) m.set(l.state, (m.get(l.state) || 0) + n); }
  return [...m.entries()].map(([s, v]) => [s, r1(v)]);
}
export const cupTotal = (cups: Record<string, CupCount>) => Object.values(cups).reduce((a, c) => a + c.fresh + c.frozen, 0);

type SendItem = { ingredient_id: string; empty?: boolean; skip?: boolean; lines?: { state: WeighState; box_id: string | null; box_label: string | null; tare: number; n: number; gross: number }[]; reason?: string; note?: string } | { product_id: string; fresh: number; frozen: number; reason?: string };
/**
 * Dòng gửi máy chủ. Nguyên liệu bắt buộc (sổ khác 0 hoặc hôm nay có ghi) phải cân hoặc bấm Hết, kể cả khi nằm trong ly: ly có sổ riêng (0207).
 * Trả lỗi bằng lời khi còn dòng chưa cân hoặc nhập sai.
 */
export function buildWeighs(items: WeighItem[], input: Record<string, WeighInput>, cups: Record<string, CupCount> = {}, cfg: SyrupCfg = SYRUP_DEFAULT): { weighs: SendItem[]; error: string | null } {
  const weighs: SendItem[] = [];
  for (const it of items) {
    const w = input[it.ingredient_id];
    const extra = { reason: w?.reason, note: w?.note };
    if (w?.skip) { weighs.push({ ingredient_id: it.ingredient_id, skip: true, ...extra }); continue; }
    if (w?.empty) { weighs.push({ ingredient_id: it.ingredient_id, empty: true, ...extra }); continue; }
    if (it.unit === 'ml') {
      const touched = !!w && ((w.full || '').trim() !== '' || partsOf(w).some((p) => (p.gross || '').trim() !== ''));
      if (!touched) { if (it.required) return { weighs: [], error: `Chưa đếm ${it.name}. Nhập số chai nguyên, cân chai dở, hoặc bấm Hết.` }; continue; }
      const ml = syrupNetOf(w, cfg);
      if (ml == null) return { weighs: [], error: `Số nước đường chưa đúng: số chai là số nguyên, chai dở cân nặng hơn vỏ ${cfg.tare_g.toLocaleString('vi-VN')} g mỗi chai.` };
      weighs.push({ ingredient_id: it.ingredient_id, lines: [{ state: 'goc', box_id: null, box_label: 'Chai nước đường', tare: 0, n: 1, gross: ml }], ...extra });
      continue;
    }
    const ls = w?.lines || [];
    if (!ls.length) {
      if (it.required) return { weighs: [], error: `Chưa cân ${it.name}. Cân rồi nhập số, bấm Hết nếu đã dùng hết, hoặc bấm Bỏ qua để app tự tính.` };
      continue;
    }
    const bad = ls.findIndex((l) => lineNet(l) == null);
    if (bad >= 0) {
      const l = ls[bad];
      if ((l.gross || '').trim() === '') return { weighs: [], error: `${it.name}: phần thứ ${bad + 1} chưa nhập tổng cân. Nhập số hoặc bỏ phần đó.` };
      return { weighs: [], error: `Số cân của ${it.name} chưa đúng: tổng cân là số dương, số hộp từ 1, và hộp × số hộp không nặng hơn tổng cân.` };
    }
    weighs.push({ ingredient_id: it.ingredient_id, ...extra, lines: ls.map((l) => ({
      state: l.state, box_id: l.box && l.box !== 'bag' && l.box !== 'custom' ? l.box : null, box_label: l.boxLabel || null,
      tare: (l.tare || '').trim() === '' ? 0 : num(l.tare), n: l.n, gross: num(l.gross) })) });
  }
  for (const [product_id, c] of Object.entries(cups)) weighs.push({ product_id, fresh: c.fresh, frozen: c.frozen });
  return { weighs, error: null };
}
/** Lý do thiếu ly ghép thành một dòng khi lưu; splitReason tách lại lúc sửa. */
export const joinReason = (c: { reason?: string; note?: string } | undefined) => (c?.reason === 'Khác' ? (c.note || '').trim() : [c?.reason, c?.note?.trim()].filter(Boolean).join(': '));
export function splitReason(t: string | null | undefined): { reason?: string; note?: string } {
  if (!t) return {};
  const r = WEIGH_REASONS.find((x) => x !== 'Khác' && (t === x || t.startsWith(`${x}: `)));
  return r ? { reason: r, note: t.slice(r.length + 2) || undefined } : { reason: 'Khác', note: t };
}
type SavedWeighs = {
  day_end_weighs?: { ingredient_id: string; reason: string | null; note: string | null; estimated?: boolean }[] | null;
  day_end_weigh_parts?: { ingredient_id: string; state: string; box_id?: string | null; box_label: string | null; tare_each: number; box_count: number; gross_qty: number }[] | null;
  day_end_cups?: { product_id: string; fresh: number; frozen: number; reason: string | null }[] | null;
};
/** Số cân, số ly của bản đã lưu, điền lại vào ô nhập khi sửa (SB05). weighs: dòng gửi máy chủ khi không sửa gì; null thì phải Đối chiếu lại. */
export function prefillWeighs(ex: SavedWeighs, items: WeighItem[]) {
  const input: Record<string, WeighInput> = {};
  for (const w of ex.day_end_weighs || []) {
    const ps = (ex.day_end_weigh_parts || []).filter((p) => p.ingredient_id === w.ingredient_id && p.state in STATE_LABEL);
    input[w.ingredient_id] = {
      ...(w.estimated ? { skip: true } : !ps.length ? { empty: true } : { lines: ps.map((p) => ({
        state: p.state as WeighState, box: p.box_id || (Number(p.tare_each) ? 'custom' : 'bag'), boxLabel: p.box_label || undefined, tare: String(Number(p.tare_each)), n: p.box_count || 1, gross: String(Number(p.gross_qty)) })) }),
      reason: w.reason || undefined, note: w.note || undefined };
  }
  const cups: Record<string, CupCount> = Object.fromEntries((ex.day_end_cups || []).map((c) => [c.product_id, { fresh: c.fresh, frozen: c.frozen, ...splitReason(c.reason) }]));
  const need = items.map((i) => ({ ...i, required: i.required && !!input[i.ingredient_id] }));
  const b = buildWeighs(need, input, cups);
  return { input, cups, weighs: b.error || !b.weighs.length ? null : b.weighs.map((x) => ('product_id' in x ? { ...x, reason: joinReason(cups[x.product_id]) } : x)) };
}
/** Lệch ghi bằng lời: "thiếu 28 g", "thừa 40 g", "khớp". */
export const diffLabel = (d: number, unit = 'g') => (d === 0 ? 'khớp' : `${d < 0 ? 'thiếu' : 'thừa'} ${Math.abs(r1(d)).toLocaleString('vi-VN')} ${unit}`);

/** Câu nhắc lô hết hạn bán đúng ngày đang ghi, chỉ khi đã nhập số sẵn dùng (Tùng 22/12 22:17). Lô hết hạn từ trước thì không nhắc lại. */
export function expiryNote(it: WeighItem, w: WeighInput | undefined, date?: string): string | null {
  if (!date || !it.cooked_on || it.sell_until !== date || !w || w.skip || w.empty) return null;
  if (!byState(w).some(([s, v]) => s === 'san' && v > 0)) return null;
  return `Lô nấu ${it.cooked_on.slice(8, 10)}/${it.cooked_on.slice(5, 7)} hết hạn bán hôm nay`;
}

/** Phần sẽ trả về bếp lúc lưu (thiết kế CN12): nguyên liệu có lô đã nấu đã hết hạn bán, lấy phần sẵn dùng vừa cân (cấp đông giữ lại). */
export function returnSummary(items: WeighItem[], input: Record<string, WeighInput>) {
  const rows = items.filter((i) => i.returns && !input[i.ingredient_id]?.skip).map((i) => ({ name: i.name, qty: byState(input[i.ingredient_id]).find(([s]) => s === 'san')?.[1] || 0, kitchen: i.kitchen || 'bếp' })).filter((r) => r.qty > 0);
  return { rows, total: rows.reduce((t, r) => t + r.qty, 0), kitchen: rows[0]?.kitchen || null };
}
