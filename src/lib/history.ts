import { supabase } from './supabase';

/**
 * Lịch sử bản ghi cho chủ cơ sở (0164; Tùng 11/12/2026 11:19, 14:34, 14:40; thiết kế LS01–LS06).
 * Một danh sách mọi loại bản ghi; bấm một dòng ra chi tiết; Sửa, Hủy đi qua hàm riêng từng loại.
 * Không chuyển cơ sở: bản sửa giữ cơ sở, ngày của bản cũ.
 */
export type HistoryKind =
  | 'order' | 'expense' | 'purchase' | 'waste' | 'count' | 'close' | 'cook' | 'batch' | 'label' | 'photo'
  | 'cash_open' | 'attendance' | 'handover' | 'cash_give' | 'transfer' | 'thaw' | 'freeze' | 'soak' | 'cook_batch';
export type HistoryRow = {
  kind: HistoryKind; id: string; at: string | null; date: string; title: string; detail: string | null;
  amount: number | null; status: string; by: string | null;
};

export async function fetchHistory(outletId: string, from: string, to: string): Promise<HistoryRow[]> {
  const { data, error } = await supabase.rpc('fn_history', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  // Bản ghi dán tem không hiện ở Lịch sử nữa (Tùng 21/12/2026 09:52). Dữ liệu vẫn còn trong label_logs.
  return ((data || []) as HistoryRow[]).filter((r) => r.kind !== 'label');
}

/**
 * Dòng hiển thị ở danh sách (Tùng 21/12/2026 11:05, L1): gộp theo ngày giống thẻ Hôm nay.
 * - Chấm công vào + Tiền đầu ngày → một dòng "Ghi đầu ngày" (kind 'start', id = ngày)
 * - Chấm ra → "Chấm công cuối ngày" (kind 'out', id = ngày)
 * - Các ảnh cơ sở trong ngày → "Chụp ảnh cơ sở" (kind 'photo_day', id = ngày)
 */
export type ViewKind = HistoryKind | 'start' | 'out' | 'photo_day';
export type ViewRow = Omit<HistoryRow, 'kind'> & { kind: ViewKind; warn?: string | null; parts?: HistoryRow[] };

const hm = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(11, 16) : '');
const money = (n: number) => `${n.toLocaleString('vi-VN')} đ`;
const PHOTO_SHORT: Record<string, string> = { 'Ảnh quầy': 'quầy', 'Ảnh bảng hiệu': 'bảng hiệu', 'Ảnh card xanh, card trắng': 'card', 'Ảnh card': 'card' };

export function groupHistory(rows: HistoryRow[]): ViewRow[] {
  const out: ViewRow[] = [];
  const byDay = new Map<string, { att: HistoryRow[]; open: HistoryRow[]; photo: HistoryRow[] }>();
  const day = (d: string) => { let x = byDay.get(d); if (!x) byDay.set(d, (x = { att: [], open: [], photo: [] })); return x; };
  for (const r of rows) {
    if (r.kind === 'attendance' && r.title !== 'Chấm ra') day(r.date).att.push(r);
    else if (r.kind === 'cash_open') day(r.date).open.push(r);
    else if (r.kind === 'photo') day(r.date).photo.push(r);
    else if (r.kind === 'attendance') {
      out.push({ ...r, kind: 'out', id: r.date, title: 'Chấm công cuối ngày', detail: `Chấm ra ${hm(r.at)}${r.detail ? ` · ${r.detail}` : ''}`, parts: [r] });
    } else out.push(r);
  }
  for (const [d, x] of byDay) {
    if (x.att.length || x.open.length) {
      const inn = [...x.att].sort((p, q) => (p.at || '').localeCompare(q.at || ''))[0];
      const open = x.open.find((o) => o.status !== 'superseded') || x.open[0];
      const bits = [inn ? `Chấm công ${hm(inn.at)}` : 'Chưa chấm công', open ? `két đầu ca ${money(open.amount || 0)}` : 'chưa ghi két'];
      const first = [inn, open].filter(Boolean).sort((p, q) => (p!.at || '').localeCompare(q!.at || ''))[0]!;
      out.push({ kind: 'start', id: d, date: d, at: first.at, title: 'Ghi đầu ngày', detail: bits.join(' · '), amount: null,
        status: 'active', by: inn?.by || open?.by || null, warn: inn?.detail ? 'có lý do chấm muộn' : null, parts: [...x.att, ...x.open] });
    }
    if (x.photo.length) {
      const live = x.photo.filter((p) => p.status === 'active');
      const names = [...new Set(live.map((p) => PHOTO_SHORT[p.title] || p.title))];
      const miss = ['quầy', 'bảng hiệu'].filter((n) => !names.includes(n));
      const first = [...live].sort((p, q) => (p.at || '').localeCompare(q.at || ''))[0] || x.photo[0];
      out.push({ kind: 'photo_day', id: d, date: d, at: first.at, title: 'Chụp ảnh cơ sở',
        detail: `${names.length ? names.join(' · ') : 'Không còn ảnh'} (${live.length} ảnh)${x.photo.length > live.length ? ` · ${x.photo.length - live.length} ảnh đã thay, gỡ` : ''}`,
        amount: null, status: 'active', by: first.by, warn: miss.length ? `thiếu ${miss.join(', ')}` : null, parts: x.photo });
    }
  }
  return out.sort((p, q) => (q.date.localeCompare(p.date)) || (q.at || '').localeCompare(p.at || ''));
}

