import { newDraft, openPlan, planProducts, type Draft, type Flow, type Surplus, type SurplusMode } from './flow';

/**
 * Giữ số đang nhập ở Kế hoạch nấu-giao trên máy (Tùng 25/12/2026 16:06): đi Nhập hàng, Cài đặt rồi quay lại không phải gõ lại.
 * Chỉ giữ khi người dùng đã sửa số; số gợi ý chưa sửa thì luôn tính lại theo mức bán mới nhất.
 */
export type PlanDraft = {
  draft: Draft; added: Surplus[]; sur: { base: Draft; modes: Record<string, SurplusMode> } | null; seen: Record<string, boolean>; outlet: string | null; at: number;
};
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const PRE = 'kho-baba-plan:';
const store = (): Store | null => { try { return localStorage; } catch { return null; } };
export const planKey = (user: string, outlet: string) => `${PRE}${user}:${outlet}`;
/** Bản nhập dở để quá lâu thì mức bán đã khác, lấy số gợi ý mới. */
const KEEP = 3 * 86400_000;

export function savePlanDraft(key: string, d: PlanDraft, s: Store | null = store()) { try { s?.setItem(key, JSON.stringify(d)); } catch { /* máy hết chỗ: vẫn nhập tiếp được, chỉ không giữ */ } }
export function clearPlanDraft(key: string, s: Store | null = store()) { try { s?.removeItem(key); } catch { /* bỏ qua */ } }

/** Bản đang giữ; máy khác đã chốt, đã hoàn thành kế hoạch đó thì bỏ. Dọn luôn bản để quá 3 ngày và bản kiểu cũ gắn theo ngày. */
export function loadPlanDraft(key: string, f: Flow, s: Store | null = store()): PlanDraft | null {
  try {
    if (!s) return null;
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i)!);
    for (const k of keys) if (k.startsWith(PRE) && /:\d{4}-\d\d-\d\d$/.test(k)) s.removeItem(k);
    const d = JSON.parse(s.getItem(key) || 'null') as PlanDraft | null;
    if (!d) return null;
    if ((d.draft.id || null) !== (openPlan(f)?.id || null) || Date.parse(f.now) - d.at > KEEP) { s.removeItem(key); return null; }
    return { ...d, draft: fitDraft(f, d.draft) };
  } catch { return null; }
}

/** Cài đặt nguồn, thực đơn có thể đã đổi trong lúc rời màn: món mới hiện thì lấy số gợi ý, món không còn thì bỏ. */
export function fitDraft(f: Flow, d: Draft): Draft {
  const fresh = newDraft(f, d.days);
  const cups = Object.fromEntries(f.outlets.map((o) => [o.id, Object.fromEntries(planProducts(f, o).map((p) => [p.id, d.cups[o.id]?.[p.id] ?? fresh.cups[o.id]?.[p.id] ?? 0]))]));
  return { ...d, cups, form: Object.fromEntries(f.outlets.map((o) => [o.id, (Object.keys(d.cups[o.id] || {}).length && d.form[o.id]) || fresh.form[o.id] || 'gram'])) };
}
