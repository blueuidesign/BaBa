import { supabase } from './supabase';

/** Dán tem vào ly, chai (0135, Tùng 10/12/2026 08:56): chỉ để báo cáo, so với số ly, chai đã bán; không trừ kho. */
export type LabelEntry = { id: string; cups: number; bottles: number; at: string; by: string; reversed: boolean; reason: string | null };
export type LabelDay = { date: string; entries: LabelEntry[]; cups: number; bottles: number; sold_cups: number; sold_bottles: number };

export async function fetchLabelDay(outletId: string, date?: string): Promise<LabelDay> {
  const { data, error } = await supabase.rpc('fn_label_day', { p_outlet: outletId, p_date: date || null });
  if (error) throw error;
  const d = data as LabelDay;
  return { ...d, cups: Number(d.cups), bottles: Number(d.bottles), sold_cups: Number(d.sold_cups), sold_bottles: Number(d.sold_bottles) };
}
export async function postLabel(outletId: string, cups: number, bottles: number, clientId: string) {
  const { error } = await supabase.rpc('fn_post_label', { p: { outlet_id: outletId, cups, bottles, client_id: clientId } });
  if (error) throw error;
}
export async function reverseLabel(id: string, reason: string) {
  const { error } = await supabase.rpc('fn_reverse_label', { p_id: id, p_reason: reason });
  if (error) throw error;
}

/** Số dán so với số bán: dương là dán dư (tem đang nằm trên ly, chai chưa bán), âm là bán nhiều hơn số đã ghi dán. */
export function labelGap(labeled: number, sold: number) {
  const d = labeled - sold;
  return { diff: d, text: d === 0 ? 'khớp' : d > 0 ? `dán hơn bán ${d}` : `bán hơn dán ${-d}` };
}

/** Ô số nguyên không âm: bỏ ký tự lạ, trống là 0. Trả null nếu không hợp lệ. */
export function intOf(s: string): number | null {
  const t = s.trim();
  if (t === '') return 0;
  if (!/^\d+$/.test(t)) return null;
  return Number(t);
}
