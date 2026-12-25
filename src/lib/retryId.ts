/**
 * Gửi lại sau khi rớt mạng không ghi hai lần (Tùng 25/12 10:05, test tự động).
 * Máy chủ có thể đã lưu xong nhưng câu trả lời bị rơi giữa đường: màn báo "Không kết nối được máy chủ",
 * người dùng bấm lại, và nếu lần sau mang client_id mới thì tiền, kho bị ghi hai lần.
 * Vì vậy lần gọi hỏng vì mạng được nhớ lại client_id theo đúng nội dung gửi; gửi lại y nội dung thì dùng lại mã đó.
 * Có câu trả lời của máy chủ (được hay bị từ chối) thì quên, nên lần ghi giống hệt sau đó vẫn là một lần ghi mới.
 */
const KEEP_MS = 15 * 60_000;
const ids = new Map<string, { id: string; at: number }>();
/** Giờ do máy tự điền mỗi lần bấm, không tính là nội dung khác */
const CLOCK = new Set(['client_id', 'p_client_id', 'placed_at']);

const contentKey = (fn: string, args: unknown) => fn + JSON.stringify(args, (k, v) => (CLOCK.has(k) ? undefined : v));
const idOf = (a: any): string | undefined => a?.p?.client_id ?? a?.p_client_id;

export const isNetworkError = (e: { message?: string; code?: string } | null | undefined) =>
  !!e && !e.code && /Failed to fetch|NetworkError|network|Load failed|timed? ?out|aborted/i.test(e.message || '');

/** Trả lại tham số để gửi: cùng nội dung với lần vừa hỏng vì mạng thì mang client_id của lần đó. */
export function withRetryId(fn: string, args: any, now = Date.now()): any {
  if (!idOf(args)) return args;
  const old = ids.get(contentKey(fn, args));
  if (!old || now - old.at > KEEP_MS) return args;
  return args.p?.client_id ? { ...args, p: { ...args.p, client_id: old.id } } : { ...args, p_client_id: old.id };
}

/** Gọi sau khi có kết quả: hỏng vì mạng thì nhớ mã, còn lại thì quên. */
export function noteResult(fn: string, args: any, error: { message?: string; code?: string } | null | undefined, now = Date.now()) {
  const id = idOf(args);
  if (!id) return;
  const key = contentKey(fn, args);
  if (isNetworkError(error)) ids.set(key, { id, at: now });
  else ids.delete(key);
}
