import { supabase } from './supabase';
import { ddmm, vnToday } from './format';

/** Hồ sơ khách (0217). ids gồm cả hồ sơ đã gộp vào khách này; orders chỉ tính đơn chưa hủy, không tặng, ở các chi nhánh đang xem. */
export type Customer = {
  id: string; name: string; phone: string | null;
  birth_day: number | null; birth_month: number | null; birth_year: number | null;
  shared: boolean; orders: number; last: string | null;
  outlets: { id: string; orders: number }[];
  ids: string[]; merged: { id: string; name: string; /** chi nhánh tạo hồ sơ */ outlet?: string }[];
};
export type CustomerList = { on: boolean; outlets: { id: string; name: string }[]; not_same: [string, string][]; rows: Customer[] };
export type CustomerOrder = {
  id: string; outlet_id: string; outlet: string; business_date: string; placed_at: string; backdated: boolean; customer_name: string | null;
  total_vnd: number; discount_vnd: number; is_gift: boolean; lines: { qty: number; container: string; name: string; /** tên món sau khi gộp món */ dish: string }[];
};
export type CustomerDetail = Pick<Customer, 'id' | 'name' | 'phone' | 'birth_day' | 'birth_month' | 'birth_year' | 'shared'> & {
  consent_at: string | null; consent_name: string | null; can_merge: boolean;
  outlets: { id: string; name: string; orders: number }[];
  merged: { id: string; name: string; orders: number; outlets: string[]; at: string | null; by: string | null }[];
  /** Mọi đơn chưa hủy, kể cả đơn tặng, mới nhất trước (0238) */
  orders?: CustomerOrder[];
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

/** Các chữ số ngày sinh trong ô một dòng, tối đa 8 số. pad: dán hoặc gõ "5/3/1990" thì hiểu là 05/03/1990 (lúc xóa thì không, để số không tự đổi). */
export function birthDigits(raw: string, pad = false): string {
  const s = pad ? raw.trim().replace(/^(\d)\D+/, '0$1/').replace(/^(\d\d)\D*(\d)\D+/, '$1/0$2/') : raw;
  return s.replace(/\D/g, '').slice(0, 8);
}
/** Hiện dd/mm/yyyy. Dấu gạch chỉ hiện khi đã có số sau nó, nên bấm xóa không bị mắc ở dấu gạch. */
export const birthMask = (d: string) => [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('/');
/** Tách chữ số ngày sinh để gửi máy chủ, không có năm thì để rỗng. */
export const birthParts = (d: string) => ({ day: d.slice(0, 2), month: d.slice(2, 4), year: d.slice(4, 8) });

/** Lỗi khi nhập hồ sơ khách; null là lưu được. Máy chủ kiểm lại y như vậy. birth là các chữ số ddmmyyyy hoặc ddmm. */
export type CustomerForm = { name: string; phone: string; birth: string; consent: boolean };
export function formError(f: CustomerForm, today: string): string | null {
  if (!nameKey(f.name)) return 'Chưa có tên khách.';
  if (f.phone.trim() && !phoneOf(f.phone)) return 'Số điện thoại phải có 10 số và bắt đầu bằng 0.';
  if (f.birth) {
    if (f.birth.length < 4) return 'Ngày sinh cần đủ 2 số ngày và 2 số tháng, ví dụ 05/03. Không biết thì để trống.';
    const { day, month, year } = birthParts(f.birth);
    const d = +day, m = +month, y = +year;
    const max = m >= 1 && m <= 12 ? new Date(Date.UTC(year.length === 4 ? y : 2000, m, 0)).getUTCDate() : 0;
    if (d < 1 || d > max) return `Không có ngày ${birthMask(f.birth)}. Gõ lại ngày sinh.`;
    if (year && (year.length < 4 || y < 1900 || `${year}-${month}-${day}` > today)) return `Năm sinh ${year} không đúng. Gõ đủ 4 số, hoặc bỏ phần năm.`;
  }
  if ((f.phone.trim() || f.birth) && !f.consent) return 'Hỏi khách rồi đánh dấu “Khách đồng ý cho lưu”.';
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

/* Các đơn của một khách (0238, thiết kế KQ18–KQ21). Đơn tặng hiện trong danh sách nhưng không tính vào số đơn, số phần, tiền, món. */
const box = (c: string) => (c === 'coc' ? 'ly' : 'chai');
const sumQty = (o: CustomerOrder) => o.lines.reduce((t, l) => t + l.qty, 0);
/** "1 chai Buffet, 2 ly Mầm Sữa Matcha": hai dòng cùng món, cùng loại thì cộng lại. */
export function orderItems(o: CustomerOrder): string {
  const m = new Map<string, number>();
  for (const l of o.lines) { const k = `${box(l.container)} ${l.name}`; m.set(k, (m.get(k) || 0) + l.qty); }
  return [...m].map(([k, n]) => `${n} ${k}`).join(', ');
}
/** Lọc theo kỳ (to không tính, như báo cáo) và chi nhánh. */
export const pickOrders = (list: CustomerOrder[], p: { from: string; to: string } | null, outletId: string | null) =>
  list.filter((o) => (!p || (o.business_date >= p.from && o.business_date < p.to)) && (!outletId || o.outlet_id === outletId));
export function sumOrders(list: CustomerOrder[]) {
  const paid = list.filter((o) => !o.is_gift);
  const dishes = new Map<string, { name: string; chai: number; ly: number }>();
  for (const o of paid) for (const l of o.lines) {
    const d = dishes.get(l.dish) || { name: l.dish, chai: 0, ly: 0 };
    d[box(l.container)] += l.qty;
    dishes.set(l.dish, d);
  }
  return {
    orders: paid.length, parts: paid.reduce((t, o) => t + sumQty(o), 0), vnd: paid.reduce((t, o) => t + o.total_vnd, 0),
    dishes: [...dishes.values()].map((d) => ({ name: d.name, qty: d.chai + d.ly, note: [d.chai && `${d.chai} chai`, d.ly && `${d.ly} ly`].filter(Boolean).join(', ') }))
      .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'vi'))
  };
}
const monthName = (ym: string, today: string) => `Tháng ${+ym.slice(5, 7)}${ym.slice(0, 4) === today.slice(0, 4) ? '' : `/${ym.slice(0, 4)}`}`;
const nextDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** Tên kỳ trên nút chọn: "Tháng 12", "Ngày 31/12", "25/12–31/12". */
export function periodName(p: { from: string; to: string }, today = vnToday()): string {
  const last = nextDay(p.to, -1);
  if (p.from === last) return `Ngày ${ddmm(last)}`;
  if (p.from.endsWith('-01') && p.to.endsWith('-01') && last.slice(0, 7) === p.from.slice(0, 7)) return monthName(p.from, today);
  return `${ddmm(p.from)}–${ddmm(last)}`;
}
/** Kỳ lấy từ địa chỉ; sai hoặc thiếu thì null (từ trước tới nay). */
export const periodOf = (from: string | null, to: string | null) => {
  const ok = (d: string | null) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
  return ok(from) && ok(to) && from! < to! ? { from: from!, to: to! } : null;
};
/** Chia theo tháng bán, đếm đủ cả tháng dù danh sách mới hiện một phần (max đơn đầu). */
export function byMonth(list: CustomerOrder[], max: number, today = vnToday()) {
  const m = new Map<string, { key: string; name: string; orders: number; rows: CustomerOrder[] }>();
  list.forEach((o, i) => {
    const key = o.business_date.slice(0, 7);
    const g = m.get(key) || { key, name: monthName(key, today), orders: 0, rows: [] };
    if (!o.is_gift) g.orders++;
    if (i < max) g.rows.push(o);
    m.set(key, g);
  });
  return [...m.values()].filter((g) => g.rows.length > 0);
}
