import { describe, expect, it } from 'vitest';
import { todaySteps } from '../today';
import type { AttRow, AttSettings } from '../attendance';

const st = { checkin_deadline: '06:10', work_start: '06:00', work_end: '11:00', checkout_deadline: '11:30', checkout_last: '15:00', day_end_deadline: '14:00', owner_alert_time: '15:00', photos_per_check: 2, photo_keep_days: 45, server_now: '' } as AttSettings;
const me = (o: Partial<AttRow>) => ({ in_time: '05:52', in_late: false, in_photos: ['a', 'b'], out_id: null, out_time: null, out_photos: [], ...o }) as AttRow;
const states = (s: ReturnType<typeof todaySteps>) => s.map((x) => `${x.key}:${x.state}`).join(' ');

describe('thẻ Hôm nay', () => {
  it('hôm trước chưa ghi cuối ngày: việc ghi bù đứng đầu, chưa tới lượt chấm công', () => {
    const s = todaySteps({ me: null, st, pending: '2026-12-07', cashOpen: null, ended: false, nowHM: '05:50' });
    expect(states(s)).toBe('pending:now start:todo photo:todo sell:todo out:todo end:todo report:todo');
    expect(s[0].to).toBe('/cuoi-ngay?ngay=2026-12-07');
  });
  it('đầu ngày chưa chấm công: tới lượt Ghi đầu ngày, quá 06:10 thì báo trễ', () => {
    expect(states(todaySteps({ me: null, st, pending: null, cashOpen: null, ended: false, nowHM: '05:50' }))).toBe('start:now photo:todo sell:todo out:todo end:todo report:todo');
    expect(todaySteps({ me: null, st, pending: null, cashOpen: null, ended: false, nowHM: '06:15' })[0].late).toBe(true);
  });
  it('chấm công rồi mà thiếu tiền két thì vẫn ở Ghi đầu ngày; có tiền két thì xong, không cần ảnh (0118)', () => {
    expect(todaySteps({ me: me({}), st, pending: null, cashOpen: null, ended: false, nowHM: '06:00' })[0].state).toBe('now');
    expect(todaySteps({ me: me({ in_photos: [] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '06:05' })[0].state).toBe('done');
  });
  it('chụp ảnh cơ sở: tới lượt sau Ghi đầu ngày, quá 07:15 thì báo trễ, đủ ảnh thì xong', () => {
    const s = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:20' });
    expect(s[1].key).toBe('photo'); expect(s[1].state).toBe('now'); expect(s[1].late).toBe(true);
    expect(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:20', photosDone: true })[1].state).toBe('done');
  });
  it('xong đầu ngày: đang bán; sau 11:00 tới lượt chấm ra; chấm ra xong tới lượt ghi cuối ngày', () => {
    expect(states(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00', photosDone: true }))).toBe('start:done photo:done sell:now out:todo end:todo report:todo');
    expect(states(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '11:05', photosDone: true }))).toBe('start:done photo:done sell:done out:now end:now report:todo');
    // Tùng 10/12 10:52: chưa chấm ra vẫn mở Ghi cuối ngày khi đã xong Ghi đầu ngày, Chụp ảnh và tới giờ
    expect(states(todaySteps({ me: me({}), st: { ...st, day_end_open: '10:40' }, pending: null, cashOpen: 200000, ended: false, nowHM: '10:45', photosDone: true }))).toBe('start:done photo:done sell:now out:todo end:now report:todo');
    expect(states(todaySteps({ me: me({}), st: { ...st, day_end_open: '10:40' }, pending: null, cashOpen: 200000, ended: false, nowHM: '10:30', photosDone: true }))).toBe('start:done photo:done sell:now out:todo end:todo report:todo');
    expect(states(todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '11:20', photosDone: true }))).toBe('start:done photo:done sell:done out:done end:now report:todo');
    expect(states(todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: true, nowHM: '12:00', photosDone: true }))).toBe('start:done photo:done sell:done out:done end:done report:now');
  });
  it('quá 14:00 chưa ghi cuối ngày thì báo trễ', () => {
    const s = todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '14:20' });
    expect(s.find((x) => x.key === 'end')!.late).toBe(true);
  });
  it('nấu nước đường: dưới Bán, không bắt buộc, bên phải ghi còn bao nhiêu ml (Tùng 09/12 16:56)', () => {
    const s = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00', photosDone: true, syrupMl: 1250.4 });
    const i = s.findIndex((x) => x.key === 'syrup');
    expect(s[i - 1].key).toBe('sell');
    expect(s[i]).toMatchObject({ state: 'optional', right: 'còn 1.250 ml', to: '/nuoc-duong' });
  });
  it('dán tem: sau Chụp ảnh, trước Bán; ghi rồi thì xong, vẫn ghi thêm được (Tùng 10/12 08:56)', () => {
    const s0 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:30', photosDone: true, labels: null });
    const i = s0.findIndex((x) => x.key === 'label');
    expect(s0[i - 1].key).toBe('photo'); expect(s0[i + 1].key).toBe('sell');
    expect(s0[i]).toMatchObject({ state: 'now', to: '/dan-tem' });
    const s1 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:30', photosDone: true, labels: { cups: 20, bottles: 30 } });
    expect(s1[i]).toMatchObject({ state: 'done', action: 'Ghi thêm' });
    expect(s1[i].sub).toContain('20 ly, 30 chai');
  });
  it('chấm ra mở từ 10:00, ghi cuối ngày mở từ 10:40 (Tùng 10/12 10:36)', () => {
    const st2 = { ...st, checkout_open: '10:00', day_end_open: '10:40' };
    const s1 = todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '10:05', photosDone: true });
    expect(s1.find((x) => x.key === 'out')!.state).toBe('now');
    const done = me({ out_id: 'o', out_time: '10:05', out_photos: ['c', 'd'] });
    expect(todaySteps({ me: done, st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '10:20', photosDone: true }).find((x) => x.key === 'end')!.state).toBe('todo');
    expect(todaySteps({ me: done, st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '10:41', photosDone: true }).find((x) => x.key === 'end')!.state).toBe('now');
  });
  it('người xem không phải người chấm công: theo dòng của người đã chấm, chấm ra không có nút (Tùng 10/12 10:59)', () => {
    const s = todaySteps({ me: me({ name: 'Lan' }), st: { ...st, checkout_open: '10:00', day_end_open: '10:40' }, pending: null, cashOpen: 200000, ended: false, nowHM: '10:59', photosDone: true, other: true });
    expect(states(s)).toBe('start:done photo:done sell:now out:todo end:now report:todo');
    expect(s.find((x) => x.key === 'out')!.action).toBeUndefined();
  });
  it('Bàn giao tiền: bước cuối, luôn bấm được, xong vẫn bàn giao thêm (BG01)', () => {
    const s0 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00', photosDone: true, handover: null });
    expect(s0[s0.length - 1].key).toBe('handover');
    expect(s0[s0.length - 1].state).toBe('now');
    const s1 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: true, nowHM: '11:40', photosDone: true, handover: { give: 641000, keep: 200000, waiting: true } });
    expect(s1[s1.length - 1].state).toBe('done');
    expect(s1[s1.length - 1].action).toBe('Bàn giao thêm');
    expect(s1[s1.length - 1].sub).toContain('chờ chủ nhận');
  });
});
