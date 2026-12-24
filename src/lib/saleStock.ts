import { supabase } from './supabase';

/** Màn Bán ở chi nhánh dùng bếp (migration 0098, thiết kế CN04–CN06): số ly còn làm được theo sổ đồ đã nấu, phiếu giao chưa nhận. */
export type ProductStock = { product_id: string; cups: number; ingredient_id: string; name: string; need: number; on_hand: number };
export type PendingTransfer = { id: string; code: string; from_name: string; created_at: string; lines: number };
export type SaleStock = { enabled: boolean; low_cups: number; pending: PendingTransfer[]; pending_acked: boolean; asked: string[]; products: ProductStock[] };

export const OUT_REASONS = ['Trong hộp vẫn còn đủ', 'Bán chai tồn, sữa lẻ chưa ghi hôm qua', 'Lý do khác'] as const;

export async function fetchSaleStock(outletId: string): Promise<SaleStock> {
  const { data, error } = await supabase.rpc('fn_sale_availability', { p_outlet: outletId });
  if (error) throw error;
  const d = data as Partial<SaleStock>;
  return {
    enabled: !!d.enabled, low_cups: d.low_cups ?? 1, pending: d.pending || [], pending_acked: !!d.pending_acked, asked: d.asked || [],
    products: (d.products || []).map((p) => ({ ...p, cups: Number(p.cups), need: Number(p.need), on_hand: Number(p.on_hand) }))
  };
}
export async function logStockOutSale(p: Record<string, unknown>) {
  const { error } = await supabase.rpc('fn_log_stock_out_sale', { p });
  if (error) throw error;
}

export type StockMark = { kind: 'out' | 'low'; text: string; cupsLeft: number };
/** Nhãn trên ô món: còn làm được mấy ly sau khi trừ số đang có trong đơn. Không có dữ liệu thì không gắn nhãn. */
export function stockMark(s: ProductStock | undefined, inCart: number, lowCups: number): StockMark | null {
  if (!s) return null;
  const left = s.cups - inCart;
  if (left <= 0) return { kind: 'out', text: `Hết ${s.name.toLowerCase().replace(/ khô$/, '')}`, cupsLeft: Math.max(0, left) };
  if (left <= lowCups) return { kind: 'low', text: `Còn ~${left} ly`, cupsLeft: left };
  return null;
}
/** Có phải hỏi lý do trước khi thêm 1 ly món này: sổ không đủ, nguyên liệu đó hôm nay chưa hỏi, và không đang ở chế độ chưa nhận hàng. */
export function mustAskReason(s: ProductStock | undefined, inCart: number, asked: string[], pendingMode: boolean) {
  return !!s && !pendingMode && s.cups - inCart <= 0 && !asked.includes(s.ingredient_id);
}
