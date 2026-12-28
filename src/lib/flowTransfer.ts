import { hasPre, allocate, byRatio, keptFor, pos, sentCups, type Flow, type FlowPlan, type Work } from './flow';
import { fetchStock } from './data';
import { fetchStockOverview, supplyRows } from './stockOverview';
import type { GroupKey, SendLine } from './transfers';

/**
 * Phiếu giao của bếp kiểu mới (0224; Tùng 25/12 11:12, 11:22, 13:16, 13:17; KG11, KG12, KG17–KG20): kho có gì giao đấy.
 * Mỗi mặt hàng là một dòng có khóa riêng; nhiều phiếu nháp cùng trừ vào một kho. Máy chủ kiểm lại lúc gửi.
 */
export type Row = { key: string; g: GroupKey; sub: 0 | 1; name: string; short: string; note?: string; unit: string; have: number; product_id?: string; raw_id?: string };
export type DraftQty = Record<string, number>;
export type Drafts = Record<string, { qty: DraftQty; plan_id: string | null; client_id: string }>;
export const unitOf = (u: string) => (u === 'cai' ? 'cái' : u);

export async function fetchRows(f: Flow, outletId: string): Promise<Row[]> {
  const [stock, o] = await Promise.all([fetchStock(outletId), fetchStockOverview(outletId)]);
  const rows: Row[] = [];
  for (const p of f.products) { rows.push({ key: `l|${p.id}`, g: 'cups', sub: 0, name: p.name, short: p.short, unit: 'ly', have: Math.floor(pos(p.fresh)), product_id: p.id }); rows.push({ key: `ld|${p.id}`, g: 'cups', sub: 1, name: p.name, short: p.short, note: 'cấp đông', unit: 'ly', have: Math.floor(pos(p.frozen)), product_id: p.id }); }
  for (const i of f.items) { rows.push({ key: `san|${i.id}`, g: 'done', sub: 0, name: i.name, short: i.name, note: i.ready_label || 'sẵn dùng', unit: i.unit, have: pos(i.ready), raw_id: i.id }); rows.push({ key: `dong|${i.id}`, g: 'done', sub: 1, name: i.name, short: i.name, note: 'cấp đông', unit: i.unit, have: pos(i.frozen), raw_id: i.id }); }
  for (const i of o.items) rows.push({ key: `i|${i.ingredient_id}`, g: 'raw', sub: 0, name: i.name, short: i.name, unit: i.unit, have: pos(i.dry) });
  for (const s of supplyRows(stock, o, 'other')) rows.push({ key: `i|${s.ingredient_id}`, g: 'raw', sub: 0, name: s.name, short: s.name, unit: s.unit, have: pos(s.qty) });
  for (const i of f.items) if (i.soaked > 0.05) rows.push({ key: `ngam|${i.id}`, g: 'raw', sub: 1, name: i.name, short: i.name, note: i.needs_boil ? 'đã luộc' : 'đang ngâm', unit: i.unit, have: pos(i.soaked), raw_id: i.id });
  for (const s of supplyRows(stock, o, 'packaging')) rows.push({ key: `i|${s.ingredient_id}`, g: 'pack', sub: 0, name: s.name, short: s.name, unit: s.unit, have: pos(s.qty) });
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.key) && !!seen.add(r.key));
}
export function toLines(rows: Row[], qty: DraftQty): SendLine[] {
  return rows.filter((r) => qty[r.key] > 0).map((r) => { const [k, id] = r.key.split('|'), q = qty[r.key];
    return k === 'l' || k === 'ld' ? { product_id: id, state: k === 'ld' ? 'frozen' : 'fresh', qty: q, cooked_on: null } : k === 'i' ? { ingredient_id: id, qty: q, cooked_on: null } : { raw_id: id, state: k, qty: q, cooked_on: null }; });
}
/** Số đã dành trên các phiếu nháp khác. */
export const heldBy = (d: Drafts, key: string, except?: string) => Object.entries(d).reduce((a, [o, x]) => a + (o === except ? 0 : x.qty[key] || 0), 0);
export type Over = { row: Row; total: number; by: { outlet_id: string; qty: number }[] };
export function overStock(rows: Row[], d: Drafts): Over[] {
  return rows.map((row) => ({ row, total: heldBy(d, row.key), by: Object.entries(d).filter(([, x]) => x.qty[row.key] > 0).map(([outlet_id, x]) => ({ outlet_id, qty: x.qty[row.key] })) })).filter((x) => x.total > x.row.have + 0.0005);
}
export const sizeOf = (rows: Row[], q: DraftQty) => { const on = rows.filter((r) => q[r.key] > 0), n = on.filter((r) => r.unit === 'ly').reduce((a, r) => a + q[r.key], 0), k = on.filter((r) => r.unit !== 'ly').length; return [n ? `${n.toLocaleString('vi-VN')} ly` : '', k ? `${k} loại` : ''].filter(Boolean).join(' · '); };
/** Việc còn lại của kế hoạch cho thẻ Việc của bếp. */
export const planTodo = (f: Flow, p: FlowPlan) => { const w = allocate(f, [p])[p.id]; return { w, cook: w.items.filter((x) => x.cooking + x.soaked + x.more > 0.5).length, all: w.items.length, soak: w.items.filter((x) => hasPre(f.items.find((i) => i.id === x.id)) && x.raw > 0) }; };
/** Việc chế biến còn lại của một kế hoạch: loại còn phải ngâm, luộc, và loại làm tiếp được ngay (không cần sơ chế, đã sơ chế sẵn, hoặc nồi chờ cân). Một loại ngâm dở có ở cả hai. */
export function prepNext(f: Flow, p: FlowPlan): { soak: Work[]; cook: Work[] } {
  const l = allocate(f, [p])[p.id].items, wet = (w: Work) => hasPre(f.items.find((i) => i.id === w.id));
  return { soak: l.filter((w) => wet(w) && w.raw > 0), cook: l.filter((w) => w.cooking > 0.5 || w.soaked > 0.5 || (!wet(w) && w.raw > 0)) };
}
export const prepLink = (step: 'ngam' | 'nau' | 'duoc' | 'chia') => `/bep/che-bien?buoc=${step}`;
/** Mọi chi nhánh có hàng trong kế hoạch, kể cả nơi chỉ nhận vật tư, bột. */
export const planOutlets = (p: FlowPlan) => [...new Set([...p.cups.filter((c) => c.cups > 0).map((c) => c.outlet_id), ...p.lines.filter((l) => l.qty > 0).map((l) => l.outlet_id)])];
/** Chi nhánh nào của kế hoạch chưa giao đủ. Giao bằng nguyên liệu thay cho ly đong sẵn mà đủ làm số ly kế hoạch thì cũng là đã giao đủ (Tùng 28/12 11:23). */
export function notSent(f: Flow, p: FlowPlan): string[] {
  return planOutlets(p).filter((o) => {
    if (!planCheck(f, p, o, [], {}).some((x) => x.lack > 0.5)) return false;
    return packLack(f, p, o).length > 0 || cupCheck(f, p, o, [], {}).short.some((x) => x.from_kitchen);
  });
}
export const packLack = (f: Flow, p: FlowPlan, o: string, rows: Row[] = [], d: Drafts = {}) => planCheck(f, p, o, rows, d).filter((x) => x.lack > 0.5 && [...f.packs, ...f.powders].some((k) => `i|${k.id}` === x.key));

