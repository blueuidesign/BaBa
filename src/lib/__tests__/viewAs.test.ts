import { describe, expect, it } from 'vitest';
import { isWriteFn } from '../supabase';

describe('xem như người khác: chặn hàm ghi (0139)', () => {
  it('hàm ghi bị chặn, hàm đọc thì không', () => {
    for (const f of ['fn_edit_label', 'fn_replace_outlet_photo', 'fn_remove_outlet_photo', 'fn_post_order', 'fn_post_day_end', 'fn_reverse_order', 'fn_check_attendance', 'fn_set_org_setting', 'fn_save_box', 'fn_mark_attention', 'fn_send_transfer', 'fn_lock_delivery_plan', 'fn_state_item', 'fn_add_outlet_photo']) expect(isWriteFn(f)).toBe(true);
    for (const f of ['fn_day_end_weigh_items', 'fn_day_end_weigh_check', 'fn_delivery_plan', 'fn_org_settings', 'fn_attendance_settings', 'fn_kitchen_states', 'fn_label_day', 'fn_view_as_context', 'fn_view_as_users', 'fn_can_view_as', 'fn_boot', 'fn_catalog', 'fn_home', 'fn_unread', 'fn_attention_in']) expect(isWriteFn(f)).toBe(false);
  });
});
