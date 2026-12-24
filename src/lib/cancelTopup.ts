import type { CashHandover } from './cash';
import { handLech } from './till';

/**
 * Hủy lần bàn giao có tiền bù (0216, M16; Tùng 24/12 16:07, thiết kế HB01–HB04).
 * Hủy chỉ bỏ việc đưa tiền cho chủ; số đếm và tiền bù lúc đó vẫn đã xảy ra, nên hỏi tiền bù đang ở đâu.
 */
export type TopupAt = 'taken' | 'left' | 'none';
export const TOPUP_AT_DONE: Record<'taken' | 'left', string> = { taken: 'nhân viên đã lấy lại', left: 'vẫn để trong két' };

/** Giữa ca thì bước Kiểm tiền đếm lại két nên không cần hỏi */
export const asksTopup = (h: Pick<CashHandover, 'in_shift' | 'topup_vnd'>) => !h.in_shift && !!h.topup_vnd;

/** Lần bàn giao gốc của một bản giữ lại (chọn lại nhiều lần thì đi ngược tới bản có số thật) */
export function originOf(id: string, hs: CashHandover[]): CashHandover | null {
  let h = hs.find((x) => x.id === id) || null;
  while (h?.cancel_topup) { const up = h.edit_of; h = hs.find((x) => x.id === up) || null; }
  return h;
}

/**
 * Sau khi hủy: tiền trong két và phần còn thiếu. cur là bản đang tính, h là lần bàn giao gốc.
 * ket = "Trong két còn" hiện tại (null khi không phải ngày hôm nay hoặc chưa ghi cuối ngày), endAt là giờ ghi cuối ngày.
 */
export function afterCancel(h: CashHandover, cur: CashHandover, where: TopupAt, ket: number | null, endAt: string | null) {
  const topup = h.topup_vnd || 0, lech = endAt ? handLech(h, endAt) : 0;
  const now = lech + (cur.topup_vnd || 0) + cur.keep_vnd - cur.box_vnd;
  const then = where === 'none' ? 0 : lech + (where === 'left' ? topup : 0);
  const lack = Math.max(0, (h.expected_vnd ?? h.counted_vnd ?? 0) - (h.counted_vnd ?? 0));
  return { ket: ket == null ? null : ket - now + then, short: where === 'none' ? h.known_short_vnd || 0 : where === 'left' ? Math.max(0, lack - topup) : lack };
}
