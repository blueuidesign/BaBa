import { describe, expect, it } from 'vitest';
import { hoursLabel, workFrom, workMinutes } from '../attendance';

// Cùng con số với tests/db/t_25_cham_cong.sql để app và máy chủ không lệch nhau
describe('giờ công', () => {
  it('chấm không quá 06:10 thì tính từ 06:00', () => {
    expect(workFrom('05:52', '06:10', '06:00')).toBe('06:00');
    expect(workFrom('06:10', '06:10', '06:00')).toBe('06:00');
  });
  it('chấm sau 06:10 thì tính từ giờ chấm', () => {
    expect(workFrom('06:21', '06:10', '06:00')).toBe('06:21');
  });
  it('giờ công kết thúc 11:00', () => {
    expect(workMinutes('05:52', null, '06:10', '06:00', '11:00')).toBe(300);
    expect(workMinutes('06:21', '11:24', '06:10', '06:00', '11:00')).toBe(279);
    expect(workMinutes('11:30', null, '06:10', '06:00', '11:00')).toBe(0);
  });
  it('chấm ra sau 11:30 vẫn chỉ tính tới 11:00; về sớm thì tính tới giờ chấm ra', () => {
    expect(workMinutes('05:52', '11:45', '06:10', '06:00', '11:00')).toBe(300);
    expect(workMinutes('05:52', '10:30', '06:10', '06:00', '11:00')).toBe(270);
  });
  it('ghi giờ công cho dễ đọc', () => {
    expect(hoursLabel(300)).toBe('5 giờ');
    expect(hoursLabel(279)).toBe('4 giờ 39 phút');
  });
});

import { sumByPerson, payOf, timesheetCsvRows, type AttRow } from '../attendance';
describe('bảng công: cộng theo người và xuất file', () => {
  const base: AttRow = { user_id: 'u1', name: 'Lan', business_date: '2026-12-08', in_id: 'i', in_at: '', in_time: '05:52', in_note: null, in_late: false, work_from: '06:00', work_minutes: 300, no_credit: false,
    out_id: 'o', out_at: '', out_time: '11:05', out_late: false, out_missing: false, out_early: false, day_end_at: 'x', day_end_late: false, day_end_missing: false, in_photos: [], out_photos: [] };
  const rows: AttRow[] = [
    base,
    { ...base, business_date: '2026-12-07', in_time: '06:21', in_late: true, work_minutes: 240, orig_minutes: 0, adjusted: true, out_time: null, out_missing: true,
      adjustments: [{ work_from: '06:21', work_to: '10:21', minutes: 240, reason: 'Quên chấm ra', by: 'Hà', at: 'a' }] },
    { ...base, user_id: 'u2', name: 'Mai', work_minutes: 270, out_early: true, day_end_missing: true }
  ];
  it('cộng ngày, phút và số lần trễ theo từng người', () => {
    const s = sumByPerson(rows);
    expect(s.map((p) => p.name)).toEqual(['Lan', 'Mai']);
    expect(s[0]).toMatchObject({ days: 2, minutes: 540, inLate: 1, outBad: 1, endBad: 0, adjusted: 1 });
    expect(s[1]).toMatchObject({ days: 1, minutes: 270, endBad: 1 });
  });
  it('file có phần theo người rồi từng ngày, ngày cũ trước, kèm lý do sửa công', () => {
    const c = timesheetCsvRows(rows);
    expect(c[2]).toEqual(['Lan', 2, 540, '9 giờ', 0, 1, 1, 0, 1]);
    const day = c.find((r) => r[0] === '2026-12-07')!;
    expect(day).toEqual(['2026-12-07', 'Lan', '06:21', '', 240, 0, 0, 'vào trễ; quên chấm ra', 'Quên chấm ra', 'Hà']);
    expect(c.findIndex((r) => r[0] === '2026-12-07')).toBeLessThan(c.findIndex((r) => r[0] === '2026-12-08'));
  });
  it('lương tạm tính = giờ công × lương giờ − tiền trừ (Tùng 09/12 16:36)', () => {
    expect(payOf(540, 0, 30000)).toBe(270000);
    expect(payOf(300, 30000, 30000)).toBe(120000);
    expect(timesheetCsvRows(rows, 30000)[2]).toEqual(['Lan', 2, 540, '9 giờ', 0, 30000, 270000, 1, 1, 0, 1]);
  });
});