// ===== Đối chiếu kế hoạch lúc giao (Tùng 25/12 17:58) =====
/** Một dòng kế hoạch của một chi nhánh: đã giao, phiếu này, còn thiếu. have: kho bếp còn cho phiếu này. */
export type PlanCheck = { key: string; name: string; unit: string; plan: number; sent: number; slip: number; lack: number; have: number };
export function planCheck(f: Flow, plan: FlowPlan, o: string, rows: Row[], d: Drafts): PlanCheck[] {
  const mk = (key: string, name: string, unit: string, q: number, sent: number): PlanCheck => { const slip = d[o]?.qty[key] || 0, have = pos((rows.find((r) => r.key === key)?.have || 0) - heldBy(d, key, o)); return { key, name, unit, plan: q, sent, slip, lack: Math.max(0, Math.round((q - sent - slip) * 10) / 10), have }; };
  const cups = plan.cups.filter((c) => c.outlet_id === o && c.form === 'cup' && c.cups > 0).map((c) => mk(`l|${c.product_id}`, f.products.find((p) => p.id === c.product_id)?.name || 'Món', 'ly', c.cups, plan.sent.filter((s) => s.outlet_id === o && s.product_id === c.product_id).reduce((a, s) => a + s.qty, 0)));
  const lines = plan.lines.filter((l) => l.outlet_id === o && l.qty > 0).map((l) => { const i = l.raw_id ? f.items.find((x) => x.id === l.raw_id) : null, p = l.raw_id ? null : f.packs.find((x) => x.id === l.item_id) || f.others.find((x) => x.id === l.item_id); return mk(l.raw_id ? `san|${l.raw_id}` : `i|${l.item_id}`, i?.name || p?.name || 'Hàng khác', i?.unit || p?.unit || '', l.qty, plan.sent.filter((s) => s.outlet_id === o && s.item_id === l.item_id).reduce((a, s) => a + s.qty, 0)); });
  return [...cups, ...lines];
}
/**
 * Chi nhánh nhận phiếu này xong có đủ nguyên liệu làm số ly kế hoạch không. Chỉ tính món giao theo gam: ly đong sẵn đã có đủ nguyên liệu trong ly
 * (Tùng 25/12 18:02: tạm coi ly matcha, cacao đã có bột). Loại chi nhánh tự nấu không tính ở đây. Gam ghi theo lúc còn trong kho (thanh long nguyên quả).
 */
