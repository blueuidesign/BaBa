import { supabase } from './supabase';

/**
 * Chế biến 4 bước (0143; Tùng 10/12 15:06–15:22; thiết kế CB01–CB06): Ngâm · Nấu · Rang, tách · Rà soát.
 * Mỗi loại trong kế hoạch có bước sơ chế (ngâm ở bước 1, luộc ở bước 2) và bước cuối (nấu ở bước 2, rang hoặc tách hạt ở bước 3).
 * Bước cuối lấy hàng sơ chế thì mang hết đi làm, chỉ nhập số cân sau (Tùng 15:18). Lấy từ Gốc thì lấy theo kế hoạch, sửa được.
 */
export type PrepBatch = { id: string; raw_qty: number; out_qty: number | null; at: string; by: string; can_edit: boolean; from_pre?: boolean };
export type PrepItem = {
  raw_id: string; name: string; unit: string; prep_final: 'nau' | 'rang' | 'tach'; needs_soak: boolean; needs_boil: boolean;
  soak_ratio: number; cook_ratio: number; deliver_qty: number; need_qty: number;
  dry_on_hand: number; pre_on_hand: number; ready_on_hand: number; sent: number;
  pre: PrepBatch[]; ready: PrepBatch[]; products: string[];
};
export type PrepDirect = { ingredient_id: string; name: string; unit: string; need: number; on_hand: number; sent: number };
export type PrepPlan = {
  id: string; created_at: string; cups: number; outlets: string[];
  closed: { at: string; by: string } | null; transfers: { code: string; to: string; state: string }[];
  items: PrepItem[]; direct: PrepDirect[];
};

const N = (x: unknown) => Number(x || 0);
const batch = (b: PrepBatch): PrepBatch => ({ ...b, raw_qty: N(b.raw_qty), out_qty: b.out_qty == null ? null : N(b.out_qty) });
export async function fetchPrep(outletId: string): Promise<PrepPlan | null> {
  const { data, error } = await supabase.rpc('fn_prep', { p_outlet: outletId });
  if (error) throw error;
  const p = (data as { plan: PrepPlan | null }).plan;
  if (!p) return null;
  return {
    ...p, cups: N(p.cups), outlets: p.outlets || [], transfers: p.transfers || [], closed: p.closed || null,
    items: (p.items || []).map((i) => ({ ...i, soak_ratio: N(i.soak_ratio) || 1, cook_ratio: N(i.cook_ratio) || 1, deliver_qty: N(i.deliver_qty), need_qty: N(i.need_qty),
      dry_on_hand: N(i.dry_on_hand), pre_on_hand: N(i.pre_on_hand), ready_on_hand: N(i.ready_on_hand), sent: N(i.sent),
      pre: (i.pre || []).map(batch), ready: (i.ready || []).map(batch), products: i.products || [] })),
    direct: (p.direct || []).map((d) => ({ ...d, need: N(d.need), on_hand: N(d.on_hand), sent: N(d.sent) }))
  };
}
export async function rpcPrep(fn: 'fn_post_soak_batch' | 'fn_post_cook_batch' | 'fn_prep_redo' | 'fn_prep_close' | 'fn_prep_reopen', p: Record<string, unknown>) {
  const { error } = await supabase.rpc(fn, { p });
  if (error) throw error;
}

export type Step = 1 | 2 | 3 | 4;
export const STEP_LABEL: Record<Step, string> = { 1: 'Ngâm', 2: 'Nấu', 3: 'Rang, tách', 4: 'Rà soát' };
const FINAL_VERB = { nau: 'Nấu', rang: 'Rang', tach: 'Tách hạt' } as const;
const DONE_WORD: Record<string, string> = { 'Ngâm': 'Đã ngâm', 'Luộc': 'Đã luộc', 'Nấu': 'Đã nấu', 'Rang': 'Đã rang', 'Tách hạt': 'Đã tách' };
export const doneWord = (verb: string) => DONE_WORD[verb] || 'Xong';

export const preStep = (i: PrepItem): Step | null => (i.needs_soak ? 1 : i.needs_boil ? 2 : null);
export const finalStep = (i: PrepItem): Step => (i.prep_final === 'nau' ? 2 : 3);
export const preVerb = (i: PrepItem) => (i.needs_boil ? 'Luộc' : 'Ngâm');
export const finalVerb = (i: PrepItem) => FINAL_VERB[i.prep_final] || 'Nấu';
const hasPre = (i: PrepItem) => i.needs_soak || i.needs_boil;

