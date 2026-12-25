import type { CashGive } from './cashGive';
import type { CashHandover } from './cash';
import { supabase } from './supabase';
import { ddmm, timeHM } from './format';
import { saleTime, type OldCash } from './backdate';

/**
 * Kiểm tiền là bước đầu của Ghi cuối ngày (0210; Tùng 24/12 09:58, 10:07; thiết kế KF01–KF07).
 * Đếm xong mà máy khác ghi thêm vào két thì máy chủ không cho lưu; phần này tìm ra khoản nào để nói với người ghi.
 */
/** Một khoản làm đổi số lẽ ra trong hộp; vnd dương là thêm vào két, âm là lấy ra. */
export type CashEntry = { id: string; label: string; vnd: number };
/** Số người đếm đã thấy lúc bấm Tiếp ở Kiểm tiền. */
export type CashSeen = { expected: number; entries: CashEntry[] };

export async function fetchCashExpected(outletId: string, date: string): Promise<number> {
  const { data, error } = await supabase.rpc('fn_cash_expected', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return Number(data) || 0;
}

export function cashEntries(p: {
  open: number; orders: { id: string; seq_in_day: number; placed_at: string; total_vnd: number; payment_method: string | null; paid_on?: string | null; backdated?: boolean }[];
  /** 0219: đơn ngày trước khách trả tiền mặt hôm nay */ old?: OldCash[];
  tills: { name: string; amount_vnd: number }[]; gives: CashGive[]; openAt: string | null; taken: CashHandover[];
}): CashEntry[] {
  const seen = new Map<string, number>(); // khoản chi không có mã: hai khoản cùng tên, cùng tiền thì đánh số để không gộp
  return [
    ...(p.open ? [{ id: `open:${p.open}`, label: 'Tiền két đầu ca', vnd: p.open }] : []),
    ...p.orders.filter((o) => o.payment_method === 'cash' && !o.paid_on && o.total_vnd > 0).map((o) => ({ id: `order:${o.id}`, label: `${saleTime(o)} · Đơn số ${o.seq_in_day} tiền mặt`, vnd: o.total_vnd })),
    ...(p.old || []).map((o) => ({ id: `order:${o.id}`, label: `Đơn số ${o.seq_in_day} ngày ${ddmm(o.business_date)} trả tiền mặt`, vnd: o.total_vnd })),
    ...p.tills.map((x) => {
      const k = `exp:${x.name}:${x.amount_vnd}`, n = (seen.get(k) || 0) + 1;
      seen.set(k, n);
      return { id: `${k}:${n}`, label: `Khoản chi ${x.name}`, vnd: -x.amount_vnd };
    }),
    ...p.gives.filter((g) => g.state !== 'cancelled' && (!p.openAt || g.created_at > p.openAt)).map((g) => ({ id: `give:${g.id}`, label: `${timeHM(g.created_at)} · Chủ giao tiền mặt`, vnd: g.effective_vnd })),
    ...p.taken.map((h) => ({ id: `hand:${h.id}`, label: `${timeHM(h.created_at)} · Giao tiền cho chủ`, vnd: -h.declared_vnd }))
  ];
}

/** Khoản thêm, bớt, đổi số từ lúc đếm; vnd là phần két đổi. */
export function entryChanges(was: CashEntry[], now: CashEntry[]): CashEntry[] {
  const a = new Map(was.map((x) => [x.id, x])), b = new Map(now.map((x) => [x.id, x]));
  return [
    ...now.filter((x) => a.get(x.id)?.vnd !== x.vnd).map((x) => ({ ...x, vnd: x.vnd - (a.get(x.id)?.vnd || 0) })),
    ...was.filter((x) => !b.has(x.id)).map((x) => ({ ...x, label: `${x.label} (đã bỏ hoặc sửa)`, vnd: -x.vnd }))
  ];
}
