import { supabase } from './supabase';

/** Phiếu chuyển kho giữa bếp và chi nhánh (migration 0095, thiết kế BC06–BC09, CN02–CN03). */
export type TransferState = 'sent' | 'received' | 'disputed' | 'cancelled';
/** 0207: bếp đã trừ kho nào cho dòng này. need: gam nằm trong ly hoặc túi; from: ly, cấp đông, sẵn dùng, sơ chế, gốc. */
export type LineState = 'goc' | 'ngam' | 'san' | 'dong';
export type Draw = { raw_id: string | null; name: string; unit: string; need: number | null; qty: number; from: LineState | 'ly'; label: string | null };
/** product_id: dòng ly chia sẵn (qty là số ly); dest: nơi nhận đã cất vào kho nào. */
export type TransferLine = { product_id: string | null; cup_state: 'fresh' | 'frozen' | null; state: LineState; label: string | null; dest: 'ready' | 'frozen' | null; draws: Draw[]; id: string; ingredient_id: string; name: string; unit: string; grp: string; cooked: boolean; qty: number; cooked_on: string | null; reweighed: number | null; chosen: 'sender' | 'receiver' | null; final_qty: number };
export type TransferEvent = { kind: 'sent' | 'received' | 'reweighed' | 'resolved' | 'cancelled' | 'reminded'; at: string; by: string; note: string | null; qty: number | null; chosen: string | null; line: string | null };
export type Transfer = {
  id: string; code: string; kind: TransferKind; business_date: string; received_at: string | null; from_model: string; to_model: string;
  plan: { id: string; date: string; days: number; products: { name: string; cups: number }[]; lines: Record<string, number> } | null; note: string | null; created_at: string; created_by: string;
  from_outlet: string; from_name: string; to_outlet: string; to_name: string; direction: 'in' | 'out'; state: TransferState;
  can_resolve: boolean; can_cancel: boolean; lines: TransferLine[]; events: TransferEvent[];
};
/** deliver: giao đi; return_expired: trả về vì hết hạn; return_other: trả về vì lý do khác (0104). */
export type TransferKind = 'deliver' | 'return_expired' | 'return_other';
export type TransferTarget = { id: string; name: string; model: string };

export const STATE_LABEL: Record<TransferState, string> = { sent: 'Đang giao', received: 'Đã nhận', disputed: 'Chờ chủ chốt', cancelled: 'Đã hủy' };
const UNIT: Record<string, string> = { g: 'g', ml: 'ml', cai: 'cái', m: 'm', ly: 'ly' };
export const unitLabel = (u: string) => UNIT[u] || u;
/** 590 g, 1.250 g, 12 cái */
export const qtyLabel = (q: number, unit: string) => `${Number(q).toLocaleString('vi-VN')} ${unitLabel(unit)}`;

export async function fetchTransfers(outletId: string, id?: string): Promise<Transfer[]> {
  const { data, error } = await supabase.rpc('fn_stock_transfers', { p_outlet: outletId, p_since: null, p_id: id ?? null });
  if (error) throw error;
  return parseTransfers(data);
}
export const parseTransfers = (data: unknown): Transfer[] => ((data as Transfer[]) || []).map((t) => norm(t));
const norm = (t: Transfer): Transfer => ({ ...t, events: t.events || [], lines: (t.lines || []).map((l) => ({ ...l, qty: Number(l.qty), final_qty: Number(l.final_qty), reweighed: l.reweighed == null ? null : Number(l.reweighed),
  draws: (l.draws || []).map((d) => ({ ...d, qty: Number(d.qty), need: d.need == null ? null : Number(d.need) })) })) });
