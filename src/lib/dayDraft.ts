import type { Damage } from '../components/DamageStep';
import type { LeftoverUse } from '../components/MilkLeftover';
import type { CupCheck, CupCount, WeighCheck, WeighInput } from './weigh';

/**
 * Lưu tạm Ghi cuối ngày trên máy (việc 8 Hà nhắn; Tùng 22/12 14:47, 20:51; thiết kế LT01–LT04).
 * Nhập tới đâu giữ tới đó, trừ Kiểm tiền: thoát màn là phải đếm lại, không giữ số cũ (Tùng 24/12 09:58). Chỉ khi bấm Lưu thành công thì số mới vào cơ sở dữ liệu và bản tạm bị xóa.
 * Bản tạm tính riêng theo người, cơ sở, ngày ghi; chỉ nằm trên máy này; chỉ dùng trong ngày nhập (qua 0 giờ thì bỏ, kể cả ghi bù).
 */
/** Mã phần, không phải thứ tự (thứ tự ở partOrder): 4 Kiểm tiền, 2 Chai tồn, 1 Chai hủy, 3 Hủy hàng hỏng, 6 Kiểm nguyên liệu tồn (có nơi, có ngày không có), 5 Xác nhận. */
export type DayEndStep = 1 | 2 | 3 | 4 | 5 | 6;
export type DayDraftForm = {
  waste: Record<string, number>; left: Record<string, number>; milk: Record<string, number>; uses: Record<string, LeftoverUse>;
  damage: Damage; who: { by: string | null; resp: string | null } | null;
  weighIn: Record<string, WeighInput>; cups: Record<string, CupCount>; weighCheck: WeighCheck[] | null; weighSend: unknown[] | null;
  /** 0207: kết quả so ly với ly. Bản tạm cũ không có. */ cupCheck?: CupCheck[];
  /** 0194: ngày không bắt buộc mà người ghi chọn Kiểm luôn hôm nay. Bản tạm cũ không có. */
  weighOpt?: boolean;
  /** 0196: giờ đong (lúc gõ số cân cuối cùng, hoặc giờ người ghi tự chọn). Bản tạm cũ không có. */
  weighAt?: string | null;
};
export type DayDraft = { v: 1; day: string; at: string; editId: string | null; step: DayEndStep; done: DayEndStep[]; form: DayDraftForm; /** Số liệu người nhập đã thấy lúc nhập dở; bản tạm cũ chưa có */ snap?: DaySnap | null; /** 0222: đang đếm lại tiền ở bản đã lưu (giờ mới); không có thì là sửa số đã ghi, giữ giờ cũ */ recount?: boolean };

const PREFIX = 'baba.cuoi-ngay.nhap:';
export const draftKey = (user: string, outlet: string, date: string) => `${PREFIX}${user}:${outlet}:${date}`;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const store = (): Store | null => { try { return localStorage; } catch { return null; } };

