import { supabase } from './supabase';

/** Mẻ nấu ở bếp và mặt hàng "đã nấu" (migration 0096, thiết kế BC04). */
/** 0136: needs_soak loại cần ngâm (mẻ nấu lấy từ kho đã ngâm), soaked_on_hand đã ngâm bếp có. */
export type CookItem = { ingredient_id: string; name: string; unit: string; raw_on_hand: number; cooked_id: string | null; cooked_on_hand: number; ratio: number | null; batch_count: number; needs_soak?: boolean; soaked_on_hand?: number };
/** cooking: đã cân hạt gốc, chưa có số cân sau khi nấu (0102). Khi đó cooked_qty và ratio rỗng. */
export type CookBatch = { id: string; name: string; unit: string; /** 0136: lấy từ kho đã ngâm */ from_soaked?: boolean; raw_qty: number; cooked_qty: number | null; ratio: number | null; cooking: boolean; cooked_on: string; note: string | null; status: 'active' | 'reversed'; reverse_reason: string | null; by: string; at: string; can_reverse: boolean };
/** Kế hoạch đang chạy của bếp (0103): mỗi dòng là một loại cần nấu, kèm tiến độ; outlets là việc chia hàng cho từng chi nhánh. */
export type PlanRow = { raw_id: string; cooked_id: string; name: string; unit: string; deliver_qty: number; need_qty: number; /** gam đã nấu ra từ 1 g gốc (0122), mặc định 1 */ cook_ratio?: number; raw_on_hand: number; cooked_on_hand: number; cooked_on: string | null; raw_done: number; cooked_done: number;
  cooking: { id: string; raw_qty: number; at: string } | null; done_at: string | null };
/** Một túi hàng cho một chi nhánh: qty là số kế hoạch; cooked = đồ bếp nấu (false là bột chuyển kho); kitchen_on_hand là số bếp đang có. */
export type ShareLine = { ingredient_id: string; name: string; unit: string; qty: number; cooked: boolean; kitchen_on_hand: number };
export type PlanShare = { id: string; name: string; cups: number; lines: ShareLine[]; products: { name: string; cups: number }[]; transfer: { id: string; code: string; state: string } | null };
export type ActivePlan = { id: string; created_at: string; by: string; date: string; days: number; cups: number; rows: PlanRow[]; outlets: PlanShare[] };
export type CookData = { sell_days: number; items: CookItem[]; batches: CookBatch[]; plan: ActivePlan | null };
export type RowState = 'none' | 'todo' | 'cooking' | 'done';
/** Trạng thái một dòng kế hoạch: không cần nấu (bếp có sẵn đủ), chưa nấu, đang nấu, xong (đã có số cân sau, không còn mẻ dở). */
export function rowState(r: PlanRow): RowState {
  if (r.cooking) return 'cooking';
  if (r.cooked_done > 0) return 'done';
  return r.need_qty <= 0 ? 'none' : 'todo';
}
/** Tiến độ kế hoạch: số loại đã xong trên số loại phải nấu, và số loại đang nấu. */
export function planProgress(rows: PlanRow[]) {
  const must = rows.filter((r) => rowState(r) !== 'none');
  return { total: must.length, done: must.filter((r) => rowState(r) === 'done').length, cooking: must.filter((r) => rowState(r) === 'cooking').length };
}

export async function fetchCookBatches(outletId: string): Promise<CookData> {
  const { data, error } = await supabase.rpc('fn_cook_batches', { p_outlet: outletId, p_since: null });
  if (error) throw error;
  const d = data as CookData;
  return {
    sell_days: d.sell_days,
    items: (d.items || []).map((i) => ({ ...i, soaked_on_hand: Number(i.soaked_on_hand || 0), raw_on_hand: Number(i.raw_on_hand), cooked_on_hand: Number(i.cooked_on_hand), ratio: i.ratio == null ? null : Number(i.ratio), batch_count: Number(i.batch_count) })),
    plan: d.plan ? { ...d.plan, cups: Number(d.plan.cups), days: Number(d.plan.days),
      rows: (d.plan.rows || []).map((r) => ({ ...r, deliver_qty: Number(r.deliver_qty), need_qty: Number(r.need_qty), raw_on_hand: Number(r.raw_on_hand), cooked_on_hand: Number(r.cooked_on_hand), raw_done: Number(r.raw_done), cooked_done: Number(r.cooked_done),
        cooking: r.cooking ? { ...r.cooking, raw_qty: Number(r.cooking.raw_qty) } : null })),
      outlets: (d.plan.outlets || []).map((o) => ({ ...o, cups: Number(o.cups), products: o.products || [], lines: (o.lines || []).map((l) => ({ ...l, cooked: !!l.cooked, qty: Number(l.qty), kitchen_on_hand: Number(l.kitchen_on_hand) })) })) } : null,
    batches: (d.batches || []).map((b) => ({ ...b, cooking: !!b.cooking, raw_qty: Number(b.raw_qty), cooked_qty: b.cooked_qty == null ? null : Number(b.cooked_qty), ratio: b.ratio == null ? null : Number(b.ratio) }))
  };
}
export async function rpcCook(fn: 'fn_post_cook_batch' | 'fn_reverse_cook_batch' | 'fn_finish_cook_batch', p: Record<string, unknown>) {
  const { error } = await supabase.rpc(fn, { p });
  if (error) throw error;
}