/**
 * Bộ lọc (Tùng 21/12 11:05): việc quan trọng lên trước (chấm công, cuối ngày, giao tiền, đơn), việc kho gom một tab có lọc phụ.
 * Bếp không chấm công, không bán: tab theo việc của bếp.
 */
export type Tab = { key: string; label: string; kinds: ViewKind[] | null; sub?: { key: string; label: string; kinds: ViewKind[] }[] };
const KHO_SUB = [
  { key: 'nhap', label: 'Nhập hàng', kinds: ['purchase'] as ViewKind[] },
  { key: 'huy', label: 'Hủy hàng', kinds: ['waste'] as ViewKind[] },
  { key: 'kiem', label: 'Kiểm kho', kinds: ['count'] as ViewKind[] },
  { key: 'chuyen', label: 'Chuyển kho', kinds: ['transfer', 'freeze'] as ViewKind[] },
  { key: 'duong', label: 'Nước đường', kinds: ['batch', 'cook'] as ViewKind[] }
];
export function tabsFor(kitchen: boolean): Tab[] {
  const kho: Tab = { key: 'kho', label: 'Kho', kinds: KHO_SUB.flatMap((x) => x.kinds), sub: KHO_SUB };
  return kitchen
    ? [{ key: 'all', label: 'Tất cả', kinds: null }, { key: 'bep', label: 'Chế biến', kinds: ['soak', 'cook_batch', 'thaw'] }, kho,
       { key: 'expense', label: 'Chi phí', kinds: ['expense'] }, { key: 'cash', label: 'Giao tiền', kinds: ['handover', 'cash_give'] }, { key: 'changed', label: 'Đã sửa, hủy', kinds: null }]
    : [{ key: 'all', label: 'Tất cả', kinds: null }, { key: 'att', label: 'Chấm công', kinds: ['start', 'out'] }, { key: 'close', label: 'Cuối ngày', kinds: ['close'] },
       { key: 'cash', label: 'Giao tiền', kinds: ['handover', 'cash_give'] }, { key: 'order', label: 'Đơn', kinds: ['order'] },
       { key: 'expense', label: 'Chi phí', kinds: ['expense'] }, { key: 'photo', label: 'Ảnh cơ sở', kinds: ['photo_day'] }, kho,
       { key: 'changed', label: 'Đã sửa, hủy', kinds: null }];
}
/** Địa chỉ cũ (?loc=start, purchase, sua-huy…) vẫn mở đúng tab */
export const OLD_LOC: Record<string, [string, string?]> = {
  start: ['att'], purchase: ['kho', 'nhap'], waste: ['kho', 'huy'], count: ['kho', 'kiem'], transfer: ['kho', 'chuyen'], batch: ['kho', 'duong'],
  kitchen: ['bep'], label: ['all'], 'sua-huy': ['order', 'sua-huy']
};

export const isChanged = (r: Pick<HistoryRow, 'status'>) => ['reversed', 'reversal', 'edited', 'removed', 'superseded'].includes(r.status);

export function inTab(r: ViewRow, tab: Tab | undefined, sub?: string | null) {
  if (!tab || tab.key === 'all') return true;
  if (tab.key === 'changed') return isChanged(r) || !!r.parts?.some(isChanged);
  const kinds = (sub && tab.sub?.find((x) => x.key === sub)?.kinds) || tab.kinds;
  return !!kinds?.includes(r.kind);
}

/** Bấm một dòng mở đâu: loại đã có màn xem đầy đủ thì mở màn đó (giống bấm trên thẻ Hôm nay), loại khác mở chi tiết ở Lịch sử */
export function viewLink(r: ViewRow): string {
  switch (r.kind) {
    case 'close': return r.status === 'reversal' ? `/cuoi-ngay?ngay=${r.date}&from=lich-su` : `/cuoi-ngay?ngay=${r.date}&id=${r.id}&from=lich-su`;
    case 'photo_day': return `/chup-anh?d=${r.date}&from=lich-su`;
    case 'order': return `/bao-cao/don/${r.id}?from=lich-su`;
    case 'handover': return `/tien-mat/ban-ghi/handover/${r.id}`;
    case 'cash_give': return `/tien-mat/ban-ghi/give/${r.id}`;
    case 'cash_open': return `/tien-mat/ban-ghi/open/${r.id}`;
    case 'transfer': return `/giao-hang/${r.id}?from=lich-su`;
    default: return `/lich-su/${r.kind}/${r.id}`;
  }
}