export type Stocked = { id: string; name: string; key: string; /** gam cần cho món pha ở chi nhánh; 0 là chỉ báo đang còn bao nhiêu */ need: number; have: number; coming: number; lack: number; /** số ly làm được từ phần đang có và sắp nhận */ cups: number; kitchen: number; powder: boolean };
export function branchCheck(f: Flow, plan: FlowPlan, o: string, rows: Row[], d: Drafts): Stocked[] {
  const out = f.outlets.find((x) => x.id === o), need: Record<string, number> = {}, per: Record<string, number> = {};
  if (!out) return [];
  for (const c of plan.cups) if (c.outlet_id === o && c.cups > 0) for (const r of f.products.find((p) => p.id === c.product_id)?.recipe || []) {
    const i = f.items.find((x) => x.id === r.id), pw = f.powders.some((x) => x.id === r.id);
    if (i ? out.src[r.id] !== 'kitchen' || c.form === 'cup' : c.form === 'cup' && !pw) continue;
    need[r.id] = (need[r.id] || 0) + (c.form === 'cup' ? 0 : c.cups * r.g); per[r.id] = Math.max(per[r.id] || 0, r.g);
  }
  return Object.entries(need).map(([id, g]) => {
    const i = f.items.find((x) => x.id === id), t = f.others.find((x) => x.id === id), ratio = i ? 1 : t?.ratio || 1, key = i ? `san|${id}` : `i|${id}`;
    const s = i ? plan.sent.filter((x) => x.outlet_id === o && x.raw_id === id) : [], got = s.reduce((a, x) => a + x.got, 0), sent = s.reduce((a, x) => a + x.qty, 0);
    const n = Math.max(0, Math.ceil(g / ratio - 1e-6)), have = i ? pos((out.ready[id] || 0) - got) : pos(out.supplies[id]?.qty), coming = sent + (d[o]?.qty[key] || 0);
    return { id, name: i?.name || t?.name || f.powders.find((x) => x.id === id)?.name || '', key, need: n, have, coming, lack: Math.max(0, Math.round((n - have - coming) * 10) / 10), cups: Math.floor(((have + coming) * ratio) / per[id] + 1e-6), kitchen: pos((rows.find((r) => r.key === key)?.have || 0) - heldBy(d, key)), powder: f.powders.some((x) => x.id === id) };
  }).sort((a, b) => b.lack - a.lack);
}

