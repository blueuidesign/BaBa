import { supabase, errorText } from './supabase';
import { uuid } from './format';
import type { TopupAt } from './cancelTopup';

/**
 * Sửa, hủy lịch sử tiền mặt (0173; Tùng 13/12 20:35–20:36, thiết kế ST01–ST09): chủ cơ sở và admin.
 * Sửa = bản cũ hủy + bản mới giữ giờ gốc, người gốc; mọi chỗ tính lại; báo người ghi gốc.
 */
export type CashRecordKind = 'handover' | 'give' | 'open';
export const RECORD_KINDS: CashRecordKind[] = ['handover', 'give', 'open'];
export const EDIT_REASONS = ['Gõ nhầm số', 'Ghi thử', 'Ghi trùng', 'Khác'];

export type CashRecord = {
  kind: CashRecordKind; id: string; outlet_id: string; outlet: string; business_date: string; at: string; by: string | null;
  /** handover */ box_vnd?: number; keep_vnd?: number; declared_vnd?: number; self_received?: boolean; in_shift?: boolean; handback?: boolean; recorded_late?: boolean; /** 0205 */ topup_vnd?: number; short_reason?: string | null; short_counted_vnd?: number | null; short_expected_vnd?: number | null; /** 0216: đã hủy, tiền bù đang ở đâu */ cancel_topup?: 'taken' | 'left' | null; can_rechoose?: boolean;
  /** give, open */ amount_vnd?: number; effective_vnd?: number; received_vnd?: number | null; received_at?: string | null; expected_vnd?: number | null;
  state: string; edited: boolean; can_edit: boolean;
  counted_at: string | null; before_count: boolean; affects_count: boolean; counted_vnd: number | null; diff_at_count: number | null;
  versions: { id: string; box_vnd?: number; keep_vnd?: number; declared_vnd?: number; amount_vnd?: number }[];
  edits: { at: string; by: string | null; reason: string; old_vnd: number; new_vnd: number; cancel: boolean; topup_at?: 'taken' | 'left' | null; old_id: string; new_id: string | null }[];
  events: { kind: string; received_vnd: number | null; note: string | null; at: string; by: string | null }[];
  first_at: string; orig_id: string;
};

export async function fetchCashRecord(kind: CashRecordKind, id: string): Promise<CashRecord> {
  const { data, error } = await supabase.rpc('fn_cash_record', { p_kind: kind, p_id: id });
  if (error) throw new Error(errorText(error));
  return data as CashRecord;
}

/** Số đang tính của bản ghi: bàn giao = chủ giữ; chủ giao = số đang tính; két đầu ngày = số đếm */
export const recordVnd = (r: Pick<CashRecord, 'kind' | 'declared_vnd' | 'effective_vnd' | 'amount_vnd'>) =>
  r.kind === 'handover' ? r.declared_vnd ?? 0 : r.kind === 'give' ? r.effective_vnd ?? r.amount_vnd ?? 0 : r.amount_vnd ?? 0;

/**
 * Lệch lúc đếm sau khi sửa (S8): két đầu ngày, chủ giao tăng thì lẽ ra trong hộp tăng, lệch giảm;
 * giao chủ trong ca tăng thì lẽ ra trong hộp giảm, lệch tăng. Chỉ khi bản ghi tính vào kết quả lúc đếm.
 */
export function diffAfter(r: Pick<CashRecord, 'kind' | 'affects_count' | 'diff_at_count'>, delta: number): number | null {
  if (!r.affects_count || r.diff_at_count == null) return null;
  return r.kind === 'handover' ? r.diff_at_count + delta : r.diff_at_count - delta;
}

export async function editCashRecord(kind: CashRecordKind, p: Record<string, unknown>): Promise<{ id: string } | string> {
  const fn = kind === 'handover' ? 'fn_edit_cash_handover' : kind === 'give' ? 'fn_edit_cash_give' : 'fn_edit_cash_open';
  const { data, error } = await supabase.rpc(fn, { p: { ...p, client_id: uuid() } });
  return error ? errorText(error) : (data as { id: string });
}

export async function cancelCashRecord(kind: 'handover' | 'give', id: string, reason: string, topupAt?: TopupAt): Promise<string | null> {
  const { error } = await supabase.rpc('fn_cancel_cash_record', { p: { kind, id, reason, topup_at: topupAt, client_id: uuid() } });
  return error ? errorText(error) : null;
}

export async function saveCashFixNote(outletId: string, date: string, reason: string): Promise<string | null> {
  const { error } = await supabase.rpc('fn_save_cash_fix_note', { p: { outlet_id: outletId, business_date: date, reason, client_id: uuid() } });
  return error ? errorText(error) : null;
}

export type CashOpenRow = { id: string; outlet_id: string; outlet: string; business_date: string; amount_vnd: number; expected_vnd: number | null; created_at: string; by: string | null; edit_of: string | null };
export async function fetchCashOpenRows(outletIds: string[], from: string, to: string): Promise<CashOpenRow[]> {
  if (!outletIds.length) return [];
  const { data, error } = await supabase.rpc('fn_cash_opens', { p_outlets: outletIds, p_from: from, p_to: to });
  if (error) throw new Error(errorText(error));
  return (data as CashOpenRow[]) || [];
}

export const recordPath = (kind: CashRecordKind, id: string) => `/tien-mat/ban-ghi/${kind}/${id}`;
