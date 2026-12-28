import { hasPre, allocate, byRatio, pos, sentCups, shareCups, type Flow, type FlowPlan, type Work } from './flow';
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
export const planTodo = (f: Flow, p: FlowPlan) => { const w = allocate(f, [p])[p.id]; return { w, cook: w.items.filter((x) => x.cooking + x.soaked + x.more > 0.5).length, all: w.items.length, soak: w.items.filter((x) => hasPre(f.items.find((i) => i.id === x.id)) && x.raw > 0), cups: w.cups.reduce((a, c) => a + c.todo, 0), cupAll: w.cups.reduce((a, c) => a + c.plan, 0) }; };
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
 * Loại chi nhánh tự nấu coi như đủ và ghi tên ra để người giao biết.
 */
export type CupLine = { id: string; name: string; plan: number; /** ly đong sẵn */ cup: number; /** ly làm được từ nguyên liệu */ made: number; /** dương là dư, âm là thiếu */ diff: number; miss: string[]; self: string[]; form: 'cup' | 'gram' };
export type CupShort = { id: string; name: string; key: string; /** theo đơn vị kho: thanh long tính nguyên quả */ g: number; kitchen: number; from_kitchen: boolean };
export function cupCheck(f: Flow, plan: FlowPlan, o: string, rows: Row[], d: Drafts, /** số ly muốn giao khi chỉnh khác kế hoạch */ goal: Record<string, number> = {}): { rows: CupLine[]; short: CupShort[]; rest: { id: string; name: string; g: number }[]; /** gam còn lại ở chi nhánh sau khi làm hết số ly làm được */ left: Record<string, number> } {
  const out = f.outlets.find((x) => x.id === o); if (!out) return { rows: [], short: [], rest: [], left: {} };
  const slip = d[o]?.qty || {}, other = (id: string) => f.others.find((x) => x.id === id), item = (id: string) => f.items.find((x) => x.id === id);
  const ratio = (id: string) => other(id)?.ratio || 1, self = (id: string) => !!item(id) && out.src[id] !== 'kitchen', keyOf = (id: string) => (item(id) ? `san|${id}` : `i|${id}`);
  const nameOf = (id: string) => item(id)?.name || other(id)?.name || f.powders.find((x) => x.id === id)?.name || '';
  const have: Record<string, number> = {};
  const stock = (id: string) => {
    const s = plan.sent.filter((x) => x.outlet_id === o && (item(id) ? x.raw_id === id : x.item_id === id)), way = s.reduce((a, x) => a + x.qty - x.got, 0);
    return (item(id) ? pos(out.ready[id]) + way + (slip[`san|${id}`] || 0) + (slip[`dong|${id}`] || 0) : pos(out.supplies[id]?.qty) + way + (slip[`i|${id}`] || 0)) * ratio(id);
  };
  const base = plan.cups.filter((c) => c.outlet_id === o && c.cups > 0).map((c) => {
    const p = f.products.find((x) => x.id === c.product_id)!, cup = plan.sent.filter((s) => s.outlet_id === o && s.product_id === c.product_id).reduce((a, s) => a + s.qty, 0) + (slip[`l|${c.product_id}`] || 0) + (slip[`ld|${c.product_id}`] || 0);
    return { c, p, cup, want: Math.max(0, (goal[c.product_id] ?? c.cups) - cup), made: 0 };
  }).filter((x) => x.p);
  for (const x of base) for (const r of x.p.recipe) if (!self(r.id)) have[r.id] ??= stock(r.id);
  const open = new Set(base.filter((x) => x.want > 0));
  while (open.size) {
    const x = [...open].sort((a, b) => a.made / a.want - b.made / b.want)[0], rec = x.p.recipe.filter((r) => !self(r.id));
    if (x.made >= x.want || rec.some((r) => have[r.id] < r.g - 0.01)) { open.delete(x); continue; }
    for (const r of rec) have[r.id] -= r.g;
    x.made++;
  }
  const lackG: Record<string, number> = {};
  for (const x of base) for (const r of x.p.recipe) if (!self(r.id)) lackG[r.id] = (lackG[r.id] || 0) + (x.want - x.made) * r.g;
  const short = Object.entries(lackG).filter(([id, g]) => g - have[id] > 0.5).map(([id, g]) => ({ id, name: nameOf(id), key: keyOf(id), g: Math.ceil((g - have[id]) / ratio(id) - 1e-6), kitchen: pos((rows.find((r) => r.key === keyOf(id))?.have || 0) - heldBy(d, keyOf(id))), from_kitchen: !!item(id) || !!other(id) }));
  return {
    left: have,
    rows: base.map((x) => { const lack = x.want - x.made; return { form: x.c.form, id: x.p.id, name: x.p.name, plan: x.c.cups, cup: x.cup, made: x.made, diff: x.cup + x.made - x.c.cups, miss: lack > 0 ? x.p.recipe.filter((r) => short.some((s) => s.id === r.id)).map((r) => nameOf(r.id)) : [], self: x.made > 0 ? x.p.recipe.filter((r) => self(r.id)).map((r) => nameOf(r.id)) : [] }; }),
    short, rest: Object.entries(have).filter(([id, g]) => item(id) && g - (lackG[id] || 0) > 0.5).map(([id, g]) => ({ id, name: nameOf(id), g: Math.round((g - (lackG[id] || 0)) * 10) / 10 })),
  };
}

