import { describe, expect, it, vi } from 'vitest';
vi.mock('../supabase', () => ({ supabase: { rpc: vi.fn() }, errorText: (e: { message?: string }) => e.message || '' }));
import { editRange } from '../../components/EditTaken';
import { agoText, allOf, allocate, byRatio, canCup, draftWork, flowErrorText, gramRows, heldRows, openPlan, lockPayload, newDraft, offBy, planLike, planProducts, rawFor, soakTimes, fitCups, gramCups, hasPre, inOrder, prepSplit, splitUse, toGram, toUnit, wrapRows, sumRows, cookBtn, withHow, powderSuggest, suggestCups, supplySuggest, surplusDraft, type Flow, type FlowItem, type FlowPlan } from '../flow';
import { atBranch, branchCheck, kitchenGap, cupCheck, noEdit, notSent, overStock, planCheck, planOutlets, planSlips, prepNext, dryNeeds, asDrafts, toLines, type Drafts, type Row } from '../flowTransfer';
import { planState } from '../kitchenStock';

const it_ = (id: string, ratio: number, x: Partial<FlowItem> = {}): FlowItem => ({ id, name: id, unit: 'g', ratio, needs_soak: false, soak_only: false, needs_boil: false, final: 'nau', piece_g: null, ready_label: 'đã hấp', ready_id: `${id}.s`, src: 'self', raw: 10000, soaked: 0, ready: 0, frozen: 0, lots: [], soaks: [], ...x });
/** Đậu đỏ 60 g/ly tỷ lệ 1,6; trí tuệ: bí 60 g (0,72), điều 20 g (1,3). A nhận hết từ bếp, B tự làm điều. */
function flow(x: Partial<Flow> = {}, items: Record<string, Partial<FlowItem>> = {}): Flow {
  const src = { do: 'kitchen', bi: 'kitchen', dieu: 'kitchen' } as const;
  return {
    on: true, kitchen: true, kitchen_id: 'K', today: '2027-02-04', now: '2027-02-04T09:00:00Z',
    set: { cook_start: '05:00', soak_hours: 8, low_days: 3, warn_pct: 20, sell_days: 2, plan_days: 2 },
    items: [it_('do', 1.6, { needs_soak: true, ...items.do }), it_('bi', 0.72, items.bi), it_('dieu', 1.3, { needs_soak: true, soak_only: true, ...items.dieu })],
    others: [], cooking: [], done: { soaks: [], weighs: [], splits: [] }, plans: [], incoming: [], pending: 0, packs: [], powders: [],
    products: [{ id: 'md', name: 'Đỏ', short: 'Đỏ', fresh: 0, frozen: 0, lots: [], recipe: [{ id: 'do', g: 60 }] }, { id: 'stt', name: 'Trí Tuệ', short: 'Trí Tuệ', fresh: 0, frozen: 0, lots: [], recipe: [{ id: 'bi', g: 60 }, { id: 'dieu', g: 20 }] }],
    outlets: [
      { id: 'A', name: 'A', src: { ...src }, ready: {}, closed: false, products: [{ id: 'md', avg: 3, cups: 1 }, { id: 'stt', avg: 3, cups: 0 }], supplies: {} },
      { id: 'B', name: 'B', src: { ...src, dieu: 'self' }, ready: {}, closed: false, products: [{ id: 'md', avg: 2, cups: 0 }, { id: 'stt', avg: 2, cups: 0 }], supplies: {} }
    ], ...x
  };
}
const D = '2027-02-04';
const asPlan = (f: Flow, d: ReturnType<typeof newDraft>, x: Partial<FlowPlan> = {}): FlowPlan => ({ ...planLike(f, d), id: 'P', days: d.days, at: f.now, by: 'x', ...x } as FlowPlan);

