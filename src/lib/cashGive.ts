import { supabase, errorText } from './supabase';
import { uuid } from './format';

/**
 * Chủ giao tiền mặt cho chi nhánh (0148, Tùng 10/12 20:26–20:34; thiết kế GT01–GT06).
 * Phiếu tính vào két ngày chủ giao. Chưa nhận tính theo số chủ ghi, đã nhận theo số thực nhận, hủy thì không tính.
 */
export type CashGive = {
  id: string; outlet_id: string; outlet: string; business_date: string; amount_vnd: number; note: string | null; created_at: string; by: string | null;
  state: 'pending' | 'received' | 'short' | 'over' | 'cancelled'; effective_vnd: number; received_vnd: number | null; received_at: string | null; reason: string | null;
  can_cancel: boolean;
  /** 0173: bản sửa của lần chủ giao nào */ edit_of?: string | null;
  /** 0212: ghi sau lúc kiểm két nhưng chủ đã đổi thành trước, nên đã nằm trong kết quả lúc kiểm */ before_count?: boolean;
};

export const GIVE_STATE: Record<CashGive['state'], string> = { pending: 'Chờ nhận', received: 'Đã nhận', short: 'Nhận thiếu', over: 'Nhận thừa', cancelled: 'Đã hủy' };

/** Phiếu của một chi nhánh, hoặc mọi chi nhánh thuộc một bếp */
export async function fetchCashGives(outletId: string, from: string, to: string): Promise<CashGive[]> {
  const { data, error } = await supabase.rpc('fn_cash_gives', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return parseCashGives(data);
}
export function parseCashGives(data: unknown): CashGive[] {
  return ((data || []) as CashGive[]).map((g) => ({ ...g, amount_vnd: Number(g.amount_vnd), effective_vnd: Number(g.effective_vnd), received_vnd: g.received_vnd == null ? null : Number(g.received_vnd) }));
}

/**
 * Tách tiền chủ giao trong ngày: phần giao trước lúc đếm két đầu ca (đã nằm trong két đầu ca) và phần trong ca.
 * Cùng cách tính với _cash_given ở DB: chưa đếm két đầu ca thì mọi phiếu là trong ca.
 */
export function givenSplit(gives: CashGive[], outletId: string, date: string, openAt: string | null) {
  const xs = gives.filter((g) => g.outlet_id === outletId && g.business_date === date && g.state !== 'cancelled');
  const before = openAt ? xs.filter((g) => g.created_at <= openAt) : [];
  const after = openAt ? xs.filter((g) => g.created_at > openAt) : xs;
  const sum = (a: CashGive[]) => a.reduce((s, g) => s + g.effective_vnd, 0);
  return { open: sum(before), shift: sum(after), all: sum(xs) };
}

async function call(fn: string, p: Record<string, unknown>): Promise<string | null> {
  const { error } = await supabase.rpc(fn, { p: { ...p, client_id: uuid() } });
  return error ? errorText(error) : null;
}
export const postCashGive = (p: { outlet_id: string; from_outlet?: string | null; amount_vnd: number; note: string }) => call('fn_post_cash_give', p);
export const receiveCashGive = (p: { give_id: string; received_vnd?: number; reason?: string }) => call('fn_receive_cash_give', p);
export const cancelCashGive = (p: { give_id: string; reason: string }) => call('fn_cancel_cash_give', p);