/**
 * Chi nhánh nhận phiếu này xong làm được bao nhiêu ly từng món, so với kế hoạch (Tùng 28/12 11:21): ly đong sẵn (đã giao và trên phiếu) cộng số ly làm được từ nguyên liệu
 * (chi nhánh đang có, đang trên đường, trên phiếu). Một nguyên liệu dùng cho nhiều món thì chia dần từng ly cho món đang thiệt nhất.
 * Loại chi nhánh tự nấu coi như đủ và ghi tên ra để người giao biết. Loại không phải chế biến (thanh long, bột…) không làm giảm số ly, chỉ kể ở short để hỏi có giao không (Tùng 28/12 14:29, 14:31).
 */
export type CupLine = { id: string; name: string; plan: number; /** ly đong sẵn */ cup: number; /** ly làm được từ nguyên liệu */ made: number; /** dương là dư, âm là thiếu */ diff: number; miss: string[]; self: string[]; form: 'cup' | 'gram' };
export type CupShort = { id: string; name: string; key: string; /** theo đơn vị kho: thanh long tính nguyên quả */ g: number; kitchen: number; /** loại bếp phải chế biến rồi giao */ from_kitchen: boolean };
export function cupCheck(f: Flow, plan: FlowPlan, o: string, rows: Row[], d: Drafts): { rows: CupLine[]; short: CupShort[]; rest: { id: string; name: string; g: number }[] } {
  const out = f.outlets.find((x) => x.id === o); if (!out) return { rows: [], short: [], rest: [] };
  const slip = d[o]?.qty || {}, other = (id: string) => f.others.find((x) => x.id === id), item = (id: string) => f.items.find((x) => x.id === id);
  const ratio = (id: string) => other(id)?.ratio || 1, self = (id: string) => !!item(id) && out.src[id] !== 'kitchen', keyOf = (id: string) => (item(id) ? `san|${id}` : `i|${id}`);
  const nameOf = (id: string) => item(id)?.name || other(id)?.name || f.powders.find((x) => x.id === id)?.name || '';
  const stock = (id: string) => {
    const s = plan.sent.filter((x) => x.outlet_id === o && (item(id) ? x.raw_id === id : x.item_id === id)), way = s.reduce((a, x) => a + x.qty - x.got, 0);
    return (item(id) ? pos(out.ready[id]) + way + (slip[`san|${id}`] || 0) + (slip[`dong|${id}`] || 0) : pos(out.supplies[id]?.qty) + way + (slip[`i|${id}`] || 0)) * ratio(id);
  };
  const base = plan.cups.filter((c) => c.outlet_id === o && c.cups > 0).map((c) => {
    const p = f.products.find((x) => x.id === c.product_id)!, cup = plan.sent.filter((s) => s.outlet_id === o && s.product_id === c.product_id).reduce((a, s) => a + s.qty, 0) + (slip[`l|${c.product_id}`] || 0) + (slip[`ld|${c.product_id}`] || 0);
    return { c, p, cup, want: Math.max(0, c.cups - cup), made: 0 };
  }).filter((x) => x.p);
  // total: gam cần cho mọi ly chưa có sẵn; have: gam còn lại sau khi làm hết số ly làm được
  const have: Record<string, number> = {}, all: Record<string, number> = {}, total: Record<string, number> = {};
  for (const x of base) for (const r of x.p.recipe) if (!self(r.id)) { have[r.id] ??= all[r.id] = stock(r.id); total[r.id] = (total[r.id] || 0) + x.want * r.g; }
  const open = new Set(base.filter((x) => x.want > 0));
  while (open.size) {
    const x = [...open].sort((a, b) => a.made / a.want - b.made / b.want)[0], rec = x.p.recipe.filter((r) => item(r.id) && !self(r.id));
    if (x.made >= x.want || rec.some((r) => have[r.id] < r.g - 0.01)) { open.delete(x); continue; }
    for (const r of rec) have[r.id] -= r.g;
    x.made++;
  }
  const short = Object.entries(total).filter(([id, g]) => g - all[id] > 0.5).map(([id, g]) => ({ id, name: nameOf(id), key: keyOf(id), g: Math.ceil((g - all[id]) / ratio(id) - 1e-6), kitchen: pos((rows.find((r) => r.key === keyOf(id))?.have || 0) - heldBy(d, keyOf(id))), from_kitchen: !!item(id) }));
  return {
    rows: base.map((x) => ({ form: x.c.form, id: x.p.id, name: x.p.name, plan: x.c.cups, cup: x.cup, made: x.made, diff: x.cup + x.made - x.c.cups, miss: x.want > x.made ? x.p.recipe.filter((r) => item(r.id) && short.some((s) => s.id === r.id)).map((r) => nameOf(r.id)) : [], self: x.made > 0 ? x.p.recipe.filter((r) => self(r.id)).map((r) => nameOf(r.id)) : [] })),
    short, rest: Object.entries(total).filter(([id, g]) => item(id) && all[id] - g > 0.5).map(([id, g]) => ({ id, name: nameOf(id), g: Math.round((all[id] - g) * 10) / 10 })),
  };
}

