import { describe, expect, it } from 'vitest';
import { todaySteps } from '../today';
import type { AttRow, AttSettings } from '../attendance';

const st = { checkin_deadline: '06:10', work_start: '06:00', work_end: '11:00', checkout_deadline: '11:30', checkout_last: '15:00', day_end_deadline: '14:00', owner_alert_time: '15:00', photos_per_check: 2, photo_keep_days: 45, server_now: '' } as AttSettings;
const me = (o: Partial<AttRow>) => ({ in_time: '05:52', in_late: false, in_photos: ['a', 'b'], out_id: null, out_time: null, out_photos: [], ...o }) as AttRow;
const states = (s: ReturnType<typeof todaySteps>) => s.map((x) => `${x.key}:${x.state}`).join(' ');

describe('thẻ Hôm nay', () => {
  it('hôm trước chưa ghi cuối ngày: việc ghi bù đứng đầu, chưa tới lượt chấm công', () => {
    const s = todaySteps({ me: null, st, pending: '2026-12-07', cashOpen: null, ended: false, nowHM: '05:50' });
    expect(states(s)).toBe('pending:now start:todo sell:todo out:todo end:todo');
    expect(s[0].to).toBe('/cuoi-ngay?ngay=2026-12-07');
  });
  it('đầu ngày chưa chấm công: tới lượt Ghi đầu ngày, quá 06:10 thì báo trễ', () => {
    expect(states(todaySteps({ me: null, st, pending: null, cashOpen: null, ended: false, nowHM: '05:50' }))).toBe('start:now sell:todo out:todo end:todo');
    expect(todaySteps({ me: null, st, pending: null, cashOpen: null, ended: false, nowHM: '06:15' })[0].late).toBe(true);
  });
  it('chấm công rồi mà thiếu ảnh hoặc tiền két thì vẫn ở Ghi đầu ngày', () => {
    expect(todaySteps({ me: me({ in_photos: ['a'] }), st, pending: null, cashOpen: null, ended: false, nowHM: '06:00' })[0].state).toBe('now');
    expect(todaySteps({ me: me({}), st, pending: null, cashOpen: null, ended: false, nowHM: '06:00' })[0].state).toBe('now');
  });
  it('xong đầu ngày: đang bán; sau 11:00 tới lượt chấm ra; chấm ra xong tới lượt ghi cuối ngày', () => {
    expect(states(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00' }))).toBe('start:done sell:now out:todo end:todo');
    expect(states(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '11:05' }))).toBe('start:done sell:done out:now end:todo');
    expect(states(todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '11:20' }))).toBe('start:done sell:done out:done end:now');
    expect(states(todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: true, nowHM: '12:00' }))).toBe('start:done sell:done out:done end:done');
  });
  it('quá 14:00 chưa ghi cuối ngày thì báo trễ', () => {
    const s = todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '14:20' });
    expect(s[3].late).toBe(true);
  });
});