/**
 * Một việc trên màn: part pre là sơ chế (ngâm, luộc), ready là bước cuối (nấu, rang, tách hạt).
 * state: done đã ghi mẻ cho kế hoạch này; todo cần làm; wait chờ bước sơ chế; none không cần làm (bếp có sẵn đủ).
 * suggestRaw: số gốc (hoặc sơ chế khi takeAll) app lấy ra; takeAll: mang hết hàng sơ chế đi làm.
 */
export type PrepCard = { item: PrepItem; part: 'pre' | 'ready'; step: Step; verb: string; state: 'done' | 'todo' | 'wait' | 'none'; fromPre: boolean; takeAll: boolean; suggestRaw: number; batches: PrepBatch[] };

export const readyDone = (i: PrepItem) => i.ready.reduce((t, b) => t + (b.out_qty || 0), 0);

export function prepCards(i: PrepItem): PrepCard[] {
  const cr = i.cook_ratio > 0 ? i.cook_ratio : 1;
  const sr = i.soak_ratio > 0 ? i.soak_ratio : 1;
  const remaining = Math.max(0, i.need_qty - readyDone(i));
  const out: PrepCard[] = [];
  const ps = preStep(i);
  if (ps) {
    const needPre = remaining / cr - Math.max(0, i.pre_on_hand);
    const suggestRaw = Math.max(0, Math.round(needPre / sr));
    out.push({ item: i, part: 'pre', step: ps, verb: preVerb(i), fromPre: false, takeAll: false, suggestRaw, batches: i.pre,
      state: i.pre.length ? 'done' : suggestRaw > 0 ? 'todo' : 'none' });
  }
  const fromPre = hasPre(i);
  let state: PrepCard['state'];
  let suggestRaw = 0;
  if (i.ready.length) state = 'done';
  else if (fromPre) {
    suggestRaw = Math.max(0, Math.round(i.pre_on_hand));
    state = suggestRaw > 0 ? 'todo' : remaining > 0 ? 'wait' : 'none';
  } else {
    suggestRaw = Math.round(remaining / cr);
    state = suggestRaw > 0 ? 'todo' : 'none';
  }
  out.push({ item: i, part: 'ready', step: finalStep(i), verb: finalVerb(i), fromPre, takeAll: fromPre, suggestRaw, batches: i.ready, state });
  return out;
}

export function allCards(items: PrepItem[]) {
  return items.flatMap(prepCards);
}
/** Số việc đã xong trên số việc phải làm của một bước (không tính việc không cần làm). */
export function stepCount(cards: PrepCard[], step: Step) {
  const c = cards.filter((x) => x.step === step && x.state !== 'none');
  return { done: c.filter((x) => x.state === 'done').length, total: c.length };
}

/** Rà soát (CB04): cần giao so với sẵn dùng bếp có cộng phần đã lập phiếu giao của kế hoạch. */
export type ReviewRow = { name: string; unit: string; need: number; have: number; diff: number; short: boolean; products: string[] };
export function reviewRows(items: PrepItem[]): ReviewRow[] {
  return items.map((i) => {
    const have = Math.max(0, i.ready_on_hand) + i.sent;
    const diff = Math.round(have - i.deliver_qty);
    return { name: i.name, unit: i.unit, need: Math.round(i.deliver_qty), have: Math.round(have), diff, short: diff < 0, products: i.products };
  });
}
export function directRows(direct: PrepDirect[]): ReviewRow[] {
  return direct.map((d) => {
    const have = Math.max(0, d.on_hand) + d.sent;
    const diff = Math.round(have - d.need);
    return { name: d.name, unit: d.unit, need: Math.round(d.need), have: Math.round(have), diff, short: diff < 0, products: [] };
  });
}
/** Tỷ lệ thực của bước cuối trong kế hoạch: gam ra từ 1 g lấy vào (sơ chế hoặc gốc). */
export function actualRatio(i: PrepItem): number | null {
  const done = i.ready.filter((b) => b.out_qty != null);
  const raw = done.reduce((t, b) => t + b.raw_qty, 0);
  if (!raw) return null;
  return Math.round((done.reduce((t, b) => t + (b.out_qty || 0), 0) / raw) * 100) / 100;
}
/** Số sơ chế ra khi ghi ngâm mà không cân lại: gam khô × tỷ lệ ngâm. */
export const soakedOut = (i: PrepItem, raw: number) => Math.round(raw * (i.soak_ratio > 0 ? i.soak_ratio : 1));
