import { describe, expect, it } from 'vitest';
import { buildWeighs, diffLabel, netOf } from '../weigh';

const items = [{ ingredient_id: 'a', name: 'Hạt điều', unit: 'g' }, { ingredient_id: 'b', name: 'Đậu đen', unit: 'g' }];

describe('cân nguyên liệu cuối ngày', () => {
  it('số thực còn = tổng cân trừ hộp; bấm Hết là 0', () => {
    expect(netOf({ gross: '842', tare: '110' })).toBe(732);
    expect(netOf({ gross: '575', tare: '' })).toBe(575);
    expect(netOf({ gross: '', tare: '', empty: true })).toBe(0);
  });
  it('chưa nhập, số âm, hoặc hộp nặng hơn tổng cân thì chưa tính', () => {
    expect(netOf(undefined)).toBeNull();
    expect(netOf({ gross: '', tare: '' })).toBeNull();
    expect(netOf({ gross: '-5', tare: '' })).toBeNull();
    expect(netOf({ gross: '100', tare: '110' })).toBeNull();
  });
  it('gom dòng gửi máy chủ, báo rõ dòng nào chưa cân', () => {
    expect(buildWeighs(items, { a: { gross: '842', tare: '110' } }).error).toContain('Chưa cân Đậu đen');
    expect(buildWeighs(items, { a: { gross: '842', tare: '110' }, b: { gross: '50', tare: '80' } }).error).toContain('Đậu đen chưa đúng');
    const ok = buildWeighs(items, { a: { gross: '842', tare: '110', reason: 'Đổ, rơi' }, b: { gross: '', tare: '', empty: true } });
    expect(ok.error).toBeNull();
    expect(ok.weighs).toEqual([{ ingredient_id: 'a', gross: 842, tare: 110, reason: 'Đổ, rơi', note: undefined }, { ingredient_id: 'b', gross: 0, tare: 0, reason: undefined, note: undefined }]);
  });
  it('ghi lệch bằng lời', () => {
    expect(diffLabel(-28)).toBe('thiếu 28 g');
    expect(diffLabel(40)).toBe('thừa 40 g');
    expect(diffLabel(0)).toBe('khớp');
  });
});
