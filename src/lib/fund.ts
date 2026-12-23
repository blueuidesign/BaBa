import { supabase, errorText } from './supabase';
import { ddmm, timeHM } from './format';

/**
 * Quỹ chủ cơ sở (0204, việc 21; Tùng 23/12 09:58–11:18, thiết kế QY01–QY16).
 * Một quỹ cho bếp chính và các chi nhánh của bếp, gồm tiền mặt chủ đang cầm và tài khoản chung của chủ cơ sở.
 * Số dư = số ở lần kiểm làm mốc gần nhất + mọi khoản vào ra ghi sau lần đó; máy chủ tính, app chỉ trình bày.
 */
export type FundPlace = 'cash' | 'bank';
export type FundMoveKind = 'deposit' | 'withdraw' | 'in' | 'out';
export type FundItemKind = FundMoveKind | 'handover' | 'transfer' | 'expense' | 'give' | 'topup_back';
export type FundCount = {
  id: string; kind: 'init' | 'count'; at: string; cash: number; bank: number; app_cash: number | null; app_bank: number | null;
  action: 'init' | 'match' | 'adjust' | 'keep'; reason: string | null; edit_reason: string | null; edited: boolean; by: string | null;
};
export type FundLine = { kind: FundItemKind; source: string | null; outlet_id: string | null; cash: number; bank: number; n: number };
export type Fund = {
  on: boolean; started: boolean; now: string; cash: number; bank: number; anchor: FundCount; last: FundCount; lines: FundLine[];
  skipped: { n: number; vnd: number }; revenue: { cash: number; bank: number; none: number }; till_expense: { n: number; vnd: number };
  unmarked: { outlet_id: string; n: number; vnd: number; from_day: string; to_day: string }[];
  branches: { id: string; name: string; last_at: string | null; last_vnd: number | null; today: boolean }[];
  last_expense: { name: string; vnd: number; at: string } | null;
};
export type FundItem = {
  at: string; kind: FundItemKind; ref_id: string; outlet_id: string | null; cash: number; bank: number; title: string | null; day: string;
  skipped: boolean; amount: number; source: string | null; by: string | null;
};
export type FundHistory = {
  started_at?: string; items: FundItem[]; counts: FundCount[];
  cancelled?: { at: string; kind: FundMoveKind; amount: number; reason: string | null }[];
  days: { day: string; cash: number; bank: number }[];
};
export type FundCountDetail = FundCount & {
  status: string; kitchen_id: string; is_anchor: boolean; has_later: boolean; olds: { cash: number; bank: number; at: string; by: string | null }[];
};

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(errorText(error));
  return data as T;
}
export const fetchFund = (kitchen: string) => call<Fund>('fn_fund', { p_kitchen: kitchen });
export const fetchFundHistory = (kitchen: string, from: string | null, to: string | null) => call<FundHistory>('fn_fund_history', { p_kitchen: kitchen, p_from: from, p_to: to });
export const fetchFundCount = (id: string) => call<FundCountDetail>('fn_fund_get_count', { p_id: id });

/** Gọi hàm ghi. Trả về câu lỗi để hiện, hoặc null khi xong. */
export async function writeFund(fn: 'fn_fund_init' | 'fn_fund_move' | 'fn_fund_count' | 'fn_fund_edit_count', p: Record<string, unknown>): Promise<{ msg: string; stale: boolean } | null> {
  const { error } = await supabase.rpc(fn, { p });
  return error ? { msg: errorText(error), stale: error.hint === 'stale' } : null;
}
export async function cancelFundMove(id: string, reason: string): Promise<string | null> {
  const { error } = await supabase.rpc('fn_fund_cancel_move', { p_id: id, p_reason: reason });
  return error ? errorText(error) : null;
}

export const PLACE_NAME: Record<FundPlace, string> = { cash: 'Tiền mặt', bank: 'Tài khoản' };
export const SOURCE_NAME: Record<string, string> = { investor: 'Quỹ chủ đầu tư', other: 'Thu khác' };
export const MOVE_NAME: Record<FundMoveKind, string> = { deposit: 'Nộp vào tài khoản', withdraw: 'Rút tiền', in: 'Nhập thêm tiền', out: 'Lấy tiền ra khỏi quỹ' };
export const isMove = (k: FundItemKind): k is FundMoveKind => k === 'deposit' || k === 'withdraw' || k === 'in' || k === 'out';

const inName = (source: string | null) => (source === 'investor' ? 'Nhập từ quỹ chủ đầu tư' : 'Nhập từ thu khác');

/** Mỗi việc ghi tiền làm tiền mặt, tài khoản đổi bao nhiêu (dùng để xem trước, máy chủ tính lại khi lưu) */
export function moveEffect(kind: FundMoveKind, amount: number, place: FundPlace | null): { cash: number; bank: number } {
  if (kind === 'deposit') return { cash: -amount, bank: amount };
  if (kind === 'withdraw') return { cash: amount, bank: -amount };
  const v = kind === 'in' ? amount : -amount;
  return { cash: place === 'cash' ? v : 0, bank: place === 'bank' ? v : 0 };
}

