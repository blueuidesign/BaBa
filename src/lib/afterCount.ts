import { supabase } from './supabase';
import { ddmm } from './format';

/**
 * Tiền mặt thay đổi sau lúc đếm ở Kiểm tiền (0171, Tùng 12/12 19:37–20:38, thiết kế BL05–BL09).
 * Kết quả két luôn là phép so lúc đếm; các khoản sau giờ đếm liệt kê riêng, vẫn tính vào tiền két tới lần bàn giao sau đó
 * hoặc sang két đầu ngày hôm sau. Đơn chưa đánh dấu cách nhận tiền coi như chưa có trong két (Tùng 20:35).
 */
export type AfterKind = 'new' | 'edit_new' | 'edit_old' | 'cancel' | 'marked' | 'unmark' | 'expense' | 'expense_off' | 'topup_back' | `other:${string}`;
export type AfterItem = { kind: AfterKind; at: string | null; order_id: string | null; seq: number | null; edit_from: number | null; placed_at: string | null; amount_vnd: number; /** 0212: khóa bản ghi để mở đúng màn sửa */ ref_kind?: 'order' | 'expense' | 'give' | null; ref_id?: string | null; /** 0219: ngày bán, khi đơn bán ngày khác mà tiền mặt vào két ngày này */ sale_date?: string | null; /** 0206: tên khoản chi, tên người lấy lại tiền bù */ name?: string | null };
export type AfterCount = {
  counted_at: string; counted_vnd: number | null; /** 0201: tiền nhân viên bù lúc đếm */ topup_vnd?: number; box_at_count_vnd: number; diff_at_count_vnd: number | null;
  items: AfterItem[]; delta_vnd: number; /** 0206: tiền nhân viên bù thật tính cho lần đếm, đã trừ phần bù dư */ bu_vnd?: number; handover_at: string | null; pending_vnd: number;
  unpaid_at_count: { n: number; vnd: number }; unpaid_now: { n: number; vnd: number };
};

export async function fetchAfterCount(outletId: string, date: string): Promise<AfterCount | null> {
  const { data, error } = await supabase.rpc('fn_cash_after_count', { p_outlet: outletId, p_date: date });
  if (error) return null;
  return (data as AfterCount | null) || null;
}

const hm = (ts: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
const OTHER: Record<string, [string, string]> = {
  cash_open_vnd: ['Két đầu ca tăng', 'Két đầu ca giảm'],
  cash_given_vnd: ['Chủ giao thêm tiền mặt', 'Tiền chủ giao giảm'],
  shift_expense_vnd: ['Chi từ két giảm', 'Chi từ két tăng'],
  cash_taken_vnd: ['Giao chủ trong ca giảm', 'Giao chủ trong ca tăng'],
  sales: ['Bán tiền mặt tăng', 'Bán tiền mặt giảm']
};

/** Dòng chữ cho một khoản: "Đơn #10 · bán mới, tiền mặt", "Đơn #8 · bán 10:25, đánh dấu tiền mặt" (BL06, BL09). */
export function afterLabel(x: AfterItem): string {
  const n = `${x.seq != null ? `Đơn #${x.seq}` : 'Đơn'}${x.sale_date ? ` ngày ${ddmm(x.sale_date)}` : ''}`;
  switch (x.kind) {
    case 'new': return x.sale_date ? `${n} · khách trả tiền mặt` : `${n} · bán mới, tiền mặt`;
    case 'edit_new': return `${n} · sửa từ đơn #${x.edit_from}${x.amount_vnd > 0 ? ', tiền mặt' : ''}`;
    case 'edit_old': return `${n} · sửa đơn`;
    case 'cancel': return `Hủy ${n.toLowerCase()} · tiền mặt`;
    case 'marked': return x.sale_date ? `${n} · khách trả tiền mặt` : `${n} · bán ${x.placed_at ? hm(x.placed_at) : ''}, đánh dấu tiền mặt`;
    case 'unmark': return `${n} · bỏ đánh dấu tiền mặt`;
    case 'expense': return `Chi từ két: ${x.name || 'khoản chi'}`;
    case 'expense_off': return `Hủy khoản chi từ két: ${x.name || 'khoản chi'}`;
    case 'topup_back': return `${x.name || 'Nhân viên'} lấy lại phần bù dư`;
    default: { const k = x.kind.slice(6); const l = OTHER[k] || ['Tiền mặt tăng', 'Tiền mặt giảm']; return x.amount_vnd > 0 ? l[0] : l[1]; }
  }
}
/** Nhãn nhỏ dưới dòng (K4, BL09) */
export function afterTag(x: AfterItem, outAt: string | null): string | null {
  if (x.kind === 'marked') return 'đánh dấu sau khi đếm';
  if (x.kind === 'new' && outAt && x.at && Date.parse(x.at) > Date.parse(outAt)) return 'ghi sau khi chấm ra';
  return null;
}
export const afterTime = (x: AfterItem) => (x.at ? hm(x.at) : '');
/** Mọi khoản sau khi đếm đều là bán mới (dùng chữ "Bán thêm sau khi đếm" ở bản sao chép, K7) */
export const onlyNewSales = (a: AfterCount) => a.items.length > 0 && a.items.every((x) => x.kind === 'new' && !x.sale_date);
export const handoverHM = (a: AfterCount) => (a.handover_at ? hm(a.handover_at) : null);

/** Tiền lẽ ra đang có trong két lúc bàn giao = đếm được + thay đổi sau khi đếm − đã giao sau đó; cùng cách tính v_avail của fn_declare_cash_handover (0171) */
export const boxNow = (counted: number, delta: number, given: number) => Math.max(0, counted + delta - given);
