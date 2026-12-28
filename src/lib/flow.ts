import { isNetworkError } from './retryId';
import { errorText, supabase } from './supabase';

/**
 * Kế hoạch nấu-giao và Chế biến (0224; Tùng 25/12/2026 09:21–13:28; thiết kế CT01–CT14, KG01–KG20, KN01–KN02).
 * Một hạt đi qua: kho gốc → đang ngâm (tính theo gam khô) → đang nấu → sẵn dùng (đúng số cân được) → ly đã chia.
 * Tỷ lệ sẵn dùng/gốc chỉ để gợi ý lấy bao nhiêu; kho luôn ghi theo số cân.
 * File này gồm: lời gọi máy chủ, và phép tính gợi ý (hàm thuần, có test ở __tests__/flow.test.ts).
 */
export type Lot = { exp: string | null; qty: number };
export type Soak = { id: string; left: number; at: string; plan_id: string | null };
export type FlowItem = {
  id: string; name: string; unit: string; ratio: number; needs_soak: boolean; /** ngâm xong vớt ra là cân, không nấu */ soak_only: boolean; needs_boil: boolean;
  final: 'nau' | 'rang' | 'tach' | null; piece_g: number | null; ready_label: string | null; ready_id: string; src: 'self' | 'kitchen';
  raw: number; soaked: number; ready: number; frozen: number; lots: Lot[]; soaks: Soak[];
};
export type FlowOther = { id: string; name: string; unit: string; grp: string; ratio: number; qty: number };
export type FlowProduct = { id: string; name: string; short: string; fresh: number; frozen: number; lots: Lot[]; recipe: { id: string; g: number }[] };
export type Form = 'cup' | 'gram';
export type PlanCupRow = { outlet_id: string; product_id: string; cups: number; form: Form };
export type SentRow = { outlet_id: string; item_id: string; product_id: string | null; raw_id: string | null; qty: number; got: number };
export type FlowPlan = {
  id: string; /** ngày lập, chỉ để gọi tên (0227) */ for_date: string; days: number | null; at: string; by: string; cups: PlanCupRow[];
  lines: { outlet_id: string; item_id: string; raw_id: string | null; qty: number }[];
  cook: { raw_id: string; total: number; need: number; made: number }[]; split: Record<string, number>; sent: SentRow[];
  /** 0226: số ly đã chia để dành cho từng chi nhánh */
  split_out?: { outlet_id: string; product_id: string; cups: number }[];
  /** ly trong kế hoạch đã giao bằng nguyên liệu thay cho ly đong sẵn, tính lúc đọc */
  gram_cups?: { outlet_id: string; product_id: string; cups: number }[];
};
export type Cooking = { id: string; raw_id: string; qty: number; soaked: boolean; at: string; by: string; plan_id: string | null };
export type FlowOutlet = {
  id: string; name: string; src: Record<string, 'self' | 'kitchen'>; ready: Record<string, number>; closed: boolean;
  products: { id: string; avg: number; cups: number }[]; supplies: Record<string, { qty: number; use: number }>;
};
export type Flow = {
  on: true; kitchen: boolean; kitchen_id: string; today: string; now: string;
  set: { cook_start: string; soak_hours: number; low_days: number; warn_pct: number; sell_days: number; plan_days: number };
  items: FlowItem[]; others: FlowOther[]; products: FlowProduct[]; cooking: Cooking[];
  done: {
    soaks: { id: string; raw_id: string; qty: number; at: string; by: string; plan_id: string | null }[];
    weighs: { id: string; raw_id: string; qty: number; out: number; soaked: boolean; one: boolean; skipped: boolean; at: string; by: string; plan_id: string | null }[];
    splits: { id: string; product_id: string; cups: number; frozen: boolean; at: string; by: string; plan_id: string | null; shares?: Record<string, number> | null }[];
  };
  plans: FlowPlan[]; incoming: { for_date: string; raw_id: string; qty: number; ready: boolean }[]; pending: number;
  packs: { id: string; name: string; unit: string; qty: number }[]; outlets: FlowOutlet[];
  powders: { id: string; name: string; g: number | null; products: string[] | null }[];
};

export async function fetchFlow(outletId: string): Promise<Flow | null> {
  const { data, error } = await supabase.rpc('fn_flow', { p_outlet: outletId });
  if (error) throw error;
  if (!data?.on) return null;
  const f = { ...(data as Flow), items: inOrder((data as Flow).items) };
  return f.kitchen ? { ...f, plans: f.plans.map((p) => ({ ...p, gram_cups: gramCups(f, p) })) } : f;
}
const known = new Map<string, boolean>();
/** Cơ sở này đang dùng Kế hoạch nấu-giao kiểu mới chưa (cờ theo bếp). */
export async function fetchFlowOn(outletId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('fn_flow_on', { p_outlet: outletId });
  if (error) throw error;
  known.set(outletId, !!data);
  return !!data;
}
/** Lần hỏi gần nhất trên máy này, để màn không nháy lúc mở. */
export const flowOnCached = (outletId?: string) => (outletId ? known.get(outletId) : undefined);
export type FlowFn = 'fn_flow_lock_plan' | 'fn_flow_soak' | 'fn_flow_cook' | 'fn_flow_weigh' | 'fn_flow_split' | 'fn_flow_undo' | 'fn_finish_flow_plan' | 'fn_send_transfers' | 'fn_save_ingredient_sources' | 'fn_set_cook_flow';
/** Lỗi máy chủ kèm hint: SHORT thiếu hạt khi chia, COUNTED đã kiểm kho sau đó, OVER_STOCK giao quá kho, RELOAD máy khác vừa đổi, POTS còn nồi chưa cân. */
export type FlowError = Error & { hint?: string; details?: string };
export const hintOf = (e: unknown) => (e as FlowError | null)?.hint || '';
/** Rớt mạng thì máy chủ có thể đã ghi rồi, nên không nói chắc là chưa ghi. Bấm lại không ghi hai lần (client_id cũ, src/lib/retryId.ts). */
export const flowErrorText = (prefix: string, e: unknown, again: string) =>
  isNetworkError(e as { message?: string; code?: string }) ? `Mất kết nối giữa chừng nên chưa biết đã lưu hay chưa. Có mạng lại thì bấm ${again} lần nữa, app không ghi hai lần.` : `${prefix}: ${errorText(e)}`;
