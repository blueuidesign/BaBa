import type { TimingMark } from './cashTiming';
import { supabase } from './supabase';
import { fetchAttendance, type AttRow } from './attendance';
import { fetchCashGives, givenSplit, type CashGive } from './cashGive';
import { fetchCashHandovers, STATE_LABEL, receivedOf, takenOf, giverLabel, type CashHandover } from './cash';
import { fetchTillExpenses, tillExpenseName } from './moveExpense';
import { handShortText, laterTopupFor, laterTopups, type HandShort } from './topup';
import { cashOnSaleDay, fetchOldCash, oldCashSum, type LateOrder, type OldCash } from './backdate';
import { fetchAfterCount, onlyNewSales, type AfterCount } from './afterCount';

/** Báo cáo cuối ngày của một cơ sở trong một ngày (thiết kế BK13–BK15, CN13, CN15): gom từ bản ghi cuối ngày, đơn bán, chấm công, bàn giao tiền. */
/** Từ ngày này Chi trong ca lấy mọi khoản chi của chi nhánh (0163, 0165); trước đó chỉ khoản người chấm công ghi (0141) */
export const SHIFT_ALL_FROM = '2026-12-10';

export type DayReport = {
  outletId: string; date: string;
  end: { id: string; weigh_skipped?: boolean; created_at: string; created_by: string | null; cash_counted_vnd: number | null; transfer_counted_vnd: number | null; cash_open_vnd: number | null;
    expected_cash_vnd: number | null; expected_transfer_vnd: number | null; money_note: string | null; left_total: number; waste_total: number;
    /** Tiền nhân viên bù khi đếm thiếu (0201), nằm trong két cùng số đếm được */ cash_topup_vnd?: number | null;
    /** 0219: phần tiền thu của đơn ngày trước, đã nằm trong expected_cash_vnd */ cash_old_vnd?: number | null;
    /** Lý do lệch tiền mặt (0145) */ cash_diff_reason?: string | null;
    /** Chủ giao tiền mặt (0148): phần nằm trong két đầu ca, phần trong ca */ cash_given_open_vnd?: number | null; cash_given_vnd?: number | null;
    /** Giao chủ trong ca (0154) */ cash_taken_vnd?: number | null;
    /** Chi trong ca (0141; từ 0163, Tùng 11/12 15:05: mọi khoản chi của chi nhánh ngày đó), trừ khỏi tiền mặt trong két */ shift_expense_vnd?: number | null;
    day_end_lines: { product_id: string; left_qty: number; waste_qty: number }[];
    /** Sữa lẻ (0125): dư hôm nay và xử lý phần hôm trước, theo ml */
    day_end_leftovers?: { product_id: string; ml: number }[]; day_end_leftover_uses?: { product_id: string; ml: number; action: string }[];
    /** 0162: số chụp lúc ghi cuối ngày; các cột tiền ở trên đã được thay bằng số tính lại từ dữ liệu mới nhất */ snap?: CashSnap;
    /** 0173: các lần sửa lịch sử tiền mặt đã thay vào số lúc đếm */ fix?: CashFix | null } | null;
  sales: { bottles: number; revenue_vnd: number; orders_count: number; gift_bottles?: number; gift_orders_count?: number };
  /** cash: tiền mặt từ đơn vào két ngày này, gồm cả oldCash */ cash: number; transfer: number;
  /** 0219: đơn bán ngày trước, khách trả tiền mặt ngày này */ oldCash?: OldCash[];
  /** 0219: đơn của ngày này ghi bù sau ngày bán hoặc khách trả tiền mặt ngày khác (NB07) */ late?: LateOrder[];
  byProduct: { product_id: string; qty: number }[];
  att: AttRow[];
  handover: CashHandover | null;
  /** Giao chủ trong ca (0154): từng lần, dùng cho dòng con của báo cáo */
  taken: CashHandover[];
  /** 0205: các lần bù ở lần bàn giao sau khi ghi cuối ngày */ laterBu?: CashHandover[];
  damageVnd: number; damageCount: number;
  /** Chi trong ngày (Tùng 09/12 17:04): các khoản chi ghi ngày này, không tính khoản đã hoàn tác */
  expenses: { name: string; amount: number }[];
  /** Chi từ két (tên cũ Chi trong ca): khoản lấy từ két của cơ sở, gồm khoản đã chuyển chi phí sang cơ sở khác (fn_till_expenses, cùng cách tính với _shift_expense, 0177, 0191) */
  shiftExpenses: { name: string; amount: number }[];
  /** Chi không lấy từ két (tên cũ Chi ngoài ca, 0168; 0177): khoản không trừ két, chỉ ghi ra để theo dõi; chỉ từ 10/12 */
  offShiftExpenses?: { name: string; amount: number }[];
  /** Chủ giao tiền mặt tính tới lúc xem, dùng khi chưa ghi cuối ngày (0148) */
  given?: { open: number; shift: number };
  openNow?: number | null;
  /** 0171: tiền mặt đổi sau lúc đếm (thiết kế BL05–BL09) */
  after?: AfterCount | null;
};