// ===== Phiếu theo kế hoạch: app tự tính, người dùng chỉ chỉnh số ly (Tùng 28/12 11:49) =====
/** cups: tổng số ly muốn giao cho chi nhánh (tính cả đã giao) khi chỉnh khác kế hoạch; extra: vật tư, bột giao kèm, hàng giao thêm ngoài kế hoạch (Tùng 28/12 14:16); skip: chưa giao lần này. */
export type SlipEdit = { cups: Record<string, Record<string, number>>; extra: Record<string, Record<string, number>>; skip: Record<string, boolean> };
export const noEdit = (): SlipEdit => ({ cups: {}, extra: {}, skip: {} });
/**
 * Chia kho bếp cho mọi chi nhánh của kế hoạch, ra số lượng từng dòng phiếu. Thứ tự lấy: ly đã đong → gam của chi nhánh nhận theo gam → vật tư, bột →
 * phần ly chưa đong thì giao bằng nguyên liệu, chỉ lấy khi đủ mọi loại cho cả ly để không giao lẻ loại không làm được gì. Kho thiếu thì chia bớt theo tỷ lệ, không bao giờ quá kho (trừ vật tư, bột do người dùng gõ).
 */
export function planSlips(f: Flow, plan: FlowPlan, rows: Row[], e: SlipEdit): { d: Record<string, DraftQty>; goal: Record<string, Record<string, number>> } {
  const os = f.outlets.map((o) => o.id).filter((o) => !e.skip[o] && planOutlets(plan).includes(o)), d: Record<string, DraftQty> = Object.fromEntries(os.map((o) => [o, {}])), goal: Record<string, Record<string, number>> = Object.fromEntries(os.map((o) => [o, {}]));
  const pool: Record<string, number> = Object.fromEntries(rows.map((r) => [r.key, Math.floor(r.have + 1e-6)])), src = (o: string, id: string) => f.outlets.find((x) => x.id === o)!.src[id] === 'kitchen';
  const put = (o: string, k: string, q: number) => { if (q > 0) d[o][k] = (d[o][k] || 0) + q; };
  const share = (k: string, l: { o: string; q: number }[]) => { const h = pos(pool[k]), t = l.reduce((a, x) => a + x.q, 0), g = t <= h ? l.map((x) => x.q) : byRatio(h, l.map((x) => x.q)); l.forEach((x, i) => put(x.o, k, g[i])); pool[k] = h - g.reduce((a, x) => a + x, 0); };
  for (const c of shareCups(f, plan)) share(`l|${c.product_id}`, c.rows.filter((r) => os.includes(r.outlet_id)).map((r) => { const sent = sentCups(plan, r.outlet_id, c.product_id), n = e.cups[r.outlet_id]?.[c.product_id] ?? sent + Math.max(r.left, r.give); goal[r.outlet_id][c.product_id] = n; return { o: r.outlet_id, q: pos(n - sent) }; }));
  const need: Record<string, Record<string, number>> = {}, add = (k: string, o: string, q: number) => { (need[k] ||= {})[o] = (need[k][o] || 0) + q; };
  for (const l of plan.lines) if (l.raw_id && os.includes(l.outlet_id)) add(l.raw_id, l.outlet_id, l.qty - plan.sent.filter((s) => s.outlet_id === l.outlet_id && s.item_id === l.item_id).reduce((a, s) => a + s.qty, 0));
  for (const c of plan.cups) if (c.form === 'gram' && os.includes(c.outlet_id)) {
    const n = (goal[c.outlet_id][c.product_id] = e.cups[c.outlet_id]?.[c.product_id] ?? c.cups);
    if (n !== c.cups) for (const r of f.products.find((p) => p.id === c.product_id)?.recipe || []) if (f.items.some((i) => i.id === r.id) && src(c.outlet_id, r.id)) add(r.id, c.outlet_id, (n - c.cups) * r.g);
  }
  for (const [id, m] of Object.entries(need)) share(`san|${id}`, Object.entries(m).map(([o, q]) => ({ o, q: Math.ceil(pos(q) - 1e-6) })));
  for (const l of plan.lines) if (!l.raw_id && os.includes(l.outlet_id) && e.extra[l.outlet_id]?.[`i|${l.item_id}`] == null) share(`i|${l.item_id}`, [{ o: l.outlet_id, q: pos(l.qty - plan.sent.filter((s) => s.outlet_id === l.outlet_id && s.item_id === l.item_id).reduce((a, s) => a + s.qty, 0)) }]);
  // Nguyên liệu sẵn dùng giao thêm ngoài kế hoạch: giữ phần đó khỏi kho trước, cộng vào phiếu sau cùng, để ly của kế hoạch không ăn mất phần giao thêm
  const beyond = (k: string) => k.startsWith('san|');
  for (const o of os) for (const [k, q] of Object.entries(e.extra[o] || {})) { if (!beyond(k)) put(o, k, q); pool[k] = pos((pool[k] || 0) - q); }
  // Ly chưa đong: thêm dần từng ly cho món đang thiệt nhất, mỗi ly phải đủ mọi loại
  const now: Drafts = Object.fromEntries(os.map((o) => [o, { qty: d[o], plan_id: plan.id, client_id: '' }])), left: Record<string, Record<string, number>> = {}, more: Record<string, Record<string, number>> = {};
  const open = os.flatMap((o) => { const c = cupCheck(f, plan, o, rows, now, goal[o]); left[o] = c.left; more[o] = {}; return c.rows.filter((x) => x.form === 'cup' && goal[o][x.id] > x.cup + x.made).map((x) => ({ o, n: x.cup + x.made, want: goal[o][x.id], rec: (f.products.find((p) => p.id === x.id)?.recipe || []).filter((r) => !f.items.some((i) => i.id === r.id) || src(o, r.id)) })); });
  while (open.length) {
    open.sort((a, b) => a.n / a.want - b.n / b.want);
    const x = open[0], take = x.rec.map((r) => { const own = Math.min(r.g, pos(left[x.o][r.id])), it = f.items.some((i) => i.id === r.id), ratio = it ? 1 : f.others.find((z) => z.id === r.id)?.ratio || 1; return { id: r.id, own, k: it ? `san|${r.id}` : `i|${r.id}`, q: (r.g - own) / ratio, dry: !it }; });
    // Loại không phải chế biến không tự giao kèm: người giao tự chọn (Tùng 25/12 11:07, 28/12 14:29)
    if (x.n >= x.want || take.some((t) => t.q > 0.01 && (t.dry || t.q > pos(pool[t.k]) + 0.01))) { open.shift(); continue; }
    for (const t of take) { left[x.o][t.id] = pos(left[x.o][t.id]) - t.own; if (t.q > 0.01) { pool[t.k] -= t.q; more[x.o][t.k] = (more[x.o][t.k] || 0) + t.q; } }
    x.n++;
  }
  // Làm tròn lên cả gam ở từng nơi, nhưng tổng không quá kho
  for (const o of os) for (const [k, q] of Object.entries(more[o])) put(o, k, Math.max(0, Math.min(Math.ceil(q - 1e-6), Math.floor((rows.find((r) => r.key === k)?.have || 0) + 1e-6) - os.reduce((a, x) => a + (d[x][k] || 0) + (beyond(k) ? e.extra[x]?.[k] || 0 : 0), 0))));
  for (const o of os) for (const [k, q] of Object.entries(e.extra[o] || {})) if (beyond(k)) put(o, k, q);
  return { d, goal };
}
/** Hàng không phải chế biến (đậu phộng, cacao, matcha, thanh long) mà kế hoạch cần và chi nhánh không đủ, cộng loại đã chọn giao kèm lúc lập kế hoạch: người giao chọn có giao không (Tùng 28/12 14:29).
 * lack: chi nhánh thiếu bao nhiêu nếu phiếu này không giao; q: số điền sẵn khi bật, không quá kho bếp; now: đang có trên phiếu. */