export async function rpcFlow<T = Record<string, unknown>>(fn: FlowFn, p: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) throw error;
  return data as T;
}

// ===== Phép tính gợi ý =====
export const pos = (n: number | null | undefined) => Math.max(0, n || 0);
/** Gam gốc cần lấy để ra đủ gam sẵn dùng: làm tròn lên để không thiếu. */
export const rawFor = (ready: number, ratio: number) => Math.max(0, Math.ceil(ready / (ratio > 0 ? ratio : 1) - 1e-6));
export const readyFrom = (raw: number, ratio: number) => Math.round(raw * (ratio > 0 ? ratio : 1));
/** Số ly gợi ý = bán trung bình mỗi ngày × số ngày − số ly đang có. Sổ âm coi như 0, không ra số âm. */
export const suggestCups = (avg: number, days: number, have: number) => Math.max(0, Math.round(avg * days - pos(have)));
/** Lệch quá ngưỡng so với số ước thì hỏi lại; đúng bằng ngưỡng thì thôi. */
export const offBy = (q: number, est: number, pct: number) => est > 0 && Math.abs(q - est) * 100 > pct * est + 1e-9;

/** "8 giờ 10 phút". Mẻ ngâm được bao lâu chỉ ghi ra để cơ sở tự tính, app không nhắc phải đủ mấy tiếng (Tùng 25/12 16:06). */
export function agoText(ms: number) { const m = Math.max(0, Math.floor(ms / 60_000)), h = Math.floor(m / 60); return h ? `${h} giờ${m % 60 ? ` ${m % 60} phút` : ''}` : `${m} phút`; }
export type SoakEv = { seq: number; tbl: string; ref: string; at: string; moves: { state: string; qty: number }[]; info: { active?: boolean } | null };
/** Mỗi lần lấy hạt đã ngâm đi nấu: hạt đó đã ngâm từ lúc nào (ngâm trước lấy trước). starts: giờ ngâm thật khi ghi bù. Không đủ dữ liệu thì không trả. */
export function soakTimes(evs: SoakEv[], starts: Record<string, string> = {}): Record<number, { from: number; to: number }> {
  const tub: { at: number; left: number }[] = [], out: Record<number, { from: number; to: number }> = {};
  for (const e of [...evs].sort((a, b) => a.seq - b.seq)) {
    const q = e.moves.filter((m) => m.state === 'ngam').reduce((a, m) => a + m.qty, 0);
    if (!q || ((e.tbl === 'soak_batches' || e.tbl === 'cook_batches') && e.info?.active === false)) continue; // lần đã hoàn tác
    if (q > 0) { if (e.tbl === 'soak_batches') tub.push({ at: Date.parse(starts[e.ref] || e.at), left: q }); continue; }
    let need = -q; const used: number[] = [];
    while (need > 0.05 && tub.length) { const b = tub[0], t = Math.min(need, b.left); b.left -= t; need -= t; used.push(b.at); if (b.left <= 0.05) tub.shift(); }
    if (e.tbl === 'cook_batches' && need <= 0.05 && used.length) { const t = Date.parse(e.at); out[e.seq] = { from: t - Math.max(...used), to: t - Math.min(...used) }; }
  }
  return out;
}

/** Giao theo ly được khi mọi loại phải nấu trong món đều nhận từ bếp. */
export function canCup(f: Flow, o: FlowOutlet, p: FlowProduct) {
  return p.recipe.every((r) => !f.items.some((i) => i.id === r.id) || o.src[r.id] === 'kitchen');
}

export type Draft = { id: string | null; for_date: string; days: number; cups: Record<string, Record<string, number>>; form: Record<string, Form>; extra: Record<string, Record<string, number>>; pack: Record<string, Record<string, number>> };
export type PlanLike = Pick<FlowPlan, 'id' | 'for_date' | 'cups' | 'lines' | 'cook' | 'sent' | 'split' | 'split_out' | 'gram_cups'>;

const productOf = (f: Flow, id: string) => f.products.find((p) => p.id === id);
const itemOf = (f: Flow, id: string) => f.items.find((i) => i.id === id);
const addTo = (m: Record<string, number>, k: string, v: number) => { m[k] = (m[k] || 0) + v; };

