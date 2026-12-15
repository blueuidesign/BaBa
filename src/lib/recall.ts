import { supabase } from './supabase';
import { vnToday } from './format';

/**
 * Xem lại Dán tem, Chụp ảnh cơ sở theo ngày (0178; Tùng 15/12/2026 11:36, 12:08; thiết kế DT02, DT03, AC02, AC03).
 * Chỉ cơ sở đang chọn (X3 b). Hai bước có từ 10/12 (Y1). Ngày cũ chỉ xem (X5).
 */
export const RECALL_FIRST = '2026-12-10';
export const RECALL_STEP = 14; // mỗi lần tải 14 ngày

export type LabelDaySum = { date: string; cups: number; bottles: number; entries: number; undone: number; sold_cups: number; sold_bottles: number; shift: boolean };
export type PhotoDaySum = { date: string; done_at: string | null; by: string | null; count: number; quay: string | null; bang_hieu: string | null; shift: boolean };

export async function fetchLabelDays(outletId: string, from: string, to: string): Promise<LabelDaySum[]> {
  const { data, error } = await supabase.rpc('fn_label_days', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return ((data as any)?.days || []).map((d: any) => ({ ...d, cups: Number(d.cups), bottles: Number(d.bottles), entries: Number(d.entries), undone: Number(d.undone), sold_cups: Number(d.sold_cups), sold_bottles: Number(d.sold_bottles) }));
}
export async function fetchPhotoDays(outletId: string, from: string, to: string): Promise<{ until: string; days: PhotoDaySum[] }> {
  const { data, error } = await supabase.rpc('fn_photo_days', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return { until: (data as any)?.until || '07:15', days: ((data as any)?.days || []).map((d: any) => ({ ...d, count: Number(d.count) })) };
}

/** Ngày cách d một số ngày (chuỗi YYYY-MM-DD). */
export function shiftDate(d: string, days: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}
/** Ngày đầu của lần tải thứ n (n = 1 là 14 ngày gần nhất), không trước 10/12. */
export function recallFrom(pages: number, today = vnToday()) {
  const f = shiftDate(today, -(RECALL_STEP * pages - 1));
  return f < RECALL_FIRST ? RECALL_FIRST : f;
}
/** Nút ‹ › ở màn một ngày cũ: ‹ mờ khi tới 10/12, › mờ khi tới hôm nay (Y3). */
export function dayNav(d: string, today = vnToday()) {
  const prev = shiftDate(d, -1), next = shiftDate(d, 1);
  return { prev: prev >= RECALL_FIRST ? prev : null, next: next <= today ? next : null };
}

const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
/** Hai dòng tóm tắt một ngày dán tem (DT02). tone: ok, warn (có ca mà chưa ghi hoặc bán hơn dán), off (không có ca). */
export function labelDayLines(d: LabelDaySum, isToday: boolean): { l1: string; l2: string; tone: 'ok' | 'warn' | 'off' } {
  const sold = `bán ${d.sold_cups} ly · ${d.sold_bottles} chai`;
  if (d.entries === 0) {
    if (!d.shift) return { l1: 'Không có ca: không ai chấm công', l2: d.sold_cups + d.sold_bottles > 0 ? `Vẫn có ${sold}` : '', tone: 'off' };
    return { l1: `Chưa ghi dán tem · ${sold}`, l2: isToday ? 'Chưa ghi lần nào hôm nay' : 'Có ca nhưng không ghi', tone: 'warn' };
  }
  const gc = d.cups - d.sold_cups, gb = d.bottles - d.sold_bottles;
  const parts = [gc !== 0 ? `${sign(gc)} ly` : '', gb !== 0 ? `${sign(gb)} chai` : ''].filter(Boolean);
  const gap = parts.length ? `Chênh ${parts.join(' · ')}` : 'Khớp';
  const extra = [d.undone ? `${d.undone} lần ghi đã hoàn tác` : '', isToday ? 'đang bán' : ''].filter(Boolean);
  return { l1: `Dán ${d.cups} ly · ${d.bottles} chai · ${sold}`, l2: [gap, ...extra].join(' · '), tone: gc < 0 || gb < 0 ? 'warn' : 'ok' };
}

const hmVN = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(11, 16);
const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
/** Hai dòng tóm tắt một ngày ảnh cơ sở (AC02). tone late khi chụp trễ hoặc có ca mà chưa chụp. */
export function photoDayLines(d: PhotoDaySum, until: string, isToday: boolean): { l1: string; l2: string; tone: 'ok' | 'late' | 'off' | 'warn' } {
  if (!d.done_at) {
    if (!d.shift && d.count === 0) return { l1: 'Không có ca: không ai chấm công', l2: '', tone: 'off' };
    if (d.count > 0) return { l1: `Chưa đủ ảnh · có ${d.count} ảnh`, l2: 'Thiếu ảnh quầy hoặc bảng hiệu', tone: isToday ? 'warn' : 'late' };
    return { l1: 'Chưa chụp ảnh', l2: isToday ? `Chụp trước ${until}` : 'Có ca nhưng không chụp', tone: isToday ? 'warn' : 'late' };
  }
  const at = hmVN(d.done_at), late = mins(at) - mins(until);
  const who = d.by ? ` · ${d.by}` : '';
  const n = d.count === 2 ? '2 ảnh, không có card' : `${d.count} ảnh`;
  return late > 0
    ? { l1: `Đủ ảnh lúc ${at}${who}`, l2: `Trễ ${late} phút (hạn ${until}) · ${n}`, tone: 'late' }
    : { l1: `Đủ ảnh lúc ${at}${who}`, l2: `Đúng giờ · ${n}`, tone: 'ok' };
}
