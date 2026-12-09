import { describe, expect, it } from 'vitest';
import { cookRatio, parseWeight, ratioLabel, sellUntil } from '../cookBatch';

describe('mẻ nấu', () => {
  it('đọc số cân: nhận dấu phẩy, từ chối trống, chữ, số âm, số 0', () => {
    expect(parseWeight('600')).toBe(600);
    expect(parseWeight(' 12,5 ')).toBe(12.5);
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
    expect(parseWeight('-5')).toBeNull();
    expect(parseWeight('0')).toBeNull();
  });
  it('tỷ lệ nấu là cân sau chia cân trước (cùng con số với t_30_me_nau.sql)', () => {
    expect(cookRatio(600, 690)).toBe(1.15);
    expect(cookRatio(1000, 1100)).toBe(1.1);
    expect(ratioLabel(1.15)).toBe('1 : 1,15');
  });
  it('nấu hôm nay bán hết ngày kia, kể cả khi sang tháng', () => {
    expect(sellUntil('2026-12-08', 2)).toBe('2026-12-10');
    expect(sellUntil('2026-12-31', 2)).toBe('2027-01-02');
  });
});

import { planProgress, rowState, type PlanRow } from '../cookBatch';
describe('mẻ nấu theo kế hoạch', () => {
  const row = (o: Partial<PlanRow>) => ({ raw_id: 'r', cooked_id: 'c', name: 'Đậu đen', unit: 'g', deliver_qty: 585, need_qty: 585, raw_on_hand: 2000, cooked_on_hand: 0, cooked_on: null, raw_done: 0, cooked_done: 0, cooking: null, done_at: null, ...o }) as PlanRow;
  it('ba trạng thái theo thiết kế: chưa nấu, đang nấu, xong; bếp có sẵn đủ thì không cần nấu', () => {
    expect(rowState(row({}))).toBe('todo');
    expect(rowState(row({ cooking: { id: 'b', raw_qty: 270, at: '' }, raw_done: 270 }))).toBe('cooking');
    expect(rowState(row({ raw_done: 270, cooked_done: 595 }))).toBe('done');
    expect(rowState(row({ need_qty: 0 }))).toBe('none');
  });
  it('tiến độ chỉ đếm loại phải nấu', () => {
    const rows = [row({ raw_done: 270, cooked_done: 595 }), row({ cooking: { id: 'b', raw_qty: 100, at: '' } }), row({}), row({ need_qty: 0 })];
    expect(planProgress(rows)).toEqual({ total: 3, done: 1, cooking: 1 });
  });
});

import { kitchenSteps, per100, shareBlocks, shareDefaults, shareQty, shareRest, type ActivePlan } from '../cookBatch';
describe('chia hàng và việc của bếp', () => {
  const line = (id: string, name: string, qty: number, on: number, cooked = true) => ({ ingredient_id: id, name, unit: 'g', qty, cooked, kitchen_on_hand: on });
  const plan = (o: Partial<ActivePlan> = {}): ActivePlan => ({ id: 'p', created_at: '2026-12-08T08:00:00Z', by: 'Hà', date: '2026-12-08', days: 3, cups: 18,
    rows: [{ raw_id: 'r', cooked_id: 'hn', name: 'Hạnh nhân', unit: 'g', deliver_qty: 495, need_qty: 495, raw_on_hand: 0, cooked_on_hand: 480, cooked_on: '2026-12-08', raw_done: 400, cooked_done: 480, cooking: null, done_at: 'x' }],
    outlets: [
      { id: 'tp', name: 'Tân Phú', cups: 9, products: [], transfer: null, lines: [line('hn', 'Hạnh nhân', 90, 480), line('ca', 'Bột cacao', 45, 500, false)] },
      { id: 'pvh', name: 'Phan Văn Hớn', cups: 9, products: [], transfer: null, lines: [line('hn', 'Hạnh nhân', 405, 480)] }], ...o });
  it('gom túi theo mặt hàng, đồ đã nấu đứng trước bột; số nấu được lấy từ mẻ của kế hoạch', () => {
    const b = shareBlocks(plan());
    expect(b.map((x) => [x.name, x.made, x.rows.map((r) => r.need)])).toEqual([['Hạnh nhân', 480, [90, 405]], ['Bột cacao', 0, [45]]]);
  });
  it('nấu ra không đủ: app giảm túi tới sau, còn lại ở bếp về 0 (ví dụ ở thiết kế BC05); bếp gõ số khác thì theo số gõ', () => {
    const b = shareBlocks(plan())[0];
    const defs = shareDefaults(shareBlocks(plan()));
    expect([defs['tp|hn'], defs['pvh|hn'], defs['tp|ca']]).toEqual([90, 390, 45]);
    expect(shareRest(b, {}, defs)).toBe(0);
    expect(shareQty({ 'pvh|hn': '405' }, defs, 'pvh', 'hn')).toBe(405);
    expect(shareRest(b, { 'pvh|hn': '405' }, defs)).toBe(-15);
    expect(shareQty({ 'pvh|hn': '' }, defs, 'pvh', 'hn')).toBe(0);
  });
  it('tỷ lệ ghi theo 100 g gốc', () => expect(per100(270, 595)).toBe(220));
  it('việc của bếp: chưa có kế hoạch thì tới lượt lên kế hoạch; nấu xong thì tới lượt chia hàng; lập đủ phiếu thì sang vòng mới', () => {
    const now = (p: ActivePlan | null, returns: { from_name: string; lines: unknown[] }[] = []) => kitchenSteps({ plan: p, returns, returnTo: '/giao-hang' }).find((x) => x.state === 'now' && x.key !== 'return')?.key;
    expect(now(null)).toBe('plan');
    // Có phiếu trả về: dòng nhận hàng nổi lên (state now) nhưng vẫn nằm cuối; không có thì mờ (Tùng 09/12 16:01)
    const withRet = kitchenSteps({ plan: null, returns: [{ from_name: 'Tân Phú', lines: [1, 2] }], returnTo: '/giao-hang' });
    expect(withRet.at(-1)).toMatchObject({ key: 'return', state: 'now' });
    expect(kitchenSteps({ plan: null, returns: [], returnTo: '/giao-hang' }).at(-1)).toMatchObject({ key: 'return', state: 'none' });
    expect(kitchenSteps({ plan: null, returns: [], returnTo: '/giao-hang' }).map((x) => x.key)).toEqual(['plan', 'cook', 'share', 'return']);
    expect(now(plan())).toBe('share');
    expect(now(plan({ rows: [{ ...plan().rows[0], cooked_done: 0, done_at: null }] }))).toBe('cook');
    const t = { id: 't', code: 'PG-0812-01', state: 'sent' };
    expect(now(plan({ outlets: plan().outlets.map((o) => ({ ...o, transfer: t })) }))).toBe('plan');
  });
  it('dòng chi nhánh đã ghi cuối ngày chỉ để theo dõi: chưa ghi thì không chặn việc của bếp', () => {
    const st = kitchenSteps({ plan: null, returns: [], returnTo: '/giao-hang', branches: [{ name: 'Tân Phú', ended_at: null }, { name: 'Phan Văn Hớn', ended_at: '2026-12-08T06:05:00Z' }] });
    expect(st.find((x) => x.key === 'ended')).toMatchObject({ state: 'wait', sub: 'Tân Phú chưa ghi · Phan Văn Hớn 13:05' });
    expect(st.map((x) => x.key)).toEqual(['plan', 'cook', 'share', 'ended', 'return']);
    expect(st.find((x) => x.state === 'now')?.key).toBe('plan');
  });
});
