import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/** Chương trình tặng mỗi đơn một phần quà (0208): khoảng ngày bán được tặng, tính cả hai đầu; to trống = chạy tới khi đặt. */
export type GiftProgram = { from: string | null; to: string | null };

/** Số phần quà nhiều nhất của một đơn, máy chủ chặn cùng số (0234). */
export const GIFT_MAX = 99;

/** Tổng số phần quà = số đơn có quà + phần dư của các đơn tặng nhiều hơn một phần. */
export const giftTotal = (orders: number, many: { gift_packs: number }[]) => many.reduce((s, o) => s + o.gift_packs - 1, orders);

/** Đơn bán ngày này có được tặng quà không. */
export const giftOn = (p: GiftProgram | null | undefined, date: string) => !!p?.from && date >= p.from && (!p.to || date <= p.to);

export type GiftState = 'none' | 'soon' | 'on' | 'ended';
export const giftState = (p: GiftProgram, today: string): GiftState => (!p.from ? 'none' : today < p.from ? 'soon' : p.to && today > p.to ? 'ended' : 'on');
export const GIFT_STATE_LABEL: Record<GiftState, string> = { none: 'Chưa đặt ngày', soon: 'Sắp chạy', on: 'Đang chạy', ended: 'Đã kết thúc' };

/** Số ngày tặng, tính cả ngày đầu và ngày cuối. */
export const giftDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;

/** Khoảng ngày cho Thiết lập: 'YYYY-MM-DD..YYYY-MM-DD', bỏ trống vế sau được. */
export const giftRangeValue = (from: string, to: string) => `${from}..${to}`;

export async function fetchGiftProgram(outletId: string): Promise<GiftProgram | null> {
  const { data } = await supabase.rpc('fn_gift_program', { p_outlet: outletId });
  return (data as GiftProgram) || null;
}

/** null = chưa đọc được: ẩn ô quà; máy chủ vẫn tự tính một phần cho đơn trong chương trình. */
export function useGiftProgram(outletId?: string): GiftProgram | null {
  const [v, setV] = useState<GiftProgram | null>(null);
  useEffect(() => {
    let live = true;
    setV(null);
    if (outletId) fetchGiftProgram(outletId).then((p) => { if (live) setV(p); });
    return () => { live = false; };
  }, [outletId]);
  return v;
}
