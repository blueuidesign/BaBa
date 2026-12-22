import type { Damage } from '../components/DamageStep';
import type { LeftoverUse } from '../components/MilkLeftover';
import type { CupCount, WeighCheck, WeighInput } from './weigh';

/**
 * Lưu tạm Ghi cuối ngày trên máy (việc 8 Hà nhắn; Tùng 22/12 14:47, 20:51; thiết kế LT01–LT04).
 * Nhập tới đâu giữ tới đó, ở mọi bước. Chỉ khi bấm Lưu thành công thì số mới vào cơ sở dữ liệu và bản tạm bị xóa.
 * Bản tạm tính riêng theo người, cơ sở, ngày ghi; chỉ nằm trên máy này; chỉ dùng trong ngày nhập (qua 0 giờ thì bỏ, kể cả ghi bù).
 */
/** 1 Chai hủy, 2 Chai tồn, 3 Hủy hàng hỏng, 6 Kiểm nguyên liệu tồn (giữa 3 và 4; có nơi, có ngày không có), 4 Kiểm tiền, 5 Xác nhận. */
export type DayEndStep = 1 | 2 | 3 | 4 | 5 | 6;
export type DayDraftForm = {
  waste: Record<string, number>; left: Record<string, number>; milk: Record<string, number>; uses: Record<string, LeftoverUse>;
  damage: Damage; who: { by: string | null; resp: string | null } | null;
  weighIn: Record<string, WeighInput>; cups: Record<string, CupCount>; weighCheck: WeighCheck[] | null; weighSend: unknown[] | null;
  /** 0194: ngày không bắt buộc mà người ghi chọn Kiểm luôn hôm nay. Bản tạm cũ không có. */
  weighOpt?: boolean;
  cash: string; cashReason: string; countDone: boolean; note: string;
};
export type DayDraft = { v: 1; day: string; at: string; editId: string | null; step: DayEndStep; done: DayEndStep[]; form: DayDraftForm };

const PREFIX = 'baba.cuoi-ngay.nhap:';
export const draftKey = (user: string, outlet: string, date: string) => `${PREFIX}${user}:${outlet}:${date}`;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const store = (): Store | null => { try { return localStorage; } catch { return null; } };

/** Đọc bản tạm; bản của hôm trước hoặc hỏng thì trả null. today: ngày Việt Nam hiện tại. */
export function readDraft(key: string, today: string, s: Store | null = store()): DayDraft | null {
  try {
    const d = JSON.parse(s?.getItem(key) || 'null') as DayDraft | null;
    return d && d.v === 1 && d.day === today && !!d.form ? d : null;
  } catch { return null; }
}
/** Trả false khi máy không cho lưu (hết chỗ, chế độ riêng tư) để màn hình báo người nhập. */
export function writeDraft(key: string, d: DayDraft, s: Store | null = store()): boolean {
  try { if (!s) return false; s.setItem(key, JSON.stringify(d)); return true; } catch { return false; }
}
export function clearDraft(key: string, s: Store | null = store()) { try { s?.removeItem(key); } catch { /* bỏ qua */ } }
/** Xóa mọi bản tạm không phải của hôm nay. */
export function purgeDrafts(today: string, s: Store | null = store()) {
  try {
    if (!s) return;
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => !!k && k.startsWith(PREFIX));
    for (const k of keys) if (!readDraft(k, today, s)) s.removeItem(k);
  } catch { /* bỏ qua */ }
}

const some = (o: object) => Object.keys(o).length > 0;
/** Đã nhập gì chưa; chưa nhập gì thì không cần giữ bản tạm. */
export const hasInput = (f: DayDraftForm, done: DayEndStep[]) =>
  done.length > 0 || some(f.waste) || some(f.left) || some(f.milk) || some(f.uses) || some(f.damage) || some(f.weighIn) || some(f.cups) || f.cash !== '' || f.note !== '';

/**
 * Bản tạm còn dùng được không so với bản đã lưu trên máy chủ: ghi mới thì ngày đó phải chưa ai lưu;
 * đang sửa thì bản đang sửa phải còn là bản hiệu lực.
 */
export const draftFits = (d: DayDraft, existingId: string | null) => (d.editId || null) === existingId;

/** Thứ tự các phần phải làm trước khi Xác nhận. */
export const partOrder = (needWeigh: boolean): DayEndStep[] => (needWeigh ? [1, 2, 3, 6, 4] : [1, 2, 3, 4]);
export const PART_NAME: Record<DayEndStep, string> = { 1: 'Chai hủy', 2: 'Chai tồn', 3: 'Hủy hàng hỏng', 6: 'Kiểm nguyên liệu tồn', 4: 'Kiểm tiền', 5: 'Xác nhận' };
/** Phần chưa làm xong. Phần cân chỉ xong khi đã bấm Đối chiếu (weighSend có dữ liệu). */
export const missingParts = (done: DayEndStep[], weighed: boolean, needWeigh: boolean): DayEndStep[] =>
  partOrder(needWeigh).filter((k) => (k === 6 ? !weighed : !done.includes(k)));
