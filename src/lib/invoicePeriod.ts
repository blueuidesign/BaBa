import { addDays, mondayOf, rangeOf, type Range } from './period';
import { vnToday } from './format';

/**
 * Kỳ đang xem ở màn Hóa đơn (việc 10, 11 Hà nhắn; Tùng duyệt 22/12 10:54; thiết kế HD01–HD04): Ngày · Tuần · Tháng · Tất cả, lùi tới bằng ‹ ›.
 * Địa chỉ mới: ?ky=day|week|month|all&off=-n. Link cũ vẫn chạy: ?d=2026-12-19 (một ngày), ?loc=hom-qua|thang|tat-ca.
 * Nhân viên chỉ có Ngày, Tuần (Tùng 17/11 08:44).
 */
export type InvPeriod = { range: Range; off: number; from: string | null; to: string; label: string };
const isDay = (x: string | null): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Số kỳ cần lùi (0 hoặc âm) để kỳ đó chứa ngày d; ngày sau hôm nay tính là kỳ hiện tại */
export function offOf(range: Range, d: string, today = vnToday()): number {
  if (range === 'week') return Math.min(0, days(mondayOf(today), mondayOf(d)) / 7);
  if (range === 'month') return Math.min(0, (Number(d.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(d.slice(5, 7)) - Number(today.slice(5, 7)));
  return range === 'all' ? 0 : Math.min(0, days(today, d));
}

export function invoicePeriod(sp: URLSearchParams, canManage: boolean): InvPeriod {
  const today = vnToday();
  const ky = sp.get('ky'), loc = sp.get('loc'), d = sp.get('d');
  let range: Range = ky === 'week' || ky === 'month' || ky === 'all' ? ky : 'day';
  let off = Math.min(0, Math.trunc(Number(sp.get('off')) || 0));
  if (!ky) {
    if (isDay(d)) off = offOf('day', d, today);
    else if (loc === 'hom-qua') off = -1;
    else if (loc === 'thang') range = 'month';
    else if (loc === 'tat-ca') range = 'all';
  }
  if (!canManage && (range === 'month' || range === 'all')) { range = 'day'; off = 0; }
  if (range === 'all') {
    const f = sp.get('tu'), t = sp.get('den');
    const cust = isDay(f) && isDay(t) && f <= t;
    return { range, off: 0, from: cust ? f : null, to: cust && t < today ? t : today, label: '' };
  }
  const b = rangeOf(range, off, today);
  const last = addDays(b[1], -1);
  return { range, off, from: b[0], to: last < today ? last : today, label: b[4] };
}
