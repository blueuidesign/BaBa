import { describe, expect, it } from 'vitest';
import { optionalSteps, todaySteps } from '../today';
import type { AttRow, AttSettings } from '../attendance';

const st = { checkin_deadline: '06:10', work_start: '06:00', work_end: '11:00', checkout_deadline: '11:30', checkout_last: '15:00', day_end_deadline: '14:00', owner_alert_time: '15:00', photos_per_check: 2, photo_keep_days: 45, server_now: '' } as AttSettings;
const me = (o: Partial<AttRow>) => ({ in_time: '05:52', in_late: false, in_photos: ['a', 'b'], out_id: null, out_time: null, out_photos: [], ...o }) as AttRow;
const states = (s: ReturnType<typeof todaySteps>) => s.map((x) => `${x.key}:${x.state}`).join(' ');

describe('thẻ Hôm nay', () => {
  it('hôm trước chưa ghi cuối ngày: việc ghi bù đứng đầu, chưa tới lượt chấm công', () => {
    const s = todaySteps({ me: null, st, pending: '2026-12-07', cashOpen: null, ended: false, nowHM: '05:50' });
    expect(states(s)).toBe('pending:now start:todo photo:todo end:todo out:todo report:todo');
    expect(s[0].to).toBe('/cuoi-ngay?ngay=2026-12-07');
  });
  it('đầu ngày chưa chấm công: tới lượt Ghi đầu ngày, quá 06:10 thì báo trễ', () => {
    expect(states(todaySteps({ me: null, st, pending: null, cashOpen: null, ended: false, nowHM: '05:50' }))).toBe('start:now photo:todo end:todo out:todo report:todo');
    expect(todaySteps({ me: null, st, pending: null, cashOpen: null, ended: false, nowHM: '06:15' })[0].late).toBe(true);
  });
  it('chấm công rồi mà thiếu tiền két thì vẫn ở Ghi đầu ngày; có tiền két thì xong, không cần ảnh (0118)', () => {
    expect(todaySteps({ me: me({}), st, pending: null, cashOpen: null, ended: false, nowHM: '06:00' })[0].state).toBe('now');
    expect(todaySteps({ me: me({ in_photos: [] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '06:05' })[0].state).toBe('done');
  });
  it('chụp ảnh cơ sở: tới lượt sau Ghi đầu ngày, quá 08:00 thì báo trễ (0190), đủ ảnh thì xong', () => {
    expect(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00' })[1].late).toBe(false);
    const s = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:01' });
    expect(s[1].sub).toBe('07:00–08:00: quầy, bảng hiệu (card không bắt buộc)');
    expect(s[1].key).toBe('photo'); expect(s[1].state).toBe('now'); expect(s[1].late).toBe(true);
    expect(todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:20', photosDone: true })[1].state).toBe('done');
  });
  it('thứ tự mới: Ghi cuối ngày → Chấm công cuối ngày → Gửi báo cáo; báo cáo có sau khi chấm ra (Tùng 11/12 15:44)', () => {
    const st2 = { ...st, checkout_open: '08:00', day_end_open: '08:00', day_end_target: '10:20' };
    expect(states(todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '07:30', photosDone: true }))).toBe('start:done photo:done end:todo out:todo report:todo');
    const s1 = todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '08:05', photosDone: true });
    expect(states(s1)).toBe('start:done photo:done end:now out:now report:todo');
    expect(s1.find((x) => x.key === 'end')!.sub).toBe('Ghi lúc 10:20 (mở từ 08:00, ghi trước 10:20 thì báo chủ)');
    expect(s1.find((x) => x.key === 'out')!.sub).toBe('Kết thúc ca 11:00, chấm ra sau giờ này. Chấm sớm thì chờ chủ duyệt');
    expect(todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '10:35', photosDone: true }).find((x) => x.key === 'end')!.sub).toBe('Đến giờ ghi (10:20): đếm tiền cuối ca, cân nguyên liệu');
    const out = me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] });
    expect(states(todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: true, nowHM: '10:50', photosDone: true }))).toBe('start:done photo:done end:done out:now report:todo');
    // Tùng 18/12 (HN04): đã ghi cuối ngày thì cả dòng bấm được để xem lại
    const e1 = todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: true, endedAt: '2026-12-17T13:38:46Z', nowHM: '20:40', photosDone: true }).find((x) => x.key === 'end')!;
    expect(e1.detail).toBe('/cuoi-ngay');
    expect(e1.sub).toBe('Đã ghi lúc 20:38 · bấm để xem lại');
    expect(todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '10:50', photosDone: true }).find((x) => x.key === 'end')!.detail).toBeUndefined();
    const r = todaySteps({ me: out, st: st2, pending: null, cashOpen: 200000, ended: true, nowHM: '11:12', photosDone: true });
    expect(states(r)).toBe('start:done photo:done end:done out:done report:now');
    expect(r.find((x) => x.key === 'report')!.title).toBe('Gửi báo cáo');
  });
  it('quá 14:00 chưa ghi cuối ngày thì báo trễ', () => {
    const s = todaySteps({ me: me({ out_id: 'o', out_time: '11:10', out_photos: ['c', 'd'] }), st, pending: null, cashOpen: 200000, ended: false, nowHM: '14:20' });
    expect(s.find((x) => x.key === 'end')!.late).toBe(true);
  });
  it('Nấu nước đường ở nhóm Không bắt buộc, không nằm trong các bước đánh số (Tùng 22/12 20:48)', () => {
    expect(optionalSteps({ syrupPlan: null, syrupMl: 1240.4 })).toEqual([expect.objectContaining({ key: 'syrup', action: 'Lên kế hoạch', sub: 'Còn 1.240 ml', to: '/nuoc-duong' })]);
    expect(optionalSteps({ syrupPlan: { ml: 2500 }, syrupMl: 300 })[0]).toMatchObject({ action: 'Đã nấu', sub: 'Đang nấu, dự tính 2.500 ml · còn 300 ml', to: '/nuoc-duong?buoc=2' });
    const s = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00', photosDone: true });
    expect(s.some((x) => x.key === 'syrup' || x.to === '/nuoc-duong')).toBe(false);
  });
  it('nước đường: chưa có số thật thì nói đang tải hoặc chưa xem được, không hiện 0 ml', () => {
    expect(optionalSteps({ syrupPlan: null, syrupMl: 'dang-tai' })[0].sub).toBe('Đang xem kho còn bao nhiêu');
    expect(optionalSteps({ syrupPlan: { ml: 2500 }, syrupMl: 'loi' })[0].sub).toBe('Đang nấu, dự tính 2.500 ml · chưa xem được kho còn bao nhiêu');
  });
  it('Nấu nước đường: sổ bằng 0 hoặc âm vẫn hiện đúng số trên sổ (Tùng 28/12 20:33)', () => {
    for (const [syrupMl, t] of [[0, '0'], [-0.3, '0'], [null, '0'], [-1882.4, '-1.882']] as const) {
      expect(optionalSteps({ syrupPlan: null, syrupMl })[0].sub).toBe(`Còn ${t} ml`);
      expect(optionalSteps({ syrupPlan: { ml: 2500 }, syrupMl })[0].sub).toBe(`Đang nấu, dự tính 2.500 ml · còn ${t} ml`);
    }
  });
  it('Ghi cuối ngày không chờ Chụp ảnh (Tùng 11/12 16:39)', () => {
    const st2 = { ...st, day_end_open: '08:00' };
    expect(todaySteps({ me: me({}), st: st2, pending: null, cashOpen: 200000, ended: false, nowHM: '10:35', photosDone: false }).find((x) => x.key === 'end')!.state).toBe('now');
  });
  it('không còn bước Dán tem trên thẻ Hôm nay: Đối chiếu nguyên liệu rồi tới Chụp ảnh (Tùng 17/12 09:43)', () => {
    const recv = { waiting: [], received: [] };
    const s0 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '06:26', photosDone: false, receive: recv });
    expect(s0.some((x) => x.key === 'label' || x.to === '/dan-tem')).toBe(false);
    const i = s0.findIndex((x) => x.key === 'receive');
    expect(s0[i + 1].key).toBe('photo');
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
    expect(states(s)).toBe('start:done photo:done end:now out:todo report:todo');
    expect(s.find((x) => x.key === 'out')!.action).toBeUndefined();
  });
  it('Bàn giao tiền: bước cuối; đã giao thì tóm tắt, ô xanh, chevron xem chi tiết, không còn nút (Tùng 11/12 15:59)', () => {
    const s0 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '08:00', photosDone: true, handover: null });
    expect(s0[s0.length - 1]).toMatchObject({ key: 'handover', state: 'now', action: 'Bàn giao' });
    const s1 = todaySteps({ me: me({}), st, pending: null, cashOpen: 200000, ended: true, nowHM: '11:40', photosDone: true, handover: { give: 93000, keep: 200000, waiting: true } });
    const h = s1[s1.length - 1];
    expect(h).toMatchObject({ state: 'done', detail: '/tien-mat/lich-su' });
    expect(h.action).toBeUndefined();
    expect(h.sub).toMatch(/^Đưa chủ 93.000.*để lại két 200.000.*chờ chủ nhận$/);
  });
  it('Đối chiếu nguyên liệu: sau Ghi đầu ngày; có phiếu chờ thì sáng, không có thì mờ (Tùng 11/12 15:14, 15:47)', () => {
    const base = { me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '07:00', photosDone: true };
    const one = todaySteps({ ...base, receive: { waiting: [{ id: 't1', code: 'PG-1112-01', from: 'Bếp chính 01' }], received: [] } });
    expect(one[1]).toMatchObject({ key: 'receive', state: 'now', to: '/giao-hang/t1', sub: 'PG-1112-01 từ Bếp chính 01 chờ nhận' });
    const two = todaySteps({ ...base, receive: { waiting: [{ id: 't1', code: 'A', from: 'B' }, { id: 't2', code: 'C', from: 'B' }], received: [] } });
    expect(two[1].to).toBe('/giao-hang');
    expect(todaySteps({ ...base, receive: { waiting: [], received: [] } })[1]).toMatchObject({ state: 'none', sub: 'Không có đơn giao nào chờ' });
    expect(todaySteps({ ...base, receive: { waiting: [], received: [{ code: 'PG-1112-01', at: '2026-12-11T00:05:00Z' }] } })[1]).toMatchObject({ state: 'done', sub: 'Đã nhận PG-1112-01 lúc 07:05' });
  });
  it('0187: Ảnh khi chấm công cuối ngày = 0 thì bấm Chấm ra là xong, không còn "Còn thiếu ảnh"', () => {
    const s = todaySteps({ me: me({ out_id: 'o', out_time: '11:02', out_photos: [] }), st: { ...st, photos_per_check: 0 }, pending: null, cashOpen: 200000, ended: true, nowHM: '11:03', photosDone: true });
    const out = s.find((x) => x.key === 'out')!;
    expect(out.state).toBe('done'); expect(out.sub).toBe('Đã chấm ra 11:02');
    expect(s.find((x) => x.key === 'report')!.state).toBe('now');
  });
  it('LT03: đang nhập dở Ghi cuối ngày thì ghi rõ chưa gửi, nút Làm tiếp', () => {
    const base = { me: me({}), st, pending: null, cashOpen: 200000, ended: false, nowHM: '10:50', photosDone: true };
    expect(todaySteps({ ...base, draftAt: '2026-12-22T03:48:00Z' }).find((x) => x.key === 'end')).toMatchObject({ action: 'Làm tiếp', sub: 'Nhập dở lúc 10:48, chưa gửi' });
    expect(todaySteps({ ...base, me: null, pending: '2026-12-21', pendingDraftAt: '2026-12-22T03:48:00Z' })[0]).toMatchObject({ action: 'Làm tiếp', sub: 'Nhập dở lúc 10:48, chưa gửi' });
  });
});