/** Đọc bản tạm; bản của hôm trước hoặc hỏng thì trả null. today: ngày Việt Nam hiện tại. */
export function readDraft(key: string, today: string, s: Store | null = store()): DayDraft | null {
  try {
    const d = JSON.parse(s?.getItem(key) || 'null') as DayDraft | null;
    if (!d || d.v !== 1 || d.day !== today || !d.form) return null;
    // Bản tạm ghi trước 0210 còn số tiền: bỏ, phần Kiểm tiền luôn là chưa làm
    const { cash: _c, cashReason: _r, way: _w, topupRaw: _t, countDone: _d, note: _n, ...form } = d.form as DayDraftForm & Record<string, unknown>;
    return { ...d, form: form as DayDraftForm, done: d.done.filter((k) => k !== 4) };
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
  done.some((k) => k !== 4) || some(f.waste) || some(f.left) || some(f.milk) || some(f.uses) || some(f.damage) || some(f.weighIn) || some(f.cups);

/**
 * Bản tạm còn dùng được không so với bản đã lưu trên máy chủ: ghi mới thì ngày đó phải chưa ai lưu;
 * đang sửa thì bản đang sửa phải còn là bản hiệu lực.
 */
export const draftFits = (d: DayDraft, existingId: string | null) => (d.editId || null) === existingId;

/** Thứ tự các phần phải làm trước khi Xác nhận (Tùng 24/12 09:58). */
export const partOrder = (needWeigh: boolean): DayEndStep[] => (needWeigh ? [4, 2, 1, 3, 6] : [4, 2, 1, 3]);
export const PART_NAME: Record<DayEndStep, string> = { 1: 'Chai hủy', 2: 'Chai tồn', 3: 'Hủy hàng hỏng', 6: 'Kiểm nguyên liệu tồn', 4: 'Kiểm tiền', 5: 'Xác nhận' };
/** Phần chưa làm xong. Phần cân chỉ xong khi đã bấm Đối chiếu (weighSend có dữ liệu). */
export const missingParts = (done: DayEndStep[], weighed: boolean, needWeigh: boolean): DayEndStep[] =>
  partOrder(needWeigh).filter((k) => (k === 6 ? !weighed : !done.includes(k)));

// ===== Có gì đổi từ lúc nhập dở (Tùng 22/12 21:43): báo trước khi cho làm tiếp =====
/** Số liệu của ngày đang ghi mà các phần dựa vào. mv: giờ (máy chủ) của phát sinh kho gần nhất ngoài bán hàng. */
export type DaySnap = {
  sold: Record<string, number>; cash: number; transfer: number; unpaid: number; open: number; expense: number; given: number; taken: number;
  mv: string; items: string[];
};
export type StockMove = { created_at: string; ref_table: string | null; ingredient_id: string; qty_delta?: number };
export type DayChange =
  | { kind: 'sold'; add: Record<string, number>; parts: DayEndStep[] }
  | { kind: 'money'; label: string; from: number; to: number; parts: DayEndStep[] }
  | { kind: 'stock'; label: string; ids: string[]; parts: DayEndStep[] }
  | { kind: 'items'; more: string[]; less: string[]; parts: DayEndStep[] };

const MOVE_LABEL: Record<string, string> = {
  stock_transfers: 'Nhận, giao hàng', purchases: 'Nhập hàng', waste_records: 'Hủy hàng', stock_counts: 'Kiểm kho', thaws: 'Rã đông',
  cook_batches: 'Nấu', soak_batches: 'Ngâm, luộc', production_batches: 'Nấu nước đường'
};
export const lastMove = (moves: StockMove[]) => moves.reduce((a, m) => (m.created_at > a ? m.created_at : a), '');

export function snapChanges(was: DaySnap, now: DaySnap, moves: StockMove[]): DayChange[] {
  const out: DayChange[] = [];
  const add: Record<string, number> = {};
  for (const id of new Set([...Object.keys(was.sold), ...Object.keys(now.sold)])) {
    const d = (now.sold[id] || 0) - (was.sold[id] || 0);
    if (d) add[id] = d;
  }
  if (some(add)) out.push({ kind: 'sold', add, parts: [2, 6] });
  const money = (label: string, from: number, to: number, parts: DayEndStep[]) => { if (from !== to) out.push({ kind: 'money', label, from, to, parts }); };
  money('Tiền mặt bán hàng', was.cash, now.cash, [4]);
  money('Chuyển khoản', was.transfer, now.transfer, []);
  money('Đơn chưa ghi cách nhận tiền', was.unpaid, now.unpaid, []);
  money('Két đầu ca', was.open, now.open, [4]);
  money('Chi từ két', was.expense, now.expense, [4]);
  money('Chủ giao tiền mặt', was.given, now.given, [4]);
  money('Đã giao tiền cho chủ', was.taken, now.taken, [4]);
  const by = new Map<string, Set<string>>();
  for (const m of moves) if (m.created_at > was.mv) {
    const l = MOVE_LABEL[m.ref_table || ''] || 'Thay đổi kho khác';
    by.set(l, (by.get(l) || new Set()).add(m.ingredient_id));
  }
  for (const [label, ids] of by) out.push({ kind: 'stock', label, ids: [...ids], parts: [6] });
  // Danh sách rỗng là không có bước cân hoặc tải lỗi: không so
  if (was.items.length && now.items.length) {
    const more = now.items.filter((i) => !was.items.includes(i)), less = was.items.filter((i) => !now.items.includes(i));
    if (more.length || less.length) out.push({ kind: 'items', more, less, parts: [6] });
  }
  return out;
}

const list = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 3).join(', ')} và ${xs.length - 3} loại nữa` : xs.join(', '));
const dong = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
/** Một dòng dễ đọc cho mỗi thay đổi. */
export function changeText(c: DayChange, product: (id: string) => string, ingredient: (id: string) => string): string {
  if (c.kind === 'money') return `${c.label}: ${dong(c.from)}, nay là ${dong(c.to)}`;
  if (c.kind === 'stock') return `${c.label}: ${list(c.ids.map(ingredient))}`;
  if (c.kind === 'items') return [c.more.length ? `Danh sách cân thêm ${list(c.more.map(ingredient))}` : '', c.less.length ? `Danh sách cân bớt ${list(c.less.map(ingredient))}` : ''].filter(Boolean).join('. ');
  const part = (sign: 1 | -1) => list(Object.entries(c.add).filter(([, n]) => n * sign > 0).map(([id, n]) => `${Math.abs(n)} ${product(id)}`));
  const up = part(1), down = part(-1);
  return [up ? `Bán thêm ${up}` : '', down ? `Đơn hủy hoặc sửa, bớt ${down}` : ''].filter(Boolean).join('. ');
}
