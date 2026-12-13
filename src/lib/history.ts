import { supabase } from './supabase';

/**
 * Lịch sử bản ghi cho chủ cơ sở (0164; Tùng 11/12/2026 11:19, 14:34, 14:40; thiết kế LS01–LS06).
 * Một danh sách mọi loại bản ghi; bấm một dòng ra chi tiết; Sửa, Hủy đi qua hàm riêng từng loại.
 * Không chuyển cơ sở: bản sửa giữ cơ sở, ngày của bản cũ.
 */
export type HistoryKind =
  | 'order' | 'expense' | 'purchase' | 'waste' | 'count' | 'close' | 'cook' | 'batch' | 'label' | 'photo'
  | 'cash_open' | 'attendance' | 'handover' | 'cash_give' | 'transfer' | 'thaw' | 'soak' | 'cook_batch';
export type HistoryRow = {
  kind: HistoryKind; id: string; at: string | null; date: string; title: string; detail: string | null;
  amount: number | null; status: string; by: string | null;
};

export async function fetchHistory(outletId: string, from: string, to: string): Promise<HistoryRow[]> {
  const { data, error } = await supabase.rpc('fn_history', { p_outlet: outletId, p_from: from, p_to: to });
  if (error) throw error;
  return (data || []) as HistoryRow[];
}

/** Nhóm lọc ở đầu màn (LS01). Thứ tự theo thiết kế. */
export const GROUPS: { key: string; label: string; kinds: HistoryKind[] | null }[] = [
  { key: 'all', label: 'Tất cả', kinds: null },
  { key: 'order', label: 'Đơn', kinds: ['order'] },
  { key: 'expense', label: 'Chi phí', kinds: ['expense'] },
  { key: 'purchase', label: 'Nhập hàng', kinds: ['purchase'] },
  { key: 'waste', label: 'Hủy hàng', kinds: ['waste'] },
  { key: 'count', label: 'Kiểm kho', kinds: ['count'] },
  { key: 'start', label: 'Đầu ngày', kinds: ['cash_open', 'attendance'] },
  { key: 'photo', label: 'Ảnh', kinds: ['photo'] },
  { key: 'label', label: 'Tem', kinds: ['label'] },
  { key: 'batch', label: 'Nước đường', kinds: ['batch', 'cook'] },
  { key: 'close', label: 'Cuối ngày', kinds: ['close'] },
  { key: 'cash', label: 'Giao tiền', kinds: ['handover', 'cash_give'] },
  { key: 'transfer', label: 'Chuyển kho', kinds: ['transfer'] },
  { key: 'kitchen', label: 'Bếp', kinds: ['soak', 'cook_batch', 'thaw'] },
  { key: 'changed', label: 'Đã sửa, hủy', kinds: null }
];

export const isChanged = (r: HistoryRow) => ['reversed', 'reversal', 'edited', 'removed', 'superseded'].includes(r.status);

export function inGroup(r: HistoryRow, key: string) {
  if (key === 'all') return true;
  if (key === 'changed') return isChanged(r);
  return !!GROUPS.find((g) => g.key === key)?.kinds?.includes(r.kind);
}

export const STATUS_TEXT: Record<string, string> = {
  reversed: 'Đã hủy', reversal: 'Bản hủy', edited: 'Đã sửa', removed: 'Đã gỡ', superseded: 'Đã ghi lại'
};

export const ICON: Record<string, string> = {
  order: 'cart', expense: 'coin', purchase: 'truck', waste: 'trash', count: 'scale', close: 'check', cook: 'blender', batch: 'blender',
  label: 'tag', photo: 'spark', cash_open: 'coin', attendance: 'user', handover: 'coin', cash_give: 'coin', transfer: 'truck',
  thaw: 'box', soak: 'sprout', cook_batch: 'blender'
};

/** Loại sửa, hủy ngay ở màn chi tiết của Lịch sử (phần 1). */
export const EDIT_HERE: HistoryKind[] = ['label', 'photo'];

/**
 * Loại đã có màn sửa, hủy riêng: chi tiết của Lịch sử dẫn sang đó, luật sửa giữ như cũ.
 * Trả null khi loại đó phần 1 chỉ xem.
 */
export function editLink(r: Pick<HistoryRow, 'kind' | 'id' | 'date' | 'status'>): { to: string; text: string } | null {
  switch (r.kind) {
    case 'order': return r.status === 'reversal' ? null : { to: `/bao-cao/don/${r.id}`, text: 'Mở đơn để sửa, hủy' };
    case 'expense': return { to: '/chi-phi', text: 'Mở Chi phí để sửa, hủy' };
    case 'purchase': return { to: '/kho/nhap/phieu', text: 'Mở Phiếu đã nhập để sửa, hủy' };
    case 'waste': return { to: '/kho/huy/phieu', text: 'Mở Phiếu hủy hàng để hoàn tác' };
    case 'close': return { to: `/cuoi-ngay?ngay=${r.date}`, text: 'Mở Ghi cuối ngày để sửa, hoàn tác' };
    case 'batch': return { to: '/nuoc-duong', text: 'Mở Nước đường để hoàn tác' };
    case 'attendance': return { to: '/bang-cong', text: 'Mở Bảng công để sửa giờ công' };
    case 'transfer': return { to: `/giao-hang/${r.id}`, text: 'Mở phiếu chuyển kho' };
    // 0173 (Tùng 13/12 20:35, S2): chủ, admin sửa, hủy ở chi tiết bản ghi tiền mặt
    case 'handover': return { to: `/tien-mat/ban-ghi/handover/${r.id}`, text: 'Mở chi tiết để sửa, hủy' };
    case 'cash_give': return { to: `/tien-mat/ban-ghi/give/${r.id}`, text: 'Mở chi tiết để sửa, hủy' };
    case 'cash_open': return { to: `/tien-mat/ban-ghi/open/${r.id}`, text: 'Mở chi tiết để sửa' };
    default: return null;
  }
}

/* ===== Dán tem ===== */
export type LabelDetail = {
  id: string; outlet_id: string; date: string; cups: number; bottles: number; at: string; by: string;
  edit_of: string | null; edit_reason: string | null; edited_to: string | null;
  reversal: { at: string; by: string; reason: string } | null;
  prev: { id: string; cups: number; bottles: number; at: string; by: string } | null;
};
export async function fetchLabelDetail(id: string): Promise<LabelDetail> {
  const { data, error } = await supabase.rpc('fn_label_detail', { p_id: id });
  if (error) throw error;
  return data as LabelDetail;
}
export async function editLabel(id: string, cups: number, bottles: number, reason: string, clientId: string): Promise<string> {
  const { data, error } = await supabase.rpc('fn_edit_label', { p: { id, cups, bottles, reason, client_id: clientId } });
  if (error) throw error;
  return (data as any).id as string;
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
