import { supabase } from './supabase';

/** Thiết lập của chuỗi (migration 0106, thiết kế BK12): mọi con số đã chốt sửa được ở một chỗ. */
/** outlet_id: chi nhánh của hộp (0135); trống là hộp chung cũ. */
export type Box = { id: string; name: string; tare_g: number; outlet_id?: string | null };
export type OrgSettings = {
  can_edit: boolean; is_admin: boolean;
  kitchen: { cooked_sell_days: number; low_cups: number; diff_pct: number; diff_min_g: number; plan_cups_per_day: number; plan_days: number; weigh_every_days?: number; cook_start?: string; low_days?: number; weigh_warn_pct?: number; frozen_alert_days?: number; syrup_bottle_ml?: number; syrup_bottle_tare_g?: number; syrup_g_per_100ml?: number; syrup_bottle_net_g?: number };
  attendance: { checkout_open?: string; day_end_open?: string; day_end_target?: string; photo_from?: string; photo_until?: string; checkin_earliest?: string; late_cutoff?: string; late_penalty_vnd?: number; hourly_wage_vnd?: number; checkin_deadline: string; work_start: string; work_end: string; checkout_deadline: string; checkout_last: string; day_end_deadline: string; owner_alert_time: string; photos_per_check: number; photo_keep_days: number };
  cash: { keep_vnd: number; diff_ignore_vnd?: number; card_off_vnd?: number; card_off_enabled?: boolean; gift_from?: string | null; gift_to?: string | null };
  outlets: { id: string; name: string; model: string; sells_cooked: boolean; kitchen_id?: string | null; flow?: string | null }[];
  boxes: Box[];
  ratios: { name: string; batches: number; ratio: number }[];
  /** 0122: tỷ lệ nấu dùng để tính, mỗi loại hạt bếp nấu */
  /** 0174: hàng tươi không qua bếp có tỷ lệ dùng được/mua về (thanh long 0,65) */
  fresh_items?: { id: string; name: string; cook_ratio: number }[];
  cook_items?: { id: string; name: string; cook_ratio: number; needs_soak?: boolean; soak_ratio?: number; prep_final?: 'nau' | 'rang' | 'tach'; needs_boil?: boolean }[];
  /** 0151: nguyên liệu khô mua về và nhóm Buffet (premium cao cấp, regular phổ thông, null không dùng) */
  buffet_items?: { id: string; name: string; tier: 'premium' | 'regular' | null }[];
  log: { key: string; old: string | null; new: string | null; by: string; at: string }[];
};
export async function fetchOrgSettings(outletId: string): Promise<OrgSettings> {
  const { data, error } = await supabase.rpc('fn_org_settings', { p_outlet: outletId });
  if (error) throw error;
  const d = data as OrgSettings;
  return { ...d, boxes: (d.boxes || []).map((b) => ({ ...b, tare_g: Number(b.tare_g) })), ratios: (d.ratios || []).map((r) => ({ ...r, ratio: Number(r.ratio), batches: Number(r.batches) })), fresh_items: (d.fresh_items || []).map((c: any) => ({ ...c, cook_ratio: Number(c.cook_ratio) })), cook_items: (d.cook_items || []).map((c: any) => ({ ...c, cook_ratio: Number(c.cook_ratio), soak_ratio: Number(c.soak_ratio || 1) })),
    kitchen: Object.fromEntries(Object.entries(d.kitchen).map(([k, v]) => [k, k === 'cook_start' ? v : Number(v)])) as OrgSettings['kitchen'] };
}
export async function setOrgSetting(outletId: string, key: string, value: string) {
  const { error } = await supabase.rpc('fn_set_org_setting', { p: { outlet_id: outletId, key, value } });
  if (error) throw error;
}
export async function saveBox(outletId: string, p: { id?: string; name?: string; tare_g?: string; retire?: boolean; box_outlet?: string | null }) {
  const { error } = await supabase.rpc('fn_save_box', { p: { outlet_id: outletId, ...p } });
  if (error) throw error;
}
/** Danh sách hộp cho bước cân (CN10): hộp của chi nhánh đang dùng và hộp chung (0135). Chưa có thì trả rỗng để nhân viên gõ tay. */
export async function fetchBoxes(outletId: string): Promise<Box[]> {
  const { data } = await supabase.from('org_boxes').select('id,name,tare_g,outlet_id').eq('status', 'active').or(`outlet_id.is.null,outlet_id.eq.${outletId}`)
    .order('sort_order').order('tare_g');
  return ((data || []) as Box[]).map((b) => ({ ...b, tare_g: Number(b.tare_g) }));
}