// ===== Phiếu theo kế hoạch: app điền sẵn, người dùng đổi được từng dòng (Tùng 28/12 11:49, 14:36) =====
/** qty: số người dùng đã gõ cho một dòng, thay hẳn số app điền; gồm cả hàng thêm ngoài kế hoạch. skip: chưa giao lần này. */
export type SlipEdit = { qty: Record<string, DraftQty>; skip: Record<string, boolean> };
export const noEdit = (): SlipEdit => ({ qty: {}, skip: {} });
/**
 * Điền sẵn phiếu cho mọi chi nhánh của kế hoạch. Ly đã đong ở Chế biến thì giao ly; phần ly còn lại giao bằng từng nguyên liệu (Tùng 28/12 14:36), mỗi loại tính riêng,
 * trừ phần chi nhánh đang có. Loại không phải chế biến không tự giao kèm, trừ khi đã chọn trong kế hoạch. Dòng người dùng đã gõ giữ khỏi kho trước, phần còn lại chia cho các dòng khác;
 * kho thiếu thì chia theo tỷ lệ, số app điền không bao giờ quá kho.
 * need: số mỗi dòng cần trước khi so với kho.
 */
export function planSlips(f: Flow, plan: FlowPlan, rows: Row[], e: SlipEdit): { d: Record<string, DraftQty>; need: Record<string, DraftQty> } {
  const os = f.outlets.filter((o) => !e.skip[o.id] && planOutlets(plan).includes(o.id)).map((o) => o.id), d: Record<string, DraftQty> = Object.fromEntries(os.map((o) => [o, {}])), need: Record<string, DraftQty> = Object.fromEntries(os.map((o) => [o, {}]));
  const pool: DraftQty = Object.fromEntries(rows.map((r) => [r.key, Math.floor(r.have + 1e-6)])), own = (o: string, k: string) => e.qty[o]?.[k] != null, isItem = (id: string) => f.items.some((i) => i.id === id);
  const recipe = (pid: string) => f.products.find((p) => p.id === pid)?.recipe || [], src = (o: string, id: string) => isItem(id) && f.outlets.find((x) => x.id === o)!.src[id] === 'kitchen';
  for (const o of os) for (const [k, q] of Object.entries(e.qty[o] || {})) { if (q > 0) d[o][k] = q; pool[k] = pos((pool[k] || 0) - q); }
  /** spare: chia phần kho còn thừa, không phải phần phải có nên thiếu thì không tính là cần. */
  const share = (k: string, all: { o: string; q: number }[], spare = false) => {
    if (!spare) for (const x of all) if (x.q > 0) need[x.o][k] = (need[x.o][k] || 0) + x.q;
    const l = all.filter((x) => x.q > 0 && !own(x.o, k)), h = pos(pool[k]), g = l.reduce((a, x) => a + x.q, 0) <= h ? l.map((x) => x.q) : byRatio(h, l.map((x) => x.q));
    l.forEach((x, i) => { if (g[i] > 0) { d[x.o][k] = (d[x.o][k] || 0) + g[i]; if (spare) need[x.o][k] = (need[x.o][k] || 0) + g[i]; } }); pool[k] = h - g.reduce((a, x) => a + x, 0);
  };
  const sent = (o: string, item: string) => plan.sent.filter((s) => s.outlet_id === o && s.item_id === item).reduce((a, s) => a + s.qty, 0);
  // Ly đã đong cho nơi nào thì về nơi đó trước, kể cả nơi kế hoạch định giao nguyên liệu; ly đong mà không ghi nơi nhận thì bù cho nơi kế hoạch còn thiếu ly
  for (const p of f.products) {
    const k = `l|${p.id}`, kept = os.map((o) => ({ o, q: keptFor(plan, o, p.id) }));
    share(k, kept);
    share(k, os.map((o, i) => { const c = plan.cups.find((x) => x.outlet_id === o && x.product_id === p.id && x.form === 'cup'); return { o, q: c && !own(o, k) ? Math.min(pos(c.cups - sentCups(plan, o, p.id) - kept[i].q), pos(rows.find((r) => r.key === k)?.have)) : 0 }; }), true);
  }
  const grams = (l: { o: string; id: string; q: number }[]) => { for (const i of f.items) share(`san|${i.id}`, l.filter((x) => x.id === i.id).map((x) => ({ o: x.o, q: Math.ceil(pos(x.q) - 1e-6) }))); };
  // Nơi nhận theo nguyên liệu: đúng số gam đã chốt, trừ phần đã nằm trong ly đong sẵn
  const poured = (o: string, pid: string) => (d[o][`l|${pid}`] || 0) + (d[o][`ld|${pid}`] || 0) + plan.sent.filter((s) => s.outlet_id === o && s.product_id === pid).reduce((a, s) => a + s.qty, 0);
  grams(plan.lines.filter((l) => l.raw_id && os.includes(l.outlet_id)).map((l) => ({ o: l.outlet_id, id: l.raw_id!, q: l.qty - sent(l.outlet_id, l.item_id) - plan.cups.filter((c) => c.outlet_id === l.outlet_id && c.form === 'gram').reduce((a, c) => a + Math.min(c.cups, poured(l.outlet_id, c.product_id)) * (recipe(c.product_id).find((r) => r.id === l.raw_id)?.g || 0), 0) })));
  for (const l of plan.lines) if (!l.raw_id && os.includes(l.outlet_id)) share(`i|${l.item_id}`, [{ o: l.outlet_id, q: pos(l.qty - sent(l.outlet_id, l.item_id)) }]);
  // Nơi nhận theo ly mà chưa đong: phần chi nhánh còn thiếu, không quá đúng công thức của số ly chưa đong
  // Dòng người dùng tự gõ thì so theo số cần, nếu không gõ bớt đi lại thành cần ít đi
  const now = asDrafts(plan, Object.fromEntries(os.map((o) => [o, Object.fromEntries(Object.entries(d[o]).map(([k, q]) => [k, k.startsWith('san|') && own(o, k) ? need[o][k] || 0 : q]))])));
  grams(os.flatMap((o) => { const c = cupCheck(f, plan, o, rows, now), rest = c.rows.filter((x) => x.form === 'cup' && x.plan > x.cup); return c.short.filter((s) => src(o, s.id)).map((s) => ({ o, id: s.id, q: Math.min(s.g, rest.reduce((a, x) => a + (x.plan - x.cup) * (recipe(x.id).find((r) => r.id === s.id)?.g || 0), 0)) })); }));
  return { d, need };
}
/**
 * Kho bếp so với các phiếu của kế hoạch, cho ly đong sẵn và nguyên liệu bếp chế biến (Tùng 28/12 16:18, 17:03).
 * need: số cần của mọi chi nhánh, kể cả nơi để giao sau. lack: bếp thiếu so với số cần.
 * left: bếp còn lại sau khi trừ số trên mọi phiếu và phần để dành cho nơi giao sau, để người giao đưa luôn, khỏi dư số lẻ.
 */
