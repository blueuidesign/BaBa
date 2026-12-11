/**
 * Hỏi "Bạn đang làm cho <cơ sở>?" (Tùng 11/12 11:11–11:42, thiết kế KC01–KC02, migration 0160).
 * Chủ mở chức năng ghi ở chi nhánh có nhân viên thì hỏi; mỗi lượt vào một cơ sở hỏi tối đa 2 lần.
 * Một lượt vào kéo dài tới khi đổi sang cơ sở khác; đóng mở app mà vẫn ở cơ sở đó thì không tính lại (H1).
 */
export const ASK_MAX = 2;
export const ASK_KEY = 'kho-baba-hoi-co-so';
export type AskState = { outletId: string; n: number };

/** Gọi khi chọn cơ sở: đổi sang cơ sở khác thì bắt đầu lượt mới. */
export function startVisit(s: AskState | null, outletId: string): AskState {
  return s && s.outletId === outletId ? s : { outletId, n: 0 };
}
/** Còn được hỏi ở cơ sở này không. */
export function canAsk(s: AskState | null, outletId: string): boolean {
  return startVisit(s, outletId).n < ASK_MAX;
}
/** Ghi nhận đã hỏi thêm một lần. */
export function countAsk(s: AskState | null, outletId: string): AskState {
  const v = startVisit(s, outletId);
  return { outletId, n: v.n + 1 };
}

export function readAsk(): AskState | null {
  try {
    const v = JSON.parse(localStorage.getItem(ASK_KEY) || 'null');
    return v && typeof v.outletId === 'string' && typeof v.n === 'number' ? v : null;
  } catch {
    return null;
  }
}
export function writeAsk(s: AskState) {
  try { localStorage.setItem(ASK_KEY, JSON.stringify(s)); } catch { /* máy chặn lưu thì bỏ qua */ }
}