/** Món của một chi nhánh trong kế hoạch bếp: chỉ món có ít nhất một loại nhận từ bếp. Ở chi nhánh: mọi món. */
export function planProducts(f: Flow, o: FlowOutlet): FlowProduct[] {
  const on = new Set(o.products.map((p) => p.id));
  return f.products.filter((p) => on.has(p.id) && (!f.kitchen || p.recipe.some((r) => itemOf(f, r.id) && o.src[r.id] === 'kitchen')));
}
/** Kế hoạch gợi ý: đang có kế hoạch chưa hoàn thành thì sửa bản đó, không thì số ly theo mức bán. */
export function newDraft(f: Flow, days = f.set.plan_days || 2): Draft {
  const old = openPlan(f);
  if (old) return draftOf(old, f.set.plan_days || 2);
  const d: Draft = { id: null, for_date: f.today, days, cups: {}, form: {}, extra: {}, pack: {} };
  for (const o of f.outlets) {
    const ps = planProducts(f, o);
    d.cups[o.id] = Object.fromEntries(ps.map((p) => { const x = o.products.find((z) => z.id === p.id)!; return [p.id, suggestCups(x.avg, days, x.cups)]; }));
    d.form[o.id] = ps.some((p) => canCup(f, o, p)) ? 'cup' : 'gram';
  }
  return d;
}
export function draftOf(p: FlowPlan, days: number): Draft {
  const d: Draft = { id: p.id, for_date: p.for_date, days: p.days || days, cups: {}, form: {}, extra: {}, pack: {} };
  for (const c of p.cups) { (d.cups[c.outlet_id] ||= {})[c.product_id] = c.cups; if (c.form === 'cup' || !d.form[c.outlet_id]) d.form[c.outlet_id] = c.form; }
  for (const l of p.lines) if (!l.raw_id) (d.pack[l.outlet_id] ||= {})[l.item_id] = l.qty;
  return d;
}
export const cupsOfOutlet = (d: Draft, id: string) => Object.values(d.cups[id] || {}).reduce((a, b) => a + b, 0);

/** Gam từng loại bếp giao cho một chi nhánh ở dạng gam: cần cho số ly − phần để chung chi nhánh còn. how: từng món góp bao nhiêu (KG09). */
export type GramRow = { raw_id: string; need: number; have: number; extra: number; give: number; how: { product: string; cups: number; g: number }[] };
export function gramRows(f: Flow, d: Draft, o: FlowOutlet): GramRow[] {
  const rows: Record<string, GramRow> = {};
  const plan = f.plans.find((p) => p.id === d.id);
  for (const p of f.products) {
    const n = d.cups[o.id]?.[p.id] || 0;
    if (!n || (d.form[o.id] === 'cup' && canCup(f, o, p))) continue;
    for (const r of p.recipe) if (itemOf(f, r.id) && o.src[r.id] === 'kitchen') {
      const x = (rows[r.id] ||= { raw_id: r.id, need: 0, have: 0, extra: 0, give: 0, how: [] });
      x.need += n * r.g; x.how.push({ product: p.short, cups: n, g: r.g });
    }
  }
  return Object.values(rows).map((x) => {
    // Sửa kế hoạch: hàng đã nhận của chính kế hoạch này không tính là hàng có sẵn, nếu không sẽ bị trừ hai lần
    const got = (plan?.sent || []).filter((s) => s.outlet_id === o.id && s.raw_id === x.raw_id).reduce((a, s) => a + s.got, 0);
    const have = Math.min(x.need, pos((o.ready[x.raw_id] || 0) - got)), extra = d.extra[o.id]?.[x.raw_id] || 0;
    return { ...x, have, extra, give: Math.max(0, Math.round(x.need - have)) + extra };
  });
}
export function planLike(f: Flow, d: Draft): PlanLike {
  const old = f.plans.find((p) => p.id === d.id);
  const cups: PlanCupRow[] = [], lines: PlanLike['lines'] = [];
  for (const o of f.outlets) {
    for (const p of f.products) { const n = d.cups[o.id]?.[p.id] || 0; if (n > 0) cups.push({ outlet_id: o.id, product_id: p.id, cups: n, form: !f.kitchen || (d.form[o.id] === 'cup' && canCup(f, o, p)) ? 'cup' : 'gram' }); }
    if (f.kitchen) for (const g of gramRows(f, d, o)) if (g.give > 0) lines.push({ outlet_id: o.id, item_id: itemOf(f, g.raw_id)!.ready_id, raw_id: g.raw_id, qty: g.give });
  }
  const cook: PlanLike['cook'] = [];
  if (!f.kitchen) {
    const need: Record<string, number> = {};
    for (const c of cups) for (const r of productOf(f, c.product_id)!.recipe) if (itemOf(f, r.id)?.src === 'self') addTo(need, r.id, r.g * c.cups);
    for (const [id, total] of Object.entries(need)) {
      const made = old?.cook.find((c) => c.raw_id === id)?.made || 0;
      cook.push({ raw_id: id, total, need: Math.max(0, Math.round(total - pos(itemOf(f, id)!.ready - made))), made });
    }
  }
  return { id: d.id || 'draft', for_date: d.for_date, cups, lines, cook, sent: old?.sent || [], split: old?.split || {}, split_out: old?.split_out || [] };
}

/** Một loại trong một kế hoạch: cần bao nhiêu gam sẵn dùng nữa và lấy từ đâu. raw: gam gốc phải lấy thêm; short: kho gốc thiếu bao nhiêu. */
export type Work = { id: string; total: number; ready: number; cooking: number; soaked: number; /** gam khô đang ngâm dành cho kế hoạch này */ soakedRaw: number; more: number; raw: number; short: number };
export type CupLeft = { product_id: string; plan: number; sent: number; left: number; /** ly đã chia đang nằm trong kho dành cho kế hoạch này */ have: number; todo: number };
export type PlanWork = { items: Work[]; cups: CupLeft[] };

function take(lots: Lot[], want: number, day: string) {
  let got = 0;
  for (const l of [...lots].sort((a, b) => (a.exp || '9999').localeCompare(b.exp || '9999'))) {
    if (got >= want - 1e-9) break;
    if (l.exp && l.exp < day) continue;
    const q = Math.min(l.qty, want - got); l.qty -= q; got += q;
  }
  return got;
}
/** Lô còn lại; phần trong sổ mà không rõ lô (do kiểm kho cộng thêm) coi như chưa có hạn. */
const lotsOf = (bal: number, lots: Lot[]): Lot[] => { const s = lots.reduce((a, l) => a + l.qty, 0); return [...lots.map((l) => ({ ...l })), ...(pos(bal) > s + 0.0005 ? [{ exp: null, qty: pos(bal) - s }] : [])]; };

