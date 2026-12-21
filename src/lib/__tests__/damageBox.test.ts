import { describe, expect, it } from 'vitest';
import { damageCount, lineUnweighed, partFromDb, partLight, partNet, partsQty, partsText, type DamagePart } from '../../components/DamageStep';
import { damageLines } from '../waste';

const P3: DamagePart = { box: '11111111-1111-4111-8111-111111111111', boxLabel: 'P3 · Hộp inox', tare: '140.2', n: 1, gross: '265,8' };
const P1x2: DamagePart = { box: 'custom', boxLabel: 'Tùy chọn', tare: '15.4', n: 2, gross: '112.6' };

describe('Hủy hàng hỏng cân theo hộp (0188, HH11–HH15)', () => {
  it('trừ hộp × số hộp, cộng các lần cân', () => {
    expect(partNet(P3)).toBe(125.6);
    expect(partNet(P1x2)).toBe(81.8);
    expect(partsQty([P3, P1x2])).toBe(207.4);
  });
  it('túi nilon không trừ, nhẹ hơn hộp là chưa đúng, chưa chọn hộp là chưa cân', () => {
    expect(partNet({ box: 'bag', tare: '0', n: 1, gross: '50' })).toBe(50);
    const light = { ...P3, gross: '96.5' };
    expect(partNet(light)).toBeNull();
    expect(partLight(light)).toBe(true);
    expect(partNet({ box: '', tare: '', n: 1, gross: '80' })).toBeNull();
    expect(lineUnweighed({ qty: 0, reason: 'hong', parts: [light] })).toBe(true);
    expect(lineUnweighed({ qty: 100, reason: 'hong' })).toBe(false);
  });
  it('đếm dòng chưa cân, gửi lên kèm từng lần cân', () => {
    const d = { 'cooked:a': { qty: 207.4, reason: 'qua_han', parts: [P3, P1x2] }, 'raw:b': { qty: 0, reason: null, parts: [{ box: 'bag', tare: '0', n: 1, gross: '' }] } };
    const c = damageCount(d);
    expect(c.total).toBe(2);
    expect(c.unweighed).toEqual(['raw:b']);
    const ls = damageLines(d);
    expect(ls).toHaveLength(1);
    expect(ls[0].qty).toBe(207.4);
    expect(ls[0].parts).toEqual([{ box_id: P3.box, box_label: 'P3 · Hộp inox', tare: 140.2, n: 1, gross: 265.8 }, { box_id: null, box_label: 'Tùy chọn', tare: 15.4, n: 2, gross: 112.6 }]);
  });
  it('chữ tóm tắt hộp, cả số đã lưu', () => {
    expect(partsText([P3, P1x2])).toBe('P3 cân 265,8 g + 2 × hộp 15,4 g cân 112,6 g');
    expect(partsText([partFromDb({ box_id: null, box_label: 'Túi nilon', tare_each: 0, box_count: 1, gross_qty: 50 })])).toBe('túi nilon 50 g');
  });
});
