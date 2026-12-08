import { supabase } from './supabase';

/** Bàn giao tiền mặt (migration 0088, thiết kế TM01–TM09). */
export type CashEvent = { id: string; kind: 'received' | 'short' | 'over' | 'unreceived' | 'cancelled'; received_vnd: number | null; note: string | null; by_name: string | null; created_at: string };
export type CashState = 'pending' | 'skipped' | 'received' | 'short' | 'over' | 'unreceived' | 'cancelled';
export type CashHandover = {
  id: string; outlet_id: string; outlet_name: string; business_date: string;
  box_vnd: number; keep_vnd: number; declared_vnd: number; self_received: boolean; note: string | null;
  created_by: string | null; created_by_name: string | null; created_at: string;
  state: CashState; can_manage: boolean; events: CashEvent[];
};

export async function fetchCashHandovers(outletId: string | null, from: string | null, to: string | null = null): Promise<CashHandover[]> {
  const { data, error } = await supabase.rpc('fn_cash_handovers', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return (data as CashHandover[]) || [];
}

/** Chủ còn phải bấm nhận: nhân viên đã báo giao, hoặc chủ vừa đổi thành chưa nhận. */
export const isWaiting = (h: CashHandover) => h.state === 'pending' || h.state === 'unreceived';

/** Số chủ đã thực nhận ở trạng thái hiện tại; null khi chưa nhận. */
export function receivedOf(h: CashHandover): number | null {
  if (!['received', 'short', 'over'].includes(h.state)) return null;
  const last = [...h.events].reverse().find((e) => e.received_vnd != null);
  return last?.received_vnd ?? null;
}

/** Số giao khi biết tiền trong két và số để lại; số để lại không vượt quá tiền trong két. */
export function splitBox(box: number, keep: number) {
  const k = Math.max(0, Math.min(keep, box));
  return { keep: k, give: box - k };
}

export const STATE_LABEL: Record<CashState, string> = {
  pending: 'Chờ chủ nhận', skipped: 'Chưa giao', received: 'Đã nhận đủ', short: 'Nhận thiếu', over: 'Nhận thừa', unreceived: 'Chờ chủ nhận', cancelled: 'Đã hủy'
};
