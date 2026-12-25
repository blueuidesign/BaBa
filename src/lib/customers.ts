import { supabase } from './supabase';

/** Hồ sơ khách (0217). ids gồm cả hồ sơ đã gộp vào khách này; orders chỉ tính đơn chưa hủy, không tặng, ở các chi nhánh đang xem. */
export type Customer = {
  id: string; name: string; phone: string | null;
  birth_day: number | null; birth_month: number | null; birth_year: number | null;
  shared: boolean; orders: number; last: string | null;
  outlets: { id: string; orders: number }[];
  ids: string[]; merged: { id: string; name: string; /** chi nhánh tạo hồ sơ */ outlet?: string }[];
};
export type CustomerList = { on: boolean; outlets: { id: string; name: string }[]; not_same: [string, string][]; rows: Customer[] };
export type CustomerDetail = Pick<Customer, 'id' | 'name' | 'phone' | 'birth_day' | 'birth_month' | 'birth_year' | 'shared'> & {
  consent_at: string | null; consent_name: string | null; can_merge: boolean;
  outlets: { id: string; name: string; orders: number }[];
  merged: { id: string; name: string; orders: number; outlets: string[]; at: string | null; by: string | null }[];
  recent: { id: string; outlet_id: string; outlet: string; business_date: string; customer_name: string | null; total_vnd: number; is_gift: boolean; items: string | null }[];
};

export async function fetchCustomerList(outletId: string, all = false): Promise<CustomerList> {
  const { data, error } = await supabase.rpc('fn_customers', { p_outlet: outletId, p_all: all });
  if (error) throw error;
  const d = data as CustomerList;
  return { ...d, outlets: d.outlets || [], not_same: d.not_same || [], rows: d.rows || [] };
}