export const STATUS_TEXT: Record<string, string> = {
  reversed: 'Đã hủy', reversal: 'Bản hủy', edited: 'Đã sửa', removed: 'Đã gỡ', superseded: 'Đã ghi lại'
};

export const ICON: Record<string, string> = {
  order: 'cart', expense: 'coin', purchase: 'truck', waste: 'trash', count: 'scale', close: 'check', cook: 'blender', batch: 'blender',
  label: 'tag', photo: 'spark', cash_open: 'coin', attendance: 'user', handover: 'coin', cash_give: 'coin', transfer: 'truck',
  thaw: 'box', soak: 'sprout', cook_batch: 'blender', start: 'user', out: 'user', photo_day: 'spark'
};

/** Loại sửa, hủy ngay ở màn chi tiết của Lịch sử (phần 1). */
export const EDIT_HERE: HistoryKind[] = ['photo'];

/**
 * Loại đã có màn sửa, hủy riêng: chi tiết của Lịch sử dẫn sang đó, luật sửa giữ như cũ.
 * Trả null khi loại đó phần 1 chỉ xem.
 */
export function editLink(r: Pick<HistoryRow, 'kind' | 'id' | 'date' | 'status'>): { to: string; text: string } | null {
  switch (r.kind) {
    case 'order': return r.status === 'reversal' ? null : { to: `/bao-cao/don/${r.id}`, text: 'Mở đơn để sửa, hủy' };
    case 'expense': return r.status === 'active' ? { to: `/chi-phi?sua=${r.id}`, text: 'Sửa, hủy khoản chi' } : { to: '/chi-phi', text: 'Mở Chi phí' };
    case 'purchase': return { to: '/kho/nhap/phieu', text: 'Mở Phiếu đã nhập để sửa, hủy' };
    case 'waste': return { to: '/kho/huy/phieu', text: 'Mở Phiếu hủy hàng để hoàn tác' };
    case 'close': return { to: `/cuoi-ngay?ngay=${r.date}`, text: 'Mở Ghi cuối ngày để sửa, hoàn tác' };
    case 'batch': return { to: `/nuoc-duong/lich-su?id=${r.id}`, text: 'Mở lần nấu: số kiểm, lệch, hoàn tác' };
    case 'attendance': return { to: '/bang-cong', text: 'Mở Bảng công để sửa giờ công' };
    case 'transfer': return { to: `/giao-hang/${r.id}`, text: 'Mở phiếu chuyển kho' };
    // 0173 (Tùng 13/12 20:35, S2): chủ, admin sửa, hủy ở chi tiết bản ghi tiền mặt
    case 'handover': return { to: `/tien-mat/ban-ghi/handover/${r.id}`, text: 'Mở chi tiết để sửa, hủy' };
    case 'cash_give': return { to: `/tien-mat/ban-ghi/give/${r.id}`, text: 'Mở chi tiết để sửa, hủy' };
    case 'cash_open': return { to: `/tien-mat/ban-ghi/open/${r.id}`, text: 'Mở chi tiết để sửa' };
    default: return null;
  }
}

/* ===== Ảnh cơ sở ===== */
export type PhotoDetail = {
  id: string; outlet_id: string; date: string; kind: 'quay' | 'bang_hieu' | 'card'; path: string; at: string; by: string; done_at: string | null;
  removed: { at: string; by: string; reason: string; replaced_by: string | null } | null;
  replaces: { id: string; reason: string } | null;
};
export const isRequiredPhoto = (k: string) => k === 'quay' || k === 'bang_hieu';
export async function fetchPhotoDetail(id: string): Promise<PhotoDetail> {
  const { data, error } = await supabase.rpc('fn_photo_detail', { p_id: id });
  if (error) throw error;
  return data as PhotoDetail;
}
/** Ảnh card (không bắt buộc): gỡ, lý do bắt buộc. Ảnh quầy, bảng hiệu máy chủ chặn (Tùng 14:40). */
export async function removePhoto(id: string, reason: string) {
  const { error } = await supabase.rpc('fn_remove_outlet_photo', { p_id: id, p_reason: reason });
  if (error) throw error;
}
export async function replacePhoto(id: string, path: string, reason: string, clientId: string): Promise<string> {
  const { data, error } = await supabase.rpc('fn_replace_outlet_photo', { p: { id, path, reason, client_id: clientId } });
  if (error) throw error;
  return (data as any).id as string;
}

/** Lý do gợi ý khi sửa, hủy (LS04). "Khác" thì gõ. */
export const REASONS = ['Gõ nhầm số', 'Ghi trùng', 'Chụp nhầm cơ sở'];
