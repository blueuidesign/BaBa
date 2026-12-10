import { describe, expect, it } from 'vitest';
import { buildWeighs, diffLabel, netOf, syrupNetOf } from '../weigh';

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
  it('cân nhiều hộp một lần: trừ bì = hộp × số hộp; một nguyên liệu cân nhiều lần thì cộng lại (Tùng 10/12 08:56)', () => {
    expect(netOf({ gross: '500', tare: '38.1', n: '3' })).toBe(385.7);
    expect(netOf({ gross: '500', tare: '38,1', n: '0' })).toBeNull();
    expect(netOf({ gross: '100', tare: '38.1', n: '3' })).toBeNull();
    expect(netOf({ gross: '842', tare: '140.2', more: [{ gross: '300', tare: '15.4', n: '2' }] })).toBe(971);
    expect(netOf({ gross: '842', tare: '140.2', more: [{ gross: '', tare: '15.4' }] })).toBeNull();
    const b = buildWeighs(items, { a: { gross: '842', tare: '140.2', more: [{ gross: '300', tare: '15.4', n: '2' }] }, b: { gross: '200', tare: '', more: [{ gross: '', tare: '' }] } });
    expect(b.error).toContain('Đậu đen còn lần cân thứ 2');
    const ok = buildWeighs(items, { a: { gross: '842', tare: '140.2', more: [{ gross: '300', tare: '15.4', n: '2' }] }, b: { gross: '', tare: '', empty: true } });
    expect(ok.weighs[0]).toMatchObject({ gross: 1142, tare: 171 });
  });
  it('nước đường: chai nguyên × 360 ml + chai dở cân trừ vỏ 19,9 g, chai đầy 360 ml = 400 g (Tùng 10/12 10:38, 13:48)', () => {
    expect(syrupNetOf({ gross: '', tare: '', full: '2' })).toBe(720);
    expect(syrupNetOf({ gross: '419.9', tare: '', n: '1', full: '1' })).toBe(720);
    expect(syrupNetOf({ gross: '130', tare: '', n: '1', full: '0' })).toBe(99.1);
    expect(syrupNetOf({ gross: '', tare: '' })).toBeNull();
    expect(syrupNetOf({ gross: '10', tare: '', full: '1' })).toBeNull();
    expect(syrupNetOf({ gross: '', tare: '', empty: true })).toBe(0);
    const b = buildWeighs([{ ingredient_id: 's', name: 'Syrup', unit: 'ml' }], { s: { gross: '', tare: '', full: '3' } });
    expect(b.weighs[0]).toMatchObject({ gross: 1080, tare: 0 });
  });
  it('ghi lệch bằng lời', () => {
    expect(diffLabel(-28)).toBe('thiếu 28 g');
    expect(diffLabel(40)).toBe('thừa 40 g');
    expect(diffLabel(0)).toBe('khớp');
  });
});
