import { supabase } from './supabase';
import { vnd } from './format';

/** Bàn giao tiền mặt (migration 0088, thiết kế TM01–TM09). */
export type CashEvent = { id: string; kind: 'received' | 'short' | 'over' | 'unreceived' | 'cancelled'; received_vnd: number | null; note: string | null; by_name: string | null; created_at: string };
export type CashState = 'pending' | 'skipped' | 'received' | 'short' | 'over' | 'unreceived' | 'cancelled';
export type CashHandover = {
  id: string; outlet_id: string; outlet_name: string; business_date: string;
  box_vnd: number; keep_vnd: number; declared_vnd: number; self_received: boolean; note: string | null;
  /** 0154: giao trước khi ghi cuối ngày (giữa ca); ghi ở bước Kiểm tiền vì quên ghi */ in_shift?: boolean; recorded_late?: boolean;
  /** 0155: ghi từ bước Bàn giao tiền: box_vnd = nhân viên đưa chủ, keep_vnd = chủ đưa lại, declared_vnd = chủ giữ */ handback?: boolean; box_avail_vnd?: number | null;
  /** 0205: đếm được, tiền nhân viên bù (box_vnd = hai số cộng lại), lẽ ra trong két, lý do thiếu; null ở lần giao cũ */ counted_vnd?: number | null; topup_vnd?: number; expected_vnd?: number | null; /** phần thiếu đã biết lúc kiểm tiền, nằm trong expected_vnd */ known_short_vnd?: number; short_reason?: string | null;
  created_by: string | null; created_by_name: string | null; created_at: string;
  state: CashState; can_manage: boolean; events: CashEvent[];
  /** 0173: bản sửa của lần giao nào (bản cũ hủy, giữ giờ gốc) */ edit_of?: string | null;
  /** 0216: bản giữ lại sau khi hủy lần bàn giao có tiền bù (đưa chủ 0): taken = nhân viên đã lấy lại, left = tiền bù vẫn trong két */ cancel_topup?: 'taken' | 'left' | null;
};

export async function fetchCashHandovers(outletId: string | null, from: string | null, to: string | null = null): Promise<CashHandover[]> {
  const { data, error } = await supabase.rpc('fn_cash_handovers', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return (data as CashHandover[]) || [];
}

/**
 * Giao chủ trong ca (0154, thiết kế KT04, KT05): các lần giao trước khi ghi cuối ngày, sau lúc đếm két đầu ca, chưa hủy.
 * Cùng cách tính với _cash_taken ở DB. openAt null = chưa đếm két đầu ca thì tính mọi lần.
 */
export function takenOf(hs: CashHandover[], outletId: string, date: string, openAt: string | null) {
  const rows = hs.filter((h) => h.outlet_id === outletId && h.business_date === date && h.in_shift && h.state !== 'cancelled' && (!openAt || h.created_at > openAt))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  return { rows, total: rows.reduce((a, h) => a + h.declared_vnd, 0) };
}
/** Tên người giao ở dòng con: chủ tự giao cho mình ghi rõ */
export const giverLabel = (h: CashHandover) => (h.self_received ? `${h.created_by_name || 'Chủ'} (chủ) tự giao` : `${h.created_by_name || 'Nhân viên'} giao`);

/** Chủ còn phải bấm nhận: nhân viên đã báo giao, hoặc chủ vừa đổi thành chưa nhận. */
/** Bàn giao tiền (0155): "Đưa chủ X, chủ đưa lại Y"; lần giao thường trả null */
export const handbackText = (h: CashHandover) => (h.handback ? `Đưa chủ ${vnd(h.box_vnd)}${h.topup_vnd ? ` (gồm bù ${vnd(h.topup_vnd)})` : ''}${h.keep_vnd ? `, chủ đưa lại ${vnd(h.keep_vnd)}` : ''}` : null);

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

/** Tiền có sẵn trong két lúc ghi đầu ngày (bảng cash_opens). expected_vnd là số lẽ ra phải có (từ 0090). */
export type CashOpen = { outlet_id: string; business_date: string; amount_vnd: number; expected_vnd: number | null; note: string | null; created_at: string };
export async function fetchCashOpens(from: string, to: string): Promise<CashOpen[]> {
  const { data, error } = await supabase.from('cash_opens').select('outlet_id, business_date, amount_vnd, expected_vnd, note, created_at')
    .gte('business_date', from).lte('business_date', to).order('created_at');
  if (error) throw error;
  return (data as CashOpen[]) || [];
}
/** Lần ghi đầu ngày mới nhất của mỗi cơ sở mỗi ngày (ghi lại thì lần sau thay lần trước). */
export function latestOpens(opens: CashOpen[]) {
  const m = new Map<string, CashOpen>();
  for (const o of opens) m.set(`${o.outlet_id}|${o.business_date}`, o);
  return m;
}
export const openShort = (o: CashOpen | undefined) => !!o && o.expected_vnd != null && o.amount_vnd < o.expected_vnd;

/** Tổng của tháng ở Lịch sử tiền mặt (thiết kế TM07). Thiếu khi bàn giao = báo giao trừ thực nhận, khi chủ nhận thiếu. */
export function cashMonth(rows: CashHandover[], opens: CashOpen[]) {
  let received = 0, shortCount = 0, shortVnd = 0, waiting = 0;
  for (const h of rows) {
    const r = receivedOf(h);
    if (r != null) received += r;
    if (h.state === 'short' && r != null) { shortCount += 1; shortVnd += h.declared_vnd - r; }
    if (isWaiting(h)) waiting += h.declared_vnd;
  }
  const boxShort = [...latestOpens(opens).values()].filter(openShort).length;
  return { received, shortCount, shortVnd, boxShort, waiting };
}
/** Ngày có thiếu: nhận thiếu, hoặc két đầu ngày không đủ */
export const dayHasShort = (hs: CashHandover[], open: CashOpen | undefined) => hs.some((h) => h.state === 'short') || openShort(open);
