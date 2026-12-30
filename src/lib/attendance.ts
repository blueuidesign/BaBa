import { supabase } from './supabase';

/** Chấm công và Ghi đầu ngày (migration 0090, thiết kế CC01–CC07). Mốc giờ lấy từ máy chủ, không viết cứng ở đây. */
export type AttSettings = {
  /** checkin_earliest (0115): chấm vào trước giờ này thì chờ chủ duyệt */
  checkin_earliest?: string; checkin_deadline: string;
  /** 0115: chấm vào sau late_cutoff thì không tính công, chờ chủ duyệt; vào sau checkin_deadline (tới late_cutoff) trừ late_penalty_vnd */
  late_cutoff?: string; late_penalty_vnd?: number;
  /** 0123: lương một giờ (Tùng 09/12 16:36, tạm 30.000), sửa ở Thiết lập */
  hourly_wage_vnd?: number;
  /** 0118: chụp ảnh cơ sở từ photo_from tới photo_until */
  photo_from?: string; photo_until?: string; work_start: string; work_end: string; checkout_deadline: string; checkout_last: string; day_end_deadline: string; owner_alert_time: string;
  photos_per_check: number; photo_keep_days: number; server_now: string;
  /** 0137 (Tùng 10/12 10:36): chấm ra mở từ checkout_open, ghi cuối ngày hôm nay mở từ day_end_open */
  checkout_open?: string; day_end_open?: string;
  /** 0167 (Tùng 11/12 15:14): giờ nên ghi cuối ngày (10:20 từ 0195); ghi sớm hơn thì báo chủ ở Cần xử lý */
  day_end_target?: string;
  /** 0170: giờ máy chủ lúc trả về (mili giây từ 1970), để tính độ lệch đồng hồ điện thoại */
  server_ms?: number;
};
export type AttRow = {
  user_id: string; name: string; business_date: string;
  /** manual (0094): ngày quên chấm vào hẳn, chỉ có dòng chủ ghi công; khi đó in_id, in_at, in_time rỗng. */
  manual?: boolean;
  in_id: string | null; in_at: string | null; in_time: string | null; in_note: string | null; in_late: boolean; work_from: string; work_minutes: number; no_credit: boolean;
  /** Từ 0093: work_minutes là số có hiệu lực (đã tính lần chủ sửa mới nhất), orig_minutes là số app tự tính. */
  orig_minutes?: number; adjusted?: boolean; adjustments?: AttAdjustment[];
  /** 0115 (Tùng 09/12): ngày chờ chủ duyệt mới tính công. in_early: chấm vào trước giờ sớm nhất; out_late: chấm ra sau hạn; out_missing: quá hạn chưa chấm ra.
   *  approve_from, approve_to: giờ công nếu chủ duyệt (tính như chấm đúng giờ). */
  pending?: 'in_early' | 'in_too_late' | 'out_late' | 'out_missing' | 'out_early' | null; approve_from?: string | null; approve_to?: string | null; in_early?: boolean; in_too_late?: boolean;
  /** Tiền trừ có hiệu lực; auto_penalty_vnd là số app tự trừ nếu chủ duyệt mà không chọn khác; late_penalty_vnd là mức trừ trong Thiết lập */
  penalty_vnd?: number; auto_penalty_vnd?: number; late_penalty_vnd?: number;
  out_id: string | null; out_at: string | null; out_time: string | null; out_late: boolean; out_missing: boolean; out_early: boolean;
  day_end_at: string | null; day_end_late: boolean; day_end_missing: boolean;
  in_photos: string[]; out_photos: string[];
};

export type AttAdjustment = { work_from: string; work_to: string; minutes: number; penalty_vnd?: number | null; reason: string; by: string; at: string };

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
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('fn_attendance_settings', { p_outlet: outletId });
  if (error) throw error;
  return parseAttSettings(data, t0);
}
export function parseAttSettings(data: unknown, t0: number): AttSettings {
  const st = data as AttSettings;
  if (typeof st.server_ms === 'number') serverOffsetMs = clockOffset(st.server_ms, t0, Date.now());
  return st;
}

