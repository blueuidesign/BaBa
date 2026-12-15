import { describe, expect, it } from 'vitest';
import { dayNav, labelDayLines, photoDayLines, recallFrom } from '../recall';
import { todaySteps } from '../today';
import type { AttRow, AttSettings } from '../attendance';

const L = (o: object) => ({ date: '2026-12-14', cups: 0, bottles: 0, entries: 0, undone: 0, sold_cups: 0, sold_bottles: 0, shift: true, ...o });
const P = (o: object) => ({ date: '2026-12-14', done_at: null, by: 'Loan', count: 0, quay: null, bang_hieu: null, shift: true, ...o });

describe('xem lại Dán tem, Chụp ảnh (0178, Tùng 15/12)', () => {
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
  it('dán tem: chênh, lần hoàn tác, chưa ghi, không có ca', () => {
    expect(labelDayLines(L({ cups: 20, bottles: 13, entries: 1, sold_bottles: 5 }), false)).toEqual({ l1: 'Dán 20 ly · 13 chai · bán 0 ly · 5 chai', l2: 'Chênh +20 ly · +8 chai', tone: 'ok' });
    expect(labelDayLines(L({ entries: 1, undone: 1, sold_bottles: 19 }), false)).toEqual({ l1: 'Dán 0 ly · 0 chai · bán 0 ly · 19 chai', l2: 'Chênh −19 chai · 1 lần ghi đã hoàn tác'.replace('−', '-'), tone: 'warn' });
    expect(labelDayLines(L({ sold_bottles: 21 }), false)).toMatchObject({ l1: 'Chưa ghi dán tem · bán 0 ly · 21 chai', tone: 'warn' });
    expect(labelDayLines(L({ shift: false, sold_bottles: 1 }), false)).toMatchObject({ l1: 'Không có ca: không ai chấm công', tone: 'off' });
  });
  it('ảnh: đúng giờ, trễ, chưa chụp, không có ca', () => {
    expect(photoDayLines(P({ done_at: '2026-12-14T00:05:00Z', count: 3 }), '07:15', false)).toEqual({ l1: 'Đủ ảnh lúc 07:05 · Loan', l2: 'Đúng giờ · 3 ảnh', tone: 'ok' });
    expect(photoDayLines(P({ done_at: '2026-12-12T00:17:00Z', count: 3 }), '07:15', false)).toMatchObject({ l2: 'Trễ 2 phút (hạn 07:15) · 3 ảnh', tone: 'late' });
    expect(photoDayLines(P({}), '07:15', false)).toMatchObject({ l1: 'Chưa chụp ảnh', tone: 'late' });
    expect(photoDayLines(P({ shift: false }), '07:15', false)).toMatchObject({ tone: 'off' });
  });
  it('thẻ Hôm nay: Dán tem, Chụp ảnh đã xong thì bấm được để xem (HN03)', () => {
    const st = { checkin_deadline: '06:10', work_start: '06:00', work_end: '11:00', checkout_deadline: '11:30', checkout_last: '15:00', day_end_deadline: '14:00', owner_alert_time: '15:00', photos_per_check: 2, photo_keep_days: 45, server_now: '' } as AttSettings;
    const me = { in_time: '05:52', in_late: false, in_photos: [], out_id: null, out_time: null, out_photos: [] } as unknown as AttRow;
    const s = todaySteps({ me, st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:20', photosDone: true, labels: { cups: 20, bottles: 17 } });
    expect(s.find((x) => x.key === 'label')).toMatchObject({ state: 'done', detail: '/dan-tem', sub: 'Đã dán 20 ly, 17 chai · bấm để xem, ghi thêm' });
    expect(s.find((x) => x.key === 'photo')).toMatchObject({ state: 'done', detail: '/chup-anh' });
    const s2 = todaySteps({ me, st, pending: null, cashOpen: 200000, ended: false, nowHM: '06:20', labels: null });
    expect(s2.find((x) => x.key === 'label')!.detail).toBeUndefined();
  });
});
