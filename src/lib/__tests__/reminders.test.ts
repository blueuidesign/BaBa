import { describe, expect, it } from 'vitest';
import { daysLabel, mergeReminders, remindersOn, weekdayOf, whenLabel, type Reminder } from '../reminders';
import { QUY_TRINH_CA, blockEnd, currentBlock, nowLineAfter } from '../../data/quyTrinhCa';
import { isWriteFn } from '../supabase';

const A: Reminder = { id: 'a', outlet_ids: ['gd', 'pvh'], weekdays: [2, 4, 6], at: '06:10', at_label: 'sau khi dọn hàng xong', items: ['Ngâm hạt điều, óc chó', 'Hấp bí đỏ, bắp'], note: 'Lượng ngâm, nấu đủ cho 2 ngày' };
const B: Reminder = { id: 'b', outlet_ids: ['gd'], weekdays: [3, 5, 7], at: null, at_label: null, items: ['Dán tem chai, ly', 'Cột card chai, ly'], note: null };

describe('lịch nhắc theo thứ (0190)', () => {
  it('thứ của ngày: 21/12/2026 là thứ Hai (2), Chủ nhật là 8', () => {
    expect(weekdayOf('2026-12-21')).toBe(2); expect(weekdayOf('2026-12-26')).toBe(7); expect(weekdayOf('2026-12-27')).toBe(8);
  });
  it('chữ ngày và giờ', () => {
    expect(daysLabel([2, 4, 6])).toBe('Thứ 2, 4, 6'); expect(daysLabel([7, 8])).toBe('Thứ 7, Chủ nhật'); expect(daysLabel([8])).toBe('Chủ nhật'); expect(daysLabel([2, 3, 4, 5, 6, 7, 8])).toBe('Hằng ngày');
    expect(whenLabel(A)).toBe('6:10 · sau khi dọn hàng xong'); expect(whenLabel(B)).toBe('Lúc vắng khách');
  });
  it('chỉ hiện đúng chi nhánh, đúng thứ; Chủ nhật không có', () => {
    expect(remindersOn([B, A], 'gd', 2).map((r) => r.id)).toEqual(['a']);
    expect(remindersOn([B, A], 'pvh', 3)).toEqual([]);
    expect(remindersOn([B, A], 'gd', 8)).toEqual([]);
  });
  it('hàm lưu, ngừng bị chặn khi đang xem như người khác', () => {
    expect(isWriteFn('fn_save_reminder')).toBe(true); expect(isWriteFn('fn_cancel_reminder')).toBe(true);
  });
});

describe('ghép vào Quy trình ca (QT02)', () => {
  const blocks = mergeReminders(QUY_TRINH_CA.blocks, [B, A], 2);
  const at = (t: string) => blocks.findIndex((b) => b.title === t);
  it('6:10 nằm sau Mở quầy; lúc vắng khách nằm sau khung Khi vắng khách; nhắc thứ khác thì off', () => {
    expect(blocks[1]).toMatchObject({ at: '06:10', tag: 'Thứ 2, 4, 6', off: false });
    expect(blocks[at('Khi vắng khách') + 1]).toMatchObject({ tag: 'Thứ 3, 5, 7', off: true });
    expect(blocks[at('Khi vắng khách') + 2].at).toBe('10:00');
  });
  it('Cột card không còn là việc hằng ngày', () => {
    expect(QUY_TRINH_CA.blocks.some((b) => b.items.some((i) => /^Cột card/.test(i.text)))).toBe(false);
  });
  it('nhắc việc không đổi hạn của khung khác; hai khung 7:00 cùng kết thúc 7:15', () => {
    expect(blockEnd(blocks, 0)).toBe('06:15');
    expect(blockEnd(blocks, at('Đối chiếu nguyên liệu'))).toBe('07:15');
    expect(blockEnd(blocks, at('Chụp ảnh báo cáo'))).toBe('07:15');
    expect(blockEnd(blocks, blocks.length - 1)).toBeNull();
  });
  it('khung đang diễn ra và vạch Bây giờ', () => {
    expect(currentBlock(blocks, '05:50')).toBe(-1); expect(nowLineAfter(blocks, '05:50')).toBe(-1);
    expect(currentBlock(blocks, '06:12')).toBe(0); expect(nowLineAfter(blocks, '06:12')).toBe(1);
    expect(nowLineAfter(blocks, '06:05')).toBe(0);
    expect(nowLineAfter(blocks, '08:00')).toBe(at('Khi vắng khách') + 1);
    expect(nowLineAfter(blocks, '11:30')).toBe(blocks.length - 1);
  });
});
