import { describe, expect, it } from 'vitest';
import { atOf, vnDateOf, weighSig, buildWeighs, byState, diffLabel, expiryNote, itemNet, lineNet, returnSummary, skipSum, syrupNetOf, toRaw, type WeighItem, type WeighLine } from '../weigh';

const items: WeighItem[] = [
  { ingredient_id: 'a', name: 'Hạt điều', unit: 'g', states: ['goc', 'san', 'dong'], ratio: 1.3, required: true },
  { ingredient_id: 'b', name: 'Đậu đen', unit: 'g', states: ['goc', 'ngam', 'san', 'dong'], ratio: 2.2, required: true },
  { ingredient_id: 'c', name: 'Bột cacao', unit: 'g', states: ['goc'], ratio: 1, required: false }
];
const L = (state: WeighLine['state'], gross: string, tare = '', n = 1, box = ''): WeighLine => ({ state, gross, tare, n, box });

describe('cân nguyên liệu cuối ngày theo tổng (0181)', () => {
  it('một phần cân: tổng cân trừ hộp × số hộp; sai thì chưa tính', () => {
    expect(lineNet(L('san', '500', '38.1', 3))).toBe(385.7);
    expect(lineNet(L('san', '100', '38.1', 3))).toBeNull();
    expect(lineNet(L('san', '', '10'))).toBeNull();
    expect(lineNet(L('san', '-5'))).toBeNull();
  });
  it('tổng nhiều phần, theo trạng thái; Hết là 0', () => {
    const w = { lines: [L('goc', '200'), L('san', '336.2', '140.2'), L('san', '100')] };
    expect(itemNet(items[0], w)).toBe(496);
    expect(byState(w)).toEqual([['goc', 200], ['san', 296]]);
    expect(itemNet(items[0], { empty: true })).toBe(0);
    expect(itemNet(items[0], undefined)).toBeNull();
  });
  it('quy gốc: gốc, đã ngâm 1:1; sẵn dùng, cấp đông chia tỷ lệ', () => {
    expect(toRaw('goc', 100, 2)).toBe(100);
    expect(toRaw('ngam', 100, 2)).toBe(100);
    expect(toRaw('san', 260, 1.3)).toBeCloseTo(200);
  });
  it('gom dòng gửi máy chủ: loại bắt buộc phải cân, loại không bắt buộc bỏ qua, phần theo ly gửi theo món', () => {
    expect(buildWeighs(items, { a: { lines: [L('san', '300')] } }).error).toContain('Chưa cân Đậu đen');
    expect(buildWeighs(items, { a: { lines: [L('san', '300')] }, b: { lines: [L('san', '50', '80')] } }).error).toContain('Đậu đen chưa đúng');
    expect(buildWeighs(items, { a: { lines: [L('san', '')] }, b: { empty: true } }).error).toContain('chưa nhập tổng cân');
    const ok = buildWeighs(items, { a: { lines: [L('san', '336.2', '140.2', 1, 'box1')], reason: 'Đổ, rơi' }, b: { empty: true } }, { p1: { fresh: 2, frozen: 0 } });
    expect(ok.error).toBeNull();
    expect(ok.weighs).toEqual([
      { ingredient_id: 'a', reason: 'Đổ, rơi', note: undefined, lines: [{ state: 'san', box_id: 'box1', box_label: null, tare: 140.2, n: 1, gross: 336.2 }] },
      { ingredient_id: 'b', empty: true, reason: undefined, note: undefined },
      { product_id: 'p1', fresh: 2, frozen: 0 }
    ]);
  });
  it('đếm ly không thay cho cân gam (0207): loại bắt buộc vẫn phải cân; đếm 0 ly vẫn gửi để máy chủ biết là hết', () => {
    expect(buildWeighs(items, { a: { empty: true } }, { p1: { fresh: 1, frozen: 0 } }).error).toBeTruthy();
    expect(buildWeighs(items, { a: { empty: true }, b: { empty: true } }, { p1: { fresh: 0, frozen: 0 } }).weighs).toContainEqual({ product_id: 'p1', fresh: 0, frozen: 0 });
  });
  it('nước đường: chai nguyên × 360 ml + chai dở cân trừ vỏ 19,9 g, chai đầy 360 ml = 400 g (Tùng 10/12 10:38, 13:48)', () => {
    expect(syrupNetOf({ gross: '', tare: '', full: '2' })).toBe(720);
    expect(syrupNetOf({ gross: '419.9', tare: '', n: '1', full: '1' })).toBe(720);
    expect(syrupNetOf({ gross: '130', tare: '', n: '1', full: '0' })).toBe(99.1);
    expect(syrupNetOf({ gross: '', tare: '' })).toBeNull();
    expect(syrupNetOf({ gross: '10', tare: '', full: '1' })).toBeNull();
    expect(syrupNetOf({ gross: '', tare: '', empty: true })).toBe(0);
    const b = buildWeighs([{ ingredient_id: 's', name: 'Syrup', unit: 'ml', required: true }], { s: { gross: '', tare: '', full: '3' } });
    expect(b.weighs[0]).toMatchObject({ ingredient_id: 's', lines: [{ state: 'goc', gross: 1080, tare: 0 }] });
  });
  it('Bỏ qua (0220): lấy số trên sổ đã trừ phần bán, gửi dấu skip, không trả bếp', () => {
    const it0: WeighItem = { ingredient_id: 'do', name: 'Đậu đỏ', unit: 'g', states: ['goc', 'san'], ratio: 1.6, required: true, returns: true, estimate: [{ item_id: 'do2', state: 'san', qty: 210 }], today: { open: 200, got: 20, sold: 80, other: -8.8 } };
    expect(itemNet(it0, { skip: true })).toBe(131.2);
    // còn 10 g nằm trong chai tồn vừa ghi: máy chủ trả 121,2, phần chênh vào khoản khác
    expect(skipSum(it0, 121.2)).toMatchObject({ open: 200, got: 20, sold: 80, other: -18.8, left: 121.2 });
    expect(buildWeighs([it0], { do: { skip: true } })).toEqual({ weighs: [{ ingredient_id: 'do', skip: true, reason: undefined, note: undefined }], error: null });
    expect(returnSummary([it0], { do: { skip: true } }).rows).toEqual([]);
    expect(buildWeighs([it0], {}).error).toContain('Bỏ qua');
  });
  it('lô hết hạn: chỉ nhắc đúng ngày hết hạn và sau khi nhập số sẵn dùng (Tùng 22/12 22:17)', () => {
    const it0: WeighItem = { ingredient_id: 'do', name: 'Đậu đỏ', unit: 'g', states: ['goc', 'san'], cooked_on: '2026-12-22', sell_until: '2026-12-24' };
    const line = (state: WeighLine['state']) => ({ lines: [{ state, gross: '120', tare: '0', n: 1, box: 'bag' }] });
    expect(expiryNote(it0, line('san'), '2026-12-24')).toBe('Lô nấu 22/12 hết hạn bán hôm nay');
    expect(expiryNote(it0, undefined, '2026-12-24')).toBeNull();
    expect(expiryNote(it0, { skip: true }, '2026-12-24')).toBeNull();
    expect(expiryNote(it0, { empty: true }, '2026-12-24')).toBeNull();
    expect(expiryNote(it0, line('goc'), '2026-12-24')).toBeNull();
    expect(expiryNote(it0, line('san'), '2026-12-23')).toBeNull();
    expect(expiryNote({ ...it0, cooked_on: '2026-12-11', sell_until: '2026-12-13' }, line('san'), '2026-12-24')).toBeNull();
  });
  it('ghi lệch bằng lời', () => {
    expect(diffLabel(-28)).toBe('thiếu 28 g');
    expect(diffLabel(40)).toBe('thừa 40 g');
    expect(diffLabel(0)).toBe('khớp');
  });
});

describe('giờ đong (0196)', () => {
  const it0: WeighItem = { ingredient_id: 'do', name: 'Đậu đỏ', unit: 'g', states: ['san'] };
  const line = (gross: string): WeighLine => ({ state: 'san', box: 'bag', tare: '0', n: 1, gross });
  it('đổi số cân thì tính là đong lại; mở dòng trống, chọn lý do thì không', () => {
    const s = (w: Parameters<typeof weighSig>[1]) => weighSig([it0], w);
    expect(s({ do: { lines: [line('100')] } })).not.toBe(s({ do: { lines: [line('120')] } }));
    expect(s({ do: { lines: [line('100')], reason: 'Đổ, rơi' } })).toBe(s({ do: { lines: [line('100')] } }));
    expect(s({ do: { lines: [line('')] } })).toBe(s({}));
    expect(s({ do: { empty: true } })).not.toBe(s({}));
  });
  it('giờ người ghi chọn là giờ Việt Nam của ngày đong', () => {
    expect(atOf('2026-12-22', '10:20')).toBe('2026-12-22T03:20:00.000Z');
    expect(atOf('2026-12-22', '')).toBeNull();
    expect(vnDateOf('2026-12-21T18:00:00Z')).toBe('2026-12-22');
  });
});
