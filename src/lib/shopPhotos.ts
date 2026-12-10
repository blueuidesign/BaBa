import { supabase } from './supabase';
import { shrinkPhoto, BUCKET } from './attendance';

/** Chụp ảnh cơ sở mỗi sáng (migration 0118, Tùng 09/12/2026): 3 ảnh quầy, bảng hiệu, card xanh và card trắng. */
export type PhotoKind = 'quay' | 'bang_hieu' | 'card';
/** Tùng 10/12 11:17 (0140): quầy và bảng hiệu bắt buộc, card không bắt buộc */
export const PHOTO_KINDS: { kind: PhotoKind; title: string; hint: string; optional?: boolean }[] = [
  { kind: 'quay', title: 'Quầy', hint: 'Cả quầy đã bày xong' },
  { kind: 'bang_hieu', title: 'Bảng hiệu', hint: 'Bảng hiệu đã treo, đọc được chữ' },
  { kind: 'card', title: 'Card xanh và card trắng', hint: 'Card xanh (chai) và card trắng (ly) trong cùng một ảnh. Không bắt buộc', optional: true }
];
export type OutletPhotos = { date: string; done_at: string | null; by: string | null; photos: Partial<Record<PhotoKind, { path: string; at: string; by: string }>> };

export async function fetchOutletPhotos(outletId: string, date?: string): Promise<OutletPhotos> {
  const { data, error } = await supabase.rpc('fn_outlet_photos', { p_outlet: outletId, p_date: date ?? null });
  if (error) throw error;
  return data as OutletPhotos;
}

/** Tải một ảnh lên kho ảnh rồi gắn vào lần chụp hôm nay của cơ sở. Trả về đường dẫn và việc đã đủ 3 ảnh chưa. */
export async function uploadOutletPhoto(outletId: string, date: string, kind: PhotoKind, file: File, id: string): Promise<{ path: string; done: boolean }> {
  const blob = await shrinkPhoto(file);
  const path = `${outletId}/co-so/${date}/${kind}-${id}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  const { data, error } = await supabase.rpc('fn_add_outlet_photo', { p: { outlet_id: outletId, kind, path, client_id: id } });
  if (error) throw error;
  return { path, done: !!(data as any)?.done };
}
