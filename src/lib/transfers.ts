import { supabase } from './supabase';

/** Phiếu chuyển kho giữa bếp và chi nhánh (migration 0095, thiết kế BC06–BC09, CN02–CN03). */
export type TransferState = 'sent' | 'received' | 'disputed' | 'cancelled';
export type TransferLine = { id: string; ingredient_id: string; name: string; unit: string; grp: string; cooked: boolean; qty: number; cooked_on: string | null; reweighed: number | null; chosen: 'sender' | 'receiver' | null; final_qty: number };
export type TransferEvent = { kind: 'sent' | 'received' | 'reweighed' | 'resolved' | 'cancelled' | 'reminded'; at: string; by: string; note: string | null; qty: number | null; chosen: string | null; line: string | null };
export type Transfer = {
  id: string; code: string; kind: TransferKind; business_date: string; received_at: string | null; from_model: string; to_model: string;
  plan: { id: string; date: string; days: number; products: { name: string; cups: number }[]; lines: Record<string, number> } | null; note: string | null; created_at: string; created_by: string;
  from_outlet: string; from_name: string; to_outlet: string; to_name: string; direction: 'in' | 'out'; state: TransferState;
  can_resolve: boolean; can_cancel: boolean; lines: TransferLine[]; events: TransferEvent[];
};
/** deliver: giao đi; return_expired: trả về vì hết hạn; return_other: trả về vì lý do khác (0104). */
export type TransferKind = 'deliver' | 'return_expired' | 'return_other';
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
export async function rpcTransfer(fn: 'fn_send_transfer' | 'fn_receive_transfer' | 'fn_resolve_transfer_line' | 'fn_cancel_transfer' | 'fn_remind_transfer', p: Record<string, unknown>) {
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

/** Màu mũi tên theo biên bản 08/12 mục 21: xanh dương giao đi, đỏ trả về vì hết hạn, xanh lá trả về vì lý do khác. */
export const KIND_COLOR: Record<TransferKind, string> = { deliver: '#2B6CB0', return_expired: '#C0392B', return_other: '#2E9E5B' };
/** Nhãn trạng thái theo thiết kế BC07. Bếp nhận xong phiếu trả về vì hết hạn thì hàng đã vào cấp đông. */
export function stateLabel(t: Pick<Transfer, 'state' | 'kind' | 'to_model'>): string {
  if (t.state === 'sent') return 'Chờ nhận';
  if (t.state === 'disputed') return 'Chờ chốt';
  if (t.state === 'cancelled') return 'Đã hủy';
  return t.kind === 'return_expired' && t.to_model === 'KITCHEN' ? 'Đã cấp đông' : 'Đã nhận';
}
/** Nhóm dòng phiếu để hiện như thiết kế BC06, CN02: đồ đã nấu theo ngày nấu, bột và syrup, hạt gốc, vật tư. */
export type LineGroup = { key: string; title: string; lines: TransferLine[] };
export function groupLines(lines: TransferLine[], sellDays: number): LineGroup[] {
  const out: LineGroup[] = [];
  const push = (key: string, title: string, l: TransferLine) => {
    let g = out.find((x) => x.key === key);
    if (!g) { g = { key, title, lines: [] }; out.push(g); }
    g.lines.push(l);
  };
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const plus = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  for (const l of lines) {
    if (l.cooked) push(`c${l.cooked_on || ''}`, l.cooked_on ? `Đồ đã nấu · nấu ${dm(l.cooked_on)} · bán đến hết ${dm(plus(l.cooked_on, sellDays))}` : 'Đồ đã nấu', l);
    else if (l.grp === 'additive' || l.grp === 'made') push('b', 'Bột, syrup', l);
    else if (l.grp === 'packaging') push('v', 'Vật tư', l);
    else push('g', 'Hạt khô, nguyên liệu', l);
  }
  const order = (k: string) => (k.startsWith('c') ? 0 : k === 'g' ? 1 : k === 'b' ? 2 : 3);
  return out.sort((a, b) => order(a.key) - order(b.key));
}
/** Tổng gam của các dòng tính bằng gam (dòng ml, cái không cộng vào). */
export const totalGrams = (lines: TransferLine[]) => lines.filter((l) => l.unit === 'g').reduce((t, l) => t + (l.chosen ? l.final_qty : l.qty), 0);
