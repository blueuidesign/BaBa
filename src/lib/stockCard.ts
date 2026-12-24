import { supabase } from './supabase';

/** Thẻ kho một mặt hàng trong một ngày (thiết kế BK06, migration 0113). */
export type StockCard = {
  name: string; unit: string; date: string; unit_cost: number | null; cards?: { given: number; returned: number } | null; start: number; end: number;
  day: { reason: string; ref: string | null; qty: number; refs: number }[];
  weigh: null | { gross: number; tare: number; net: number; expected: number; diff: number; used: number; limit: number; over: boolean; reason: string | null; note: string | null; at: string; by: string | null; vnd: number | null; book: number };
  /** 0215: ngày đó kiểm theo nguyên liệu (mọi dạng cộng lại, 0181), số so sánh nằm ở Đối chiếu kho */ group?: null | { id: string; at: string; by: string | null; over: boolean };
  since: null | { from: string; lots: { code: string; date: string; qty: number }[]; by_reason: Record<string, number>; returns: { code: string; date: string; qty: number }[] };
  history: { at: string; reason: string; ref: string | null; qty: number; by: string | null }[];
};
const N = (x: unknown) => Number(x ?? 0);
export async function fetchStockCard(outletId: string, ingredientId: string, date: string): Promise<StockCard> {
  const { data, error } = await supabase.rpc('fn_stock_card', { p_outlet: outletId, p_ingredient: ingredientId, p_date: date });
  if (error) throw error;
  const d = data as StockCard;
  return { ...d, start: N(d.start), end: N(d.end), unit_cost: d.unit_cost == null ? null : N(d.unit_cost),
    day: (d.day || []).map((x) => ({ ...x, qty: N(x.qty), refs: N(x.refs) })),
    weigh: d.weigh ? { ...d.weigh, gross: N(d.weigh.gross), tare: N(d.weigh.tare), net: N(d.weigh.net), expected: N(d.weigh.expected), diff: N(d.weigh.diff), used: N(d.weigh.used), limit: N(d.weigh.limit), vnd: d.weigh.vnd == null ? null : N(d.weigh.vnd), book: N(d.weigh.book) } : null,
    since: d.since ? { ...d.since, lots: (d.since.lots || []).map((l) => ({ ...l, qty: N(l.qty) })), returns: (d.since.returns || []).map((l) => ({ ...l, qty: N(l.qty) })),
      by_reason: Object.fromEntries(Object.entries(d.since.by_reason || {}).map(([k, v]) => [k, N(v)])) } : null,
    history: (d.history || []).map((h) => ({ ...h, qty: N(h.qty) })) };
}

/** Tên của một loại dòng sổ, theo bảng gốc của dòng đó */
export function moveLabel(reason: string, ref: string | null, refs = 0): string {
  switch (reason) {
    case 'sale_packaging': return refs ? `Bán · ${refs} đơn` : 'Bán';
    case 'waste': return ref === 'day_ends' ? 'Chai hủy cuối ngày' : 'Hủy hàng hỏng';
    case 'count_adjust': return ref === 'day_ends' ? 'Chỉnh theo số cân cuối ngày' : ref === 'production_batches' ? 'Kiểm khi nấu nước đường' : 'Kiểm kho';
    case 'count_reset': return 'Kiểm lại từ đầu';
    case 'transfer_in': return 'Nhận hàng';
    case 'transfer_out': return 'Chuyển đi';
    case 'transfer_adjust': return 'Chỉnh khi chốt khối lượng phiếu';
    case 'card_return': return refs ? `Khách trả card · ${refs} đơn` : 'Khách trả card';
    case 'thaw_out': return 'Lấy ra rã đông';
    case 'thaw_in': return 'Rã đông xong';
    case 'freeze_out': return 'Cất vào tủ đông';
    case 'freeze_in': return 'Nhận vào tủ đông';
    case 'purchase': return 'Nhập hàng';
    case 'batch_in': return 'Nấu ra';
    case 'batch_use': return 'Lấy đi nấu';
    case 'reversal': return 'Hoàn tác';
    case 'cook': case 'cook_packaging': return 'Nấu (cách cũ)';
    default: return reason;
  }
}

/**
 * Chia phát sinh trong ngày thành phần trước lúc cân (bán, hủy, nhận…) và phần app ghi lúc lưu cuối ngày
 * (chỉnh theo số cân, trả về bếp). Ngày kiểm theo nguyên liệu (`group`) không có số cân riêng của mặt hàng này nên mọi dòng ở phần trong ngày, sổ cuối ngày là số sau khi chỉnh. Phần nằm trong chai tồn = sổ lúc cân − số lẽ ra còn trong hộp.
 */
export function cardDay(c: StockCard) {
  // Khi đã cân: phiếu trả về bếp lập lúc lưu cuối ngày nằm ở phần "Từ lúc nhận đến lúc trả", không ở phần trong ngày
  const after = (x: StockCard['day'][number]) => !!c.weigh && ((x.reason === 'count_adjust' && x.ref === 'day_ends') || x.reason === 'transfer_out');
  const before = c.day.filter((x) => !after(x));
  const book = c.weigh ? c.weigh.book : c.start + before.reduce((t, x) => t + x.qty, 0);
  const inBottles = c.weigh ? Math.max(0, c.weigh.book - c.weigh.expected) : 0;
  return { before, book, inBottles };
}
