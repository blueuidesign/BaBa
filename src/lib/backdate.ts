import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { ddmm, timeHM, vnToday, vnd, weekdayLabel } from './format';
import { addDays } from './period';
import type { CashTiming } from './cashTiming';

/**
 * Chọn ngày bán khi ghi đơn, và ngày tiền mặt vào két (0219; việc 19, Tùng 24/12 14:14, 17:09, 17:11; thiết kế NB01–NB08).
 * Doanh thu ở ngày bán; tiền mặt vào két ngày khách trả (`orders.paid_on`, null = ngày bán). Đơn ghi bù (`backdated`) không có giờ bán.
 */
export type SaleDay = { date: string; ended: boolean; counted_at: string | null; handed: boolean; sold: boolean };
export type SaleDays = { on: boolean; can_pick: boolean; days: SaleDay[] };

/** null = chưa đọc được hoặc chưa bật: màn chạy như trước, chỉ ghi hôm nay */
export function useSaleDays(outletId?: string, ver?: unknown): SaleDays | null {
  const [v, setV] = useState<{ id: string; d: SaleDays } | null>(null);
  useEffect(() => {
    if (!outletId) return;
    let live = true;
    supabase.rpc('fn_sale_days', { p_outlet: outletId }).then(({ data, error }) => { if (live && !error && data) setV({ id: outletId, d: data as SaleDays }); });
    return () => { live = false; };
  }, [outletId, ver]);
  return v && v.id === outletId && v.d.on ? v.d : null;
}
export const dayName = (d: string, today = vnToday()) => (d === today ? 'Hôm nay' : d === addDays(today, -1) ? 'Hôm qua' : weekdayLabel(d).split(',')[0]);
/** Tình trạng một ngày ở bảng chọn ngày (NB02) */
export function dayState(x: SaleDay, today = vnToday()): string {
  if (x.counted_at) return `Đã kiểm két${x.handed ? ' · đã bàn giao' : ''}`;
  if (x.date === today) return x.ended ? 'Đã ghi cuối ngày' : 'Chưa kiểm két';
  return x.ended ? 'Không kiểm két' : x.sold ? 'Chưa ghi cuối ngày' : 'Không có đơn';
}

/** Khách trả tiền mặt lúc nào: ngày bán trước khi kiểm két, ngày bán sau khi kiểm két (hoặc chưa kiểm), hôm nay */
export type PaidWhen = 'before' | 'after' | 'today';
export const paidPayload = (w: PaidWhen | null) => (w === 'today' ? { paid_on: vnToday() } : w === 'before' ? { before_count: true } : {});

/** Ghi bù một đơn tiền mặt cho ngày đã kiểm két thì kết quả két ra sao. null: ngày đó chưa kiểm két */
export async function fetchBackdateTiming(outletId: string, date: string, cash: number): Promise<CashTiming | null> {
  const { data, error } = await supabase.rpc('fn_backdate_timing', { p_outlet: outletId, p_date: date, p_vnd: cash });
  if (error) throw error;
  return (data as CashTiming | null) || null;
}
/** Đánh dấu cách nhận tiền; đơn cũ trả tiền mặt thì kèm lúc khách trả */
export const setOrderPay = (id: string, pay: 'cash' | 'transfer', when: PaidWhen | null = null) =>
  supabase.rpc('fn_set_order_info', { p_order: id, p_payment: pay, ...(when === 'today' ? { p_paid_on: vnToday() } : when === 'before' ? { p_before: true } : {}) });

/** Chữ kết quả két: "khớp", "thiếu 15.000 đ" */
export const ketWord = (n: number) => (n === 0 ? 'khớp' : `${n < 0 ? 'thiếu' : 'thừa'} ${vnd(Math.abs(n))}`);

/** Giờ hiện ở danh sách, chi tiết đơn: đơn ghi bù, đổi ngày không biết giờ bán */
export const saleTime = (o: { placed_at: string; backdated?: boolean | null }) => (o.backdated ? 'Ghi bù' : timeHM(o.placed_at));

/** Tiền mặt thu trong ngày của đơn bán các ngày trước (NB08) */
export type OldCash = { id: string; seq_in_day: number; business_date: string; total_vnd: number; customer_name: string | null };
export async function fetchOldCash(outletId: string, date: string): Promise<OldCash[]> {
  const { data, error } = await supabase.from('orders').select('id,seq_in_day,business_date,total_vnd,customer_name').eq('outlet_id', outletId).eq('paid_on', date)
    .eq('status', 'active').eq('payment_method', 'cash').eq('is_gift', false).gt('total_vnd', 0).order('business_date').order('seq_in_day');
  if (error) throw error;
  return (data || []) as OldCash[];
}
export const oldCashSum = (xs: OldCash[]) => xs.reduce((a, x) => a + x.total_vnd, 0);
export const oldCashName = (x: OldCash) => `Đơn số ${x.seq_in_day} · ${x.customer_name || 'khách lẻ'}`;
/** Tiền mặt của đơn vào két chính ngày bán: bỏ đơn khách trả ngày khác */
export const cashOnSaleDay = (xs: { total_vnd: number; payment_method: string | null; paid_on?: string | null }[]) =>
  xs.filter((o) => o.payment_method === 'cash' && !o.paid_on).reduce((a, o) => a + o.total_vnd, 0);

/** Đơn ghi bù hoặc khách trả tiền ngày khác, hiện ở báo cáo của ngày bán (NB07) */
export type LateOrder = { id: string; seq_in_day: number; total_vnd: number; is_gift: boolean; payment_method: string | null; paid_on: string | null; backdated: boolean; created_at: string; created_by: string | null };
export const lateOrderNote = (o: LateOrder, who: string | null, dayOf: (ts: string) => string) => [
  o.backdated ? `${who || 'Ghi'}${who ? ' ghi' : ''} ${timeHM(o.created_at)} ngày ${ddmm(dayOf(o.created_at))}` : '',
  o.is_gift ? 'đơn tặng' : o.payment_method === 'cash' ? `tiền mặt${o.paid_on ? `, khách trả ngày ${ddmm(o.paid_on)}` : ''}` : o.payment_method === 'transfer' ? 'chuyển khoản' : 'chưa nhận tiền'
].filter(Boolean).join(' · ');

/** Giá theo ngày bán: máy chủ cũng tính theo bảng giá của ngày đó. Món chưa có giá ngày đó thì không có trong kết quả. */
export async function fetchPricesOn(priceListId: string | null, date: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('product_prices').select('product_id,price_vnd,price_list_id').lte('valid_from', date).or(`valid_to.is.null,valid_to.gt.${date}`);
  if (error) throw error;
  const m: Record<string, number> = {};
  for (const r of (data || []) as { product_id: string; price_vnd: number; price_list_id: string }[]) if (!priceListId || r.price_list_id === priceListId) m[r.product_id] ??= r.price_vnd;
  return m;
}
