import type { AfterItem } from './afterCount';
import type { CashGive } from './cashGive';
import type { CashHandover } from './cash';

/**
 * Tiền trong két kể từ lần đếm cuối ngày (0213, Tùng 23/12). Dùng chung cho "Trong két còn", quỹ và ước lượng két đầu ngày,
 * để ba nơi không bao giờ ra ba số.
 * Đi theo thứ tự thời gian: khoản tiền mặt ghi sau lúc đếm, chủ giao thêm, các lần giao chủ.
 * Lần bàn giao có đếm lại (counted_vnd) là một mốc: sau lần đó trong két chỉ còn đúng số chủ đưa lại,
 * nên phần đếm thiếu, thừa so với app lúc đó phải vào cách tính (số chụp lúc bàn giao, để đơn sửa sau đó vẫn cộng đúng phần thay đổi).
 * Lần giao của ngày đó luôn tính dù báo cáo được ghi lại sau khi giao: bản ghi lại vẫn là số đếm trước khi giao.
 */
export type TillEnd = { business_date: string; cash_counted_vnd: number | null; cash_topup_vnd: number; created_at: string };
export type TillStep =
  | { kind: 'item'; item: AfterItem; vnd: number }
  | { kind: 'give'; give: CashGive; vnd: number }
  /** lech = đếm lúc bàn giao trừ số app đang có (âm là thiếu); topup nhân viên bù; vnd là tổng thay đổi của két */
  | { kind: 'hand'; hand: CashHandover; lech: number; vnd: number };

export function tillAfter(end: TillEnd, oid: string, items: AfterItem[], gives: CashGive[], hands: CashHandover[]) {
  const base = (end.cash_counted_vnd || 0) + (end.cash_topup_vnd || 0);
  const ev: { at: string; step: TillStep }[] = [];
  // Chủ giao đã nằm ở gives nên bỏ khỏi danh sách khoản đổi sau khi đếm
  for (const x of items) if (x.kind !== 'other:cash_given_vnd') ev.push({ at: x.at || end.created_at, step: { kind: 'item', item: x, vnd: x.amount_vnd } });
  for (const g of gives) if (g.outlet_id === oid && g.business_date === end.business_date && g.state !== 'cancelled' && g.created_at > end.created_at && !g.before_count) ev.push({ at: g.created_at, step: { kind: 'give', give: g, vnd: g.effective_vnd } });
  for (const h of hands) if (h.outlet_id === oid && h.business_date === end.business_date && !h.in_shift && h.state !== 'cancelled') ev.push({ at: h.created_at, step: { kind: 'hand', hand: h, lech: 0, vnd: 0 } });
  ev.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let total = base;
  const steps: TillStep[] = [];
  for (const { step } of ev) {
    if (step.kind === 'hand') {
      const h = step.hand;
      step.lech = handLech(h, end.created_at);
      step.vnd = step.lech + (h.topup_vnd || 0) + (h.handback ? (h.keep_vnd || 0) - (h.box_vnd ?? h.declared_vnd) : -h.declared_vnd);
    }
    total += step.vnd;
    steps.push(step);
  }
  return { base, steps, total };
}

/**
 * Phần két lệch phát hiện lúc bàn giao (âm là thiếu): số đếm trừ số app nghĩ đang có lúc đó. expected_vnd gồm cả phần thiếu đã biết từ lúc
 * kiểm tiền (known_short_vnd) nên phải bỏ ra. Báo cáo ghi lại sau khi giao thì số đếm mới thay cho lần đếm đó, không tính nữa. Cùng cách tính với _hand_lech ở DB.
 */
export function handLech(h: CashHandover, endAt: string) {
  if (h.counted_vnd == null || h.expected_vnd == null || h.in_shift || h.created_at <= endAt) return 0;
  return h.counted_vnd - (h.expected_vnd - (h.known_short_vnd || 0));
}

/** Các dòng cộng trừ của ước lượng két đầu ngày. later: lần giao ghi cho ngày sau ngày đó (chưa ghi cuối ngày). */
export function openEstimate(end: TillEnd, oid: string, items: AfterItem[], gives: CashGive[], hands: CashHandover[], givenToday: number) {
  const t = tillAfter(end, oid, items, gives, hands);
  const later = hands.filter((h) => h.outlet_id === oid && h.state !== 'cancelled' && h.business_date > end.business_date);
  const day = t.steps.flatMap((s) => (s.kind === 'hand' ? [s.hand] : []));
  const sum = (hs: CashHandover[], f: (h: CashHandover) => number) => hs.reduce((a, h) => a + f(h), 0);
  const topup = (end.cash_topup_vnd || 0) + sum([...day, ...later], (h) => h.topup_vnd || 0);
  const after = sum([...day, ...later], (h) => h.declared_vnd);
  const changed = t.steps.reduce((a, s) => a + (s.kind === 'hand' ? 0 : s.vnd), 0);
  const lech = t.steps.reduce((a, s) => a + (s.kind === 'hand' ? s.lech : 0), 0);
  const prev = end.cash_counted_vnd || 0;
  return { date: end.business_date, prev, topup, after, given: givenToday, changed, lech, amount: Math.max(0, prev + topup + changed + lech - after) + givenToday };
}
