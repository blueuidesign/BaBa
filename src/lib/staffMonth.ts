import { supabase } from './supabase';
import type { AttRow } from './attendance';

/** Báo cáo một nhân viên trong tháng (thiết kế CC05, migration 0111). */
export type StaffMonth = {
  selling_days: number; shifts: number; cash_diff: number; cash_days: number; /** Tổng nhân viên đã bù (0201) */ cash_topup: number; weigh_over: number; weigh_vnd: number; /** 0218: ly chia sẵn thiếu khi kiểm */ cup_short: number; cup_vnd: number;
  out_of_stock: number; not_received: number; waste_bottles: number;
  events: { d: string; kind: string; at: string; title: string; sub: string | null; link: string }[];
};
const N = (x: unknown) => Number(x ?? 0);
export async function fetchStaffMonth(outletId: string, userId: string, from: string, to: string): Promise<StaffMonth> {
  const { data, error } = await supabase.rpc('fn_staff_month', { p_outlet: outletId, p_user: userId, p_from: from, p_to: to });
  if (error) throw error;
  const d = data as StaffMonth;
  return { ...d, selling_days: N(d.selling_days), shifts: N(d.shifts), cash_diff: N(d.cash_diff), cash_days: N(d.cash_days), cash_topup: N(d.cash_topup), weigh_over: N(d.weigh_over),
    weigh_vnd: N(d.weigh_vnd), cup_short: N(d.cup_short), cup_vnd: N(d.cup_vnd), out_of_stock: N(d.out_of_stock), not_received: N(d.not_received), waste_bottles: N(d.waste_bottles), events: d.events || [] };
}

export type StaffEvent = { d: string; at: string; title: string; sub: string | null; link: string | null };
/** Gộp việc đã ghi nhận: việc kho từ máy chủ, cộng chấm vào trễ, chấm ra trễ hoặc thiếu, ghi cuối ngày trễ hoặc chưa ghi từ bảng công. Mới nhất trước. */
export function staffEvents(rows: AttRow[], server: StaffMonth['events'], hm: (ts: string) => string): StaffEvent[] {
  const out: StaffEvent[] = server.map((e) => ({ d: e.d, at: e.at, title: e.title.charAt(0).toUpperCase() + e.title.slice(1), sub: e.sub, link: e.link }));
  for (const r of rows) {
    if (r.in_late && r.in_time) out.push({ d: r.business_date, at: r.in_time, title: `Chấm vào trễ ${r.in_time}`, sub: r.in_note ? `"${r.in_note}"` : null, link: null });
    if (r.out_missing) out.push({ d: r.business_date, at: '23:59', title: 'Chưa chấm ra', sub: r.no_credit ? 'Ngày này không tính công' : null, link: null });
    else if (r.out_late && r.out_time) out.push({ d: r.business_date, at: r.out_time, title: `Chấm ra trễ ${r.out_time}`, sub: null, link: null });
    if (r.day_end_missing) out.push({ d: r.business_date, at: '23:58', title: 'Chưa ghi cuối ngày', sub: null, link: null });
    else if (r.day_end_late && r.day_end_at) out.push({ d: r.business_date, at: '23:57', title: 'Ghi cuối ngày trễ', sub: `Ghi bù ${hm(r.day_end_at)}`, link: null });
  }
  return out.sort((a, b) => (a.d === b.d ? b.at.localeCompare(a.at) : b.d.localeCompare(a.d)));
}
/** Đếm số ngày đúng giờ theo ba mốc của bảng công */
export function onTime(rows: AttRow[]) {
  const worked = rows.filter((r) => !r.manual);
  return {
    days: worked.length,
    inOk: worked.filter((r) => !r.in_late).length,
    outOk: worked.filter((r) => !r.out_late && !r.out_missing).length,
    endOk: worked.filter((r) => !r.day_end_late && !r.day_end_missing).length
  };
}
