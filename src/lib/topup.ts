import { vnd } from './format';

/**
 * Nhân viên bù tiền thiếu ở Kiểm tiền (0201; việc 22, Tùng 23/12 10:04, 10:13, 10:26; thiết kế BU01–BU07).
 * Số đếm giữ nguyên, tiền bù ghi riêng (`day_ends.cash_topup_vnd`); tiền trong két = đếm được + bù.
 */
export type TopupWay = 'bu' | 'khong' | null;

/**
 * diff: đếm được − lẽ ra (null khi chưa đếm). raw: số gõ ở ô Số tiền bù, null nghĩa là bù đúng số đang thiếu.
 * short: thiếu quá mức bỏ qua nên được hỏi bù; left: lệch còn lại sau khi bù; needReason: phần còn lại bắt buộc có lý do.
 */
export function topupState(diff: number | null, ignore: number, way: TopupWay, raw: string | null) {
  const short = diff != null && diff < 0 && -diff > ignore;
  const lack = short ? -diff! : 0;
  const topup = short && way === 'bu' ? (raw == null ? lack : Number(raw) || 0) : 0;
  const left = (diff ?? 0) + topup;
  return { short, lack, topup, left, over: topup > lack, needReason: Math.abs(left) > ignore };
}

/** Việc còn thiếu trước khi sang bước sau; null là đủ. */
export function topupProblem(s: ReturnType<typeof topupState>, way: TopupWay, reason: string): string | null {
  if (s.short && !way) return `Tiền mặt thiếu ${vnd(s.lack)}. Xem lại đơn, đếm lại; vẫn thiếu thì chọn Bù tiền hoặc Không bù rồi bấm Tiếp theo.`;
  if (s.over) return `Số bù ${vnd(s.topup)} nhiều hơn số đang thiếu ${vnd(s.lack)}. Sửa lại số bù.`;
  if (s.short && way === 'bu' && !s.topup) return 'Chưa ghi số tiền bù. Gõ số bạn bỏ vào hộp, hoặc chọn Không bù, ghi lý do.';
  if (s.needReason && !reason) return s.topup ? `Còn thiếu ${vnd(-s.left)} sau khi bù. Chọn lý do rồi bấm Tiếp theo.`
    : `Tiền mặt lệch ${vnd(Math.abs(s.left))}. Xem lại đơn, đếm lại; vẫn lệch thì chọn lý do rồi bấm Tiếp theo.`;
  return null;
}

/** Đuôi chữ sau "thiếu 7.000 đ": ", đã bù" khi bù đủ, ", bù 5.000 đ" khi bù một phần. */
export const topupTail = (diff: number | null, topup: number | null | undefined) =>
  !topup ? '' : (diff ?? 0) + topup >= 0 ? ', đã bù' : `, bù ${vnd(topup)}`;

export const CASH_REASONS = ['Thối nhầm', 'Rơi, mất tiền', 'Không rõ', 'Khác'];

/**
 * Bù tiền ở màn Bàn giao (0205; Tùng 23/12 11:28, duyệt 14:11; thiết kế BU08–BU13, G1–G6).
 * expected: lẽ ra trong két; known: phần thiếu đã biết từ lúc kiểm tiền, chưa bù. Chưa ghi cuối ngày (shift) thì không bắt lý do,
 * phần chưa bù hiện lại ở bước Kiểm tiền; đã ghi thì chỉ bắt lý do cho phần thiếu thêm so với lúc kiểm tiền.
 */
export function handTopup(o: { expected: number | null; counted: number | null; known: number; shift: boolean; ignore: number; way: TopupWay; raw: string | null }) {
  const diff = o.expected == null || o.counted == null ? null : o.counted - o.expected;
  const s = topupState(diff, o.ignore, o.way, o.raw);
  const extra = Math.max(0, -s.left - o.known);
  return { ...s, diff, extra, needReason: s.short && !o.shift && extra > o.ignore };
}
export function handTopupProblem(s: ReturnType<typeof handTopup>, way: TopupWay, reason: string): string | null {
  if (!s.short) return null;
  if (!way) return `Tiền mặt thiếu ${vnd(s.lack)}. Đếm lại; vẫn thiếu thì chọn Bù tiền hoặc Không bù rồi bấm Bàn giao.`;
  if (s.over) return `Số bù ${vnd(s.topup)} nhiều hơn số đang thiếu ${vnd(s.lack)}. Sửa lại số bù.`;
  if (way === 'bu' && !s.topup) return 'Chưa ghi số tiền bù. Gõ số bạn bỏ vào, hoặc chọn Không bù.';
  if (s.needReason && !reason) return `Còn thiếu thêm ${vnd(s.extra)} so với lúc kiểm tiền. Chọn lý do rồi bấm Bàn giao.`;
  return null;
}

/** Phần của lần bàn giao dùng ở đây (CashHandover, CashRecord); lần giao trước 0205 không có các số này. */
export type HandShort = { counted_vnd?: number | null; topup_vnd?: number; expected_vnd?: number | null; short_reason?: string | null };
type Hand = HandShort & { outlet_id: string; business_date: string; in_shift?: boolean; state: string; created_at: string };
/** Các lần bù ở lần bàn giao SAU khi ghi cuối ngày, còn hiệu lực */
export const laterTopups = <H extends Hand>(hs: H[], outletId: string, date: string) =>
  hs.filter((h) => h.outlet_id === outletId && h.business_date === date && !h.in_shift && h.state !== 'cancelled' && !!h.topup_vnd);
/** Phần bù lúc bàn giao tính cho số thiếu lúc kiểm tiền: không quá số còn thiếu (cùng cách tính với _cash_bu ở DB) */
export const laterTopupFor = (diff: number | null, atCount: number | null | undefined, hs: HandShort[]) =>
  Math.min(hs.reduce((a, h) => a + (h.topup_vnd || 0), 0), Math.max(0, -((diff ?? 0) + (atCount || 0))));

/** "thiếu 34.000 đ, đã bù đủ. Lý do: Không rõ"; null khi lần bàn giao đủ tiền hoặc không có số đếm */
export function handShortText(h: HandShort, ignore = 1000): string | null {
  if (h.counted_vnd == null || h.expected_vnd == null) return null;
  const lack = h.expected_vnd - h.counted_vnd, b = h.topup_vnd || 0;
  if (lack <= ignore && !b) return null;
  return `thiếu ${vnd(lack)}, ${!b ? 'chưa bù' : b >= lack ? 'đã bù đủ' : `bù ${vnd(b)}, còn thiếu ${vnd(lack - b)}`}.${h.short_reason ? ` Lý do: ${h.short_reason}.` : ''}`;
}