export type DryNeed = { key: string; name: string; unit: string; lack: number; have: number; q: number; now: number; planned: boolean };
export function dryNeeds(f: Flow, plan: FlowPlan, rows: Row[], e: SlipEdit, o: string): DryNeed[] {
  const dry = f.others.map((x) => ({ key: `i|${x.id}`, name: x.name, unit: x.unit, left: pos(plan.lines.filter((l) => l.outlet_id === o && !l.raw_id && l.item_id === x.id).reduce((a, l) => a + l.qty, 0) - plan.sent.filter((s) => s.outlet_id === o && s.item_id === x.id).reduce((a, s) => a + s.qty, 0)) }));
  const off: SlipEdit = { ...e, extra: { ...e.extra, [o]: { ...e.extra[o], ...Object.fromEntries(dry.map((x) => [x.key, 0])) } } }, z = planSlips(f, plan, rows, off), short = cupCheck(f, plan, o, rows, asDrafts(plan, z.d), z.goal[o]).short, now = planSlips(f, plan, rows, e).d[o] || {};
  return dry.map((x) => { const lack = short.find((s) => s.key === x.key)?.g || 0, have = Math.floor(pos(rows.find((r) => r.key === x.key)?.have) + 1e-6); return { key: x.key, name: x.name, unit: x.unit, lack, have, q: Math.min(Math.max(x.left, lack), have), now: now[x.key] || 0, planned: x.left > 0.5 }; }).filter((x) => x.lack > 0 || x.planned);
}
export const withAdds = (e: SlipEdit, o: string, l: { key: string; q: number }[], now: DraftQty = {}): SlipEdit => ({ ...e, extra: { ...e.extra, [o]: { ...e.extra[o], ...Object.fromEntries(l.map((x) => [x.key, (now[x.key] || 0) + x.q])) } } });
export const asDrafts = (plan: FlowPlan, d: Record<string, DraftQty>, ids: Record<string, string> = {}): Drafts => Object.fromEntries(Object.entries(d).map(([o, qty]) => [o, { qty, plan_id: plan.id, client_id: ids[o] || '' }]));
