import { partsText, partFromDb } from '../components/DamageStep';
import { supabase, errorText } from './supabase';
import type { ExpenseMove } from './moveExpense';
import { fetchCashRecord, type CashRecord } from './cashRecord';
import { fetchAttendance, fetchAttSettings, type AttRow, type AttSettings } from './attendance';

/**
 * Xem đầy đủ một bản ghi ở Lịch sử bản ghi (Tùng 21/12/2026 10:43, 11:08; thiết kế LX01–LX10).
 * Các loại không có màn riêng đọc qua fn_history_detail (0186, chỉ đọc, chỉ chủ cơ sở và admin).
 */
export type DetailKind = 'expense' | 'purchase' | 'waste' | 'count' | 'batch' | 'cook' | 'soak' | 'cook_batch' | 'thaw' | 'freeze';
export const DETAIL_KINDS: DetailKind[] = ['expense', 'purchase', 'waste', 'count', 'batch', 'cook', 'soak', 'cook_batch', 'thaw', 'freeze'];

export type Reversed = { at: string | null; by: string | null; reason: string | null } | null;
export type Move = { name: string; unit: string; reason: string; ref: string | null; qty: number; amount: number | null };
export type Detail = {
  kind: DetailKind; id: string; outlet_id: string; date: string; at: string; by: string | null; status: string;
  total?: number | null; note?: string | null; reason?: string | null; reversed?: Reversed; moves: Move[];
  // expense
  source?: string; category?: string; item?: string | null; qty?: number | null; qty_unit?: string | null; ingredient?: string | null;
  cash_source?: string | null; fund_place?: string | null; fund_skip?: boolean | null; in_till?: boolean; period_from?: string | null; period_to?: string | null; purchase_id?: string | null;
  reversal_of?: string | null; replaces?: string | null; replaced_by?: string | null;
  move?: ExpenseMove | null; moved_from_id?: string | null; moved_into?: string | null;
  // purchase
  supplier?: string | null; edit_of?: string | null; edited_into?: string | null; receipt_url?: string | null;
  // waste, purchase, count, cook
  lines?: Line[]; reason_code?: string | null; destroyed_by?: string | null; responsible?: string | null;
  count_kind?: string | null;
  // batch
  recipe?: string | null; batch_count?: number | null; output_qty?: number | null; output_unit?: string | null; output_name?: string | null; expires_at?: string | null;
  // soak, cook_batch, thaw
  method?: string; raw?: string | null; raw_unit?: string | null; raw_qty?: number | null; out?: string | null; out_qty?: number | null;
  finished_at?: string | null; finished_by?: string | null; plan?: boolean;
};
export type Line = {
  name: string; unit: string; qty?: number; unit_cost?: number | null; amount?: number | null; expires_at?: string | null;
  reason_code?: string | null; cooked?: boolean; note?: string | null; book?: number; actual?: number; diff?: number; baseline?: boolean; reason?: string | null;
  /** 0188: các lần cân theo hộp của dòng hủy (chữ tóm tắt) */
  parts?: string | null;
};

const N = (x: unknown) => (x == null ? null : Number(x));
export async function fetchDetail(kind: DetailKind, id: string): Promise<Detail> {
  const { data, error } = await supabase.rpc('fn_history_detail', { p_kind: kind, p_id: id });
  if (error) throw new Error(errorText(error));
  const d = data as Detail;
  if (kind === 'waste' && d.lines?.length) {
    // 0188: lần cân theo hộp, đọc thẳng bảng (RLS theo cơ sở), ghép theo tên mặt hàng và đã nấu
    const { data: ps } = await supabase.from('waste_record_parts')
      .select('cooked,seq,box_id,box_label,tare_each,box_count,gross_qty,ingredients(name,unit)').eq('waste_id', id);
    const rows = ((ps || []) as any[]);
    d.lines = d.lines.map((l) => {
      const mine = rows.filter((x) => x.ingredients?.name === l.name && !!x.cooked === !!l.cooked).sort((a, b) => a.seq - b.seq);
      return mine.length ? { ...l, parts: partsText(mine.map(partFromDb), l.unit) } : l;
    });
  }
  return {
    ...d,
    total: N(d.total), qty: N(d.qty), batch_count: N(d.batch_count), output_qty: N(d.output_qty), raw_qty: N(d.raw_qty), out_qty: N(d.out_qty),
    lines: (d.lines || []).map((l) => ({ ...l, qty: N(l.qty) ?? undefined, unit_cost: N(l.unit_cost), amount: N(l.amount), book: N(l.book) ?? undefined, actual: N(l.actual) ?? undefined, diff: N(l.diff) ?? undefined })),
    moves: (d.moves || []).map((m) => ({ ...m, qty: Number(m.qty), amount: N(m.amount) }))
  };
}