/** Đọc ô số cân: nhận dấu phẩy thập phân; trả null khi trống hoặc không phải số dương. */
export function parseWeight(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
/** Tỷ lệ nấu: cân sau chia cân trước. 600 g sống ra 690 g chín là 1,15. */
export const cookRatio = (raw: number, cooked: number) => Math.round((cooked / raw) * 1000) / 1000;
export const ratioLabel = (r: number) => `1 : ${r.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`;
/** Ngày bán cuối của đồ nấu ngày d khi được bán thêm n ngày sau ngày nấu. */
export function sellUntil(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Tỷ lệ nấu thật theo cách ghi ở thiết kế BC04: 100 g gốc ra bao nhiêu g đã nấu. */
export const per100 = (raw: number, cooked: number) => Math.round((cooked / raw) * 100);

/** Chia hàng (thiết kế BC05): gom các túi theo từng mặt hàng. Mỗi khối có số bếp đang có và một dòng cho mỗi chi nhánh. */
export type ShareBlock = { ingredient_id: string; name: string; unit: string; cooked: boolean; on_hand: number; made: number; rows: { outlet_id: string; outlet: string; need: number; locked: boolean }[] };
export const shareKey = (outletId: string, ingredientId: string) => `${outletId}|${ingredientId}`;
export function shareBlocks(plan: ActivePlan): ShareBlock[] {
  const out: ShareBlock[] = [];
  for (const o of plan.outlets)
    for (const l of o.lines) {
      let b = out.find((x) => x.ingredient_id === l.ingredient_id);
      if (!b) { b = { ingredient_id: l.ingredient_id, name: l.name, unit: l.unit, cooked: l.cooked, on_hand: l.kitchen_on_hand, made: plan.rows.find((r) => r.cooked_id === l.ingredient_id)?.cooked_done || 0, rows: [] }; out.push(b); }
      b.rows.push({ outlet_id: o.id, outlet: o.name, need: l.qty, locked: !!o.transfer });
    }
  return out.sort((a, b) => Number(b.cooked) - Number(a.cooked));
}
/**
 * Số app điền sẵn cho từng túi (BC05): theo kế hoạch; mặt hàng bếp có không đủ thì chia lần lượt, túi tới sau bị giảm
 * ("Nấu ra không đủ thì dòng bị giảm hiện thiếu"). Chi nhánh đã lập phiếu thì giữ số kế hoạch và không tính vào phần chia.
 */
export function shareDefaults(blocks: ShareBlock[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of blocks) {
    let left = Math.max(0, b.on_hand);
    for (const r of b.rows) {
      const give = r.locked ? r.need : Math.min(r.need, Math.floor(left));
      if (!r.locked) left -= give;
      out[shareKey(r.outlet_id, b.ingredient_id)] = give;
    }
  }
  return out;
}
/** Số cân của một túi: số bếp đã gõ, chưa gõ thì lấy số app điền sẵn. Ô trống hoặc không phải số thì là 0. */
export function shareQty(vals: Record<string, string>, defs: Record<string, number>, outletId: string, ingredientId: string): number {
  const k = shareKey(outletId, ingredientId);
  const v = vals[k];
  if (v == null) return defs[k] || 0;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/** Còn lại ở bếp của một mặt hàng sau khi chia: chỉ trừ các chi nhánh chưa lập phiếu (phiếu đã lập thì kho bếp đã trừ rồi). */
export function shareRest(b: ShareBlock, vals: Record<string, string>, defs: Record<string, number>): number {
  return b.on_hand - b.rows.filter((r) => !r.locked).reduce((t, r) => t + shareQty(vals, defs, r.outlet_id, b.ingredient_id), 0);
}

/** Thẻ "Việc của bếp" ở Trang chủ bếp (thiết kế BC01): các việc theo đúng thứ tự làm, việc tới lượt có nút bấm. */
/** wait: việc của nơi khác bếp chỉ theo dõi (chi nhánh chưa ghi cuối ngày), không có nút, không chặn việc sau. */
export type KitchenStep = { key: string; title: string; sub: string; state: 'done' | 'now' | 'todo' | 'wait' | 'none'; to: string; action: string };
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** soak (0136, KH08): bước Ngâm hạt trước Nấu; more là các loại còn phải ngâm thêm (gam đã ngâm), ok là số loại đã đủ. */
export function kitchenSteps(a: { plan: ActivePlan | null; returns: { from_name: string; lines: unknown[] }[]; returnTo: string; branches?: { name: string; ended_at: string | null }[];
  soak?: { more: { name: string; g: number }[]; ok: number; soaking: number } | null }): KitchenStep[] {
  const { plan, returns } = a;
  // Kế hoạch đã lập đủ phiếu giao cho mọi chi nhánh thì coi như xong một vòng: việc tiếp theo là lên kế hoạch mới.
  const shared = !!plan && plan.outlets.length > 0 && plan.outlets.every((o) => !!o.transfer);
  const cur = plan && !shared ? plan : null;
  const prog = planProgress(cur?.rows || []);
  const cooked = !!cur && prog.done === prog.total;
  const left = cur ? cur.outlets.filter((o) => !o.transfer).length : 0;
  const br = a.branches || [];
  const hm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' });
  // Thứ tự (Tùng 09/12 16:01): lên kế hoạch → nấu → chia hàng → chi nhánh đã ghi cuối ngày → nhận hàng trả về.
  // Không có phiếu trả về thì dòng nhận hàng mờ (state 'none'), nằm cuối.
  const steps: KitchenStep[] = [
    { key: 'plan', title: 'Lên kế hoạch giao', to: '/bep/ke-hoach', action: 'Lên kế hoạch', state: cur ? 'done' : 'todo',
      sub: cur ? `Đã chốt ${cur.cups} ly cho ${cur.outlets.length} chi nhánh, ngày ${dm(cur.date)}` : plan ? `Lần trước chốt ngày ${dm(plan.date)}, đã lập đủ phiếu giao` : 'Chưa có kế hoạch nào' },
    ...(a.soak && (a.soak.more.length || a.soak.ok || a.soak.soaking) ? [{ key: 'soak', title: 'Ngâm hạt', to: '/bep/me-ngam', action: 'Ghi mẻ ngâm',
      state: (!cur ? 'todo' : a.soak.more.length || a.soak.soaking ? 'todo' : 'done') as KitchenStep['state'],
      sub: !cur ? 'Chưa có kế hoạch' : [...a.soak.more.map((x) => `${x.name} cần ngâm thêm ${Math.round(x.g).toLocaleString('vi-VN')} g`), a.soak.soaking ? `${a.soak.soaking} mẻ đang ngâm` : '', a.soak.ok ? `${a.soak.ok} loại đủ` : ''].filter(Boolean).join(' · ') }] : []),
    { key: 'cook', title: 'Nấu, ghi mẻ nấu', to: '/bep/me-nau', action: 'Ghi mẻ nấu', state: !cur ? 'todo' : cooked ? 'done' : 'todo',
      sub: !cur ? 'Chưa có kế hoạch' : !prog.total ? 'Bếp có sẵn đủ, không cần nấu' : `Xong ${prog.done} / ${prog.total} mẻ${prog.cooking ? ` · ${prog.cooking} đang nấu` : ''}` },
    { key: 'share', title: 'Chia hàng, lập phiếu giao', to: '/bep/chia-hang', action: 'Chia hàng', state: 'todo',
      sub: !cur ? 'Làm sau khi nấu xong' : `Còn ${left} chi nhánh chưa có phiếu giao` },
    ...(br.length ? [{ key: 'ended', title: 'Chi nhánh đã ghi cuối ngày', to: '/giao-hang', action: '', state: (br.every((b) => b.ended_at) ? 'done' : 'wait') as KitchenStep['state'],
      sub: br.map((b) => (b.ended_at ? `${b.name} ${hm(b.ended_at)}` : `${b.name} chưa ghi`)).join(' · ') }] : []),
    { key: 'return', title: 'Nhận hàng trả về', to: a.returnTo, action: 'Nhận hàng', state: returns.length ? 'now' : 'none',
      sub: returns.length ? returns.map((t) => `${t.from_name} trả ${t.lines.length} dòng`).join(' · ') : 'Không có phiếu nào chờ nhận' }
  ];
  const next = steps.find((x) => x.state !== 'done' && x.state !== 'wait' && x.state !== 'none' && x.key !== 'return');
  if (next) next.state = 'now';
  return steps;
}

/** Số điền sẵn ở Mẻ nấu (Tùng 09/12 16:11): hạt gốc cần lấy = phần đã nấu còn thiếu ÷ tỷ lệ; nấu xong cân được = hạt gốc × tỷ lệ. Làm tròn tới gam. */
export const ratioOf = (r: { cook_ratio?: number }) => (r.cook_ratio && r.cook_ratio > 0 ? Number(r.cook_ratio) : 1);
export function defaultRaw(r: PlanRow): number {
  return Math.max(0, Math.round((r.need_qty - r.cooked_done) / ratioOf(r)));
}
export const defaultCooked = (r: { cook_ratio?: number }, raw: number) => Math.round(raw * ratioOf(r));