/**
 * Chia hàng đang có cho kế hoạch đang chạy (mỗi lúc một kế hoạch, Tùng 25/12 18:02; máy chủ cũ trả nhiều bản thì bản trước lấy trước).
 * Thứ tự lấy: ly đã chia → sẵn dùng (còn hạn hôm nay) → đang nấu → đang ngâm → phải làm thêm.
 */
/**
 * Bếp giao nguyên liệu sẵn dùng thay cho ly đong sẵn (Tùng 28/12 11:23): phần gam giao nhiều hơn dòng gam của kế hoạch thì đổi ra ly, để không đòi nấu, chia, giao lại số ly đó.
 */
export function gramCups(f: Flow, p: FlowPlan): NonNullable<FlowPlan['gram_cups']> {
  return [...new Set(p.cups.map((c) => c.outlet_id))].flatMap((o) => {
    const extra: Record<string, number> = {};
    for (const s of p.sent) if (s.outlet_id === o && s.raw_id) addTo(extra, s.raw_id, s.qty);
    for (const l of p.lines) if (l.outlet_id === o && l.raw_id) addTo(extra, l.raw_id, -l.qty);
    const open = p.cups.filter((c) => c.outlet_id === o && c.form === 'cup').map((c) => ({ c, n: 0, left: c.cups - sentCups({ sent: p.sent }, o, c.product_id), rec: (productOf(f, c.product_id)?.recipe || []).filter((r) => itemOf(f, r.id)) })).filter((x) => x.rec.length > 0);
    for (let more = true; more;) {
      const x = open.filter((z) => z.n < z.left && z.rec.every((r) => (extra[r.id] || 0) >= r.g - 0.01)).sort((a, b) => a.n / a.left - b.n / b.left)[0];
      if ((more = !!x)) { for (const r of x.rec) extra[r.id] -= r.g; x.n++; }
    }
    return open.filter((x) => x.n > 0).map((x) => ({ outlet_id: o, product_id: x.c.product_id, cups: x.n }));
  });
}
/** Số ly của kế hoạch đã giao cho một chi nhánh, tính cả phần giao bằng nguyên liệu. */
export const sentCups = (p: Pick<PlanLike, 'sent' | 'gram_cups'>, o: string, pid: string) => p.sent.filter((s) => s.outlet_id === o && s.product_id === pid).reduce((a, s) => a + s.qty, 0) + (p.gram_cups || []).filter((s) => s.outlet_id === o && s.product_id === pid).reduce((a, s) => a + s.cups, 0);
export function allocate(f: Flow, plans: PlanLike[]): Record<string, PlanWork> {
  const cupLots = Object.fromEntries(f.products.map((p) => [p.id, lotsOf(Math.floor(pos(p.fresh)), p.lots)]));
  const ready = Object.fromEntries(f.items.map((i) => [i.id, lotsOf(i.ready, i.lots)]));
  const cooking: Record<string, number> = {}, soaked: Record<string, number> = {}, raw: Record<string, number> = {};
  for (const i of f.items) { cooking[i.id] = f.cooking.filter((c) => c.raw_id === i.id).reduce((a, c) => a + c.qty, 0) * i.ratio; soaked[i.id] = pos(i.soaked); raw[i.id] = pos(i.raw); }
  const out: Record<string, PlanWork> = {};
  for (const p of [...plans].sort((a, b) => a.for_date.localeCompare(b.for_date))) {
    const need: Record<string, number> = {}, total: Record<string, number> = {}, cups: CupLeft[] = [];
    for (const pr of f.products) {
      const rows = p.cups.filter((c) => c.product_id === pr.id && c.form === 'cup');
      if (!rows.length) continue;
      const plan = rows.reduce((a, c) => a + c.cups, 0);
      if (!f.kitchen) { const n = p.split[pr.id] || 0; cups.push({ product_id: pr.id, plan, sent: 0, left: plan, have: Math.min(plan, n), todo: Math.max(0, plan - n) }); continue; }
      const sent = rows.reduce((a, c) => a + Math.min(c.cups, sentCups(p, c.outlet_id, pr.id)), 0), left = plan - sent;
      const have = Math.floor(take(cupLots[pr.id], left, f.today) + 1e-9), todo = left - have;
      cups.push({ product_id: pr.id, plan, sent, left, have, todo });
      for (const r of pr.recipe) if (itemOf(f, r.id)) { addTo(total, r.id, plan * r.g); addTo(need, r.id, todo * r.g); }
    }
    if (f.kitchen) for (const l of p.lines) if (l.raw_id && itemOf(f, l.raw_id)) {
      const sent = p.sent.filter((s) => s.outlet_id === l.outlet_id && s.raw_id === l.raw_id).reduce((a, s) => a + s.qty, 0);
      addTo(total, l.raw_id, l.qty); addTo(need, l.raw_id, Math.max(0, l.qty - sent));
    } else { /* vật tư không phải nấu */ }
    else for (const c of p.cook) { total[c.raw_id] = c.total; need[c.raw_id] = Math.max(0, c.need - c.made); }
    const items: Work[] = [];
    for (const i of f.items) {
      if (total[i.id] == null) continue;
      const t = need[i.id] || 0;
      // Chi nhánh: phần sẵn dùng đã trừ lúc chốt kế hoạch, không trừ lần nữa vì hạt để chung bị bán dần
      const a = f.kitchen ? take(ready[i.id], t, f.today) : 0;
      const b = Math.min(t - a, cooking[i.id]); cooking[i.id] -= b;
      const c = Math.min(t - a - b, soaked[i.id] * i.ratio), cRaw = c / i.ratio; soaked[i.id] -= cRaw;
      const more = Math.max(0, t - a - b - c), rw = more > 0.05 ? rawFor(more, i.ratio) : 0;
      const short = Math.max(0, rw - raw[i.id]); raw[i.id] = Math.max(0, raw[i.id] - rw);
      items.push({ id: i.id, total: total[i.id], ready: a, cooking: b, soaked: c, soakedRaw: cRaw, more: rw ? more : 0, raw: rw, short });
    }
    out[p.id] = { items, cups };
  }
  return out;
}
/** Kế hoạch đang chạy: chốt xong thì còn đó tới khi bấm Hoàn thành, không phụ thuộc ngày. */
export const openPlan = (f: Flow): FlowPlan | null => f.plans[0] || null;
export function draftWork(f: Flow, d: Draft): PlanWork {
  const me = planLike(f, d);
  return allocate(f, [me])[me.id];
}