export function kitchenGap(rows: Row[], need: Record<string, DraftQty>, d: Drafts): Record<string, { need: number; lack: number; left: number }> {
  return Object.fromEntries(rows.filter((r) => (r.g === 'cups' || r.g === 'done') && !r.sub).map((r) => {
    const n = Object.values(need).reduce((a, x) => a + (x[r.key] || 0), 0), later = Object.entries(need).reduce((a, [o, x]) => a + (d[o] ? 0 : x[r.key] || 0), 0);
    return [r.key, { need: n, lack: Math.max(0, n - Math.floor(r.have + 1e-6)), left: Math.max(0, Math.floor((r.have - heldBy(d, r.key) - later) * 10 + 1e-6) / 10) }];
  }));
}
/** Nguyên liệu lấy từ bếp mà phiếu không phải giao vì chi nhánh đang có đủ (Tùng 28/12 16:18): cần bao nhiêu cho số ly kế hoạch, đang có bao nhiêu. */
export function atBranch(f: Flow, plan: FlowPlan, o: string): Record<string, { need: number; have: number }> {
  const out = f.outlets.find((x) => x.id === o), l: Record<string, { need: number; have: number }> = {};
  if (out) for (const c of plan.cups) if (c.outlet_id === o) for (const r of f.products.find((p) => p.id === c.product_id)?.recipe || []) {
    if (!f.items.some((i) => i.id === r.id) || out.src[r.id] !== 'kitchen' || plan.sent.some((s) => s.outlet_id === o && s.raw_id === r.id)) continue;
    (l[`san|${r.id}`] ??= { need: 0, have: pos(out.ready[r.id]) }).need += Math.max(0, c.cups - sentCups(plan, o, c.product_id) - keptFor(plan, o, c.product_id)) * r.g;
  }
  return Object.fromEntries(Object.entries(l).filter(([, x]) => x.need > 0 && x.have >= x.need - 0.5));
}
/** Hàng không phải chế biến (đậu phộng, cacao, matcha, thanh long) mà chi nhánh thiếu, cộng loại đã chọn giao kèm lúc lập kế hoạch: người giao chọn có giao không (Tùng 28/12 14:29).
 * lack: chi nhánh thiếu bao nhiêu nếu phiếu này không giao; q: số gợi ý, không quá kho bếp. */