describe('kế hoạch nấu-giao', () => {
  it('số ly gợi ý = bán trung bình × số ngày, trừ ly đang có; sổ âm coi như 0', () => {
    expect([suggestCups(3, 2, 1), suggestCups(3, 2, 9), suggestCups(3, 2, -5)]).toEqual([5, 0, 6]);
    expect(newDraft(flow()).cups).toEqual({ A: { md: 5, stt: 6 }, B: { md: 4, stt: 4 } });
  });
  it('giao theo ly chỉ khi mọi loại phải nấu trong món đều từ bếp', () => {
    const f = flow(), [a, b] = f.outlets, [md, stt] = f.products;
    expect([canCup(f, a, md), canCup(f, a, stt), canCup(f, b, md), canCup(f, b, stt)]).toEqual([true, true, true, false]);
    expect(planProducts(f, { ...b, src: { do: 'self', bi: 'self', dieu: 'self' } })).toEqual([]);
  });
  it('món có loại chi nhánh tự làm: kế hoạch chỉ giao gam loại từ bếp, không giao hàng gốc', () => {
    const f = flow(), d = newDraft(f); d.form = { A: 'cup', B: 'cup' };
    expect(gramRows(f, d, f.outlets[1]).filter((r) => r.give > 0).map((r) => [r.raw_id, r.give])).toEqual([['bi', 240]]);
  });
  it('việc còn lại của kế hoạch: loại ngâm dở vừa phải ngâm thêm vừa nấu được phần đã ngâm; loại không ngâm nấu ngay', () => {
    const f = flow({}, { do: { soaked: 100 } }), p = asPlan(f, newDraft(f)), n = prepNext({ ...f, plans: [p] }, p);
    expect(n.soak.map((w) => w.id).sort()).toEqual(['dieu', 'do']);
    expect(n.cook.map((w) => w.id).sort()).toEqual(['bi', 'do']);
    const g = flow({}, { do: { raw: 0, soaked: 5000 }, dieu: { ready: 9000, lots: [{ exp: '2027-02-07', qty: 9000 }] }, bi: { ready: 9000, lots: [{ exp: '2027-02-07', qty: 9000 }] } }), q = asPlan(g, newDraft(g)), m = prepNext({ ...g, plans: [q] }, q);
    expect([m.soak.length, m.cook.map((w) => w.id)]).toEqual([0, ['do']]);
  });
  it('đong sẵn không liên quan số ly kế hoạch: đong món khác hay đong nhiều hơn thì không đòi chế biến lại phần đã đong', () => {
    const f0 = flow(), d = newDraft(f0); d.form = { A: 'cup', B: 'cup' }; d.cups = { A: { md: 5 }, B: {} }; // cần 300 g đậu đỏ
    const cup = (n: number, exp = '2027-02-07') => ({ fresh: n, lots: [{ exp, qty: n }] });
    const at = (md: object, x: Partial<FlowPlan> = {}, ready = 0) => { const f = { ...flow({}, { do: { ready, lots: ready ? [{ exp: '2027-02-07', qty: ready }] : [] } }) }, g = { ...f, products: [...f.products.map((p) => (p.id === 'md' ? { ...p, ...md } : p)), { ...f.products[0], id: 'khac', name: 'Khác', ...((x as { khac?: object }).khac || {}) }] }, p = asPlan(g, d, x); return allocate(g, [p]).P.items.find((i) => i.id === 'do')!; };
    expect(at({}).more).toBe(300);
    // đong 3 ly món khác cùng dùng đậu đỏ 60 g: 180 g đó đã chế biến rồi, chỉ còn 120 g
    expect(at({}, { split: { khac: 3 }, khac: cup(3) } as never).more).toBe(120);
    // đong đúng món, đủ 5 ly: không cần thêm; đong 8 ly cũng không âm
    expect([at(cup(5), { split: { md: 5 } }).more, at(cup(8), { split: { md: 8 } }).more]).toEqual([0, 0]);
    // ly có sẵn từ trước (không đong cho kế hoạch này) thì món khác không được tính thay
    expect(at({}, { khac: cup(3) } as never).more).toBe(300);
    // đã đong rồi hủy, quá hạn thì không còn, phải làm lại
    expect([at({}, { split: { khac: 3 } }).more, at({}, { split: { khac: 3 }, khac: cup(3, '2027-02-01') } as never).more]).toEqual([300, 300]);
    // giao hết 5 ly cho B dù kế hoạch tính cho A: gam vẫn đủ
    expect(at({}, { split: { md: 5 }, sent: [{ outlet_id: 'B', item_id: 'x', product_id: 'md', raw_id: null, qty: 5, got: 0 }] }).more).toBe(0);
  });
  it('gốc phải lấy = gam sẵn dùng ÷ tỷ lệ, làm tròn lên; phần có sẵn, đang ngâm, đang nấu đều được trừ', () => {
    expect(rawFor(660, 1.6)).toBe(413);
    const f = flow({ cooking: [{ id: 'c', raw_id: 'do', qty: 100, soaked: true, at: '', by: '', plan_id: null }] }, { do: { ready: 60, lots: [{ exp: '2027-02-07', qty: 60 }], soaked: 100 } });
    const w = draftWork(f, newDraft(f)).items.find((x) => x.id === 'do')!; // 9 ly × 60 = 540
    expect([w.total, w.ready, w.cooking, w.soaked, w.more, w.raw]).toEqual([540, 60, 160, 160, 160, 100]);
  });
  it('một mẻ ngâm được bao lâu: ngâm trước lấy trước, bỏ lần đã hoàn tác, ghi bù thì theo giờ ngâm thật', () => {
    expect([agoText(0), agoText(59 * 60_000), agoText(8 * 3600_000), agoText(8.5 * 3600_000)]).toEqual(['0 phút', '59 phút', '8 giờ', '8 giờ 30 phút']);
    const e = (seq: number, tbl: string, ref: string, h: number, qty: number, active = true) => ({ seq, tbl, ref, at: new Date(Date.UTC(2027, 1, 4, h)).toISOString(), moves: [{ state: 'ngam', qty }], info: { active } });
    const H = 3600_000, r = soakTimes([e(6, 'cook_batches', 'n2', 20, -50), e(1, 'soak_batches', 'a', 1, 100), e(2, 'soak_batches', 'x', 2, 500, false), e(3, 'soak_batches', 'x', 2, -500, false), e(4, 'soak_batches', 'b', 5, 100), e(5, 'cook_batches', 'n1', 10, -150)], { b: new Date(Date.UTC(2027, 1, 4, 4)).toISOString() });
    expect(r).toEqual({ 5: { from: 6 * H, to: 9 * H }, 6: { from: 16 * H, to: 16 * H } });
    // sửa lượng (0233) chỉnh lần ngâm cũ, không phải một lần nấu: ngâm 100 sửa thành 60 lúc 6 giờ, nấu 60 lúc 9 giờ
    expect(soakTimes([e(1, 'soak_batches', 'a', 1, 100), { ...e(2, 'soak_batches', 'a', 6, -40), edit: {} }, e(3, 'cook_batches', 'n', 9, -60)])).toEqual({ 3: { from: 8 * H, to: 8 * H } });
    // hạt có trước 14 ngày lịch sử: không đoán
    expect(soakTimes([e(1, 'cook_batches', 'n', 5, -10)])).toEqual({});
  });
  it('sửa lượng mang đi: không dưới phần đã nấu, không quá phần đang có; bắp theo trái làm tròn xuống', () => {
    const i = it_('do', 1.6, { needs_soak: true, raw: 400, soaked: 200 }), t = { id: 'x', qty: 500, at: '', by: '' };
    expect(editRange(i, { ...t, kind: 'soak' })).toEqual({ min: 300, max: 900 });
    expect(editRange(i, { ...t, kind: 'start', soaked: true })).toEqual({ min: 0, max: 700 });
    expect(editRange({ ...i, raw: -50 }, { ...t, kind: 'start' })).toEqual({ min: 0, max: 500 });
    expect([allOf(it_('b', 1, { needs_boil: true, piece_g: 150 }), 520), allOf(i, 300.47), allOf(i, -5)]).toEqual([3.4, 300.4, 0]);
  });
  it('hai kế hoạch không cùng nhận một phần hàng có sẵn', () => {
    const f = flow({}, { bi: { ready: 600, lots: [{ exp: '2027-02-08', qty: 600 }] } });
    const p1 = asPlan(f, { ...newDraft(f), form: {} }), p2 = { ...asPlan(f, newDraft(f)), id: 'Q', for_date: '2027-02-06' };
    const w = allocate(f, [p1, p2]), r = (id: string) => w[id].items.find((x) => x.id === 'bi')!.ready;
    expect(r('P') + r('Q')).toBeLessThanOrEqual(600);
    expect(r('P')).toBe(600);
  });
  it('bếp còn đồ đã nấu: giao hết nếu bán kịp, chọn được chỉ giao phần cần', () => {
    const f = flow({}, { bi: { ready: 900, lots: [{ exp: '2027-02-07', qty: 900 }] } }), d = newDraft(f), r = surplusDraft(f, d);
    expect(r.rows[0]).toMatchObject({ id: 'bi', have: 900, need: 600 });
    expect(r.rows[0].give).toBeGreaterThan(600);
    expect(surplusDraft(f, d, { bi: 'need' }).rows[0].give).toBe(600);
    expect(d.cups.A.stt).toBe(6); // không sửa bản gốc
  });
  it('cân lệch: đúng 20% chưa hỏi, quá thì hỏi', () => { expect([offBy(720, 600, 20), offBy(721, 600, 20), offBy(480, 600, 20), offBy(479, 600, 20), offBy(5, 0, 20)]).toEqual([false, true, false, true, false]); });
  it('giảm cho vừa hàng đang có: tổng không quá gam, chia đều theo tỷ lệ, đủ hàng thì giữ nguyên', () => {
    const f = flow({}, { do: { ready: 300 }, bi: { ready: 300 }, dieu: { ready: 70 } }); // đỏ 5 ly; trí tuệ 3 ly vì điều
    const r = fitCups(f, [{ o: 'A', product_id: 'md', n: 6 }, { o: 'B', product_id: 'md', n: 4 }, { o: 'A', product_id: 'stt', n: 6 }]);
    expect(r.map((x) => x.n)).toEqual([3, 2, 3]);
    expect(fitCups(f, [{ product_id: 'md', n: 5 }])[0].n).toBe(5);
    expect(fitCups(flow(), [{ product_id: 'md', n: 5 }])[0].n).toBe(0);
    expect(splitUse(f, { md: 5 })[0]).toMatchObject({ q: 300, have: 300 });
  });
  it('bảng tổng hợp nguyên liệu có cả loại không nấu; thanh long tính theo phần đã gọt', () => {
    const f0 = flow({ others: [{ id: 'tl', name: 'tl', unit: 'g', grp: 'main', ratio: 0.65, qty: 200 }] }, { do: { ready: 100, lots: [{ exp: '2027-02-07', qty: 100 }] }, bi: { ready: 70 } });
    const f = { ...f0, products: f0.products.map((p) => (p.id === 'md' ? { ...p, recipe: [...p.recipe, { id: 'tl', g: 40 }] } : p)) }, d = { ...newDraft(f), cups: { A: { md: 5 }, B: {} }, form: { A: 'cup' as const, B: 'cup' as const } };
    const p = asPlan(f, d), r = sumRows(f, p, allocate(f, [p]).P);
    expect(r.map((x) => [x.id, x.need, x.ready, x.lack, x.stock])).toEqual([['do', 300, 100, 200, 100], ['tl', 200, 130, 70, 130], ['bi', 0, 0, 0, 70]]);
  });
  it('chia theo tỷ lệ: tổng luôn khớp', () => { for (const n of [0, 1, 7, 12]) expect(byRatio(n, [6, 4, 3]).reduce((a, b) => a + b, 0)).toBe(n); expect(byRatio(12, [6, 4])).toEqual([7, 5]); });
  it('vật tư: gợi ý đủ 7 ngày, làm tròn lên chục; sổ âm tính như 0', () => { expect([supplySuggest(10, 12, 7), supplySuggest(10, -5, 7), supplySuggest(10, 100, 7)]).toEqual([60, 70, 0]); });
  it('gói gửi lên máy chủ mang theo kế hoạch đang thấy để máy chủ chặn ghi đè', () => {
    const f = flow(), d = newDraft(f), p = asPlan(f, d), g = { ...f, plans: [p] };
    expect(lockPayload(g, { ...d, id: 'P' }, 'K', 'c1')).toMatchObject({ outlet_id: 'K', for_date: D, client_id: 'c1', expected_plan: 'P' });
    expect(openPlan({ ...g, today: '2027-02-09' })?.id).toBe('P'); // qua ngày vẫn còn, tới khi bấm Hoàn thành
    expect(newDraft(g).id).toBe('P');
  });
});

