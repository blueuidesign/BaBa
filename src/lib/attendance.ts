import { supabase } from './supabase';

/** Chấm công và Ghi đầu ngày (migration 0090, thiết kế CC01–CC07). Mốc giờ lấy từ máy chủ, không viết cứng ở đây. */
export type AttSettings = {
  checkin_deadline: string; work_start: string; work_end: string; checkout_deadline: string; checkout_last: string; day_end_deadline: string; owner_alert_time: string;
  photos_per_check: number; photo_keep_days: number; server_now: string;
};
export type AttRow = {
  user_id: string; name: string; business_date: string;
  in_id: string; in_at: string; in_time: string; in_note: string | null; in_late: boolean; work_from: string; work_minutes: number; no_credit: boolean;
  out_id: string | null; out_at: string | null; out_time: string | null; out_late: boolean; out_missing: boolean; out_early: boolean;
  day_end_at: string | null; day_end_late: boolean; day_end_missing: boolean;
  in_photos: string[]; out_photos: string[];
};

export const BUCKET = 'attendance';
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const toHM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Công tính từ lúc nào: chấm không quá hạn thì từ giờ bắt đầu ca, quá hạn thì từ giờ chấm. Cùng phép tính với att_work_from ở DB. */
export function workFrom(inTime: string, deadline: string, start: string) {
  return toMin(inTime) <= toMin(deadline) ? start : inTime;
}
/** Số phút công, cùng phép tính với att_work_minutes ở DB: về sớm thì tính tới giờ chấm ra, chấm ra muộn vẫn chỉ tính tới giờ kết thúc ca. */
export function workMinutes(inTime: string, outTime: string | null, deadline: string, start: string, end: string) {
  const stop = outTime ? Math.min(toMin(end), toMin(outTime)) : toMin(end);
  return Math.max(0, stop - toMin(workFrom(inTime, deadline, start)));
}
export const minutesBetween = (a: string, b: string) => toMin(b) - toMin(a);
export const hoursLabel = (min: number) => (min % 60 === 0 ? `${min / 60} giờ` : `${Math.floor(min / 60)} giờ ${min % 60} phút`);
export { toHM };

export async function fetchAttSettings(outletId: string): Promise<AttSettings> {
  const { data, error } = await supabase.rpc('fn_attendance_settings', { p_outlet: outletId });
  if (error) throw error;
  return data as AttSettings;
}
export async function fetchAttendance(outletId: string, from: string, to: string): Promise<AttRow[]> {
  const { data, error } = await supabase.rpc('fn_attendance', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return (data as AttRow[]) || [];
}

/** Thu nhỏ ảnh chụp về cạnh dài tối đa 1280 px, JPEG, để tải nhanh và ít tốn chỗ. */
export async function shrinkPhoto(file: File, max = 1280, quality = 0.72): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Không xử lý được ảnh'))), 'image/jpeg', quality));
}

/** Tải một ảnh lên kho ảnh rồi gắn vào lần chấm công. Trả về đường dẫn ảnh. */
export async function uploadAttendancePhoto(outletId: string, date: string, eventId: string, file: File, id: string): Promise<string> {
  const blob = await shrinkPhoto(file);
  const path = `${outletId}/${date}/${id}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.rpc('fn_add_attendance_photo', { p: { event_id: eventId, path, client_id: id } });
  if (error) throw error;
  return path;
}

export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const d of data || []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}

/** Ngày làm gần nhất trước hôm nay mà cơ sở chưa ghi cuối ngày; null khi không có. Thiếu ngày đó thì chưa chấm công hôm nay được. */
export async function fetchPendingDay(outletId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('fn_attendance_pending_day', { p_outlet: outletId });
  if (error) throw error;
  return (data as string | null) || null;
}