/** Tên để so trùng: bỏ hoa thường và khoảng trắng thừa, giữ dấu. Cùng cách tính với _customer_key ở database. */
export const nameKey = (s: string | null | undefined) => {
  const k = String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return k === 'khách lẻ' ? '' : k;
};
/** Bỏ thêm dấu, để tìm "lan" ra "Lân" và biết "Thuý" với "Thúy" chỉ khác dấu. */
export const plain = (s: string | null | undefined) => nameKey(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const digits = (s: string) => s.replace(/\D/g, '');
/** Số điện thoại chuẩn hóa (0…, 10 hoặc 11 số), null nếu chưa đủ số hoặc sai. */
export function phoneOf(s: string): string | null {
  let d = digits(s);
  if (d.startsWith('84') && (d.length === 11 || d.length === 12)) d = `0${d.slice(2)}`;
  return /^0\d{9,10}$/.test(d) ? d : null;
}
export const phoneText = (p: string | null) => (p ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : '');
export const birthText = (c: Pick<Customer, 'birth_day' | 'birth_month' | 'birth_year'>) =>
  c.birth_day && c.birth_month ? `${String(c.birth_day).padStart(2, '0')}/${String(c.birth_month).padStart(2, '0')}${c.birth_year ? `/${c.birth_year}` : ''}` : '';

/** Phần hồ sơ khách còn thiếu. */
export const missingInfo = (c: Pick<Customer, 'phone' | 'birth_day'>) => [!c.phone && 'số điện thoại', !c.birth_day && 'ngày sinh'].filter(Boolean) as string[];

/** Tìm theo tên (không cần dấu) hoặc số điện thoại; tên bắt đầu bằng chữ đã gõ xếp trước. */
export function searchCustomers<T extends Pick<Customer, 'name' | 'phone' | 'merged'>>(list: T[], q: string): T[] {
  const k = plain(q);
  if (!k) return list;
  const d = /[a-z]/.test(k) ? '' : digits(q);
  const at = (c: T) => (plain(c.name).startsWith(k) ? 0 : 1);
  return list.filter((c) => plain(c.name).includes(k) || c.merged.some((m) => plain(m.name).includes(k)) || (d.length >= 3 && !!c.phone?.includes(d)))
    .sort((a, b) => at(a) - at(b));
}
/** Khách trùng đúng tên đã gõ, tính cả tên đã gộp (K5). */
export const sameName = (list: Customer[], name: string) => {
  const k = nameKey(name);
  return k ? list.filter((c) => nameKey(c.name) === k || c.merged.some((m) => nameKey(m.name) === k)) : [];
};

/** Lỗi khi nhập hồ sơ khách; null là lưu được. Máy chủ kiểm lại y như vậy. */
export type CustomerForm = { name: string; phone: string; day: string; month: string; year: string; consent: boolean };
export function formError(f: CustomerForm, today: string): string | null {
  if (!nameKey(f.name)) return 'Chưa có tên khách.';
  if (f.phone.trim() && !phoneOf(f.phone)) return 'Số điện thoại phải có 10 số và bắt đầu bằng 0.';
  const d = +f.day, m = +f.month, y = +f.year;
  if (f.day || f.month || f.year) {
    if (!f.day || !f.month) return 'Ngày sinh cần cả ngày và tháng. Không biết thì để trống cả ba ô.';
    const max = m >= 1 && m <= 12 ? new Date(Date.UTC(f.year ? y : 2000, m, 0)).getUTCDate() : 0;
    if (d < 1 || d > max) return `Không có ngày ${f.day}/${f.month}${f.year ? `/${f.year}` : ''}.`;
    if (f.year && (y < 1900 || `${f.year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` > today)) return `Năm sinh ${f.year} không đúng. Sửa lại, hoặc để trống ô Năm.`;
  }
  if ((f.phone.trim() || f.day) && !f.consent) return 'Hỏi khách rồi đánh dấu “Khách đồng ý cho lưu”.';
  return null;
}

const MALE = ['anh', 'a', 'chú', 'ông'];
const FEMALE = ['chị', 'c', 'cô', 'bà', 'dì'];
const TITLES = [...MALE, ...FEMALE, 'em', 'bé', 'bác', 'khách'];
const split = (s: string) => {
  const w = nameKey(s).split(' ');
  const sex = MALE.includes(w[0]) ? 'm' : FEMALE.includes(w[0]) ? 'f' : '';
  return { sex, rest: plain((TITLES.includes(w[0]) ? w.slice(1) : w).join(' ')) };
};
/** Vì sao hai khách có thể là một người; null là không gợi ý. Chỉ dựa vào tên nên chủ là người quyết định. */
export function pairReason(a: Pick<Customer, 'name' | 'phone'>, b: Pick<Customer, 'name' | 'phone'>): { why: string; rank: number } | null {
  if (a.phone && b.phone && a.phone !== b.phone) return null; // khác số điện thoại: coi là hai người
  if (nameKey(a.name) === nameKey(b.name)) return { why: 'Trùng tên', rank: 0 };
  if (plain(a.name) === plain(b.name)) return { why: 'Chỉ khác dấu', rank: 1 };
  const x = split(a.name), y = split(b.name);
  if (!x.rest || !y.rest || (x.sex && y.sex && x.sex !== y.sex)) return null;
  const [s, l] = x.rest.length <= y.rest.length ? [x.rest, y.rest] : [y.rest, x.rest];
  return l === s || l.startsWith(`${s} `) ? { why: 'Tên gần giống', rank: 2 } : null;
}
export type Pair = { a: Customer; b: Customer; why: string; rank: number };
/** Các cặp có thể là một người, trừ cặp chủ đã bấm Không phải. */
export function suggestPairs(rows: Customer[], notSame: [string, string][]): Pair[] {
  const no = new Set(notSame.map((p) => [...p].sort().join()));
  const skipped = (a: Customer, b: Customer) => no.size > 0 && a.ids.some((i) => b.ids.some((j) => no.has([i, j].sort().join())));
  const out: Pair[] = [];
  rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => {
    const r = pairReason(a, b);
    if (r && !skipped(a, b)) out.push(a.orders >= b.orders ? { a, b, ...r } : { a: b, b: a, ...r });
  }));
  return out.sort((p, q) => p.rank - q.rank || q.a.orders + q.b.orders - p.a.orders - p.b.orders);
}

/** Báo cáo khách mua nhiều (K8): gom đơn theo khách giữ lại, mỗi chi nhánh chỉ đếm đơn của mình. */
export type TopRow = { key: string; id: string | null; name: string; merged: string[]; shared: boolean; orders: number; parts: number; ever: number };
export function groupByCustomer(orders: { customer_id: string | null; customer_name: string | null; parts: number }[], list: Customer[]) {
  const root = new Map(list.flatMap((c) => c.ids.map((i) => [i, c] as const)));
  const m = new Map<string, TopRow>();
  let walkOrders = 0, walkParts = 0;
  for (const o of orders) {
    const c = o.customer_id ? root.get(o.customer_id) : undefined;
    const key = c?.id || nameKey(o.customer_name);
    if (!key) { walkOrders++; walkParts += o.parts; continue; }
    const r = m.get(key) || { key, id: c?.id || null, name: c?.name || String(o.customer_name).trim(), merged: (c?.merged || []).map((x) => (x.outlet ? `${x.name} (${x.outlet})` : x.name)), shared: !!c?.shared, orders: 0, parts: 0, ever: 0 };
    r.orders++; r.parts += o.parts;
    m.set(key, r);
  }
  return { rows: m, walkOrders, walkParts };
}
