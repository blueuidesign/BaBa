import { describe, expect, it } from 'vitest';
import { dayNav, photoDayLines, recallFrom } from '../recall';
import { todaySteps } from '../today';
import type { AttRow, AttSettings } from '../attendance';

const P = (o: object) => ({ date: '2026-12-14', done_at: null, by: 'Loan', count: 0, quay: null, bang_hieu: null, shift: true, ...o });

describe('xem lại Chụp ảnh (0178, Tùng 15/12; Dán tem đã bỏ 17/12)', () => {
  it('danh sách tải 14 ngày mỗi lần, không trước 10/12', () => {
    expect(recallFrom(1, '2026-12-15')).toBe('2026-12-10');
    expect(recallFrom(1, '2027-01-20')).toBe('2027-01-07');
    expect(recallFrom(2, '2027-01-20')).toBe('2026-12-24');
  });
  it('nút ‹ › dừng ở 10/12 và hôm nay', () => {
    expect(dayNav('2026-12-10', '2026-12-15')).toEqual({ prev: null, next: '2026-12-11' });
    expect(dayNav('2026-12-14', '2026-12-15')).toEqual({ prev: '2026-12-13', next: '2026-12-15' });
    expect(dayNav('2026-12-31', '2027-01-02').next).toBe('2027-01-01');
  });
  it('ảnh: đúng giờ, trễ, chưa chụp, không có ca', () => {
    expect(photoDayLines(P({ done_at: '2026-12-14T00:05:00Z', count: 3 }), '07:15', false)).toEqual({ l1: 'Đủ ảnh lúc 07:05 · Loan', l2: 'Đúng giờ · 3 ảnh', tone: 'ok' });
    expect(photoDayLines(P({ done_at: '2026-12-12T00:17:00Z', count: 3 }), '07:15', false)).toMatchObject({ l2: 'Trễ 2 phút (hạn 07:15) · 3 ảnh', tone: 'late' });
    expect(photoDayLines(P({}), '07:15', false)).toMatchObject({ l1: 'Chưa chụp ảnh', tone: 'late' });
    expect(photoDayLines(P({ shift: false }), '07:15', false)).toMatchObject({ tone: 'off' });
  });
  it('thẻ Hôm nay: Chụp ảnh đã xong thì bấm được để xem (HN03)', () => {
    const st = { checkin_deadline: '06:10', work_start: '06:00', work_end: '11:00', checkout_deadline: '11:30', checkout_last: '15:00', day_end_deadline: '14:00', owner_alert_time: '15:00', photos_per_check: 2, photo_keep_days: 45, server_now: '' } as AttSettings;
    const me = { in_time: '05:52', in_late: false, in_photos: [], out_id: null, out_time: null, out_photos: [] } as unknown as AttRow;
    const s = todaySteps({ me, st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:20', photosDone: true });
    expect(s.find((x) => x.key === 'label')).toBeUndefined();
    expect(s.find((x) => x.key === 'photo')).toMatchObject({ state: 'done', detail: '/chup-anh' });
  });
});
