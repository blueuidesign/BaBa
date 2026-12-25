import { describe, expect, it, vi } from 'vitest';
vi.mock('../supabase', () => ({ supabase: { rpc: vi.fn() }, errorText: (e: { message?: string }) => e.message || '' }));
import { agoText, allocate, byRatio, canCup, cupTodos, draftWork, flowErrorText, gramRows, heldRows, livePlans, lockPayload, newDraft, offBy, planLike, planProducts, rawFor, shareCups, soakTimes, splitPlan, suggestCups, supplySuggest, surplusDraft, type Flow, type FlowItem, type FlowPlan } from '../flow';
import { fillFromPlan, overStock, prepNext, toLines, type Drafts, type Row } from '../flowTransfer';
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
const D = '2027-02-05';
const asPlan = (f: Flow, d: ReturnType<typeof newDraft>, x: Partial<FlowPlan> = {}): FlowPlan => ({ ...planLike(f, d), id: 'P', days: d.days, at: f.now, by: 'x', ...x } as FlowPlan);

describe('kế hoạch nấu-giao', () => {
  it('số ly gợi ý = bán trung bình × số ngày, trừ ly đang có; sổ âm coi như 0', () => {
    expect([suggestCups(3, 2, 1), suggestCups(3, 2, 9), suggestCups(3, 2, -5)]).toEqual([5, 0, 6]);
    expect(newDraft(flow(), D).cups).toEqual({ A: { md: 5, stt: 6 }, B: { md: 4, stt: 4 } });
  });
  it('giao theo ly chỉ khi mọi loại phải nấu trong món đều từ bếp', () => {
    const f = flow(), [a, b] = f.outlets, [md, stt] = f.products;
    expect([canCup(f, a, md), canCup(f, a, stt), canCup(f, b, md), canCup(f, b, stt)]).toEqual([true, true, true, false]);
    expect(planProducts(f, { ...b, src: { do: 'self', bi: 'self', dieu: 'self' } })).toEqual([]);
  });
  it('món có loại chi nhánh tự làm: kế hoạch chỉ giao gam loại từ bếp, không giao hàng gốc', () => {
    const f = flow(), d = newDraft(f, D); d.form = { A: 'cup', B: 'cup' };
    expect(gramRows(f, d, f.outlets[1]).filter((r) => r.give > 0).map((r) => [r.raw_id, r.give])).toEqual([['bi', 240]]);
  });
  it('việc còn lại của kế hoạch: loại ngâm dở vừa phải ngâm thêm vừa nấu được phần đã ngâm; loại không ngâm nấu ngay', () => {
    const f = flow({}, { do: { soaked: 100 } }), p = asPlan(f, newDraft(f, D)), n = prepNext({ ...f, plans: [p] }, p);
    expect(n.soak.map((w) => w.id).sort()).toEqual(['dieu', 'do']);
    expect(n.cook.map((w) => w.id).sort()).toEqual(['bi', 'do']);
    const g = flow({}, { do: { raw: 0, soaked: 5000 }, dieu: { ready: 9000, lots: [{ exp: '2027-02-07', qty: 9000 }] }, bi: { ready: 9000, lots: [{ exp: '2027-02-07', qty: 9000 }] } }), q = asPlan(g, newDraft(g, D)), m = prepNext({ ...g, plans: [q] }, q);
    expect([m.soak.length, m.cook.map((w) => w.id)]).toEqual([0, ['do']]);
  });
  it('chia ly theo chi nhánh: ly để dành cho nơi nào tính cho nơi đó, phần chung chia theo số còn thiếu; phiếu giao điền theo đó', () => {
    const f0 = flow(), d = newDraft(f0, D); d.form = { A: 'cup', B: 'cup' }; // đỏ: A 5, B 4
    const f = { ...f0, products: f0.products.map((p) => (p.id === 'md' ? { ...p, fresh: 5, lots: [{ exp: '2027-02-07', qty: 5 }] } : p)) };
    const p = asPlan(f, d, { split_out: [{ outlet_id: 'B', product_id: 'md', cups: 4 }] }), w = allocate(f, [p]).P;
    expect(cupTodos(p, w).filter((x) => x.product_id === 'md').map((x) => [x.outlet_id, x.todo])).toEqual([['A', 4], ['B', 0]]);
    expect(shareCups(f, p).find((x) => x.product_id === 'md')!.rows.map((x) => x.give)).toEqual([1, 4]);
    const q = { ...p, sent: [{ outlet_id: 'B', item_id: 'x', product_id: 'md', raw_id: null, qty: 4, got: 0 }] }, g = { ...f, products: f.products.map((z) => (z.id === 'md' ? { ...z, fresh: 1, lots: [{ exp: '2027-02-07', qty: 1 }] } : z)) };
    expect(cupTodos(q, allocate(g, [q]).P).filter((x) => x.product_id === 'md').map((x) => x.todo)).toEqual([4, 0]);
  });
  it('gốc phải lấy = gam sẵn dùng ÷ tỷ lệ, làm tròn lên; phần có sẵn, đang ngâm, đang nấu đều được trừ', () => {
    expect(rawFor(660, 1.6)).toBe(413);
    const f = flow({ cooking: [{ id: 'c', raw_id: 'do', qty: 100, soaked: true, at: '', by: '', plan_id: null }] }, { do: { ready: 60, lots: [{ exp: '2027-02-07', qty: 60 }], soaked: 100 } });
    const w = draftWork(f, newDraft(f, D)).items.find((x) => x.id === 'do')!; // 9 ly × 60 = 540
    expect([w.total, w.ready, w.cooking, w.soaked, w.more, w.raw]).toEqual([540, 60, 160, 160, 160, 100]);
  });
  it('một mẻ ngâm được bao lâu: ngâm trước lấy trước, bỏ lần đã hoàn tác, ghi bù thì theo giờ ngâm thật', () => {
    expect([agoText(0), agoText(59 * 60_000), agoText(8 * 3600_000), agoText(8.5 * 3600_000)]).toEqual(['0 phút', '59 phút', '8 giờ', '8 giờ 30 phút']);
    const e = (seq: number, tbl: string, ref: string, h: number, qty: number, active = true) => ({ seq, tbl, ref, at: new Date(Date.UTC(2027, 1, 4, h)).toISOString(), moves: [{ state: 'ngam', qty }], info: { active } });
    const H = 3600_000, r = soakTimes([e(6, 'cook_batches', 'n2', 20, -50), e(1, 'soak_batches', 'a', 1, 100), e(2, 'soak_batches', 'x', 2, 500, false), e(3, 'soak_batches', 'x', 2, -500, false), e(4, 'soak_batches', 'b', 5, 100), e(5, 'cook_batches', 'n1', 10, -150)], { b: new Date(Date.UTC(2027, 1, 4, 4)).toISOString() });
    expect(r).toEqual({ 5: { from: 6 * H, to: 9 * H }, 6: { from: 16 * H, to: 16 * H } });
    // hạt có trước 14 ngày lịch sử: không đoán
    expect(soakTimes([e(1, 'cook_batches', 'n', 5, -10)])).toEqual({});
  });
  it('hai kế hoạch không cùng nhận một phần hàng có sẵn', () => {
    const f = flow({}, { bi: { ready: 600, lots: [{ exp: '2027-02-08', qty: 600 }] } });
    const p1 = asPlan(f, { ...newDraft(f, D), form: {} }), p2 = { ...asPlan(f, newDraft(f, '2027-02-06')), id: 'Q', for_date: '2027-02-06' };
    const w = allocate(f, [p1, p2]), r = (id: string) => w[id].items.find((x) => x.id === 'bi')!.ready;
    expect(r('P') + r('Q')).toBeLessThanOrEqual(600);
    expect(r('P')).toBe(600);
  });
  it('bếp còn đồ đã nấu: giao hết nếu bán kịp, chọn được chỉ giao phần cần', () => {
    const f = flow({}, { bi: { ready: 900, lots: [{ exp: '2027-02-07', qty: 900 }] } }), d = newDraft(f, D), r = surplusDraft(f, d);
    expect(r.rows[0]).toMatchObject({ id: 'bi', have: 900, need: 600 });
    expect(r.rows[0].give).toBeGreaterThan(600);
    expect(surplusDraft(f, d, { bi: 'need' }).rows[0].give).toBe(600);
    expect(d.cups.A.stt).toBe(6); // không sửa bản gốc
  });
  it('cân lệch: đúng 20% chưa hỏi, quá thì hỏi', () => { expect([offBy(720, 600, 20), offBy(721, 600, 20), offBy(480, 600, 20), offBy(479, 600, 20), offBy(5, 0, 20)]).toEqual([false, true, false, true, false]); });
  it('chia ly tới đúng số hàng có', () => { const f = flow({}, { bi: { ready: 300 }, dieu: { ready: 70 } }); expect(splitPlan(f, [{ product_id: 'stt', todo: 6 }])[0]).toMatchObject({ can: 3 }); });
  it('chia theo tỷ lệ: tổng luôn khớp', () => { for (const n of [0, 1, 7, 12]) expect(byRatio(n, [6, 4, 3]).reduce((a, b) => a + b, 0)).toBe(n); expect(byRatio(12, [6, 4])).toEqual([7, 5]); });
  it('vật tư: gợi ý đủ 7 ngày, làm tròn lên chục; sổ âm tính như 0', () => { expect([supplySuggest(10, 12, 7), supplySuggest(10, -5, 7), supplySuggest(10, 100, 7)]).toEqual([60, 70, 0]); });
  it('gói gửi lên máy chủ mang theo kế hoạch đang thấy để máy chủ chặn ghi đè', () => {
    const f = flow(), d = newDraft(f, D), p = asPlan(f, d), g = { ...f, plans: [p] };
    expect(lockPayload(g, { ...d, id: 'P' }, 'K', 'c1')).toMatchObject({ outlet_id: 'K', for_date: D, client_id: 'c1', expected_plan: 'P' });
    expect(livePlans({ ...g, today: '2027-02-06' })).toEqual([]);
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
    const d = newDraft(f, D); d.form = { A: 'cup', B: 'cup' }; d.cups = { A: { md: 5 }, B: { md: 5, stt: 4 } };
    const p = asPlan(f, d), q = fillFromPlan(f, p, rows);
    expect(q.A['l|md'] + q.B['l|md']).toBe(8);
    expect(q.B['san|bi']).toBe(100);
    expect(overStock(rows, dr(q.A, q.B))).toEqual([]);
    expect(shareCups(f, p)[0].rows.reduce((a, r) => a + r.give, 0)).toBe(8);
  });
  it('lịch sử: kế hoạch kiểu nào sửa bằng màn kiểu đó', () => {
    expect(planState({ id: 'x', status: 'open', for_date: D }, D, true)).toEqual({ label: 'Đang chạy', on: true, edit: `/bep/ke-hoach?ngay=${D}` });
    expect(planState({ id: 'x', status: 'open', for_date: D }, '2027-02-06', true)).toMatchObject({ label: 'Đã qua', edit: null });
    expect(planState({ id: 'x', status: 'active' }, D, false)).toMatchObject({ label: 'Đang chạy', edit: '/bep/ke-hoach?sua=x' });
    expect(planState({ id: 'x', status: 'active' }, D, true).edit).toBeNull();
  });
  it('chi nhánh còn đủ một loại thì phiếu nói rõ không giao loại đó và vì sao', () => {
    const f = flow(); f.outlets[0].ready = { dieu: 964 };
    const d = { ...newDraft(f, D), cups: { A: { stt: 2 } }, form: { A: 'gram' as const } };
    expect(heldRows(f, d, f.outlets[0])).toMatchObject([{ raw_id: 'dieu', need: 40, give: 0 }]);
    expect(gramRows(f, d, f.outlets[0]).filter((r) => r.give > 0).map((r) => r.raw_id)).toEqual(['bi']);
  });
  it('rớt mạng lúc gửi thì không nói chắc là chưa ghi; máy chủ từ chối thì nói chưa', () => {
    expect(flowErrorText('Chưa gửi phiếu nào', { message: 'TypeError: Failed to fetch' }, 'Gửi')).toMatch(/chưa biết đã lưu hay chưa/);
    expect(flowErrorText('Chưa gửi phiếu nào', { message: 'Giao nhiều hơn kho', code: 'P0001' }, 'Gửi')).toBe('Chưa gửi phiếu nào: Giao nhiều hơn kho');
  });
});
