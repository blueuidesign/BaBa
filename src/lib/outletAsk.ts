/**
 * Hỏi "Bạn đang làm cho <cơ sở>?" (thiết kế KC01–KC02, migration 0160).
 * Chủ mở chức năng ghi ở chi nhánh có nhân viên thì hỏi. Mỗi lần chọn chi nhánh, mỗi chức năng
 * chỉ hỏi một lần (Tùng 11/12 12:15, thay "tối đa 2 lần mỗi lượt vào" của 11:38).
 * Một lần chọn kéo dài tới khi đổi sang cơ sở khác; đóng mở app mà vẫn ở cơ sở đó thì không tính lại (H1).
 */
export const ASK_KEY = 'kho-baba-hoi-co-so-2';
export type AskState = { outletId: string; done: string[] };

/** Gọi khi chọn cơ sở: đổi sang cơ sở khác thì bắt đầu lần chọn mới. */
export function startVisit(s: AskState | null, outletId: string): AskState {
  return s && s.outletId === outletId ? s : { outletId, done: [] };
}
/** Chức năng này đã được hỏi trong lần chọn cơ sở này chưa. */
export function canAsk(s: AskState | null, outletId: string, fn: string): boolean {
  return !startVisit(s, outletId).done.includes(fn);
}
/** Ghi nhận đã hỏi chức năng này. */
export function countAsk(s: AskState | null, outletId: string, fn: string): AskState {
  const v = startVisit(s, outletId);
  return v.done.includes(fn) ? v : { outletId, done: [...v.done, fn] };
}

export function readAsk(): AskState | null {
  try {
    const v = JSON.parse(localStorage.getItem(ASK_KEY) || 'null');
    return v && typeof v.outletId === 'string' && Array.isArray(v.done) ? v : null;
  } catch {
    return null;
  }
}
export function writeAsk(s: AskState) {
  try { localStorage.setItem(ASK_KEY, JSON.stringify(s)); } catch { /* máy chặn lưu thì bỏ qua */ }
}