/** Số gam điền sẵn khi mang hàng đã ngâm đi chế biến: mọi phần đang ngâm. */
export const soakedFor = (i: FlowItem) => Math.round(pos(i.soaked) * 10) / 10;

/**
 * Bớt số ly cho vừa hàng đang có (Tùng 25/12 17:58): thêm từng ly cho dòng đang thiệt nhất so với số muốn chia, nên không nơi nào bị bớt hết trong khi nơi khác đủ.
 */
export function fitCups<T extends { product_id: string; n: number }>(f: Flow, want: T[]): T[] {
  const have: Record<string, number> = {};
  for (const i of f.items) have[i.id] = pos(i.ready);
  const out = want.map((w) => ({ ...w, n: 0 })), rec = want.map((w) => (productOf(f, w.product_id)?.recipe || []).filter((r) => itemOf(f, r.id))), open = new Set(want.map((_, k) => k).filter((k) => want[k].n > 0 && rec[k].length));
  while (open.size) {
    const k = [...open].sort((a, b) => out[a].n / want[a].n - out[b].n / want[b].n || a - b)[0];
    if (out[k].n >= want[k].n || rec[k].some((r) => (have[r.id] ?? 0) < r.g - 0.01)) { open.delete(k); continue; }
    for (const r of rec[k]) have[r.id] -= r.g;
    out[k].n++;
  }
  return out;
}

/** Một dòng của bảng tổng hợp nguyên liệu ở bước Chế biến. Gam đều tính theo lúc dùng được (đã nấu, đã gọt). */
export type SumRow = { id: string; name: string; /** ngâm, nấu hay chỉ sơ chế nhẹ rồi dùng */ cook: boolean; ratio: number; need: number; /** đã chia ly hoặc đã giao */ out: number; ready: number; doing: number; lack: number; /** đang có trong kho, kể cả phần ngoài kế hoạch */ stock: number };
/** Mọi nguyên liệu của kế hoạch: cần bao nhiêu, đã có bao nhiêu, còn thiếu bao nhiêu (Tùng 25/12 17:58). Loại ngoài kế hoạch chỉ hiện khi đang có hàng. */
export function sumRows(f: Flow, plan: PlanLike | null, w: PlanWork | null): SumRow[] {
  const total: Record<string, number> = {}, left: Record<string, number> = {};
  if (plan && w) for (const c of w.cups) for (const r of productOf(f, c.product_id)?.recipe || []) if (!itemOf(f, r.id)) { addTo(total, r.id, c.plan * r.g); addTo(left, r.id, c.todo * r.g); }
  const a: SumRow[] = f.items.filter((i) => i.src === 'self').map((i) => {
    const x = w?.items.find((z) => z.id === i.id), rest = x ? x.ready + x.cooking + x.soaked + x.more : 0;
    // Chi nhánh tự nấu: phần đã nấu nằm trong kho, chỉ phần đã chia ly mới là đã lấy ra
    const cut = f.kitchen || !w ? 0 : w.cups.reduce((s, c) => s + (c.plan - c.todo) * (productOf(f, c.product_id)?.recipe.find((r) => r.id === i.id)?.g || 0), 0);
    return { id: i.id, name: i.name, cook: true, ratio: i.ratio, need: x?.total || 0, out: !x ? 0 : f.kitchen ? pos(x.total - rest) : cut, ready: x?.ready || 0, doing: x ? x.cooking + x.soaked : 0, lack: x?.more || 0, stock: pos(i.ready) };
  });
  const b: SumRow[] = f.others.filter((o) => total[o.id] > 0).map((o) => { const have = pos(o.qty) * o.ratio, r = Math.min(left[o.id], have); return { id: o.id, name: o.name, cook: false, ratio: o.ratio, need: total[o.id], out: pos(total[o.id] - left[o.id]), ready: r, doing: 0, lack: pos(left[o.id] - r), stock: have }; });
  return [...a.filter((x) => x.need > 0), ...b, ...a.filter((x) => !x.need && x.stock > 0.5)];
}

