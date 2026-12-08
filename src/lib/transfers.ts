import { supabase } from './supabase';

/** Phiếu chuyển kho giữa bếp và chi nhánh (migration 0095, thiết kế BC06–BC09, CN02–CN03). */
export type TransferState = 'sent' | 'received' | 'disputed' | 'cancelled';
export type TransferLine = { id: string; ingredient_id: string; name: string; unit: string; qty: number; cooked_on: string | null; reweighed: number | null; chosen: 'sender' | 'receiver' | null; final_qty: number };
export type TransferEvent = { kind: 'sent' | 'received' | 'reweighed' | 'resolved' | 'cancelled'; at: string; by: string; note: string | null; qty: number | null; chosen: string | null; line: string | null };
export type Transfer = {
  id: string; code: string; business_date: string; note: string | null; created_at: string; created_by: string;
  from_outlet: string; from_name: string; to_outlet: string; to_name: string; direction: 'in' | 'out'; state: TransferState;
  can_resolve: boolean; can_cancel: boolean; lines: TransferLine[]; events: TransferEvent[];
};
export type TransferTarget = { id: string; name: string; model: string };

export const STATE_LABEL: Record<TransferState, string> = { sent: 'Đang giao', received: 'Đã nhận', disputed: 'Chờ chủ chốt', cancelled: 'Đã hủy' };
const UNIT: Record<string, string> = { g: 'g', ml: 'ml', cai: 'cái' };
export const unitLabel = (u: string) => UNIT[u] || u;
/** 590 g, 1.250 g, 12 cái */
export const qtyLabel = (q: number, unit: string) => `${Number(q).toLocaleString('vi-VN')} ${unitLabel(unit)}`;

export async function fetchTransfers(outletId: string, id?: string): Promise<Transfer[]> {
  const { data, error } = await supabase.rpc('fn_stock_transfers', { p_outlet: outletId, p_since: null, p_id: id ?? null });
  if (error) throw error;
  return ((data as Transfer[]) || []).map((t) => ({ ...t, lines: (t.lines || []).map((l) => ({ ...l, qty: Number(l.qty), final_qty: Number(l.final_qty), reweighed: l.reweighed == null ? null : Number(l.reweighed) })), events: t.events || [] }));
}
export async function fetchTransferTargets(outletId: string): Promise<TransferTarget[]> {
  const { data, error } = await supabase.rpc('fn_transfer_targets', { p_outlet: outletId });
  if (error) throw error;
  return (data as TransferTarget[]) || [];
}
export async function rpcTransfer(fn: 'fn_send_transfer' | 'fn_receive_transfer' | 'fn_resolve_transfer_line' | 'fn_cancel_transfer', p: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) throw error;
  return data as { id?: string; code?: string; reweighed?: number };
}

/** Phiếu gửi tới cơ sở này mà chưa ai xác nhận nhận. */
export const waitingToReceive = (list: Transfer[]) => list.filter((t) => t.direction === 'in' && t.state === 'sent');
/** Phiếu có dòng cân lại khác số phiếu, chủ chưa chốt. */
export const waitingToResolve = (list: Transfer[]) => list.filter((t) => t.state === 'disputed' && t.can_resolve);
/** Dòng cân lại lệch bao nhiêu so với số trên phiếu (âm là thiếu). */
export const lineDiff = (l: TransferLine) => (l.reweighed == null ? 0 : l.reweighed - l.qty);
/** Gom số dòng nhập tay thành dòng gửi máy chủ: bỏ dòng trống, từ chối số âm hoặc không phải số. */
export function buildLines(rows: { ingredient_id: string; qty: string; cooked_on?: string }[]): { lines: { ingredient_id: string; qty: number; cooked_on: string | null }[]; error: string | null } {
  const lines: { ingredient_id: string; qty: number; cooked_on: string | null }[] = [];
  for (const r of rows) {
    if (r.qty.trim() === '') continue;
    const q = Number(r.qty.replace(',', '.'));
    if (!Number.isFinite(q) || q <= 0) return { lines: [], error: 'Số lượng phải là số dương. Sửa dòng đang sai rồi gửi lại.' };
    lines.push({ ingredient_id: r.ingredient_id, qty: q, cooked_on: r.cooked_on || null });
  }
  if (!lines.length) return { lines: [], error: 'Phiếu chưa có dòng nào. Nhập số lượng cho ít nhất một mặt hàng.' };
  return { lines, error: null };
}
