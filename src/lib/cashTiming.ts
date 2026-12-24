import { supabase, errorText } from './supabase';
import { timeHM, uuid, ddmm, vnd } from './format';
import { recordPath } from './cashRecord';

/**
 * Chủ đổi một khoản tiền mặt ghi sau khi kiểm két thành "trước khi kiểm tiền" (0212; việc 24, Tùng 24/12 10:38–11:06; thiết kế SD27–SD36).
 * Dùng cho đơn, lần nhân viên giao chủ, lần chủ giao chi nhánh. Khoản chi và phiếu nhập hỏi ngay trong màn sửa (`beforeCount.ts`).
 * Máy chủ tính sẵn kết quả két cho cả hai lựa chọn; chỉ chủ cơ sở và admin đổi được, trong 7 ngày.
 */
export type TimingKind = 'order' | 'handover' | 'give';
export type TimingWhat = 'new' | 'edit' | 'cancel' | 'marked' | 'unmark' | 'handover' | 'give';
export type CashTiming = {
  kind: TimingKind; id: string; outlet_id: string; business_date: string; seq: number | null;
  /** Két tăng (+) hay giảm (−) bao nhiêu nhờ khoản này */ amount_vnd: number;
  /** null: đơn đang sửa, chưa lưu */ at: string | null; what: TimingWhat; counted_at: string;
  before: boolean; by: string | null; marked_at: string | null; can_change: boolean; too_old: boolean; ignore_vnd: number;
  /** Lệch lúc kiểm (diff) và lệch sau khi tính tiền bù (net) nếu chọn Sau, nếu chọn Trước */
  after_diff_vnd: number; after_net_vnd: number; before_diff_vnd: number; before_net_vnd: number;
  /** Phần nhân viên bù dư nếu chọn Trước; chủ trả hay lấy lại từ két */ excess_vnd: number; from_owner: boolean; topup_vnd: number;
};
/** Dòng trong báo cáo ngày: khoản đã đổi thành trước khi kiểm */
export type TimingMark = { kind: TimingKind; id: string; vnd: number; at: string; what: TimingWhat; seq: number | null; by: string | null; marked_at: string };

export async function fetchCashTiming(kind: TimingKind, id: string, cashVnd?: number): Promise<CashTiming | null> {
  const { data, error } = await supabase.rpc('fn_cash_timing', { p_kind: kind, p_id: id, p_vnd: cashVnd ?? null });
  return error ? null : ((data as CashTiming | null) || null);
}
export async function markCashTiming(t: Pick<CashTiming, 'kind' | 'id'>, before: boolean): Promise<{ back_vnd: number; due_vnd: number } | string> {
  const { data, error } = await supabase.rpc('fn_mark_cash_timing', { p: { kind: t.kind, id: t.id, before_count: before, client_id: uuid() } });
  return error ? errorText(error) : (data as { back_vnd: number; due_vnd: number });
}