export type DryNeed = { key: string; name: string; unit: string; lack: number; have: number; q: number };
export function dryNeeds(f: Flow, plan: FlowPlan, rows: Row[], d: Drafts, o: string): DryNeed[] {
  const keys = f.others.map((x) => `i|${x.id}`), qty = Object.fromEntries(Object.entries(d[o]?.qty || {}).filter(([k]) => !keys.includes(k))), short = cupCheck(f, plan, o, rows, { ...d, [o]: { qty, plan_id: plan.id, client_id: '' } }).short;
  return f.others.map((x) => { const key = `i|${x.id}`, left = pos(plan.lines.filter((l) => l.outlet_id === o && l.item_id === x.id).reduce((a, l) => a + l.qty, 0) - plan.sent.filter((s) => s.outlet_id === o && s.item_id === x.id).reduce((a, s) => a + s.qty, 0)), lack = short.find((s) => s.key === key)?.g || 0, have = Math.floor(pos(rows.find((r) => r.key === key)?.have) + 1e-6);
    return { key, name: x.name, unit: x.unit, lack, have, q: Math.min(Math.max(left, lack), have), planned: left > 0.5 }; }).filter((x) => x.lack > 0 || x.planned);
}
export const asDrafts = (plan: FlowPlan, d: Record<string, DraftQty>, ids: Record<string, string> = {}): Drafts => Object.fromEntries(Object.entries(d).map(([o, qty]) => [o, { qty, plan_id: plan.id, client_id: ids[o] || '' }]));
