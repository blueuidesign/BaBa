import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../supabase', () => ({ supabase: { rpc: vi.fn() }, errorText: String }));
import { newDraft, type Flow } from '../flow';
import { clearPlanDraft, loadPlanDraft, planKey, savePlanDraft } from '../planDraft';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const D = '2027-02-05', K = planKey('u', 'bep', D);
const flow = (b: 'self' | 'kitchen', plans: unknown[] = []) => ({
  on: true, kitchen: true, today: '2027-02-04', now: '', set: { plan_days: 2 }, plans, items: [{ id: 'do' }, { id: 'bi' }],
  products: [{ id: 'md', recipe: [{ id: 'do', g: 60 }] }, { id: 'bn', recipe: [{ id: 'bi', g: 60 }] }],
  outlets: [{ id: 'A', src: { do: 'kitchen', bi: 'self' }, products: [{ id: 'md', avg: 3, cups: 0 }, { id: 'bn', avg: 1, cups: 0 }] }, { id: 'B', src: { do: b, bi: b }, products: [{ id: 'md', avg: 2, cups: 0 }, { id: 'bn', avg: 1, cups: 0 }] }]
}) as unknown as Flow;
const kept = (f: Flow) => { const d = newDraft(f, D); d.cups.A.md = 11; return { draft: d, added: [], sur: null, seen: { bot: true }, outlet: 'A', at: 1 }; };

describe('giữ số đang nhập ở kế hoạch', () => {
  let s: ReturnType<typeof mem>;
  beforeEach(() => { s = mem(); });
  it('rời màn rồi quay lại: số đã gõ còn nguyên; người khác, ngày khác, đã xóa thì không thấy', () => {
    const f = flow('self'); savePlanDraft(K, kept(f), s);
    expect(loadPlanDraft(K, f, D, s)).toMatchObject({ draft: { cups: { A: { md: 11 }, B: {} } }, seen: { bot: true }, outlet: 'A' });
    expect(loadPlanDraft(planKey('v', 'bep', D), f, D, s)).toBeNull();
    clearPlanDraft(K, s); expect(loadPlanDraft(K, f, D, s)).toBeNull();
  });
  it('chi nhánh vừa đổi sang Từ bếp thì có số gợi ý, số đã gõ của nơi khác giữ nguyên; đổi về Tự nấu thì bỏ', () => {
    savePlanDraft(K, kept(flow('self')), s);
    const d = loadPlanDraft(K, flow('kitchen'), D, s)!.draft;
    expect(d.cups).toEqual({ A: { md: 11 }, B: { md: 4, bn: 2 } });
    expect(d.form.B).toBe('cup');
    savePlanDraft(K, { ...kept(flow('kitchen')) }, s);
    expect(loadPlanDraft(K, flow('self'), D, s)!.draft.cups.B).toEqual({});
  });
  it('máy khác đã chốt kế hoạch ngày này thì bỏ bản đang giữ; ngày đã qua thì tự dọn', () => {
    savePlanDraft(K, kept(flow('self')), s);
    expect(loadPlanDraft(K, flow('self', [{ id: 'P', for_date: D, cups: [], lines: [] }]), D, s)).toBeNull();
    const old = planKey('u', 'bep', '2027-02-01'); savePlanDraft(old, kept(flow('self')), s); savePlanDraft(K, kept(flow('self')), s);
    loadPlanDraft(K, flow('self'), D, s); expect(s.getItem(old)).toBeNull(); expect(s.getItem(K)).not.toBeNull();
  });
});
