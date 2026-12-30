import { createClient } from '@supabase/supabase-js';
import { noteResult, withRetryId } from './retryId';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !key) {
  // Báo rõ khi quên khai báo biến môi trường trên Vercel
  console.error('Thiếu VITE_SUPABASE_URL hoặc VITE_SUPABASE_ANON_KEY');
}

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kho-baba-auth' }
});

/** Đổi lỗi Supabase/Postgres thành câu tiếng Việt cho người dùng. */
export function errorText(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  if (!e) return 'Có lỗi không rõ, thử lại sau.';
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'Mất mạng. Kiểm tra kết nối rồi thử lại.';
  const msg = e.message || '';
  if (/Failed to fetch|NetworkError|network|Load failed/i.test(msg)) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  if (/Token has expired|invalid/i.test(msg) && /otp|token/i.test(msg)) return 'Mã không đúng hoặc đã hết hạn.';
  if (/rate limit|security purposes/i.test(msg)) return 'Bạn thao tác quá nhanh. Đợi một chút rồi thử lại.';
  if (/statement timeout/i.test(msg)) return 'Máy chủ đang quá tải nên trả lời chậm. Đợi một lát rồi thử lại.';
  if (e.code === 'VIEW_AS') return msg;
  if (e.code === '42501') return msg || 'Bạn không có quyền làm việc này.';
  // Hai người lưu cùng lúc: máy chủ chỉ giữ bản tới trước
  if (e.code === '23505') return /day_ends/.test(msg) ? 'Người khác vừa ghi cuối ngày cho ngày này nên bản của bạn chưa lưu. Về Trang chủ, mở lại Ghi cuối ngày để xem bản đó.' : 'Người khác vừa lưu việc này trước bạn. Mở lại màn này để xem số mới.';
  // Lỗi do hàm fn_* ném ra đã là tiếng Việt
  return msg || 'Có lỗi không rõ, thử lại sau.';
}

/**
 * Xem như người khác (0139, Tùng 10/12 11:05): chỉ xem, không ghi được gì.
 * Khi bật, app chặn mọi hàm ghi fn_* và mọi insert/update/upsert/delete/upload ngay ở máy, trả lỗi tiếng Việt.
 */
export const VIEW_AS_KEY = 'kho-baba-view-as';
export type ViewAs = { id: string; name: string };
export function readViewAs(): ViewAs | null {
  try { const v = sessionStorage.getItem(VIEW_AS_KEY); return v ? JSON.parse(v) : null; } catch { return null; }
}
/** Hàm ghi: tên bắt đầu bằng các động từ ghi. Hàm đọc (fn_day_end_weigh_check, fn_delivery_plan, fn_org_settings…) không khớp. */
export const WRITE_FN = /^fn_(flow_(soak|cook|weigh|split|undo|edit|lock_plan)|post|reverse|save|set|add|adjust|admin|cancel|check_attendance|close|confirm|create|declare|delete|edit|finish|grant|invite|lock|log|mark|move|push|receive|remind|remove|replace|resolve|return|send|share|thaw|unlock|unreceive|state_item|job|view_as_context|prep_close|prep_reopen|prep_redo)/;
export function isWriteFn(name: string): boolean { return WRITE_FN.test(name) && name !== 'fn_view_as_context'; }

const roError = () => ({ data: null, error: { message: `Đang xem như ${readViewAs()?.name || 'người khác'}: chỉ xem, không lưu được. Bấm Thoát ở băng đỏ trên cùng để về tài khoản của anh.`, code: 'VIEW_AS' }, count: null, status: 403, statusText: 'view-as' });
/** Builder giả: gọi tiếp .eq(), .select()… vẫn được, cuối cùng trả lỗi chỉ xem */
const blocked = (): any => {
  const p: any = new Proxy(function () {}, {
    get: (_t, k) => (k === 'then' ? (ok: any, bad: any) => Promise.resolve(roError()).then(ok, bad) : () => p),
    apply: () => p
  });
  return p;
};
const origRpc = supabase.rpc.bind(supabase);
(supabase as any).rpc = (fn: string, ...rest: any[]) => {
  if (!isWriteFn(fn)) return (origRpc as any)(fn, ...rest);
  if (readViewAs()) return blocked();
  // Rớt mạng rồi bấm lại: giữ client_id của lần trước để không ghi hai lần (src/lib/retryId.ts)
  const args = withRetryId(fn, rest[0]);
  const q = (origRpc as any)(fn, args, ...rest.slice(1));
  const then = q.then.bind(q);
  q.then = (ok: any, bad: any) => then((r: any) => { noteResult(fn, args, r?.error); return r; }).then(ok, bad);
  return q;
};
const origFrom = supabase.from.bind(supabase);
(supabase as any).from = (t: string) => {
  const b: any = origFrom(t);
  if (!readViewAs()) return b;
  for (const m of ['insert', 'update', 'upsert', 'delete']) b[m] = () => blocked();
  return b;
};
const origStorageFrom = supabase.storage.from.bind(supabase.storage);
(supabase.storage as any).from = (bucket: string) => {
  const b: any = origStorageFrom(bucket);
  if (!readViewAs()) return b;
  for (const m of ['upload', 'update', 'remove', 'move', 'copy']) b[m] = () => Promise.resolve(roError());
  return b;
};