/** Dòng gửi máy chủ: ly (product_id, state), hàng đã chế biến gọi theo hàng gốc (raw_id, state), hoặc đúng một mặt hàng. */
export type SendLine = { product_id?: string; raw_id?: string; ingredient_id?: string; state?: string; qty: number; cooked_on: string | null };
export type SendPayload = { from_outlet: string; to_outlet: string; client_id: string; kind?: TransferKind; note?: string; task_ids?: string[]; lines: SendLine[] };
/** Xem lại trước khi gửi: máy chủ tính thử, không ghi gì. */
export async function previewTransfer(p: SendPayload): Promise<Transfer> {
  const { data, error } = await supabase.rpc('fn_transfer_preview', { p });
  if (error) throw error;
  return norm(data as Transfer);
}
export async function fetchTransferTargets(outletId: string): Promise<TransferTarget[]> {
  const { data, error } = await supabase.rpc('fn_transfer_targets', { p_outlet: outletId });
  if (error) throw error;
  return (data as TransferTarget[]) || [];
}
export async function rpcTransfer(fn: 'fn_send_transfer' | 'fn_receive_transfer' | 'fn_resolve_transfer_line' | 'fn_cancel_transfer' | 'fn_remind_transfer', p: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, { p });
  if (error) throw error;
  return data as { id?: string; code?: string; reweighed?: number };
}

/** Phiếu gửi tới cơ sở này mà chưa ai xác nhận nhận. */
export const waitingToReceive = (list: Transfer[]) => list.filter((t) => t.direction === 'in' && t.state === 'sent');
/** Phiếu có dòng cân lại khác số phiếu, chủ chưa chốt. */
export const waitingToResolve = (list: Transfer[]) => list.filter((t) => t.state === 'disputed' && t.can_resolve);