describe('phiếu giao đối chiếu kho', () => {
  const rows: Row[] = [{ key: 'l|md', g: 'cups', sub: 0, name: 'Đỏ', short: 'Đỏ', unit: 'ly', have: 8, product_id: 'md' }, { key: 'san|bi', g: 'done', sub: 0, name: 'Bí', short: 'Bí', unit: 'g', have: 100, raw_id: 'bi' }, { key: 'i|ong', g: 'pack', sub: 0, name: 'Ống', short: 'Ống', unit: 'cai', have: 50 }];
  const dr = (a: Record<string, number>, b: Record<string, number>): Drafts => ({ A: { qty: a, plan_id: null, client_id: '1' }, B: { qty: b, plan_id: null, client_id: '2' } });
  it('cộng mọi phiếu nháp rồi mới so với kho', () => {
    expect(overStock(rows, dr({ 'l|md': 5 }, { 'l|md': 3 }))).toEqual([]);
    expect(overStock(rows, dr({ 'l|md': 5 }, { 'l|md': 4 }))[0]).toMatchObject({ total: 9, by: [{ outlet_id: 'A', qty: 5 }, { outlet_id: 'B', qty: 4 }] });
  });
  it('dòng gửi đi đúng dạng từng loại', () => {
    expect(toLines(rows, { 'l|md': 2, 'san|bi': 60, 'i|ong': 0 })).toEqual([{ product_id: 'md', state: 'fresh', qty: 2, cooked_on: null }, { raw_id: 'bi', state: 'san', qty: 60, cooked_on: null }]);
  });
  it('điền theo kế hoạch: phần chưa giao, không quá kho, thiếu thì chia theo tỷ lệ', () => {
    const f = flow(); f.products[0].fresh = 8;
    const d = newDraft(f); d.form = { A: 'cup', B: 'cup' }; d.cups = { A: { md: 5 }, B: { md: 5, stt: 4 } };
    const p = asPlan(f, d), q = planSlips(f, p, rows, noEdit()).d;
    expect(q.A['l|md'] + q.B['l|md']).toBe(8);
    expect(q.B['san|bi']).toBe(100);
    expect(overStock(rows, dr(q.A, q.B))).toEqual([]);
  });
  it('đối chiếu kế hoạch: đã giao, phiếu này, còn thiếu', () => {
    const f = flow(), d = newDraft(f); d.form = { A: 'cup', B: 'gram' }; d.cups = { A: { md: 5 }, B: { stt: 4 } };
    const p = asPlan(f, d, { sent: [{ outlet_id: 'A', item_id: 'x', product_id: 'md', raw_id: null, qty: 2, got: 0 }] });
    expect(planCheck(f, p, 'A', rows, dr({ 'l|md': 1 }, {}))).toMatchObject([{ key: 'l|md', plan: 5, sent: 2, slip: 1, lack: 2, have: 8 }]);
    expect(planCheck(f, p, 'B', rows, dr({}, { 'san|bi': 240 }))).toMatchObject([{ key: 'san|bi', plan: 240, lack: 0 }]);
  });
  it('đối chiếu chi nhánh: hàng để lâu đã bán bớt thì báo thiếu; matcha giao gam thì so với kho chi nhánh, ly đong sẵn chỉ báo còn bao nhiêu', () => {
    const f0 = flow({ powders: [{ id: 'mc', name: 'Matcha', g: 3, products: ['stt'] }], others: [{ id: 'mc', name: 'Matcha', unit: 'g', grp: 'additive', ratio: 1, qty: 500 }] });
    const f = { ...f0, products: f0.products.map((p) => (p.id === 'stt' ? { ...p, recipe: [...p.recipe, { id: 'mc', g: 3 }] } : p)), outlets: f0.outlets.map((o) => ({ ...o, supplies: { mc: { qty: 9, use: 0 } } })) }, d = newDraft(f); d.form = { A: 'cup', B: 'gram' }; d.cups = { A: { stt: 6 }, B: { stt: 4 } };
    const p = asPlan(f, d), rs: Row[] = [...rows, { key: 'i|mc', g: 'raw', sub: 0, name: 'Matcha', short: 'Matcha', unit: 'g', have: 500 }];
    const b = branchCheck(f, p, 'B', rs, dr({}, { 'san|bi': 200 }));
    expect(b.map((x) => [x.id, x.need, x.have, x.coming, x.lack])).toEqual([['bi', 240, 0, 200, 40], ['mc', 12, 9, 0, 3]]); // điều B tự nấu nên không tính
    expect(branchCheck(f, p, 'B', rs, dr({}, { 'san|bi': 240, 'i|mc': 3 })).every((x) => !x.lack)).toBe(true);
    expect(branchCheck(f, p, 'A', rs, dr({}, {}))).toMatchObject([{ id: 'mc', need: 0, have: 9, cups: 3, lack: 0, powder: true }]);
  });
  it('phiếu giao đổi ra số ly làm được: ly đong sẵn cộng ly từ nguyên liệu, thừa thiếu so với kế hoạch', () => {
    const f = flow(), d = newDraft(f); d.form = { A: 'cup', B: 'gram' }; d.cups = { A: { md: 5, stt: 2 }, B: { stt: 4 } };
    const p = asPlan(f, d), c = cupCheck(f, p, 'A', rows, dr({ 'l|md': 2, 'san|do': 130, 'san|bi': 200, 'san|dieu': 20 }, {}));
    expect(c.rows.map((x) => [x.id, x.cup, x.made, x.diff, x.miss])).toEqual([['md', 2, 2, -1, ['do']], ['stt', 0, 1, -1, ['dieu']]]);
    expect(c.short.map((x) => [x.id, x.g])).toEqual([['do', 50], ['dieu', 20]]);
    expect(c.rest).toEqual([{ id: 'bi', name: 'bi', g: 80 }]);
    // B tự nấu điều: không đòi giao điều, chỉ nói tên ra
    expect(cupCheck(f, p, 'B', rows, dr({}, { 'san|bi': 240 })).rows).toMatchObject([{ made: 4, diff: 0, self: ['dieu'] }]);
    expect(cupCheck(f, p, 'A', rows, dr({ 'l|md': 7 }, {})).rows[0].diff).toBe(2);
  });
  it('phiếu theo kế hoạch: đổi được lượng từng dòng; để giao sau thì không có phiếu; thiếu một loại thì vẫn giao loại kia', () => {
    const f = flow(), d = newDraft(f); d.form = { A: 'cup', B: 'gram' }; d.cups = { A: { stt: 2 }, B: { md: 5, stt: 4 } };
    const p = asPlan(f, d), rs = (bi: number, dieu: number): Row[] => [['do', 1000], ['bi', bi], ['dieu', dieu]].map(([id, have]) => ({ key: `san|${id}`, g: 'done', sub: 0, name: `${id}`, short: `${id}`, unit: 'g', have: have as number, raw_id: `${id}` }));
    expect(planSlips(f, p, rs(1000, 1000), noEdit()).d).toEqual({ A: { 'san|bi': 120, 'san|dieu': 40 }, B: { 'san|do': 300, 'san|bi': 240 } });
    expect(planSlips(f, p, rs(1000, 1000), { ...noEdit(), qty: { B: { 'san|do': 420, 'san|bi': 0 }, A: { 'san|do': 50 } } }).d).toEqual({ A: { 'san|do': 50, 'san|bi': 120, 'san|dieu': 40 }, B: { 'san|do': 420 } });
    // Số người dùng gõ giữ khỏi kho trước, phần còn lại mới chia cho nơi khác
    expect(planSlips(f, p, rs(300, 1000), { ...noEdit(), qty: { A: { 'san|bi': 200 } } }).d.B['san|bi']).toBe(100);
    expect(planSlips(f, p, rs(1000, 0), noEdit())).toMatchObject({ d: { A: { 'san|bi': 120 } }, need: { A: { 'san|bi': 120, 'san|dieu': 40 } } });
    expect(planSlips(f, p, rs(1000, 1000), { ...noEdit(), skip: { A: true } }).d).toEqual({ B: { 'san|do': 300, 'san|bi': 240 } });
    for (const bi of [0, 59, 61, 250, 333]) { const q = planSlips(f, p, rs(bi, 55), noEdit()).d; expect((q.A['san|bi'] || 0) + (q.B['san|bi'] || 0)).toBeLessThanOrEqual(bi); expect(Object.values(q).flatMap((x) => Object.values(x)).every((n) => Number.isInteger(n) && n > 0)).toBe(true); }
    // Đã giao một phần thì chỉ giao tiếp phần còn thiếu
    const q = { ...p, sent: [{ outlet_id: 'B', item_id: 'do.s', product_id: null, raw_id: 'do', qty: 300, got: 0 }, { outlet_id: 'B', item_id: 'bi.s', product_id: null, raw_id: 'bi', qty: 100, got: 0 }] };
    expect(planSlips(f, q, rs(1000, 1000), noEdit()).d.B).toEqual({ 'san|bi': 140 });
  });
  it('chi nhánh hết matcha: không tự giao kèm nhưng vẫn giao nguyên liệu của ly đó, hỏi riêng có giao matcha không', () => {
    const f0 = flow({ powders: [{ id: 'mc', name: 'Matcha', g: 3, products: ['stt'] }], others: [{ id: 'mc', name: 'Matcha', unit: 'g', grp: 'additive', ratio: 1, qty: 500 }] });
    const f = { ...f0, products: f0.products.map((p) => (p.id === 'stt' ? { ...p, recipe: [...p.recipe, { id: 'mc', g: 3 }] } : p)) }, d = newDraft(f); d.form = { A: 'cup', B: 'gram' }; d.cups = { A: { stt: 2 }, B: { stt: 4 } };
    const p = asPlan(f, d), rs = (bi: number): Row[] => [['san|bi', bi], ['san|dieu', 500], ['i|mc', 500]].map(([key, have]) => ({ key: `${key}`, g: 'done', sub: 0, name: `${key}`, short: `${key}`, unit: 'g', have: have as number }));
    const d1 = planSlips(f, p, rs(1000), noEdit()).d, ask = (x: Record<string, number>, r = rs(1000)) => dryNeeds(f, p, r, asDrafts(p, { ...d1, A: { ...d1.A, ...x } }), 'A');
    expect(d1).toEqual({ A: { 'san|bi': 120, 'san|dieu': 40 }, B: { 'san|bi': 240 } });
    // Số ly chỉ tính theo loại phải chế biến (Tùng 28/12 14:31), matcha thiếu thì kể riêng
    expect(cupCheck(f, p, 'A', rs(1000), asDrafts(p, d1)).rows).toMatchObject([{ id: 'stt', made: 2, diff: 0, miss: [] }]);
    expect(ask({})).toMatchObject([{ key: 'i|mc', lack: 6, q: 6, planned: false }]);
    // Đã cho vào phiếu vẫn còn dòng để sửa lại
    expect(ask({ 'i|mc': 6 })).toMatchObject([{ key: 'i|mc', lack: 6, q: 6 }]);
    expect(planSlips(f, p, rs(1000), { ...noEdit(), qty: { A: { 'i|mc': 6 } } }).d.A).toEqual({ 'san|bi': 120, 'san|dieu': 40, 'i|mc': 6 });
    // Kho bếp hết: vẫn báo thiếu, số gợi ý là 0
    expect(ask({}, rs(1000).filter((r) => r.key !== 'i|mc'))).toMatchObject([{ lack: 6, have: 0, q: 0 }]);
  });
  it('ly đã đong mới giao ly, còn lại giao nguyên liệu; ly đong cho nơi định giao nguyên liệu thì trừ bớt gam; ly thừa không tự giao', () => {
    const f0 = flow(), d = newDraft(f0); d.form = { A: 'cup', B: 'gram' }; d.cups = { A: { md: 5 }, B: { md: 5 } };
    const at = (fresh: number, split_out: { outlet_id: string; product_id: string; cups: number }[]) => { const f = { ...f0, products: f0.products.map((x) => (x.id === 'md' ? { ...x, fresh } : x)) }, p = asPlan(f, d, { split_out }); return (e = noEdit()) => planSlips(f, p, [{ ...rows[0], have: fresh }, { key: 'san|do', g: 'done', sub: 0, name: 'do', short: 'do', unit: 'g', have: 2000, raw_id: 'do' }], e).d; };
    expect(at(0, [])()).toEqual({ A: { 'san|do': 300 }, B: { 'san|do': 300 } });
    const q = at(12, [{ outlet_id: 'A', product_id: 'md', cups: 2 }, { outlet_id: 'B', product_id: 'md', cups: 3 }]);
    expect(q()).toEqual({ A: { 'l|md': 5 }, B: { 'l|md': 3, 'san|do': 120 } });
    // Bớt ly thì phần bớt chuyển sang nguyên liệu
    expect(q({ ...noEdit(), qty: { A: { 'l|md': 3 } } }).A).toEqual({ 'l|md': 3, 'san|do': 120 });
  });
  it('bếp dư, thiếu so với cần giao; chi nhánh đang có đủ thì không giao thêm mà ghi rõ là đã có (Tùng 28/12 16:18)', () => {
    const f0 = flow(), d = newDraft(f0); d.form = { A: 'cup', B: 'cup' }; d.cups = { A: { md: 4 }, B: { md: 4 } };
    const f = { ...f0, products: f0.products.map((x) => (x.id === 'md' ? { ...x, fresh: 1 } : x)), outlets: f0.outlets.map((o) => (o.id === 'B' ? { ...o, ready: { ...o.ready, do: 800 } } : o)) }, p = asPlan(f, d, { split_out: [{ outlet_id: 'A', product_id: 'md', cups: 1 }] });
    const rs = (g: number): Row[] => [{ ...rows[0], have: 1 }, { key: 'san|do', g: 'done', sub: 0, name: 'do', short: 'do', unit: 'g', have: g, raw_id: 'do' }];
    const z = planSlips(f, p, rs(540), noEdit());
    expect(z.d).toEqual({ A: { 'l|md': 1, 'san|do': 180 }, B: {} });
    // Ly đong cho A không thành phần B đòi
    expect(z.need).toEqual({ A: { 'l|md': 1, 'san|do': 180 }, B: {} });
    const gap = (g: number, e = noEdit()) => kitchenGap(rs(g), planSlips(f, p, rs(g), { ...e, skip: {} }).need, asDrafts(p, planSlips(f, p, rs(g), e).d));
    expect(gap(540)).toEqual({ 'l|md': { need: 1, lack: 0, left: 0 }, 'san|do': { need: 180, lack: 0, left: 360 } });
    // Dư số lẻ: giao luôn phần dư thì hết dư, kể cả giao cho nơi không cần thêm (Tùng 28/12 17:03)
    expect(gap(181.4)['san|do'].left).toBe(1.4);
    expect(gap(181.4, { ...noEdit(), qty: { A: { 'san|do': 181.4 } } })['san|do']).toMatchObject({ lack: 0, left: 0 });
    expect(gap(181, { ...noEdit(), qty: { B: { 'san|do': 1 } } })['san|do'].left).toBe(0);
    // Tự bớt lượng giao thì phần bớt hiện thành dư; nơi để giao sau thì phần của nơi đó không tính là dư
    expect(gap(180, { ...noEdit(), qty: { A: { 'san|do': 150 } } })['san|do'].left).toBe(30);
    expect(gap(180, { ...noEdit(), skip: { A: true } })['san|do']).toEqual({ need: 180, lack: 0, left: 0 });
    expect(gap(100)['san|do']).toEqual({ need: 180, lack: 80, left: 0 });
    expect(atBranch(f, p, 'B')).toEqual({ 'san|do': { need: 240, have: 800 } });
    expect(atBranch(f, p, 'A')).toEqual({});
    expect(cupCheck(f, p, 'B', rs(540), {}).rows).toMatchObject([{ cup: 0, made: 4, plan: 4 }]);
    // Tự gõ bớt lượng thì số cần vẫn giữ, không giảm theo
    expect(planSlips(f, p, rs(540), { ...noEdit(), qty: { A: { 'san|do': 30 } } }).need.A['san|do']).toBe(180);
  });
  it('bột giao kèm: có trong phiếu theo kế hoạch, cả nơi không có ly nào; số điền sẵn không quá kho bếp', () => {
    const f = flow({ powders: [{ id: 'mc', name: 'Matcha', g: 3, products: ['stt'] }], others: [{ id: 'mc', name: 'Matcha', unit: 'g', grp: 'additive', ratio: 1, qty: 500 }] }), d = newDraft(f);
    d.form = { A: 'gram', B: 'gram' }; d.cups = { A: { stt: 20 }, B: {} }; d.pack = { A: { mc: 60 }, B: { mc: 40 } };
    const p = asPlan(f, d, { lines: [...planLike(f, d).lines, ...(['A', 'B'] as const).filter((o) => !planLike(f, d).lines.some((l) => l.outlet_id === o && l.item_id === 'mc')).map((o) => ({ outlet_id: o, item_id: 'mc', raw_id: null, qty: d.pack[o].mc }))] });
    const rs: Row[] = [{ key: 'i|mc', g: 'raw', sub: 0, name: 'mc', short: 'mc', unit: 'g', have: 500 }];
    expect(planOutlets(p).sort()).toEqual(['A', 'B']);
    expect(planSlips(f, p, rs, noEdit()).d).toMatchObject({ A: { 'i|mc': 60 }, B: { 'i|mc': 40 } });
    expect(planCheck(f, p, 'B', rs, {})).toMatchObject([{ key: 'i|mc', name: 'Matcha', plan: 40, lack: 40 }]);
    expect(notSent(f, p)).toContain('B');
    // Kế hoạch 20 ly × 3 g = 60; 7 ngày bán 3 ly × 3 g = 63: lấy số lớn, làm tròn lên hàng chục
    expect(powderSuggest(f, d, f.outlets[0], f.powders[0])).toBe(70);
    expect(powderSuggest({ ...f, others: [{ ...f.others[0], qty: 25 }] }, d, f.outlets[0], f.powders[0])).toBe(25);
  });
  it('bước Chế biến ghi rõ cách làm từng loại', () => {
    const l = [it_('Mè đen', 0.95, { final: 'rang', ready_label: 'đã rang' }), it_('Đậu đỏ', 1.6, { needs_soak: true }), it_('Bắp', 1, { needs_boil: true, final: 'tach' })];
    expect(l.map((i) => `${withHow(i)} [${cookBtn(i)}]`)).toEqual(['Mè đen (rang) [Rang]', 'Đậu đỏ (hấp) [Nấu]', 'Bắp (tách hạt) [Tách hạt]']);
  });
  it('giao bằng nguyên liệu thay cho ly: điền đủ gam, không quá kho; giao xong thì kế hoạch không đòi làm lại', () => {
    const f0 = flow(), d = newDraft(f0); d.form = { A: 'cup', B: 'cup' }; d.cups = { A: { md: 5 }, B: {} };
    const f = { ...f0, items: f0.items.map((i) => ({ ...i, ready: 1000, lots: [{ exp: '2027-02-07', qty: 1000 }] })) }, p = asPlan(f, d), rs: Row[] = [{ key: 'san|do', g: 'done', sub: 0, name: 'do', short: 'do', unit: 'g', have: 1000, raw_id: 'do' }];
    const pour = { ...f, products: f.products.map((x) => (x.id === 'md' ? { ...x, fresh: 3 } : x)) }, cup: Row = { ...rows[0], have: 3 };
    expect(planSlips(pour, p, [cup, ...rs], noEdit()).d.A).toEqual({ 'l|md': 3, 'san|do': 120 });
    expect(planSlips(f, p, [{ ...rs[0], have: 100 }], noEdit()).d.A).toEqual({ 'san|do': 100 });
    expect(notSent(f, p)).toEqual(['A']);
    const q = { ...p, sent: [{ outlet_id: 'A', item_id: 'do.s', product_id: null, raw_id: 'do', qty: 300, got: 0 }] };
    expect(notSent(f, q)).toEqual([]);
    const z = { ...q, gram_cups: gramCups(f, q) };
    expect(z.gram_cups).toEqual([{ outlet_id: 'A', product_id: 'md', cups: 5 }]);
    expect([allocate(f, [z]).P.cups[0].todo, allocate(f, [z]).P.items.find((x) => x.id === 'do')!.ready]).toEqual([0, 0]);
  });
  it('thứ tự làm: ngâm rồi hấp, ngâm rồi rang, ngâm vớt ra, luộc, rồi loại không sơ chế', () => {
    const l = [it_('bi', 0.72), it_('bap', 1, { needs_boil: true, final: 'tach' }), it_('dieu', 1.3, { needs_soak: true, soak_only: true }), it_('lut', 0.92, { needs_soak: true, final: 'rang' }), it_('do', 1.6, { needs_soak: true }), it_('den', 2.2, { needs_soak: true })];
    expect(inOrder(l).map((i) => i.id)).toEqual(['do', 'den', 'lut', 'dieu', 'bap', 'bi']);
  });
  it('bắp lấy theo trái, luộc là sơ chế; phần vừa sơ chế tách khỏi phần có sẵn', () => {
    const b = it_('bap', 1, { needs_boil: true, final: 'tach', piece_g: 150, soaked: 750, soaks: [{ id: 's', left: 450, at: '2027-02-04T01:00:00Z', plan_id: 'P' }] });
    expect([hasPre(b), toUnit(b, 460, true), toGram(b, 3), toUnit(it_('do', 1.6), 460)]).toEqual([true, 4, 450, 460]);
    expect(prepSplit(flow(), b, 'P')).toEqual({ all: 750, fresh: 450, old: 300 });
  });
  it('tổng hợp: có, chia ly, còn lại, thừa thiếu so với kế hoạch', () => {
    const f = flow({ done: { soaks: [], splits: [], weighs: [{ id: 'w', raw_id: 'do', qty: 200, out: 310, soaked: true, one: true, skipped: false, at: '', by: '', plan_id: 'P' }] } }, { do: { ready: 350, lots: [{ exp: '2027-02-07', qty: 350 }] } });
    const d = newDraft(f); d.form = { A: 'cup', B: 'cup' }; d.cups = { A: { md: 6 }, B: {} };
    const p = asPlan(f, d), r = wrapRows(f, p, allocate(f, [p]).P, { md: 5 }).find((x) => x.id === 'do')!;
    expect([r.brought, r.got, r.pre, r.cut, r.left, r.diff]).toEqual([200, 310, 40, 300, 50, -10]);
    // Đậu phộng, bột thiếu cũng không hiện ở Chế biến
    // … và không bắt giảm số ly (Tùng 28/12 14:31)
    const g = { ...f, others: [{ id: 'dp', name: 'Đậu phộng', unit: 'g', grp: 'main', ratio: 1, qty: 0 }], products: f.products.map((x) => ({ ...x, recipe: [...x.recipe, { id: 'dp', g: 20 }] })) };
    expect(wrapRows(g, p, allocate(g, [p]).P, { md: 5 }).map((x) => x.id)).not.toContain('dp');
    expect(splitUse(g, { md: 5 }).map((x) => x.id)).toEqual(['do']);
    expect(fitCups(g, [{ product_id: 'md', n: 5 }])[0].n).toBe(5);
  });
  it('lịch sử: kế hoạch kiểu nào sửa bằng màn kiểu đó', () => {
    expect(planState({ id: 'x', status: 'open', for_date: D }, true)).toEqual({ label: 'Đang chạy', on: true, edit: '/bep/ke-hoach' });
    expect(planState({ id: 'x', status: 'done', for_date: D }, true)).toMatchObject({ label: 'Đã hoàn thành', edit: null });
    expect(planState({ id: 'x', status: 'active' }, false)).toMatchObject({ label: 'Đang chạy', edit: '/bep/ke-hoach?sua=x' });
    expect(planState({ id: 'x', status: 'active' }, true).edit).toBeNull();
  });
  it('chi nhánh còn đủ một loại thì phiếu nói rõ không giao loại đó và vì sao', () => {
    const f = flow(); f.outlets[0].ready = { dieu: 964 };
    const d = { ...newDraft(f), cups: { A: { stt: 2 } }, form: { A: 'gram' as const } };
    expect(heldRows(f, d, f.outlets[0])).toMatchObject([{ raw_id: 'dieu', need: 40, give: 0 }]);
    expect(gramRows(f, d, f.outlets[0]).filter((r) => r.give > 0).map((r) => r.raw_id)).toEqual(['bi']);
  });
  it('rớt mạng lúc gửi thì không nói chắc là chưa ghi; máy chủ từ chối thì nói chưa', () => {
    expect(flowErrorText('Chưa gửi phiếu nào', { message: 'TypeError: Failed to fetch' }, 'Gửi')).toMatch(/chưa biết đã lưu hay chưa/);
    expect(flowErrorText('Chưa gửi phiếu nào', { message: 'Giao nhiều hơn kho', code: 'P0001' }, 'Gửi')).toBe('Chưa gửi phiếu nào: Giao nhiều hơn kho');
  });
});
