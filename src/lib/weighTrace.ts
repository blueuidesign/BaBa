import { supabase } from './supabase';

/** Vì sao một nguyên liệu lệch (thiết kế DG04, migration 0203): từ lần cân trước tới lần này, các đơn đã trừ, phần mang sang, các ngày trước. */
export type TraceSplit = Partial<Record<'waste' | 'sent' | 'count' | 'order_fix' | 'cook', number>>;
export type TraceRow = { at: string; timed: boolean; since_date: string | null; since_at: string | null; prev: number | null; got: number | null; used: number; open: number | null;
  split: TraceSplit; rest: number; expected: number; net: number; diff: number; limit: number; over: boolean; baseline?: boolean; estimated: boolean; reason: string | null; note: string | null; by: string; money: number };
export type TraceOrder = { id: string; at: string; date: string; qty: number; names: string | null };
export type TraceDay = { date: string; expected: number; net: number; diff: number; over: boolean; baseline?: boolean; estimated: boolean; reason: string | null };
export type WeighTrace = { name: string; unit: string; date: string; raw?: boolean; row: TraceRow | null; orders?: TraceOrder[]; after?: { sold: number; orders: number; other: number } | null; history: TraceDay[] };

export async function fetchWeighTrace(outletId: string, ingredientId: string, date: string): Promise<WeighTrace> {
  const { data, error } = await supabase.rpc('fn_weigh_trace', { p_outlet: outletId, p_ingredient: ingredientId, p_date: date });
  if (error) throw error;
  return data as WeighTrace;
}

const SPLIT_LABEL: Record<keyof TraceSplit, string> = { waste: 'Hủy có ghi', sent: 'Gửi đi cơ sở khác', count: 'Kiểm kho chỉnh sổ', order_fix: 'Đơn hủy, sửa cộng lại', cook: 'Mang đi ngâm, nấu, chia ly' };
/** Các khoản cộng trừ giữa hai lần cân, cộng với số đầu ra đúng Lẽ ra còn. Nhận và hủy bằng 0 vẫn hiện, vì "không ghi gì" cũng là thông tin. */
export function traceLines(r: TraceRow): { label: string; qty: number; kind: 'got' | 'used' | 'other' }[] {
  const used = { label: 'Bán', qty: -r.used, kind: 'used' as const };
  if (r.prev == null) return [used];
  const out: { label: string; qty: number; kind: 'got' | 'used' | 'other' }[] = [{ label: 'Nhận từ bếp, mua thêm', qty: r.got || 0, kind: 'got' }, used, { label: SPLIT_LABEL.waste, qty: r.split.waste || 0, kind: 'other' }];
  for (const k of ['cook', 'sent', 'count', 'order_fix'] as const) if (r.split[k]) out.push({ label: SPLIT_LABEL[k], qty: r.split[k]!, kind: 'other' });
  // sai số làm tròn 0,1 g của từng dòng thì bỏ qua
  if (Math.abs(r.rest) >= 0.5) out.push({ label: 'Chai sữa, sữa lẻ còn tồn, khoản khác', qty: r.rest, kind: 'other' });
  return out;
}

/** Nhãn một ngày: sổ âm nghĩa là đã bán nhiều hơn số ghi vào kho, nên phần thừa ngày đó không phải thừa thật. */
export function dayBadge(d: Pick<TraceDay, 'expected' | 'diff' | 'over' | 'estimated' | 'baseline'>): { text: string; tone: 'ok' | 'warn' | 'danger' | 'muted' } {
  if (d.estimated) return { text: 'Chưa cân', tone: 'muted' };
  if (d.baseline) return { text: 'Số khởi đầu', tone: 'muted' };
  if (d.expected < 0) return { text: 'Chưa ghi hàng vào', tone: 'warn' };
  if (!d.over) return { text: 'Trong mức', tone: 'ok' };
  return { text: d.diff < 0 ? 'Thiếu' : 'Thừa', tone: 'danger' };
}
