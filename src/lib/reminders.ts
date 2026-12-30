import { supabase } from './supabase';
import type { QtBlock } from '../data/quyTrinhCa';

/** Lịch nhắc việc theo thứ (0190; Hà nhắn, Tùng duyệt 22/12/2026). Chỉ để nhắc: không đánh dấu xong, không báo cáo. */
export type Reminder = {
  id: string; outlet_ids: string[];
  /** 2 = thứ Hai … 7 = thứ Bảy, 8 = Chủ nhật */
  weekdays: number[];
  /** HH:MM; null là "Lúc vắng khách", không gửi thông báo */
  at: string | null; at_label: string | null; items: string[]; note: string | null;
};
export const DAY_CHIP = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const DAY_NAME = ['thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy', 'Chủ nhật'];
export const dayName = (wd: number) => DAY_NAME[wd - 2];

/** Thứ của một ngày YYYY-MM-DD: 2 = thứ Hai … 8 = Chủ nhật */
export function weekdayOf(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 8 : d + 1;
}
/** "Thứ 2, 4, 6", "Thứ 7, Chủ nhật", "Hằng ngày" */
export function daysLabel(days: number[]): string {
  if (days.length === 7) return 'Hằng ngày';
  const w = days.filter((d) => d < 8);
  return [w.length ? `Thứ ${w.join(', ')}` : '', days.includes(8) ? 'Chủ nhật' : ''].filter(Boolean).join(', ');
}
/** "6:10 · sau khi dọn hàng xong" hoặc "Lúc vắng khách" */
export function whenLabel(r: Pick<Reminder, 'at' | 'at_label'>): string {
  return r.at ? [r.at.replace(/^0/, ''), r.at_label].filter(Boolean).join(' · ') : 'Lúc vắng khách';
}
/** Nhắc việc của một chi nhánh trong một thứ; việc có giờ đứng trước, theo giờ */
export function remindersOn(list: Reminder[], outletId: string, wd: number): Reminder[] {
  return sortReminders(list.filter((r) => r.outlet_ids.includes(outletId) && r.weekdays.includes(wd)));
}
export function sortReminders(list: Reminder[]): Reminder[] {
  return [...list].sort((a, b) => (a.at || '99').localeCompare(b.at || '99') || a.weekdays[0] - b.weekdays[0]);
}

/**
 * Ghép lịch nhắc vào Quy trình ca (QT02): việc có giờ chen đúng chỗ theo giờ, việc lúc vắng khách nằm sau khung "Khi vắng khách".
 * Hiện mọi nhắc việc kèm nhãn thứ; nhắc của thứ khác thì off (mờ, không tính là khung đang diễn ra).
 */
export function mergeReminders(blocks: QtBlock[], list: Reminder[], wd: number): QtBlock[] {
  const out = [...blocks];
  for (const r of sortReminders(list)) {
    const b: QtBlock = {
      at: r.at || undefined, title: 'Nhắc việc', tag: daysLabel(r.weekdays), remind: true, off: !r.weekdays.includes(wd),
      items: [...(r.at && r.at_label ? [{ text: r.at_label[0].toUpperCase() + r.at_label.slice(1), note: true }] : []), ...r.items.map((text) => ({ text })), ...(r.note ? [{ text: r.note, note: true }] : [])]
    };
    let i: number;
    if (r.at) {
      i = out.findIndex((x) => !!x.at && x.at > r.at!);
      if (i < 0) i = out.length;
    } else {
      i = out.reduce((k, x, n) => (!x.at ? n + 1 : k), 0) || out.length;
    }
    out.splice(i, 0, b);
  }
  return out;
}

/** Mọi nhắc việc đang dùng mà người xem được phép thấy (RLS) */
export async function fetchReminders(): Promise<Reminder[]> {
  const { data, error } = await supabase.from('outlet_reminders').select('id,outlet_ids,weekdays,at,at_label,items,note').eq('status', 'active');
  if (error) throw error;
  return parseReminders(data);
}
export function parseReminders(data: unknown): Reminder[] {
  return sortReminders(((data || []) as Reminder[]).map((r) => ({ ...r, at: r.at ? r.at.slice(0, 5) : null })));
}
export async function saveReminder(p: Omit<Reminder, 'id'> & { id?: string; client_id: string }) {
  const { error } = await supabase.rpc('fn_save_reminder', { p });
  if (error) throw error;
}
export async function cancelReminder(id: string) {
  const { error } = await supabase.rpc('fn_cancel_reminder', { p_id: id });
  if (error) throw error;
}
