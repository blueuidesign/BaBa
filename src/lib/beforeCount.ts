import { vnd } from './format';

/**
 * Khoản chi từ két ghi sau khi đếm (0206; việc 24, Tùng 23/12 16:52, 17:00; thiết kế SD03–SD13).
 * App chỉ biết giờ ghi, không biết giờ lấy tiền, nên phải hỏi. Trước khi đếm: vào kết quả lúc đếm, không trừ két nữa.
 * Sau khi đếm: kết quả giữ nguyên, trừ két như bình thường. Máy chủ tính lại và chặn nếu thiếu câu trả lời.
 */
export type BeforeInfo = {
  counted_at: string; outlet: string; ignore_vnd: number;
  /** Lệch lúc đếm, tiền đã bù, lệch sau khi bù; và ba số đó nếu khoản này lấy trước khi đếm */
  diff_vnd: number; topup_vnd: number; net_vnd: number; after_diff_vnd: number; after_net_vnd: number;
  /** Phần nhân viên bù dư nếu chọn Trước; chủ trả hay tự lấy lại từ két */
  excess_vnd: number; from_owner: boolean; handover_at: string | null;
  box_vnd: number; answer: boolean | null; reason: string | null;
  /** 0212 (Tùng 24/12 10:46): chỉ chủ và admin chọn được trước hay sau; nhân viên luôn là sau khi kiểm, chỉ thấy lời nhắc */ can_pick?: boolean;
};
/** Chọn Trước mà két thành thừa quá mức bỏ qua: báo có thể chọn nhầm, vẫn cho lưu (0212) */
export const goesOver = (i: BeforeInfo) => i.after_net_vnd > i.ignore_vnd;
export function beforeProblem(i: BeforeInfo | null, before: boolean | null): string | null {
  if (!i || i.can_pick === false) return null;
  if (before == null) return 'Chọn lấy tiền ra trước hay sau khi đếm két.';
  return null;
}
/** "đang thiếu" / "đang thừa" / "khớp" kèm số tiền, dùng cho bảng tính dưới lựa chọn Trước */
export const stateRow = (d: number): [string, string] => (d === 0 ? ['Két lúc đếm', 'khớp'] : [`Két lúc đếm đang ${d < 0 ? 'thiếu' : 'thừa'}`, vnd(Math.abs(d))]);
export const resultRow = (d: number, ignore: number): [string, string] => (d === 0 ? ['Két lúc đếm', 'khớp'] : [d < 0 ? 'Còn thiếu' : d > ignore ? 'Két thành thừa' : 'Còn thừa', vnd(Math.abs(d))]);