/** Tên dòng sổ kho theo lý do, ngắn gọn cho màn chi tiết */
export function moveText(reason: string): string {
  switch (reason) {
    case 'purchase': return 'Cộng vào kho';
    case 'reversal': return 'Hoàn tác';
    case 'card_return': return 'Khách trả card';
    case 'waste': return 'Trừ vì hủy';
    case 'count_adjust': return 'Chỉnh theo số đếm';
    case 'count_reset': return 'Lấy số mới, không ghi Hao hụt';
    case 'batch_in': return 'Cộng thành phẩm';
    case 'batch_use': return 'Trừ nguyên liệu';
    case 'cook': case 'cook_packaging': return 'Trừ khi nấu';
    case 'transfer_in': return 'Nhận hàng';
    case 'transfer_out': return 'Chuyển đi';
    case 'thaw_in': return 'Cộng đồ đã nấu';
    case 'thaw_out': return 'Trừ cấp đông';
    case 'freeze_out': return 'Trừ sẵn dùng';
    case 'freeze_in': return 'Cộng cấp đông';
    default: return reason;
  }
}

/**
 * Ghi đầu ngày của một ngày (L1: như lúc nhân viên thao tác): chấm công + tiền két đầu ca.
 * Ước lượng chi tiết chỉ có ở bản ghi từ 0186 (L2); bản cũ chỉ có số ước lượng tổng.
 */
export type StartDetail = {
  st: AttSettings; att: AttRow | null; open: CashRecord | null;
  detail: { date?: string; prev?: number; topup?: number; changed?: number; lech?: number; after?: number; given?: number; amount?: number } | null;
};
export async function fetchStartDay(outletId: string, date: string): Promise<StartDetail> {
  const [st, rows, opens] = await Promise.all([
    fetchAttSettings(outletId),
    fetchAttendance(outletId, date, date),
    supabase.from('cash_opens').select('id,edit_of,created_at,expected_detail').eq('outlet_id', outletId).eq('business_date', date).order('created_at', { ascending: false })
  ]);
  const list = (opens.data || []) as { id: string; edit_of: string | null; expected_detail: StartDetail['detail'] }[];
  const latest = list[0];
  const open = latest ? await fetchCashRecord('open', latest.id).catch(() => null) : null;
  // Bản sửa không chép chi tiết ước lượng: lấy ở bản gốc của chuỗi sửa
  let cur: (typeof list)[number] | undefined = latest;
  let detail = latest?.expected_detail || null;
  const seen = new Set<string>();
  while (!detail && cur?.edit_of && !seen.has(cur.id)) { seen.add(cur.id); cur = list.find((x) => x.id === cur!.edit_of); detail = cur?.expected_detail || null; }
  const att = rows.find((r) => !!r.in_id) || rows.find((r) => r.manual) || rows[0] || null;
  return { st, att, open, detail };
}

export async function fetchOutDay(outletId: string, date: string): Promise<{ st: AttSettings; att: AttRow | null }> {
  const [st, rows] = await Promise.all([fetchAttSettings(outletId), fetchAttendance(outletId, date, date)]);
  return { st, att: rows.find((r) => !!r.out_id) || null };
}