/** Thẻ phiếu trên cùng Trang chủ (Tùng 23/12 16:39; thiết kế PG20–PG22). urgent: việc tới tay cơ sở này; soft: phiếu mình gửi đi, để biết. */
export type Notice = { key: string; title: string; sub: string; more?: string; to: string; action?: string; done?: boolean };
export const hm = (iso: string) => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(11, 16);
export const dayOf = (iso: string) => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10);
export function transferNotices(list: Transfer[], o: { canManage: boolean; today: string }): { urgent: Notice[]; soft: Notice[] } {
  const when = (iso: string) => `${hm(iso)}${dayOf(iso) === o.today ? '' : ` ngày ${dayOf(iso).slice(8, 10)}/${dayOf(iso).slice(5, 7)}`}`;
  const to = (t: Transfer) => `/giao-hang/${t.id}`;
  const urgent: Notice[] = [], soft: Notice[] = [];
  for (const t of waitingToReceive(list)) {
    const back = t.kind !== 'deliver';
    urgent.push({ key: t.id, title: back ? `${t.from_name} trả hàng về` : t.from_model === 'KITCHEN' ? `Bếp giao hàng, ${o.canManage ? 'chưa ai nhận' : 'chờ bạn nhận'}` : `${t.from_name} giao hàng, chờ nhận`,
      sub: `${t.code} · ${back ? '' : `${t.from_name} `}gửi ${when(t.created_at)}`, more: `${sizeText(t.lines)}${t.kind === 'return_expired' ? ' · Sắp hết hạn' : back && t.note ? ` · ${t.note}` : ''}`, to: to(t), action: back ? 'Nhận hàng trả' : o.canManage ? 'Xem phiếu' : 'Nhận hàng' });
  }
  for (const t of waitingToResolve(list)) {
    const d = t.lines.filter((l) => l.reweighed != null && !l.chosen && l.reweighed !== l.qty), one = d[0];
    urgent.push({ key: `${t.id}c`, title: one?.product_id ? 'Số ly lệch, chờ bạn chốt' : 'Số nhận lệch, chờ bạn chốt',
      sub: `${t.code} · ${t.from_name} → ${t.to_name}${one ? ` · ${one.name}: phiếu ghi ${qtyLabel(one.qty, one.unit)}, nơi nhận đếm ${qtyLabel(one.reweighed!, one.unit)}${d.length > 1 ? ` và ${d.length - 1} dòng khác` : ''}` : ''}`, to: to(t), action: 'Chốt số' });
  }
  for (const t of list.filter((x) => x.direction === 'out')) {
    const back = t.kind !== 'deliver';
    if (t.state === 'sent') soft.push({ key: t.id, title: back ? `Phiếu trả ${t.code}` : `${t.to_name} chưa nhận hàng`, sub: back ? `Gửi ${when(t.created_at)}, bếp chưa nhận` : `${t.code} · gửi ${when(t.created_at)}`, to: to(t) });
    else if (t.received_at && dayOf(t.received_at) === o.today && t.state !== 'cancelled') soft.push({ key: t.id, title: back ? `Bếp đã nhận ${t.code}` : `${t.to_name} đã nhận${t.state === 'disputed' ? ', có số lệch' : ' đủ'}`, sub: `${back ? '' : `${t.code} · `}lúc ${hm(t.received_at)}${t.state === 'disputed' ? ' · chờ chủ chốt' : ''}`, to: to(t), done: t.state === 'received' });
  }
  return { urgent, soft: soft.sort((a, b) => Number(!!a.done) - Number(!!b.done)) }; // phiếu chưa nhận đứng trước phiếu đã nhận
}
/** Dòng cân lại lệch bao nhiêu so với số trên phiếu (âm là thiếu). */
export const lineDiff = (l: TransferLine) => (l.reweighed == null ? 0 : l.reweighed - l.qty);
/** Đọc số người dùng gõ: trống là null, sai hoặc âm là NaN. */
export function typed(v: string | undefined): number | null {
  const t = (v || '').trim();
  if (t === '') return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

/** Màu mũi tên theo biên bản 08/12 mục 21: xanh dương giao đi, đỏ trả về vì hết hạn, xanh lá trả về vì lý do khác. */
export const KIND_COLOR: Record<TransferKind, string> = { deliver: '#2B6CB0', return_expired: '#C0392B', return_other: '#2E9E5B' };
/** Nhãn trạng thái theo thiết kế BC07. */
export function stateLabel(t: Pick<Transfer, 'state'>): string {
  if (t.state === 'sent') return 'Chờ nhận';
  if (t.state === 'disputed') return 'Chờ chốt';
  if (t.state === 'cancelled') return 'Đã hủy';
  return 'Đã nhận';
}
/** Bốn nhóm của phiếu (PG03–PG08): ly chia sẵn, đã chế biến, gốc bột syrup, vật tư. */
export type GroupKey = 'cups' | 'done' | 'raw' | 'pack';
export const GROUP_TITLE: Record<GroupKey, string> = { cups: 'Đã chia theo ly', done: 'Nguyên liệu sẵn dùng', raw: 'Gốc, bột, syrup', pack: 'Vật tư' };
export const groupOf = (l: Pick<TransferLine, 'product_id' | 'state' | 'grp'>): GroupKey => (l.product_id ? 'cups' : l.state === 'san' || l.state === 'dong' ? 'done' : l.grp === 'packaging' ? 'pack' : 'raw');
export function groupLines(lines: TransferLine[]): { key: GroupKey; title: string; lines: TransferLine[] }[] {
  return (['cups', 'done', 'raw', 'pack'] as GroupKey[]).map((key) => ({ key, title: GROUP_TITLE[key], lines: lines.filter((l) => groupOf(l) === key) })).filter((g) => g.lines.length);
}
/** Số cuối cùng của một dòng: chủ đã chốt thì lấy số chốt. */
const lineQty = (l: TransferLine) => (l.chosen ? l.final_qty : l.qty);
/** Ly sẵn dùng và ly cấp đông của cùng một món nằm chung một dòng khi xem. Dòng đếm lệch để riêng cho rõ câu ghi chú. */
export function pairCups(lines: TransferLine[]): { l: TransferLine; o?: TransferLine }[] {
  const plain = (l: TransferLine) => l.reweighed == null || l.reweighed === l.qty, used = new Set<string>();
  return lines.flatMap((l) => {
    if (used.has(l.id)) return [];
    const o = l.cup_state === 'fresh' && plain(l) ? lines.find((x) => x.product_id === l.product_id && x.cup_state === 'frozen' && plain(x) && !used.has(x.id)) : undefined;
    if (o) used.add(o.id);
    return [{ l, o }];
  }).filter((x) => !used.has(x.l.id));
}
export const cupCount = (lines: TransferLine[]) => lines.filter((l) => l.product_id).reduce((t, l) => t + lineQty(l), 0);
/** "12 ly · 8 loại" */
export function sizeText(lines: TransferLine[]): string {
  const n = cupCount(lines), k = lines.filter((l) => !l.product_id).length;
  return [n ? `${n.toLocaleString('vi-VN')} ly` : '', k ? `${k} loại` : ''].filter(Boolean).join(' · ') || '0 dòng';
}
/** Một dòng trong bảng "Kho bếp trừ": nguyên liệu, gam nằm trong ly, đã trừ ở kho nào. */
export type DrawRow = { key: string; name: string; unit: string; need: number; takes: { from: Draw['from']; label: string | null; qty: number }[] };
export function drawRows(lines: TransferLine[]): DrawRow[] {
  const m = new Map<string, DrawRow>();
  for (const l of lines) {
    const seen = new Set<string>(); // need ghi lặp ở mỗi kho đã trừ của cùng một nguyên liệu trong một dòng
    for (const d of l.draws) {
      const key = d.raw_id || `ly-${d.name}`;
      const r = m.get(key) || { key, name: d.name, unit: d.unit, need: 0, takes: [] };
      if (!seen.has(key)) { r.need += d.need ?? d.qty; seen.add(key); }
      const t = r.takes.find((x) => x.from === d.from);
      if (t) t.qty += d.qty; else r.takes.push({ from: d.from, label: d.label, qty: d.qty });
      m.set(key, r);
    }
  }
  const o = ['ly', 'dong', 'san', 'ngam', 'goc'];
  return [...m.values()].map((r) => ({ ...r, takes: r.takes.sort((a, b) => o.indexOf(a.from) - o.indexOf(b.from)) }));
}
/** "200 g đã hấp", "139 g gốc", "2 ly có sẵn" */
export const takeText = (t: DrawRow['takes'][number], unit: string) => `${n1(t.qty)} ${unitLabel(unit)} ${t.from === 'goc' ? 'gốc' : t.from === 'dong' ? 'cấp đông' : t.from === 'ly' ? 'có sẵn' : t.label || (t.from === 'san' ? 'sẵn dùng' : 'sơ chế')}`;
const n1 = (q: number) => (Math.round(q * 10) / 10).toLocaleString('vi-VN');
/** Kho gốc của bếp không đủ thì sổ sẽ âm: tên, còn bao nhiêu, âm bao nhiêu. have: số gốc bếp đang có theo mặt hàng gốc. */
export function shortRaw(lines: TransferLine[], have: Record<string, number>): { id: string; name: string; unit: string; have: number; minus: number }[] {
  const m = new Map<string, { name: string; unit: string; q: number }>();
  const add = (id: string, name: string, unit: string, q: number) => m.set(id, { name, unit, q: (m.get(id)?.q || 0) + q });
  for (const l of lines) {
    if (l.draws.length) l.draws.filter((d) => d.from === 'goc' && d.raw_id).forEach((d) => add(d.raw_id!, d.name, d.unit, d.qty));
    else if (l.state === 'goc' && !l.product_id) add(l.ingredient_id, l.name, l.unit, l.qty);
  }
  return [...m.entries()].filter(([id, x]) => x.q > Math.max(0, have[id] ?? 0) + 0.5).map(([id, x]) => ({ id, name: x.name, unit: x.unit, have: have[id] ?? 0, minus: x.q - (have[id] ?? 0) }));
}
/** Tổng gam của các dòng tính bằng gam (dòng ml, cái không cộng vào). */
export const totalGrams = (lines: TransferLine[]) => lines.filter((l) => l.unit === 'g').reduce((t, l) => t + (l.chosen ? l.final_qty : l.qty), 0);