/** Tên dễ đọc của một mục trong lịch sử thay đổi. */
export const SETTING_LABEL: Record<string, string> = {
  'kitchen.cook_start': 'Bếp bắt đầu nấu lúc', 'kitchen.low_days': 'Báo sắp hết khi còn (ngày bán)', 'kitchen.weigh_warn_pct': 'Cân lệch ước lượng thì hỏi lại (%)',
  'kitchen.cooked_sell_days': 'Đồ đã nấu bán trong (ngày sau ngày nấu)', 'kitchen.low_cups': 'Mốc sắp hết (ly)', 'kitchen.diff_pct': 'Ngưỡng lệch (%)',
  'kitchen.diff_min_g': 'Mức gam tối thiểu', 'kitchen.syrup_bottle_ml': 'Một chai nước đường (ml)', 'kitchen.syrup_bottle_tare_g': 'Vỏ chai nước đường (g)', 'kitchen.syrup_g_per_100ml': 'Nước đường: gam mỗi 100 ml', 'kitchen.syrup_bottle_net_g': 'Nước đường trong chai đầy (g)', 'kitchen.plan_cups_per_day': 'Số ly mỗi món mỗi ngày', 'kitchen.plan_days': 'Giao mấy ngày một lần', 'kitchen.weigh_every_days': 'Kiểm nguyên liệu tồn mấy ngày một lần',
  'attendance.checkout_open': 'Mở chấm công cuối ngày từ', 'attendance.day_end_open': 'Mở ghi cuối ngày từ', 'attendance.day_end_target': 'Giờ ghi cuối ngày', 'attendance.photo_from': 'Chụp ảnh cơ sở từ', 'attendance.photo_until': 'Chụp ảnh cơ sở trước', 'attendance.checkin_earliest': 'Chấm vào sớm nhất', 'attendance.late_cutoff': 'Chấm vào sau giờ này không tính công', 'attendance.late_penalty_vnd': 'Trừ tiền khi chấm vào muộn', 'attendance.hourly_wage_vnd': 'Lương một giờ', 'kitchen.frozen_alert_days': 'Báo đồ cấp đông để quá', 'attendance.checkin_deadline': 'Chấm vào trước', 'attendance.work_start': 'Tính công từ', 'attendance.work_end': 'Bán đến', 'attendance.checkout_deadline': 'Chấm ra trước',
  'attendance.checkout_last': 'Hạn chấm công cuối cùng', 'attendance.day_end_deadline': 'Ghi cuối ngày trước', 'attendance.owner_alert_time': 'Báo chủ lúc',
  'attendance.photos_per_check': 'Ảnh khi chấm công cuối ngày', 'cash.keep_vnd': 'Tiền để lại trong két', 'cash.diff_ignore_vnd': 'Tiền mặt lệch bỏ qua', 'cash.card_off_vnd': 'Số tiền trừ mỗi card', 'cash.card_off_enabled': 'Trừ tiền khi khách đưa card', 'cash.gift_range': 'Thời gian tặng quà mỗi đơn', box: 'Danh sách hộp'
};
export const settingLabel = (key: string, outlets: { id: string; name: string }[]) =>
  key.startsWith('cook_flow:') ? `Kế hoạch nấu-giao mới: ${outlets.find((o) => o.id === key.slice(10))?.name || 'bếp'}` : key.startsWith('cook_ratio:') ? 'Tỷ lệ nấu' : key.startsWith('buffet_tier:') ? 'Nhóm Buffet' : key.startsWith('needs_soak:') ? 'Cần ngâm' : key.startsWith('needs_boil:') ? 'Luộc trước' : key.startsWith('prep_final:') ? 'Bước cuối' : key.startsWith('soak_ratio:') ? 'Tỷ lệ ngâm' : key.startsWith('kitchen_of:') ? `Bếp của ${outlets.find((o) => o.id === key.slice(11))?.name || 'chi nhánh'}` : key.startsWith('sells_cooked:') ? `Dùng bếp: ${outlets.find((o) => o.id === key.slice(13))?.name || 'chi nhánh'}` : SETTING_LABEL[key] || key;