/** Tổng hợp từ đầu tới cuối một lần chế biến (Tùng 28/12 11:17): mang đi, được, chia ly, còn lại, so với kế hoạch. Gam sẵn dùng, riêng brought là gam gốc. */
export type WrapRow = SumRow & { /** gam gốc đã mang đi */ brought: number; got: number; /** có sẵn từ trước */ pre: number; /** đã chia, giao trước đó và chia lần này */ cut: number; left: number; /** dương là dư, âm là thiếu so với kế hoạch */ diff: number };
export function wrapRows(f: Flow, plan: PlanLike | null, w: PlanWork | null, cups: Record<string, number> = {}): WrapRow[] {
  const use = Object.fromEntries(splitUse(f, cups).map((u) => [u.id, u.q])), weighs = f.done.weighs.filter((x) => !plan || x.plan_id === plan.id);
  const rows = sumRows(f, plan, w), extra = Object.keys(use).filter((id) => !rows.some((r) => r.id === id)).map((id): SumRow => { const i = itemOf(f, id)!; return { id, name: i.name, cook: true, ratio: i.ratio, need: 0, out: 0, ready: 0, doing: 0, lack: 0, stock: pos(i.ready) }; });
  // Loại không phải chế biến (đậu phộng, cacao, matcha, thanh long) không hiện ở Chế biến, chỉ hỏi giao hay không ở phiếu giao (Tùng 28/12 14:29)
  return [...rows, ...extra].filter((r) => r.cook).map((r) => {
    const mine = weighs.filter((x) => x.raw_id === r.id), got = mine.reduce((a, x) => a + x.out, 0), have = r.out + r.stock, now = use[r.id] || 0;
    return { ...r, brought: mine.reduce((a, x) => a + x.qty, 0), got, pre: pos(have - got), cut: r.out + now, left: pos(r.stock - now), diff: !r.need ? 0 : r.lack > 0.5 ? Math.min(-r.lack, have - r.need) : have - r.need };
  });
}
/** Hạt đã ngâm, đã luộc đang chờ: vừa làm cho kế hoạch này (không có kế hoạch thì trong hôm nay) và phần có sẵn từ trước. Tính theo gam gốc. */
export function prepSplit(f: Flow, i: FlowItem, planId: string | null) {
  const all = pos(i.soaked), day = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);
  const fresh = Math.min(all, i.soaks.filter((s) => (planId ? s.plan_id === planId : day(s.at) === f.today)).reduce((a, s) => a + s.left, 0));
  return { all, fresh, old: all - fresh };
}

/** Loại chi nhánh còn đủ nên bếp không giao thêm: nói ra để số ly trên phiếu khác số ly kế hoạch không bị hiểu nhầm là thiếu. */
export const heldRows = (f: Flow, d: Draft, o: FlowOutlet) => gramRows(f, d, o).filter((r) => r.give <= 0 && r.need > 0);
/** Gam sẵn dùng từng loại một lần chia cần. Chỉ tính loại phải chế biến: thanh long, đậu phộng, bột thiếu thì không bắt giảm số ly (Tùng 28/12 14:31). Máy chủ vẫn trừ đủ theo công thức. */
export function splitUse(f: Flow, cups: Record<string, number>) {
  const g: Record<string, number> = {};
  for (const [pid, n] of Object.entries(cups)) if (n > 0) for (const r of productOf(f, pid)?.recipe || []) if (itemOf(f, r.id)) addTo(g, r.id, n * r.g);
  return Object.entries(g).map(([id, q]) => { const i = itemOf(f, id)!; return { id, name: i.name, q, have: pos(i.ready) }; });
}

