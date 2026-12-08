import { describe, expect, it } from 'vitest';
import { onTime, staffEvents } from '../staffMonth';
import type { AttRow } from '../attendance';

const row = (d: string, x: Partial<AttRow> = {}): AttRow => ({ user_id: 'u', name: 'Lan', business_date: d, in_id: 'i', in_at: null, in_time: '05:52', in_note: null, in_late: false,
  work_from: '06:00', work_minutes: 300, no_credit: false, out_id: 'o', out_at: null, out_time: '11:20', out_late: false, out_missing: false, out_early: false,
  day_end_at: null, day_end_late: false, day_end_missing: false, in_photos: [], out_photos: [], ...x });

describe('báo cáo nhân viên (CC05)', () => {
  it('đếm ngày đúng giờ, bỏ ngày chủ ghi công hộ', () => {
    const r = [row('2026-12-01'), row('2026-12-02', { in_late: true, in_time: '06:18' }), row('2026-12-03', { day_end_missing: true }), row('2026-12-04', { manual: true })];
    expect(onTime(r)).toEqual({ days: 3, inOk: 2, outOk: 3, endOk: 2 });
  });
  it('gộp việc đã ghi nhận, mới nhất trước, viết hoa chữ đầu', () => {
    const ev = staffEvents([row('2026-12-05', { in_late: true, in_time: '06:18', in_note: 'kẹt xe' }), row('2026-12-09', { day_end_missing: true })],
      [{ d: '2026-12-11', kind: 'out_of_stock', at: '10:20', title: 'bán 1 ly khi sổ báo hết đậu đen', sub: '"Trong hộp vẫn còn đủ"', link: '/x' }], (t) => t);
    expect(ev.map((e) => `${e.d} ${e.title}`)).toEqual(['2026-12-11 Bán 1 ly khi sổ báo hết đậu đen', '2026-12-09 Chưa ghi cuối ngày', '2026-12-05 Chấm vào trễ 06:18']);
    expect(ev[2].sub).toBe('"kẹt xe"');
  });
});