export async function fetchDayReport(outletId: string, date: string): Promise<DayReport> {
  const [end, sales, orders, byProduct, att, hand, dmg, exps, cats, gives, opens, live, after, tills, oldCash] = await Promise.all([
    supabase.from('day_ends').select('id,weigh_skipped,cash_old_vnd,cash_topup_vnd,created_at,created_by,cash_counted_vnd,transfer_counted_vnd,cash_open_vnd,expected_cash_vnd,expected_transfer_vnd,shift_expense_vnd,cash_given_vnd,cash_taken_vnd,cash_given_open_vnd,money_note,cash_diff_reason,left_total,waste_total,day_end_lines(product_id,left_qty,waste_qty),day_end_leftovers(product_id,ml),day_end_leftover_uses!day_end_leftover_uses_day_end_id_fkey(product_id,ml,action)')
      .eq('outlet_id', outletId).eq('business_date', date).eq('status', 'active').maybeSingle(),
    supabase.from('v_daily_sales').select('*').eq('outlet_id', outletId).eq('business_date', date).maybeSingle(),
    supabase.from('orders').select('id,seq_in_day,total_vnd,is_gift,payment_method,paid_on,backdated,created_at,created_by').eq('outlet_id', outletId).eq('business_date', date).eq('status', 'active').order('seq_in_day'),
    supabase.from('v_sales_by_product').select('product_id,qty').eq('outlet_id', outletId).eq('business_date', date),
    fetchAttendance(outletId, date, date).catch(() => [] as AttRow[]),
    fetchCashHandovers(outletId, date, date).catch(() => [] as CashHandover[]),
    supabase.from('waste_records').select('total_vnd').eq('outlet_id', outletId).eq('business_date', date).eq('status', 'active').not('day_end_id', 'is', null),
    supabase.from('expenses').select('amount_vnd,item_name,note,category,category_id,created_at,created_by,in_till,till_outlet_id').eq('outlet_id', outletId).eq('spent_on', date).eq('status', 'active').order('created_at'),
    supabase.from('expense_categories').select('id,name'),
    fetchCashGives(outletId, date, date).catch(() => [] as CashGive[]),
    supabase.from('cash_opens').select('amount_vnd,created_at').eq('outlet_id', outletId).eq('business_date', date).order('created_at', { ascending: false }).limit(1),
    fetchCashLive([outletId], date, date),
    fetchAfterCount(outletId, date),
    // 0191: khoản lấy từ két của cơ sở, gồm khoản đã chuyển chi phí sang cơ sở khác
    fetchTillExpenses(outletId, date),
    fetchOldCash(outletId, date).catch(() => [] as OldCash[])
  ]);
  const op = ((opens.data || [])[0] as { amount_vnd: number; created_at: string } | undefined) || null;
  const catName = new Map(((cats.data || []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  type ExpRow = { amount_vnd: number; item_name: string | null; note: string | null; category_id: string | null; created_by: string | null; created_at: string; in_till?: boolean; till_outlet_id?: string | null };
  const expOf = (e: ExpRow) => ({ name: e.item_name || (e.category_id && catName.get(e.category_id)) || e.note || 'Khoản chi', amount: e.amount_vnd });
  const all = (orders.data || []) as LateOrder[], os = all.filter((o) => !o.is_gift);
  // 0177 (Tùng 14/12 10:48): khoản có trừ két không do máy chủ tính (cột in_till, cùng cách với _shift_expense):
  // khoản có Nguồn tiền theo nguồn tiền; khoản cũ theo cách cũ (0165: trước 10/12 khoản người chấm công ghi; 0168: từ 10/12 khoản ghi trước lúc chấm ra)
  const inShift = (e: ExpRow) => !!e.in_till && !e.till_outlet_id;
  return {
    outletId, date,
    // 0162 (Tùng 11/12 14:28): báo cáo không chốt, tiền tính lại từ dữ liệu mới nhất; chỉ số người dùng gõ giữ nguyên
    end: end.data ? withLive(end.data as NonNullable<DayReport['end']>, live.get(`${outletId}|${date}`)) : null,
    sales: (sales.data as DayReport['sales']) || { bottles: 0, revenue_vnd: 0, orders_count: 0 },
    cash: cashOnSaleDay(os) + oldCashSum(oldCash), oldCash, late: all.filter((o) => o.backdated || (o.payment_method === 'cash' && o.paid_on)),
    transfer: os.filter((o) => o.payment_method === 'transfer').reduce((a, o) => a + o.total_vnd, 0),
    byProduct: ((byProduct.data || []) as { product_id: string; qty: number }[]).filter((r) => r.qty > 0).sort((a, b) => b.qty - a.qty),
    att,
    // Lần giao sau khi ghi cuối ngày (0154: lần giao giữa ca nằm ở mục Giao chủ trong ca)
    handover: hand.find((h) => h.state !== 'cancelled' && !h.cancel_topup && !h.in_shift) || null,
    taken: takenOf(hand, outletId, date, op?.created_at || null).rows,
    laterBu: laterTopups(hand, outletId, date),
    damageVnd: ((dmg.data || []) as { total_vnd: number }[]).reduce((a, r) => a + r.total_vnd, 0),
    damageCount: (dmg.data || []).length,
    expenses: ((exps.data || []) as ExpRow[]).map(expOf),
    given: givenSplit(gives, outletId, date, op?.created_at || null), openNow: op?.amount_vnd ?? null,
    shiftExpenses: tills.map((x) => ({ name: tillExpenseName(x), amount: x.amount_vnd })),
    offShiftExpenses: ((exps.data || []) as ExpRow[]).filter((e) => date >= SHIFT_ALL_FROM && !inShift(e)).map(expOf),
    after: end.data ? after : null
  };
}

/** Số tiền tính lại từ dữ liệu mới nhất (0162, fn_cash_live_days), cùng tên cột với day_ends. */
export type CashLive = { cash_open_vnd: number | null; cash_given_open_vnd: number; cash_given_vnd: number; shift_expense_vnd: number; cash_taken_vnd: number;
  expected_cash_vnd: number; expected_transfer_vnd: number; box_vnd: number;
  /** 0173: phần sửa, hủy sau giờ đếm của bản ghi trước giờ đếm (thay vào số lúc đếm) */ fix?: CashFix | null };
/** 0173 (Tùng 13/12 20:35, ST08–ST09): một lần sửa, hủy két đầu, chủ giao trong ca, giao chủ trong ca sau giờ đếm. */
export type CashFixEdit = { id: string; kind: 'handover' | 'give' | 'open'; key: 'cash_open_vnd' | 'cash_given_vnd' | 'cash_taken_vnd'; record_id: string;
  old_vnd: number; new_vnd: number; cancel: boolean; orig_at: string; at: string; by: string | null; reason: string };
/** 0206 (Tùng 23/12 16:52, SD06, SD14): khoản chi từ két ghi sau khi đếm mà tiền đã lấy ra trước khi đếm; phần bù dư đã trả lại */
export type LateExpense = { id: string; name: string; vnd: number; at: string; by: string | null; reason: string | null };
export type TopupReturn = { source: 'till' | 'owner'; vnd: number; at: string; by: string | null };
export type CashFix = { /** 0212: tiền mặt của đơn và các khoản chủ đã đổi thành trước khi kiểm (SD34) */ expected_cash_vnd?: number; marks?: TimingMark[]; shift_expense_vnd?: number; late?: LateExpense[]; /** Tiền bù thật tính cho lần đếm (đếm + bàn giao, đã trừ phần dư) */ bu_vnd?: number;
  excess_vnd?: number; due_vnd?: number; returns?: TopupReturn[]; cash_open_vnd: number; cash_given_vnd: number; cash_taken_vnd: number; edits: CashFixEdit[];
  /** Lý do chủ ghi cho lệch mới, sau lần sửa cuối */ note: { reason: string; at: string; by: string | null } | null };
const FIX_KEYS = ['cash_open_vnd', 'cash_given_vnd', 'cash_taken_vnd', 'shift_expense_vnd', 'expected_cash_vnd'] as const;
const LIVE_KEYS = ['cash_open_vnd', 'cash_given_open_vnd', 'cash_given_vnd', 'shift_expense_vnd', 'cash_taken_vnd', 'expected_cash_vnd', 'expected_transfer_vnd'] as const;
export type CashSnap = { [K in (typeof LIVE_KEYS)[number]]?: number | null };
/** Số tính lại của các bản ghi cuối ngày trong khoảng ngày; khóa `outlet|ngày`. Lỗi thì trả rỗng (màn dùng số chụp như cũ). */
export async function fetchCashLive(outletIds: string[], from: string, to: string): Promise<Map<string, CashLive>> {
  if (!outletIds.length) return new Map();
  const { data, error } = await supabase.rpc('fn_cash_live_days', { p_outlets: outletIds, p_from: from, p_to: to });
  return parseCashLive(error ? [] : data);
}
export function parseCashLive(data: unknown): Map<string, CashLive> {
  const m = new Map<string, CashLive>();
  for (const x of (data || []) as { outlet_id: string; business_date: string; live: CashLive }[]) m.set(`${x.outlet_id}|${x.business_date}`, x.live);
  return m;
}
/**
 * 0171 (Tùng 12/12 19:37–20:38, BL05–BL09): kết quả két luôn tính theo lúc đếm, nên các cột tiền giữ số chụp lúc ghi cuối ngày;
 * thay đổi sau khi đếm xem ở `fetchAfterCount`. Hàm giữ tên cũ (0162 thay bằng số tính lại) để các màn gọi không đổi.
 */
export function withLive<E extends CashSnap>(e: E, l: CashLive | undefined): E & { snap?: CashSnap; fix?: CashFix | null } {
  if (!l) return e;
  const snap: CashSnap = {};
  for (const k of LIVE_KEYS) snap[k] = e[k] ?? null;
  // 0173 (Tùng 13/12 20:35, S8): số đã sửa thay vào số cũ ở kết quả lúc đếm; `snap` giữ số trước khi sửa
  const fix = l.fix && (l.fix.edits.length || l.fix.late?.length || l.fix.marks?.length || l.fix.returns?.length) ? l.fix : null;
  if (!fix) return { ...e, snap };
  const out = { ...e, snap, fix } as E & { snap?: CashSnap; fix?: CashFix | null };
  for (const k of FIX_KEYS) if (fix[k]) (out as CashSnap)[k] = (e[k] ?? 0) + (fix[k] ?? 0);
  return out;
}
/** Lệch lúc đếm có đổi do sửa lịch sử tiền mặt (0173) hoặc ghi bù khoản chi trước khi đếm (0206) */
export const fixChanged = (e: { fix?: CashFix | null }) => !!e.fix && (e.fix.edits.length > 0 || !!e.fix.late?.length || !!e.fix.marks?.length);
/** "sửa" hay "ghi bù": chữ dùng ở dòng Trước khi … */
export const fixVerb = (f: CashFix) => [f.edits.length ? 'sửa' : '', f.late?.length ? 'ghi bù' : '', f.marks?.length ? 'đổi' : ''].filter(Boolean).join(', ') || 'sửa';
/** Tiền nhân viên bù thật cho lần đếm: máy chủ tính khi có ghi bù (đã trừ phần dư), còn lại như 0205 */
export const buVnd = (e: { cash_topup_vnd?: number | null; fix?: CashFix | null }, diff: number | null, later: HandShort[]) =>
  e.fix?.bu_vnd ?? (e.cash_topup_vnd || 0) + laterTopupFor(diff, e.cash_topup_vnd, later);
/** Lệch lúc đếm (theo số chụp lúc ghi cuối ngày). */
export function snapDiff(e: { cash_counted_vnd: number | null; snap?: CashSnap } & CashSnap): number | null {
  if (e.cash_counted_vnd == null) return null;
  return e.cash_counted_vnd - cashExpected(e.snap || e);
}
export const diffText = (d: number) => (d === 0 ? 'khớp' : d < 0 ? `thiếu ${money(-d)}` : `thừa ${money(d)}`);

/** Lệch tiền mặt trong két: đếm được − tiền đầu ngày − bán tiền mặt theo app. null khi chưa đếm. */
export function cashDiff(e: NonNullable<DayReport['end']>): number | null {
  if (e.cash_counted_vnd == null) return null;
  return e.cash_counted_vnd - cashExpected(e);
}
/** Két cuối ngày = tiền đầu ngày + bán tiền mặt − chi trong ca (0141, Tùng 10/12 13:44) */
export function cashExpected(e: { cash_open_vnd?: number | null; expected_cash_vnd?: number | null; shift_expense_vnd?: number | null; cash_given_vnd?: number | null; cash_taken_vnd?: number | null }): number {
  // 0148: cộng tiền chủ giao tiền mặt trong ca; 0154: trừ tiền giao chủ trong ca
  return (e.cash_open_vnd || 0) + (e.cash_given_vnd || 0) + (e.expected_cash_vnd || 0) - (e.shift_expense_vnd || 0) - (e.cash_taken_vnd || 0);
}
export function transferDiff(e: NonNullable<DayReport['end']>): number | null {
  if (e.transfer_counted_vnd == null) return null;
  return e.transfer_counted_vnd - (e.expected_transfer_vnd || 0);
}

const money = (n: number | null | undefined) => (n ?? 0).toLocaleString('vi-VN');
const hm = (ts: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
export const localDate = (ts: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ts));
export const localHM = (ts: string) => hm(ts);
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function handoverLine(h: CashHandover | null): string {
  if (!h) return 'Chưa báo giao tiền';
  if (h.declared_vnd === 0) return `Chưa giao, ${money(h.keep_vnd)} nằm lại trong két`;
  const got = receivedOf(h);
  const tail = h.state === 'short' ? `nhận ${money(got)}, thiếu ${money(h.declared_vnd - (got || 0))}` : h.state === 'over' ? `nhận ${money(got)}, thừa ${money((got || 0) - h.declared_vnd)}` : STATE_LABEL[h.state].toLowerCase();
  return `Giao chủ ${money(h.declared_vnd)}, để lại ${money(h.keep_vnd)} · ${tail}`;
}

/**
 * Phần tiền của báo cáo cuối ca (Tùng 10/12 19:38): 1 két đầu ca · 2 tiền chi (tên khoản) · 3 két còn lại sau chi
 * · 4 tiền bán hàng (tiền mặt, chuyển khoản) · 5 tổng tiền mặt cuối ca = tiền mặt bán + két sau chi.
 * Đã ghi cuối ngày thì lấy số lúc đếm (0171); chưa ghi thì lấy số app đang có.
 */
export function moneyBlock(r: DayReport) {
  const e = r.end;
  const open = e ? e.cash_open_vnd ?? null : r.openNow ?? null;
  // 0148: chủ giao trước lúc đếm két đầu ca nằm trong két đầu ca (ghi chú), giao sau là Chủ giao tiền mặt trong ca
  const givenOpen = e ? e.cash_given_open_vnd || 0 : r.given?.open || 0;
  const givenShift = e ? e.cash_given_vnd || 0 : r.given?.shift || 0;
  const spent = e ? e.shift_expense_vnd || 0 : r.shiftExpenses.reduce((a, x) => a + x.amount, 0);
  const cash = e ? e.expected_cash_vnd || 0 : r.cash, cashOld = e ? e.cash_old_vnd || 0 : oldCashSum(r.oldCash || []), transfer = e ? e.expected_transfer_vnd || 0 : r.transfer;
  const after = (open || 0) + givenShift - spent;
  const names = r.shiftExpenses.length === 1 ? r.shiftExpenses[0].name : r.shiftExpenses.map((x) => `${x.name} ${money(x.amount)}`).join(', ');
  // 0154 (KT04, Tùng 11/12 09:46): Giao chủ trong ca đứng sau Tiền bán hàng, trừ khỏi tổng cuối ca
  const taken = e ? e.cash_taken_vnd || 0 : r.taken.reduce((a, h) => a + h.declared_vnd, 0);
  return { open, givenOpen, givenShift, spent, spentNote: names, after, cash, cashOld, transfer, taken, total: after + cash - taken };
}

/** Việc trong ngày chưa làm, ghi vào báo cáo (Tùng 11/12 14:28, BL02). Ngày nghỉ bán (không chấm công, không đơn) thì không ghi. */
export function pendingSteps(r: DayReport): string[] {
  if (!r.att.length && !r.sales.orders_count && !r.end) return [];
  const out: string[] = [];
  if (!r.att.length) out.push('Ghi đầu ngày (chấm công)');
  else if (r.att.some((a) => !a.out_time && !a.no_credit)) out.push('Chấm ra');
  if (!r.end) out.push('Ghi cuối ngày (chai hủy, chai tồn, đếm tiền)');
  // Tùng 11/12 15:44: báo cáo không cần bàn giao tiền (Gửi báo cáo làm trước Bàn giao tiền)
  return out;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * Bản chữ để sao chép gửi Zalo (thiết kế BL03, Tùng 11/12 14:28–14:36): luôn lấy số mới nhất lúc bấm; mục lớn đánh I, II, III…;
 * phần tiền đánh 1, 2, 3… từ Két đầu ca tới Đếm được, mỗi dòng "tên: số", không dấu chấm dẫn dòng, không thụt dòng; dòng bằng 0 thì ẩn.
 */
export function reportText(r: DayReport, outletName: string, productName: (id: string) => string, personName: (id: string | null) => string | null, now: Date = new Date()): string {
  const L: string[] = [];
  let sec = 0; const S = (t: string) => L.push('', `${ROMAN[sec++] || sec}. ${t}`);
  L.push(`BÁO CÁO CUỐI NGÀY ${dm(r.date)} · ${outletName.toUpperCase()}`);
  if (r.end) L.push(`${personName(r.end.created_by) || 'Nhân viên'} ghi cuối ngày lúc ${hm(r.end.created_at)}${localDate(r.end.created_at) !== r.date ? ` ngày ${dm(localDate(r.end.created_at))} (ghi bù)` : ''}`);
  else L.push('Chưa ghi cuối ngày');
  L.push(`Cập nhật ${hm(now.toISOString())}`);
  const m = moneyBlock(r);
  let n = 0; const k = () => `${++n}.`;
  // 0173 (Tùng 13/12 20:35, S8): số đã sửa thay vào số cũ, ghi kèm số trước khi sửa
  const fixed = (key: 'cash_open_vnd' | 'cash_given_vnd' | 'cash_taken_vnd') => {
    const f = r.end?.fix, sn = r.end?.snap;
    return f && f[key] ? ` (đã sửa từ ${money(sn?.[key] ?? 0)})` : '';
  };
  S('TIỀN MẶT');
  L.push(`${k()} Két đầu ca: ${m.open == null ? 'chưa ghi' : money(m.open)}${m.givenOpen ? ` (gồm chủ cơ sở giao ${money(m.givenOpen)})` : ''}${fixed('cash_open_vnd')}`);
  if (m.givenShift || fixed('cash_given_vnd')) L.push(`${k()} Chủ giao trong ca: +${money(m.givenShift)}${fixed('cash_given_vnd')}`);
  // Tùng 11/12 15:38: bản sao chép không ghi tên khoản chi trong ca
  if (m.spent) L.push(`${k()} Chi từ két: −${money(m.spent)}`);
  L.push(`${k()} Bán tiền mặt: +${money(m.cash - m.cashOld)}`);
  if (m.cashOld) L.push(`${k()} Thu tiền đơn ngày trước: +${money(m.cashOld)}${(r.oldCash || []).length ? ` (${r.oldCash!.map((x) => `đơn #${x.seq_in_day} ngày ${dm(x.business_date)}`).join(', ')})` : ''}`);
  if (m.taken || fixed('cash_taken_vnd')) L.push(`${k()} Giao chủ trong ca: −${money(m.taken)}${r.taken.length > 1 ? ` (${r.taken.map((h) => `${hm(h.created_at)} ${money(h.declared_vnd)}`).join(', ')})` : ''}${fixed('cash_taken_vnd')}`);
  for (const h of r.taken) { const t = handShortText(h); if (t) L.push(`Lúc bàn giao ${hm(h.created_at)} ${t}`); }
  L.push(`${k()} Lẽ ra trong hộp: ${money(m.total)}`);
  const e = r.end;
  if (!e || e.cash_counted_vnd == null) L.push(`${k()} Đếm được: chưa đếm`);
  else {
    const d = cashDiff(e) ?? 0;
    L.push(`${k()} Đếm được (${hm(e.created_at)}): ${money(e.cash_counted_vnd)} → ${diffText(d).toUpperCase()}`);
    if (e.cash_topup_vnd) L.push(`${k()} Nhân viên bù: +${money(e.cash_topup_vnd)}`, `${k()} Trong hộp sau khi bù: ${money(e.cash_counted_vnd + e.cash_topup_vnd)}`);
    // 0206: bù dư vì nhớ khoản chi muộn, đã trả lại
    for (const x of e.fix?.returns || []) L.push(`${k()} ${x.source === 'till' ? 'Lấy lại phần bù dư từ két' : 'Chủ trả lại phần bù dư'} ${hm(x.at)}: −${money(x.vnd)}`);
    // 0205: bù lúc bàn giao, ghi rõ giờ
    for (const h of r.laterBu || []) L.push(`${k()} Nhân viên bù lúc bàn giao ${hm(h.created_at)}: +${money(h.topup_vnd)}`);
    if (fixChanged(e)) {
      const d0 = snapDiff(e);
      if (d0 != null && d0 !== d) L.push(`Trước khi ${fixVerb(e.fix!)}: ${diffText(d0).toUpperCase()}`);
      if (e.fix?.note) L.push(`Lý do lệch sau khi sửa: ${e.fix.note.reason}`);
    }
    // 0162: lệch đổi sau lúc đếm thì ghi lệch lúc đếm và khoản đã đổi
    // Tùng 11/12 15:38: bản sao chép không giải thích lệch đổi do đâu (xem trong app)
    // 0171 (K7, Tùng 12/12 20:25): ghi một dòng khoản tiền mặt đổi sau khi đếm, không giải thích thêm
    const a = r.after;
    const moved = a ? a.items.filter((x) => x.kind !== 'topup_back').reduce((s, x) => s + x.amount_vnd, 0) : 0;
    if (a && moved) L.push(`${onlyNewSales(a) ? 'Bán thêm sau khi đếm' : 'Tiền mặt đổi sau khi đếm'}: ${moved > 0 ? '+' : '−'}${money(Math.abs(moved))}`);
    if (e.cash_diff_reason) L.push(`Lý do lệch: ${e.cash_diff_reason}`);
    if (e.money_note) L.push(`Ghi chú tiền: ${e.money_note}`);
  }
  if (m.transfer) L.push(`Chuyển khoản (chỉ ghi ra): ${money(m.transfer)}`);
  // 0168 (Tùng 11/12 16:44): để dưới Chuyển khoản, chỉ ghi để theo dõi; 0177 (Tùng 14/12, N7) đổi tên thành Chi không lấy từ két
  const off = (r.offShiftExpenses || []).reduce((a, x) => a + x.amount, 0);
  if (off) L.push(`Chi không lấy từ két (chỉ ghi ra): ${money(off)}`);
  S('CHẤM CÔNG');
  if (!r.att.length) L.push('Chưa ai chấm công');
  for (const a of r.att) L.push(`${a.name}: vào ${a.in_time}${a.in_late ? ' (trễ)' : ''} · ra ${a.out_time || (a.no_credit ? 'quên chấm, không tính công' : 'chưa chấm')}${a.no_credit ? '' : ` · ${Math.floor(a.work_minutes / 60)} giờ${a.work_minutes % 60 ? ` ${a.work_minutes % 60} phút` : ''}`}`);
  S('BÁN HÀNG');
  L.push(`Doanh thu: ${money(r.sales.revenue_vnd)}`, `${r.sales.bottles} ly bán · ${r.sales.gift_bottles || 0} tặng`);
  const back = (r.late || []).filter((o) => o.backdated), laterPaid = (r.late || []).filter((o) => o.payment_method === 'cash' && o.paid_on);
  if (back.length) L.push(`Ghi bù sau ngày bán: ${back.length} đơn, ${money(back.reduce((a, o) => a + o.total_vnd, 0))}`);
  if (laterPaid.length) L.push(`Khách trả tiền mặt sau: ${laterPaid.map((o) => `đơn #${o.seq_in_day} ${money(o.total_vnd)} ngày ${dm(o.paid_on!)}`).join(', ')}`);
  S('CHAI HỦY · CHAI TỒN');
  if (e) {
    const waste = e.day_end_lines.filter((l) => l.waste_qty > 0), left = e.day_end_lines.filter((l) => l.left_qty > 0);
    L.push(`Hủy ${e.waste_total}${waste.length ? `: ${waste.map((l) => `${productName(l.product_id)} ${l.waste_qty}`).join(', ')}` : ''}`,
      `Tồn ${e.left_total}${left.length ? `: ${left.map((l) => `${productName(l.product_id)} ${l.left_qty}`).join(', ')}` : ''}`);
    const lo = e.day_end_leftovers || [], us = e.day_end_leftover_uses || [];
    if (lo.length || us.length) {
      S('SỮA LẺ (ml)');
      L.push(...us.map((u) => `${productName(u.product_id)}: hôm trước ${u.ml}, ${u.action === 'discard' ? 'hủy' : u.action === 'carry' ? 'tồn sang mai' : 'đổ thêm bán'}`),
        ...lo.map((l) => `${productName(l.product_id)}: còn ${l.ml}`));
    }
    S('HÀNG HỎNG');
    L.push(r.damageCount ? `${money(r.damageVnd)} đ` : 'Không có');
  } else L.push('Chưa ghi (ghi ở Ghi cuối ngày)');
  const pend = pendingSteps(r);
  if (pend.length) { S('CHƯA LÀM'); L.push(pend.join(' · ')); }
  return L.join('\n');
}

/** Tóm tắt một dòng cho danh sách theo ngày. */
export type DaySummary = { outletId: string; date: string; ended_at: string | null; revenue: number; cashDiff: number | null; topup?: number; counted: boolean; handover: CashHandover | null; attended: boolean };

export async function fetchMonthSummaries(outletIds: string[], from: string, to: string): Promise<DaySummary[]> {
  if (!outletIds.length) return [];
  const [ends, sales, hands, atts, live] = await Promise.all([
    supabase.from('day_ends').select('outlet_id,business_date,created_at,cash_counted_vnd,cash_topup_vnd,cash_open_vnd,expected_cash_vnd,shift_expense_vnd,cash_given_vnd,cash_taken_vnd,transfer_counted_vnd,expected_transfer_vnd')
      .in('outlet_id', outletIds).eq('status', 'active').gte('business_date', from).lte('business_date', to),
    supabase.from('v_daily_sales').select('outlet_id,business_date,revenue_vnd').in('outlet_id', outletIds).gte('business_date', from).lte('business_date', to),
    fetchCashHandovers(null, from, to).catch(() => [] as CashHandover[]),
    Promise.all(outletIds.map((id) => fetchAttendance(id, from, to).then((rows) => rows.map((r) => `${id}|${r.business_date}`)).catch(() => [] as string[]))),
    fetchCashLive(outletIds, from, to)
  ]);
  const key = (o: string, d: string) => `${o}|${d}`;
  const map = new Map<string, DaySummary>();
  const get = (o: string, d: string) => { const k = key(o, d); if (!map.has(k)) map.set(k, { outletId: o, date: d, ended_at: null, revenue: 0, cashDiff: null, counted: false, handover: null, attended: false }); return map.get(k)!; };
  for (const e of (ends.data || []) as any[]) { const s = get(e.outlet_id, e.business_date); s.ended_at = e.created_at; s.counted = e.cash_counted_vnd != null; const w = withLive(e, live.get(key(e.outlet_id, e.business_date))); s.cashDiff = cashDiff(w); s.topup = buVnd(w, s.cashDiff, laterTopups(hands, e.outlet_id, e.business_date)); }
  for (const v of (sales.data || []) as any[]) get(v.outlet_id, v.business_date).revenue = v.revenue_vnd || 0;
  for (const h of hands) if (h.state !== 'cancelled' && !h.cancel_topup && outletIds.includes(h.outlet_id)) get(h.outlet_id, h.business_date).handover = h;
  for (const k of atts.flat()) { const [o, d] = k.split('|'); get(o, d).attended = true; }
  return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Một dòng ở "Báo cáo của tôi" (thiết kế CN15): một ngày nhân viên đã ghi cuối ngày. */
export type MyReportRow = { date: string; ended_at: string; late: boolean; revenue: number; cashDiff: number | null; topup?: number; counted: boolean; over: number; /** 0218: ly chia sẵn thiếu */ cupShort?: number; weighed: boolean; handover: CashHandover | null };
/**
 * Báo cáo của tôi: chỉ các ca chính người đó ghi cuối ngày (CN15: "Nhân viên chỉ thấy báo cáo của các ca mình ghi").
 * Ngày có chấm công lấy từ bảng công của người đó, để đếm "đã ghi N / M ngày có chấm công".
 */
export async function fetchMyReports(outletId: string, userId: string, from: string, to: string, deadline: string) {
  const [ends, sales, hands, atts, live] = await Promise.all([
    supabase.from('day_ends').select('id,business_date,created_at,cash_counted_vnd,cash_topup_vnd,cash_open_vnd,expected_cash_vnd,shift_expense_vnd,cash_given_vnd,cash_taken_vnd,transfer_counted_vnd,expected_transfer_vnd')
      .eq('outlet_id', outletId).eq('created_by', userId).eq('status', 'active').gte('business_date', from).lte('business_date', to),
    supabase.from('v_daily_sales').select('business_date,revenue_vnd').eq('outlet_id', outletId).gte('business_date', from).lte('business_date', to),
    fetchCashHandovers(outletId, from, to).catch(() => [] as CashHandover[]),
    fetchAttendance(outletId, from, to).catch(() => []),
    fetchCashLive([outletId], from, to)
  ]);
  if (ends.error) throw ends.error;
  const ids = (ends.data || []).map((e: { id: string }) => e.id);
  const [weighs, cups] = ids.length ? await Promise.all([supabase.from('day_end_weighs').select('day_end_id,over').in('day_end_id', ids),
    supabase.from('day_end_cups').select('day_end_id,short_qty').in('day_end_id', ids)]) : [{ data: [] }, { data: [] }];
  const rev = new Map(((sales.data || []) as { business_date: string; revenue_vnd: number }[]).map((v) => [v.business_date, v.revenue_vnd || 0]));
  const rows: MyReportRow[] = ((ends.data || []) as any[]).map((e) => {
    const ws = ((weighs.data || []) as { day_end_id: string; over: boolean }[]).filter((w) => w.day_end_id === e.id);
    const w = withLive(e, live.get(`${outletId}|${e.business_date}`)), cd = cashDiff(w);
    return { date: e.business_date, ended_at: e.created_at, late: localDate(e.created_at) > e.business_date || localHM(e.created_at) > deadline,
      revenue: rev.get(e.business_date) || 0, cashDiff: cd, topup: buVnd(w, cd, laterTopups(hands, outletId, e.business_date)), counted: e.cash_counted_vnd != null, over: ws.filter((w) => w.over).length, weighed: ws.length > 0,
      cupShort: ((cups.data || []) as { day_end_id: string; short_qty: number }[]).filter((c) => c.day_end_id === e.id).reduce((a, c) => a + c.short_qty, 0),
      handover: hands.find((h) => h.business_date === e.business_date && h.state !== 'cancelled' && !h.cancel_topup) || null };
  }).sort((a, b) => (a.date < b.date ? 1 : -1));
  const myDays = new Set(atts.filter((r) => r.user_id === userId).map((r) => r.business_date));
  return { rows, shiftDays: myDays.size, late: rows.filter((r) => r.late) };
}
/** Tóm tắt một dòng: "276k · két khớp · 2 kho vượt mức · giao chủ 231k: chờ nhận" */
export function myReportLine(r: MyReportRow) {
  const k = (n: number) => `${Math.round(n / 1000)}k`;
  const parts = [k(r.revenue)];
  if (r.counted) parts.push(r.cashDiff ? `két ${r.cashDiff < 0 ? 'thiếu' : 'thừa'} ${k(Math.abs(r.cashDiff))}${!r.topup ? '' : r.cashDiff + r.topup >= 0 ? ', đã bù' : `, bù ${k(r.topup)}`}` : 'két khớp');
  if (r.weighed || r.cupShort) parts.push([r.over ? `${r.over} kho vượt mức` : '', r.cupShort ? `thiếu ${r.cupShort} ly` : ''].filter(Boolean).join(', ') || 'kho trong mức');
  if (r.handover) {
    const st = ({ received: 'đã nhận đủ', short: 'nhận thiếu', over: 'nhận thừa', skipped: 'không giao', unreceived: 'chờ nhận lại' } as Record<string, string>)[r.handover.state] || 'chờ nhận';
    parts.push(`giao chủ ${k(r.handover.declared_vnd)}: ${st}`);
  } else if (r.counted) parts.push('chưa giao');
  return parts.join(' · ');
}
