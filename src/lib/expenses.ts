import { supabase } from './supabase';
import type { ExpenseMove } from './moveExpense';

/** Loại chi (bảng expense_categories, 0017). Đọc từ DB, không viết cứng. */
export type ExpCat = {
  id: string;
  code: string;
  name: string;
  group_code: 'nguyen_lieu' | 'vat_tu' | 'dau_tu' | 'van_hanh';
  ingredient_grp: string | null;
  parent_id: string | null;
  example_text: string | null;
  counts_in_period_pnl: boolean;
  /** Loại đầu tư có khấu hao không (0076). false = cọc, không trừ vào lãi tháng nào, nhận lại sau */
  depreciable?: boolean;
  sort_order: number;
};

export type ExpenseRow = {
  id: string;
  outlet_id: string;
  spent_on: string;
  amount_vnd: number;
  category: string;
  category_id: string | null;
  item_name: string | null;
  note: string | null;
  source: 'manual' | 'purchase' | 'import';
  status: string;
  ingredient_id: string | null;
  qty: number | null;
  period_from?: string | null;
  period_to?: string | null;
  purchase_id: string | null;
  replaces_id: string | null;
  import_ref: string | null;
  reversal_reason: string | null;
  reversal_of?: string | null;
  created_by?: string | null;
  created_at: string;
  /** 0177: till = Tiền két, outside = Không lấy từ két; null = khoản ghi trước khi bật, tính theo cách cũ */
  cash_source?: 'till' | 'outside' | null;
  /** 0177: khoản này có đang trừ két không (cột tính sẵn in_till, khoản cũ theo cách tính cũ) */
  in_till?: boolean;
  /** 0204: trả bằng tiền mặt hay tài khoản của quỹ chủ cơ sở; null = từ két, hoặc khoản ghi trước khi có quỹ */
  fund_place?: 'cash' | 'bank' | null;
  /** 0204: ghi bù khoản có trước lần kiểm quỹ, không trừ quỹ thêm */
  fund_skip?: boolean;
  /** 0206: tiền lấy trước hay sau khi đếm két; null = khoản ghi trước khi có câu hỏi, hoặc két chưa đếm */
  before_count?: boolean | null;
  /** Két của cơ sở nào đã trả, khi khác cơ sở ghi chi phí (0191, 0204) */
  till_outlet_id?: string | null;
  /** 0191: chuyển từ đâu, sang đâu, két cơ sở nào đã trả (cột tính sẵn expense_move); null = chưa chuyển lần nào */
  move?: ExpenseMove | null;
};

let cache: ExpCat[] | null = null;
export async function loadExpenseCats(): Promise<ExpCat[]> {
  if (cache) return cache;
  const { data, error } = await supabase
    .from('expense_categories')
    .select('id,code,name,group_code,ingredient_grp,parent_id,example_text,counts_in_period_pnl,sort_order,depreciable')
    .is('valid_to', null)
    .eq('status', 'active')
    .order('sort_order');
  if (error) throw error;
  cache = (data || []) as ExpCat[];
  return cache;
}

/** Hàng chip đầu (4 ô có dòng ví dụ): các loại thuộc nhóm Nguyên liệu và Vật tư tiêu hao */
export const isStockGroup = (c: ExpCat | undefined) => !!c && (c.group_code === 'nguyen_lieu' || c.group_code === 'vat_tu');

/** So khớp tên không phân biệt hoa thường và dấu: "oc cho" khớp "Óc chó" */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
