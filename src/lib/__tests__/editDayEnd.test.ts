import { describe, expect, it } from 'vitest';
import { joinReason, prefillWeighs, splitReason, type WeighItem } from '../weigh';
import { diffAfter } from '../../components/PurchaseChecked';

const item = (id: string, required = true): WeighItem => ({ ingredient_id: id, name: id, unit: 'g', states: ['goc', 'san'], ratio: 1, required });
const part = (id: string, state: string, gross: number, o: object = {}) => ({ ingredient_id: id, state, box_id: null, box_label: null, tare_each: 0, box_count: 1, gross_qty: gross, ...o });

describe('Điền sẵn số cân khi sửa báo cáo (0222, SB05)', () => {
  const ex = {
    day_end_weighs: [{ ingredient_id: 'bap', reason: 'Đổ, rơi', note: 'rơi túi' }, { ingredient_id: 'me', reason: null, note: null }, { ingredient_id: 'dau', reason: null, note: null, estimated: true }],
    day_end_weigh_parts: [part('bap', 'goc', 500, { box_id: 'h1', box_label: 'P1', tare_each: 140.2, box_count: 2 }), part('bap', 'san', 200), part('me', 'het', 0)],
    day_end_cups: [{ product_id: 'mon', fresh: 2, frozen: 1, reason: 'Đổ, rơi: một ly' }]
  };
  it('dựng lại đúng hộp, trạng thái, hết, bỏ qua, ly và lý do', () => {
    const p = prefillWeighs(ex, [item('bap'), item('me'), item('dau')]);
    expect(p.input.bap.lines).toEqual([{ state: 'goc', box: 'h1', boxLabel: 'P1', tare: '140.2', n: 2, gross: '500' }, { state: 'san', box: 'bag', boxLabel: undefined, tare: '0', n: 1, gross: '200' }]);
    expect(p.input.me.empty).toBe(true);
    expect(p.input.dau.skip).toBe(true);
    expect(p.cups.mon).toEqual({ fresh: 2, frozen: 1, reason: 'Đổ, rơi', note: 'một ly' });
    expect(p.weighs).toHaveLength(4);
    expect(p.weighs![0]).toMatchObject({ ingredient_id: 'bap', reason: 'Đổ, rơi', note: 'rơi túi' });
    expect(p.weighs![3]).toMatchObject({ product_id: 'mon', fresh: 2, frozen: 1, reason: 'Đổ, rơi: một ly' });
  });
  it('hàng mới về sau lần đong cũ không bắt cân', () => {
    expect(prefillWeighs(ex, [item('bap'), item('me'), item('dau'), item('bi-do')]).weighs).toHaveLength(4);
  });
  it('lý do ly tách rồi ghép lại vẫn y nguyên', () => {
    for (const t of ['Đổ, rơi', 'Đổ, rơi: một ly', 'khách làm vỡ']) expect(joinReason(splitReason(t))).toBe(t);
    expect(splitReason(null)).toEqual({});
  });
});
describe('Sửa phiếu nhập có trước lần cân (0222, SB06)', () => {
  it('nhập thêm 500 g thì lần cân từ khớp thành thiếu 500 g; đồ sẵn dùng quy về gốc', () => {
    expect(diffAfter({ ingredient_id: 'a', qty: 1000, kind: 'weigh', at: '', day: '', factor: 1, diff: 0 }, 1500)).toBe(-500);
    expect(diffAfter({ ingredient_id: 'a', qty: 1000, kind: 'weigh', at: '', day: '', factor: 0.5, diff: 100 }, 800)).toBe(200);
  });
});