/** Độ lệch giờ máy chủ so với điện thoại (ms), cập nhật mỗi lần tải mốc giờ chấm công (0170, sự cố 12/12 06:10). */
let serverOffsetMs = 0;
/** Máy chủ ghi giờ khoảng giữa lúc gửi và lúc nhận nên lấy điểm giữa. */
export const clockOffset = (serverMs: number, sentMs: number, recvMs: number) => Math.round(serverMs - (sentMs + recvMs) / 2);
/** Giờ máy chủ hiện tại theo Asia/Ho_Chi_Minh, dạng HH:MM. */
export function serverHM(nowMs = Date.now(), offsetMs = serverOffsetMs): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(nowMs + offsetMs));
}
/** Máy chủ từ chối chấm công vì thiếu lý do chấm muộn (thông báo của fn_check_attendance). */
export const needsLateNote = (msg: string | null | undefined) => !!msg && msg.includes('cần ghi lý do chấm muộn');
export async function fetchAttendance(outletId: string, from: string, to: string): Promise<AttRow[]> {
  const { data, error } = await supabase.rpc('fn_attendance', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return (data as AttRow[]) || [];
}

export const PENDING_LABEL: Record<string, string> = {
  in_early: 'chấm vào quá sớm', out_early: 'chấm ra trước giờ kết thúc ca', in_too_late: 'chấm vào quá muộn', out_late: 'chấm ra sau hạn', out_missing: 'không chấm ra',
};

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

/** Chủ sửa giờ công một ngày của một người (0093). Mỗi lần sửa là một dòng mới, lần mới nhất có hiệu lực. */
export async function adjustAttendance(p: { outlet_id: string; user_id: string; business_date: string; work_from: string; work_to: string; reason: string; client_id: string; penalty_vnd?: number | null }) {
  const { error } = await supabase.rpc('fn_adjust_attendance', { p });
  if (error) throw error;
}

export type PersonSum = { user_id: string; name: string; days: number; minutes: number; penalty: number; inLate: number; outBad: number; endBad: number; adjusted: number };
/** Cộng bảng công theo người. Ngày không tính công vẫn đếm là một ngày có chấm vào, giờ công bằng 0. */
export function sumByPerson(rows: AttRow[]): PersonSum[] {
  const acc: Record<string, PersonSum> = {};
  for (const r of rows) {
    const p = (acc[r.user_id] ||= { user_id: r.user_id, name: r.name, days: 0, minutes: 0, penalty: 0, inLate: 0, outBad: 0, endBad: 0, adjusted: 0 });
    p.days += 1; p.minutes += r.work_minutes; p.penalty += r.penalty_vnd || 0; p.inLate += r.in_late ? 1 : 0; p.outBad += r.out_late || r.out_missing ? 1 : 0;
    p.endBad += r.day_end_late || r.day_end_missing ? 1 : 0; p.adjusted += r.adjusted ? 1 : 0;
  }
  return Object.values(acc).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

/** Lương tạm tính (Tùng 09/12 16:36): giờ công × lương một giờ − tiền trừ; không có thưởng, tạm ứng, nghỉ. Làm tròn tới đồng. */
export const payOf = (minutes: number, penalty: number, rate: number) => Math.round((minutes / 60) * rate) - penalty;

/** Dòng cho file bảng công: phần cộng theo người ở trên, từng ngày ở dưới. Giờ công ghi bằng phút để cộng được trong Excel. */
export function timesheetCsvRows(rows: AttRow[], rate?: number): (string | number)[][] {
  const out: (string | number)[][] = [['Theo người'], ['Tên', 'Số ngày', 'Phút công', 'Giờ công', 'Tiền trừ', ...(rate != null ? ['Lương một giờ', 'Lương tạm tính'] : []), 'Vào trễ', 'Ra trễ hoặc quên', 'Cuối ngày trễ hoặc chưa ghi', 'Ngày chủ đã sửa công']];
  for (const p of sumByPerson(rows)) out.push([p.name, p.days, p.minutes, hoursLabel(p.minutes), p.penalty, ...(rate != null ? [rate, payOf(p.minutes, p.penalty, rate)] : []), p.inLate, p.outBad, p.endBad, p.adjusted]);
  out.push([], ['Theo ngày'], ['Ngày', 'Tên', 'Giờ vào', 'Giờ ra', 'Phút công', 'Phút app tự tính', 'Tiền trừ', 'Ghi chú', 'Lý do sửa công', 'Người sửa']);
  for (const r of [...rows].sort((a, b) => a.business_date.localeCompare(b.business_date) || a.name.localeCompare(b.name, 'vi'))) {
    const notes = [r.manual && 'quên chấm công, chủ ghi', r.in_late && 'vào trễ', r.out_late && 'ra trễ', r.out_missing && 'quên chấm ra', r.out_early && 'về sớm', r.pending && `chờ duyệt (${PENDING_LABEL[r.pending]})`, r.no_credit && 'không tính công',
      r.day_end_late && 'ghi cuối ngày trễ', r.day_end_missing && 'chưa ghi cuối ngày', r.in_note].filter(Boolean).join('; ');
    const a = r.adjustments?.[0];
    out.push([r.business_date, r.name, r.in_time || '', r.out_time || '', r.work_minutes, r.orig_minutes ?? r.work_minutes, r.penalty_vnd || 0, notes, a?.reason || '', a?.by || '']);
  }
  return out;
}