/** Chia n phần theo tỷ lệ w, tổng đúng n: phần lẻ lớn nhất được thêm trước. */
export function byRatio(n: number, w: number[]): number[] {
  const s = w.reduce((a, b) => a + b, 0);
  if (s <= 0) return w.map(() => 0);
  const x = w.map((v) => (n * v) / s), out = x.map((v) => Math.floor(v + 1e-9));
  let left = n - out.reduce((a, b) => a + b, 0);
  for (const i of x.map((v, k) => [v - out[k], k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((v) => v[1])) if (left > 0) { out[i]++; left--; }
  return out;
}
/** CT06: ly trong kho chia cho chi nhánh. Thiếu thì chia bớt theo tỷ lệ kế hoạch, dư thì phần dư cũng theo tỷ lệ. */
/** Ly đã chia để dành cho một chi nhánh mà chưa giao. */
const keptFor = (p: PlanLike, o: string, pid: string) => pos((p.split_out || []).filter((s) => s.outlet_id === o && s.product_id === pid).reduce((a, s) => a + s.cups, 0) - p.sent.filter((s) => s.outlet_id === o && s.product_id === pid).reduce((a, s) => a + s.qty, 0));
export type CupTodo = { outlet_id: string; product_id: string; plan: number; todo: number };
/** Còn phải chia bao nhiêu ly cho từng chi nhánh (Tùng 25/12 16:21): ly đã có tính cho nơi được để dành trước, phần chung chia theo số còn thiếu. */
export function cupTodos(p: PlanLike, w: PlanWork): CupTodo[] {
  return w.cups.flatMap((c) => {
    const rows = p.cups.filter((x) => x.product_id === c.product_id && x.form === 'cup' && x.cups > 0).map((x) => { const left = pos(x.cups - sentCups(p, x.outlet_id, c.product_id)); return { ...x, left, keep: Math.min(left, keptFor(p, x.outlet_id, c.product_id)) }; });
    const sum = rows.reduce((a, r) => a + r.keep, 0), keep = sum > c.have ? byRatio(c.have, rows.map((r) => r.keep)) : rows.map((r) => r.keep), rest = byRatio(Math.max(0, c.have - sum), rows.map((r, i) => r.left - keep[i]));
    return rows.map((r, i) => ({ outlet_id: r.outlet_id, product_id: c.product_id, plan: r.cups, todo: r.left - keep[i] - rest[i] }));
  });
}
export function shareCups(f: Flow, plan: PlanLike) {
  return f.products.map((p) => {
    const rows = plan.cups.filter((c) => c.product_id === p.id && c.form === 'cup').map((c) => ({ outlet_id: c.outlet_id, plan: c.cups, left: Math.max(0, c.cups - sentCups(plan, c.outlet_id, p.id)) }));
    const left = rows.reduce((a, r) => a + r.left, 0), have = Math.floor(pos(p.fresh) + 1e-9);
    // Ly đã để dành cho nơi nào thì về nơi đó trước, phần còn lại chia như cũ
    const mark = rows.map((r) => keptFor(plan, r.outlet_id, p.id)), marks = mark.reduce((a, x) => a + x, 0), first = marks > have ? byRatio(have, mark) : mark, rest = have - first.reduce((a, x) => a + x, 0);
    const need = rows.map((r, i) => pos(r.left - first[i])), lack = need.reduce((a, x) => a + x, 0);
    const give = (rest <= lack ? byRatio(rest, need) : byRatio(rest - lack, rows.map((r) => r.plan)).map((x, i) => x + need[i])).map((x, i) => x + first[i]);
    // Đã giao đủ kế hoạch thì phần còn trong kho không tự chia thêm lần nữa
    return { product_id: p.id, have, left, over: left > 0 ? Math.max(0, have - left) : 0, rows: rows.map((r, i) => ({ ...r, give: left > 0 ? give[i] : first[i] })) };
  }).filter((x) => x.rows.length > 0);
}

/**
 * KG14: bếp còn đồ đã nấu nhiều hơn kế hoạch cần thì thêm ly để giao hết (Tùng 25/12 11:18), chỉ tới mức chi nhánh bán kịp trước hạn.
 * Chỉ thêm ly của món mà loại này là phần nhiều nhất trong món, để không phải nấu thêm nhiều loại khác. Phần lẻ dưới một ly giao thêm theo gam.
 */
export type SurplusMode = 'fit' | 'need' | 'all';
export type Surplus = { id: string; have: number; need: number; give: number; until: string | null; capped: boolean; mode: SurplusMode; adds: { outlet_id: string; product_id: string; from: number; to: number }[] };
export function surplusDraft(f: Flow, base: Draft, modes: Record<string, SurplusMode> = {}): { draft: Draft; rows: Surplus[] } {
  let d: Draft = { ...base, cups: Object.fromEntries(Object.entries(base.cups).map(([k, v]) => [k, { ...v }])), extra: {} };
  const rows: Surplus[] = [];
  if (!f.kitchen) return { draft: d, rows };
  for (const i of f.items) {
    // Phần sẵn dùng còn hạn
    const lots = lotsOf(i.ready, i.lots).filter((l) => !l.exp || l.exp >= f.today);
    const have = Math.floor(pos(lots.reduce((a, l) => a + l.qty, 0)));
    const needOf = (x: Draft) => { const w = draftWork(f, x).items.find((z) => z.id === i.id); return w ? w.ready + w.cooking + w.soaked + w.more : 0; };
    const need = Math.round(needOf(d));
    if (have <= need) continue;
    const cand = f.outlets.flatMap((o) => planProducts(f, o).filter((p) => o.src[i.id] === 'kitchen' && p.recipe.some((r) => r.id === i.id)
      && p.recipe.filter((r) => itemOf(f, r.id)).every((r) => r.g <= p.recipe.find((z) => z.id === i.id)!.g)).map((p) => ({ o, p, g: p.recipe.find((r) => r.id === i.id)!.g, s: o.products.find((z) => z.id === p.id)! })));
    if (!cand.length) continue;
    const until = lots.map((l) => l.exp).filter(Boolean).sort()[0] || null;
    const days = until ? Math.round((Date.parse(until) - Date.parse(f.today)) / 86400_000) + 1 : f.set.sell_days + 1;
    const mode = modes[i.id] || 'fit', start = Object.fromEntries(cand.map((c) => [`${c.o.id}|${c.p.id}`, d.cups[c.o.id]?.[c.p.id] || 0]));
    let left = have - need, capped = false;
    while (mode !== 'need') {
      const now = (c: (typeof cand)[number]) => d.cups[c.o.id]?.[c.p.id] || 0;
      const fit = cand.filter((c) => c.g <= left + 1e-6);
      const ok = mode === 'all' ? fit : fit.filter((c) => now(c) + 1 <= Math.floor(c.s.avg * days + 1e-6) - pos(c.s.cups));
      if (!ok.length) { capped = fit.length > 0; break; }
      // Thêm cho nơi sẽ hết hàng sớm nhất
      const c = ok.sort((a, b) => (now(a) + 1 + pos(a.s.cups)) / Math.max(a.s.avg, 0.01) - (now(b) + 1 + pos(b.s.cups)) / Math.max(b.s.avg, 0.01))[0];
      (d.cups[c.o.id] ||= {})[c.p.id] = now(c) + 1; left -= c.g;
    }
    // Phần lẻ không đủ một ly: đi kèm ở dạng gam cho chi nhánh đang nhận gam loại này
    if (mode !== 'need' && !capped && left >= 1) {
      const o = f.outlets.map((x) => ({ x, g: gramRows(f, d, x).find((r) => r.raw_id === i.id) })).filter((x) => x.g && x.g.give > 0).sort((a, b) => b.g!.give - a.g!.give)[0];
      if (o) { d = { ...d, extra: { ...d.extra, [o.x.id]: { ...d.extra[o.x.id], [i.id]: left } } }; left = 0; }
    }
    rows.push({ id: i.id, have, need, give: Math.round(needOf(d)), until, capped, mode,
      adds: cand.map((c) => ({ outlet_id: c.o.id, product_id: c.p.id, from: start[`${c.o.id}|${c.p.id}`], to: d.cups[c.o.id]?.[c.p.id] || 0 })).filter((a) => a.to > a.from) });
  }
  return { draft: d, rows };
}

/** KG04: cacao, matcha còn đủ mấy ly. Cần nhập khi còn không quá số ngày nhắc trong Thiết lập. */
export function powderRow(f: Flow, o: FlowOutlet, p: Flow['powders'][number]) {
  const qty = o.supplies[p.id]?.qty || 0, avg = o.products.filter((x) => p.products?.includes(x.id)).reduce((a, x) => a + x.avg, 0);
  const cups = p.g ? Math.floor(pos(qty) / p.g + 1e-9) : 0;
  return { qty, cups, avg, need: cups <= avg * f.set.low_days };
}
/** Có giao kèm bột thì điền sẵn bao nhiêu gam (Tùng 28/12 14:16): đủ cho số ly giao theo gam của kế hoạch, ít nhất đủ 7 ngày bán, trừ phần chi nhánh còn; không quá kho bếp. */
export function powderSuggest(f: Flow, d: Draft, o: FlowOutlet, p: Flow['powders'][number]) {
  const g = p.g || 0, qty = o.supplies[p.id]?.qty || 0, plan = planLike(f, d).cups.filter((c) => c.outlet_id === o.id && c.form === 'gram' && p.products?.includes(c.product_id)).reduce((a, c) => a + c.cups, 0);
  const want = Math.max(Math.ceil((plan * g - pos(qty)) / 10 - 1e-9) * 10, supplySuggest(powderRow(f, o, p).avg * g, qty, 7));
  return Math.max(0, Math.min(want, Math.floor(powderStock(f, p.id) + 1e-6)));
}
export const powderStock = (f: Flow, id: string) => pos(f.others.find((x) => x.id === id)?.qty);
/** KG05: gợi ý vật tư đủ dùng n ngày, trừ phần đang còn (sổ âm coi như 0), làm tròn lên hàng chục. */
export const supplySuggest = (use: number, qty: number, days: number) => Math.max(0, Math.ceil((use * days - pos(qty)) / 10 - 1e-9) * 10);
export const supplyLow = (f: Flow, s: { qty: number; use: number } | undefined) => !!s && s.use > 0 && pos(s.qty) <= s.use * f.set.low_days;

/** Dữ liệu chốt kế hoạch. */
export function lockPayload(f: Flow, d: Draft, outletId: string, clientId: string) {
  const m = planLike(f, d);
  const flat = (x: Record<string, Record<string, number>>) => Object.entries(x).flatMap(([outlet_id, v]) => Object.entries(v).filter(([, q]) => q > 0).map(([ingredient_id, qty]) => ({ outlet_id, ingredient_id, qty })));
  return { outlet_id: outletId, for_date: d.for_date, days: d.days, client_id: clientId, expected_plan: d.id, cups: m.cups, extra: flat(d.extra), pack: flat(d.pack) };
}
/**
 * Thứ tự làm việc, dùng chung cho mọi màn (Tùng 28/12 11:49): ngâm trước vì lâu nhất (loại còn phải hấp, rồi loại rang, rồi loại vớt ra là xong), luộc sau vì làm xong ngay, cuối cùng là loại không cần sơ chế.
 * Trong một nhóm thì giữ thứ tự của danh mục.
 */
export const prepRank = (i: Pick<FlowItem, 'needs_soak' | 'needs_boil' | 'soak_only' | 'final'>) => (i.needs_boil ? 3 : i.soak_only ? 2 : i.needs_soak ? (i.final === 'rang' ? 1 : 0) : 4);
export const inOrder = <T extends Pick<FlowItem, 'needs_soak' | 'needs_boil' | 'soak_only' | 'final'>>(l: T[]): T[] => l.map((x, k) => ({ x, k })).sort((a, b) => prepRank(a.x) - prepRank(b.x) || a.k - b.k).map((z) => z.x);
/** Phải ngâm hoặc luộc trước rồi mới chế biến tiếp (luộc bắp là sơ chế, Tùng 28/12 11:17). */
export const hasPre = (i: Pick<FlowItem, 'needs_soak' | 'needs_boil'> | undefined) => !!i && (i.needs_soak || i.needs_boil);
export const preVerb = (i: FlowItem) => (i.needs_boil ? 'luộc' : 'ngâm');
/** Loại đếm theo trái lúc lấy từ kho gốc (bắp): kho vẫn giữ gam hạt, màn đổi ra trái. */
export const pieceG = (i: FlowItem) => (i.needs_boil && i.piece_g ? i.piece_g : 0);
/** Số điền vào ô từ số gam; up: phần còn phải lấy thì làm tròn lên cả trái. */
export const toUnit = (i: FlowItem, g: number, up = false) => { const p = pieceG(i); return p ? (up ? Math.ceil(g / p - 1e-6) : Math.round((g / p) * 10) / 10) : Math.round(g * 10) / 10; };
export const toGram = (i: FlowItem, n: number) => n * (pieceG(i) || 1);
/** Tên bước nấu theo loại: hấp, rang, tách hạt. */
export const cookVerb = (i: FlowItem) => (i.needs_boil ? 'tách hạt' : i.final === 'rang' ? 'rang' : i.ready_label?.replace(/^đã\s+/i, '') || 'nấu');
/** Tên loại kèm cách làm: Mè đen (rang), Đậu đỏ (hấp) (Tùng 28/12 14:20). */
export const withHow = (i: FlowItem) => `${i.name} (${cookVerb(i)})`;
/** Chữ trên nút ở bước Chế biến: đúng ba tên Tùng đưa 28/12 14:21. */
export const cookBtn = (i: FlowItem) => (i.needs_boil || i.final === 'tach' ? 'Tách hạt' : i.final === 'rang' ? 'Rang' : 'Nấu');
/** Tên gọi quen: "khoảng 10 trái" */
export const pieces = (i: { name: string; piece_g: number | null }, raw: number) => { if (!i.piece_g || raw <= 0) return ''; const n = Math.max(1, Math.round(raw / i.piece_g)); return `khoảng ${n} ${/thanh long/i.test(i.name) ? 'quả' : 'trái'}`; };