const Q: Record<TimingWhat, string> = {
  new: 'Khách trả tiền lúc nào', marked: 'Khách trả tiền lúc nào', edit: 'Tiền mặt đổi lúc nào', unmark: 'Tiền mặt đổi lúc nào',
  cancel: 'Trả lại tiền khách lúc nào', handover: 'Đưa tiền lúc nào', give: 'Đưa tiền lúc nào'
};
export const timingQuestion = (t: Pick<CashTiming, 'what'>) => Q[t.what];
const DID: Record<TimingWhat, string> = { new: 'Ghi đơn', marked: 'Đánh dấu tiền mặt', unmark: 'Bỏ đánh dấu tiền mặt', edit: 'Sửa đơn', cancel: 'Hủy đơn', handover: 'Ghi', give: 'Ghi' };
const day = (ts: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ts));
/** Giờ, kèm ngày khi khác ngày bán: "09:10 ngày 22/12" */
export const whenText = (ts: string, date: string) => `${timeHM(ts)}${day(ts) !== date ? ` ngày ${ddmm(day(ts))}` : ''}`;
/** "Đánh dấu tiền mặt 20:05, két kiểm lúc 18:51." */
export const timingSub = (t: CashTiming) => (t.at ? `${DID[t.what]} ${whenText(t.at, t.business_date)}, két kiểm lúc ${timeHM(t.counted_at)}.` : `Két kiểm lúc ${timeHM(t.counted_at)}.`);
/** Lời giải thích dưới lựa chọn Trước và Sau, theo tiền vào hay ra két */
export const beforeHint = (t: Pick<CashTiming, 'amount_vnd'>) => (t.amount_vnd > 0 ? 'Lúc kiểm, tiền này đã nằm trong két.' : 'Lúc kiểm, tiền này đã không còn trong két.');
export const afterHint = (t: Pick<CashTiming, 'amount_vnd'>) => (t.amount_vnd > 0 ? 'Lúc kiểm, tiền này chưa nằm trong két.' : 'Lúc kiểm, tiền này vẫn còn trong két.');
export const itemName = (t: Pick<CashTiming, 'kind' | 'seq'>) => (t.kind === 'order' ? `đơn #${t.seq}` : t.kind === 'give' ? 'lần chủ giao' : 'lần giao chủ');
/** Chọn Trước mà két lệch nhiều hơn mức bỏ qua và nhiều hơn để nguyên: báo trước, vẫn cho lưu */
export const isWorse = (t: CashTiming) => Math.abs(t.before_net_vnd) > t.ignore_vnd && Math.abs(t.before_net_vnd) > Math.abs(t.after_net_vnd);
/** Bảng tính dưới lựa chọn Trước: lệch đang có, cộng trừ khoản này, lệch mới */
export function timingRows(t: CashTiming): { rows: [string, string][]; result: [string, string] } {
  const a = t.after_diff_vnd, n = t.topup_vnd ? t.before_net_vnd : t.before_diff_vnd, d = -t.amount_vnd;
  const rows: [string, string][] = [[a === 0 ? 'Két lúc kiểm' : `Két lúc kiểm ${t.before ? '' : 'đang '}${a < 0 ? 'thiếu' : 'thừa'}${t.before ? ' (chưa tính khoản này)' : ''}`, a === 0 ? 'khớp' : vnd(Math.abs(a))]];
  if (t.topup_vnd) rows.push(['Đã bù tiền thiếu', vnd(t.topup_vnd)]);
  // Đang thiếu thì phần làm bớt thiếu ghi dấu trừ; đang thừa (hoặc khớp) thì ghi theo chiều của phần thừa
  const s = a < 0 ? -d : d;
  rows.push([`Tính thêm ${itemName(t)}`, `${s < 0 ? '−' : '+'} ${vnd(Math.abs(s))}`]);
  if (t.excess_vnd) rows.push([t.from_owner ? 'Chủ cần trả lại phần bù dư' : 'Nhân viên lấy lại phần bù dư từ két', vnd(t.excess_vnd)]);
  return { rows, result: n === 0 ? ['Két lúc kiểm', 'khớp'] : [`${Math.sign(n) === Math.sign(a) ? 'Còn' : 'Thành'} ${n < 0 ? 'thiếu' : 'thừa'}`, vnd(Math.abs(n))] };
}
/** Màn sửa của từng loại, để chạm một dòng ở báo cáo ngày là mở đúng chỗ (SD34) */
export function timingPath(kind: string | null | undefined, id: string | null | undefined): string | null {
  if (!kind || !id) return null;
  if (kind === 'order') return `/bao-cao/don/${id}?from=ds`;
  if (kind === 'expense') return `/lich-su/expense/${id}`;
  return recordPath(kind as 'handover' | 'give', id);
}
export function markLabel(m: TimingMark): string {
  if (m.kind === 'give') return 'Chủ giao tiền mặt';
  if (m.kind === 'handover') return 'Giao tiền cho chủ';
  const n = `Đơn #${m.seq}`;
  return `${n} · ${m.what === 'cancel' ? 'hủy đơn' : m.what === 'edit' ? 'sửa đơn' : m.what === 'marked' ? 'đánh dấu tiền mặt' : m.what === 'unmark' ? 'bỏ đánh dấu tiền mặt' : 'ghi bù'}`;
}