/** Các dòng của "Vì sao ra số này" (QY04): theo thứ tự tiền vào, chuyển chỗ, tiền ra. cash, bank = null thì ô để trống. */
export type WhyRow = { key: string; title: string; sub: string; cash: number | null; bank: number | null };
export function whyRows(lines: FundLine[], nameOf: (id: string) => string): WhyRow[] {
  const out: (WhyRow & { o: number })[] = [];
  const add = (o: number, title: string, sub: string, cash: number, bank: number) => out.push({ o, key: `${o}-${title}-${sub}`, title, sub, cash: cash || null, bank: bank || null });
  for (const l of lines) {
    const b = l.outlet_id ? nameOf(l.outlet_id) : '';
    if (l.kind === 'handover') add(1, `Bàn giao từ ${b}`, `${l.n} lần, chủ đã nhận`, l.cash, 0);
    else if (l.kind === 'transfer') add(2, 'Khách chuyển khoản', `${b} · ${l.n} đơn`, 0, l.bank);
    else if (l.kind === 'in') add(3, inName(l.source), `${l.n} lần`, l.cash, l.bank);
    else if (l.kind === 'deposit') add(4, 'Nộp vào tài khoản', `Từ tiền mặt, ${l.n} lần`, l.cash, l.bank);
    else if (l.kind === 'withdraw') add(5, 'Rút tiền', `Từ tài khoản, ${l.n} lần`, l.cash, l.bank);
    else if (l.kind === 'expense') add(l.source === 'cash' ? 6 : 7, `Chi phí bằng ${l.source === 'cash' ? 'tiền mặt' : 'tài khoản'}`, `${l.n} khoản`, l.cash, l.bank);
    else if (l.kind === 'give') add(8, `Giao tiền lẻ cho ${b}`, `${l.n} lần`, l.cash, 0);
    else if (l.kind === 'topup_back') add(8, 'Trả lại tiền bù dư', `${b} · ${l.n} lần`, l.cash, 0);
    else add(9, 'Lấy ra khỏi quỹ', `${l.n} lần`, l.cash, l.bank);
  }
  return out.sort((x, y) => x.o - y.o || x.title.localeCompare(y.title, 'vi') || x.sub.localeCompare(y.sub, 'vi'));
}

/** Đối chiếu ở bước kết quả (QY09): gom các dòng thành thu, nhập, chi… cộng lại luôn bằng số trên app */
export function fundSums(lines: FundLine[]) {
  const sum = (k: FundItemKind) => lines.filter((l) => l.kind === k).reduce((a, l) => a + l.cash + l.bank, 0);
  return { revenue: sum('handover') + sum('transfer'), investor: lines.filter((l) => l.kind === 'in' && l.source === 'investor').reduce((a, l) => a + l.cash + l.bank, 0),
    other: lines.filter((l) => l.kind === 'in' && l.source !== 'investor').reduce((a, l) => a + l.cash + l.bank, 0), expense: 0 - sum('expense'), give: 0 - sum('give'), back: 0 - sum('topup_back'), out: 0 - sum('out') };
}

/** Lệch của một lần kiểm: đếm được trừ số trên app. Lệch 0 đồng mới là khớp. */
export function countDiff(cash: number, bank: number, appCash: number, appBank: number) {
  const dc = cash - appCash, db = bank - appBank;
  return { cash: dc, bank: db, total: dc + db, match: dc === 0 && db === 0 };
}

export const dayOf = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10);
export const atText = (iso: string) => `${ddmm(dayOf(iso))} ${timeHM(iso)}`;

/** Khoản chi của ngày trước ngày kiểm quỹ gần nhất: hỏi có trừ quỹ thêm không (QY15) */
export const beforeAnchor = (date: string, anchorAt: string | null | undefined) => !!anchorAt && date < dayOf(anchorAt);

export type HistFilter = 'all' | 'in' | 'out' | 'move' | 'count';
/** Một dòng trong lịch sử (QY10). vnd = null: chuyển chỗ trong quỹ hoặc không trừ quỹ, tổng quỹ không đổi. */
export type HistRow = { key: string; at: string; title: string; sub: string; vnd: number | null; amount: number; group: HistFilter; to?: string; cancelId?: string; skipped?: boolean };

