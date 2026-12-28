import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../supabase', () => ({ supabase: { rpc: vi.fn() }, errorText: String }));
import { newDraft, type Flow } from '../flow';
import { clearPlanDraft, loadPlanDraft, planKey, savePlanDraft } from '../planDraft';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const D = '2027-02-04', K = planKey('u', 'bep');
const flow = (b: 'self' | 'kitchen', plans: unknown[] = []) => ({
  on: true, kitchen: true, today: '2027-02-04', now: '2027-02-04T09:00:00Z', set: { plan_days: 2 }, plans, items: [{ id: 'do' }, { id: 'bi' }],
  products: [{ id: 'md', recipe: [{ id: 'do', g: 60 }] }, { id: 'bn', recipe: [{ id: 'bi', g: 60 }] }],
  outlets: [{ id: 'A', src: { do: 'kitchen', bi: 'self' }, products: [{ id: 'md', avg: 3, cups: 0 }, { id: 'bn', avg: 1, cups: 0 }] }, { id: 'B', src: { do: b, bi: b }, products: [{ id: 'md', avg: 2, cups: 0 }, { id: 'bn', avg: 1, cups: 0 }] }]
}) as unknown as Flow;
const kept = (f: Flow) => { const d = newDraft(f); d.cups.A.md = 11; return { draft: d, added: [], sur: null, seen: { bot: true }, outlet: 'A', at: Date.parse('2027-02-04T08:00:00Z') }; };

describe('giữ số đang nhập ở kế hoạch', () => {
  let s: ReturnType<typeof mem>;
  beforeEach(() => { s = mem(); });
  it('rời màn rồi quay lại: số đã gõ còn nguyên; người khác, đã xóa thì không thấy', () => {
    const f = flow('self'); savePlanDraft(K, kept(f), s);
    expect(loadPlanDraft(K, f, s)).toMatchObject({ draft: { cups: { A: { md: 11 }, B: {} } }, seen: { bot: true }, outlet: 'A' });
    expect(loadPlanDraft(planKey('v', 'bep'), f, s)).toBeNull();
    clearPlanDraft(K, s); expect(loadPlanDraft(K, f, s)).toBeNull();
  });
  it('chi nhánh vừa đổi sang Từ bếp thì có số gợi ý, số đã gõ của nơi khác giữ nguyên; đổi về Tự nấu thì bỏ', () => {
    savePlanDraft(K, kept(flow('self')), s);
    const d = loadPlanDraft(K, flow('kitchen'), s)!.draft;
    expect(d.cups).toEqual({ A: { md: 11 }, B: { md: 4, bn: 2 } });
    expect(d.form.B).toBe('cup');
    savePlanDraft(K, { ...kept(flow('kitchen')) }, s);
    expect(loadPlanDraft(K, flow('self'), s)!.draft.cups.B).toEqual({});
  });
  it('máy khác đã chốt kế hoạch thì bỏ bản đang giữ; để quá 3 ngày cũng bỏ; bản kiểu cũ theo ngày thì tự dọn', () => {
    savePlanDraft(K, kept(flow('self')), s);
    expect(loadPlanDraft(K, flow('self', [{ id: 'P', for_date: D, cups: [], lines: [] }]), s)).toBeNull();
    const old = `${K}:2027-02-01`; savePlanDraft(old, kept(flow('self')), s); savePlanDraft(K, kept(flow('self')), s);
    loadPlanDraft(K, flow('self'), s); expect(s.getItem(old)).toBeNull(); expect(s.getItem(K)).not.toBeNull();
    savePlanDraft(K, { ...kept(flow('self')), at: Date.parse('2027-01-31T08:00:00Z') }, s); expect(loadPlanDraft(K, flow('self'), s)).toBeNull();
  });
});