export function historyDays(h: FundHistory, nameOf: (id: string) => string, filter: HistFilter): { day: string; cash: number; bank: number; rows: HistRow[] }[] {
  const by = new Map<string, HistRow[]>();
  const put = (day: string, r: HistRow) => { if (filter === 'all' || r.group === filter) by.set(day, [...(by.get(day) || []), r]); };
  const trans = new Map<string, FundItem[]>();
  for (const i of h.items) {
    const day = dayOf(i.at), b = i.outlet_id ? nameOf(i.outlet_id) : '', t = timeHM(i.at), place = i.cash ? 'Tiền mặt' : 'Tài khoản', who = i.by ? ` · ${i.by}` : '';
    if (i.kind === 'transfer') { const k = `${day}|${i.outlet_id}`; trans.set(k, [...(trans.get(k) || []), i]); continue; }
    const base = { key: `${i.kind}-${i.ref_id}`, at: i.at, amount: i.amount };
    const note = i.title && isMove(i.kind) ? ` · ${i.title}` : '';
    if (i.kind === 'handover') put(day, { ...base, title: `Bàn giao · ${b}`, sub: `${t} · Tiền mặt${i.by ? ` · ${i.by} nhận` : ''}`, vnd: i.cash, group: 'in', to: `/tien-mat/ban-ghi/handover/${i.ref_id}` });
    else if (i.kind === 'give') put(day, { ...base, title: `Giao tiền lẻ · ${b}`, sub: `${t} · Tiền mặt${who}`, vnd: i.cash, group: 'out', to: `/tien-mat/ban-ghi/give/${i.ref_id}` });
    else if (i.kind === 'topup_back') put(day, { ...base, title: `Trả lại tiền bù dư · ${b}`, sub: `${t} · Tiền mặt${who}`, vnd: i.cash, group: 'out', to: `/tien-mat/tra-bu?o=${i.outlet_id}&d=${i.day}` });
    else if (i.kind === 'expense') put(day, { ...base, title: i.title || 'Khoản chi', sub: `${t} · ${b} · ${i.skipped ? `Chi ngày ${ddmm(i.day)}, có trước lần kiểm nên không trừ quỹ` : PLACE_NAME[i.source as FundPlace]}`, vnd: i.skipped ? null : i.cash + i.bank, skipped: i.skipped, group: 'out', to: `/lich-su/expense/${i.ref_id}` });
    else if (i.kind === 'deposit') put(day, { ...base, title: 'Nộp vào tài khoản (từ tiền mặt)', sub: `${t} · Tiền mặt giảm, tài khoản tăng${note}`, vnd: null, group: 'move', cancelId: i.ref_id });
    else if (i.kind === 'withdraw') put(day, { ...base, title: 'Rút tiền (từ tài khoản)', sub: `${t} · Tài khoản giảm, tiền mặt tăng${note}`, vnd: null, group: 'move', cancelId: i.ref_id });
    else put(day, { ...base, title: i.kind === 'in' ? inName(i.source) : 'Lấy ra khỏi quỹ', sub: `${t} · ${place}${who}${note}`, vnd: i.cash + i.bank, group: i.kind === 'in' ? 'in' : 'out', cancelId: i.ref_id });
  }
  // Đơn chuyển khoản gộp theo ngày và chi nhánh, để mỗi đơn không chiếm một dòng
  for (const [k, xs] of trans) put(k.split('|')[0], { key: `tr-${k}`, at: xs[0].at, title: `Khách chuyển khoản · ${nameOf(xs[0].outlet_id!)}`, sub: `${xs.length} đơn · Tài khoản`, vnd: xs.reduce((a, x) => a + x.bank, 0), amount: 0, group: 'in' });
  for (const c of h.counts) {
    const d = c.kind === 'init' ? null : countDiff(c.cash, c.bank, c.app_cash || 0, c.app_bank || 0);
    const res = !d ? 'Số lúc bắt đầu' : d.match ? 'Khớp' : `${diffText(d.cash, 'Tiền mặt')}${d.cash && d.bank ? ', ' : ''}${diffText(d.bank, 'Tài khoản')}`;
    put(dayOf(c.at), { key: `c-${c.id}`, at: c.at, title: c.kind === 'init' ? 'Khởi tạo quỹ' : 'Kiểm đếm quỹ', amount: c.cash + c.bank, vnd: null, group: 'count', to: `/tien-mat/quy/kiem/${c.id}`,
      sub: `${timeHM(c.at)} · ${res}${c.action === 'adjust' ? ` · đã sửa quỹ: ${c.reason}` : c.action === 'keep' ? ' · để đó, cần xem xét thêm' : ''}${c.edited ? ' · đã sửa' : ''}${c.by ? ` · ${c.by}` : ''}` });
  }
  for (const x of h.cancelled || []) put(dayOf(x.at), { key: `x-${x.at}`, at: x.at, title: MOVE_NAME[x.kind], sub: `${timeHM(x.at)} · Đã hủy: ${x.reason || ''}`, vnd: null, amount: x.amount, skipped: true, group: x.kind === 'in' ? 'in' : x.kind === 'out' ? 'out' : 'move' });
  const bal = new Map(h.days.map((d) => [d.day, d]));
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, rows]) => ({ day, cash: bal.get(day)?.cash ?? 0, bank: bal.get(day)?.bank ?? 0, rows: rows.sort((a, b) => (a.at < b.at ? 1 : -1)) }));
}
export const money = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('vi-VN')} đ`;
export const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n).toLocaleString('vi-VN')}`;
export const diffText = (n: number, label: string) => (n === 0 ? '' : `${label} ${n < 0 ? 'thiếu' : 'thừa'} ${money(Math.abs(n))}`);
