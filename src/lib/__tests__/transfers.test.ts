import { describe, expect, it } from 'vitest';
import { buildLines, lineDiff, qtyLabel, waitingToReceive, waitingToResolve, type Transfer, type TransferLine } from '../transfers';

const line = (o: Partial<TransferLine>) => ({ id: 'l', ingredient_id: 'i', name: 'Đậu đen', unit: 'g', qty: 590, cooked_on: null, reweighed: null, chosen: null, final_qty: 590, ...o }) as TransferLine;
const tr = (o: Partial<Transfer>) => ({ id: 't', code: 'PG-0812-01', direction: 'in', state: 'sent', can_resolve: false, can_cancel: false, lines: [], events: [], ...o }) as Transfer;

describe('phiếu chuyển kho', () => {
  it('ghi số lượng kèm đơn vị', () => {
    expect(qtyLabel(590, 'g')).toBe('590 g');
    expect(qtyLabel(12, 'cai')).toBe('12 cái');
  });
  it('lệch khi cân lại: âm là thiếu, chưa cân lại thì bằng 0', () => {
    expect(lineDiff(line({ reweighed: 575 }))).toBe(-15);
    expect(lineDiff(line({}))).toBe(0);
  });
  it('phiếu chờ nhận chỉ tính phiếu gửi tới mình và chưa nhận', () => {
    const list = [tr({ id: '1' }), tr({ id: '2', direction: 'out' }), tr({ id: '3', state: 'received' })];
    expect(waitingToReceive(list).map((t) => t.id)).toEqual(['1']);
  });
  it('phiếu chờ chốt chỉ hiện cho người chốt được', () => {
    const list = [tr({ id: '1', state: 'disputed', can_resolve: true }), tr({ id: '2', state: 'disputed' })];
    expect(waitingToResolve(list).map((t) => t.id)).toEqual(['1']);
  });
  it('gom dòng: bỏ dòng trống, nhận dấu phẩy thập phân, từ chối số âm và phiếu trống', () => {
    expect(buildLines([{ ingredient_id: 'a', qty: '590' }, { ingredient_id: 'b', qty: '' }, { ingredient_id: 'c', qty: '12,5', cooked_on: '2026-12-08' }])).toEqual({
      lines: [{ ingredient_id: 'a', qty: 590, cooked_on: null }, { ingredient_id: 'c', qty: 12.5, cooked_on: '2026-12-08' }], error: null });
    expect(buildLines([{ ingredient_id: 'a', qty: '-5' }]).error).toContain('số dương');
    expect(buildLines([{ ingredient_id: 'a', qty: '' }]).error).toContain('chưa có dòng');
  });
});

import { groupLines, stateLabel, totalGrams } from '../transfers';
import { returnSummary } from '../weigh';
describe('phiếu theo thiết kế BC06, BC07', () => {
  const line = (o: Partial<TransferLine>) => ({ id: 'l', ingredient_id: 'i', name: 'Hạt điều', unit: 'g', grp: 'made', cooked: true, qty: 100, cooked_on: '2026-12-08', reweighed: null, chosen: null, final_qty: 100, ...o }) as TransferLine;
  it('nhãn trạng thái: phiếu trả về vì hết hạn bếp đã nhận thì là Đã cấp đông', () => {
    expect(stateLabel({ state: 'sent', kind: 'deliver', to_model: 'BRANCH' })).toBe('Chờ nhận');
    expect(stateLabel({ state: 'disputed', kind: 'deliver', to_model: 'BRANCH' })).toBe('Chờ chốt');
    expect(stateLabel({ state: 'received', kind: 'return_expired', to_model: 'KITCHEN' })).toBe('Đã cấp đông');
    expect(stateLabel({ state: 'received', kind: 'return_other', to_model: 'KITCHEN' })).toBe('Đã nhận');
  });
  it('gom dòng: đồ đã nấu theo ngày nấu kèm ngày bán cuối, rồi hạt gốc, bột, vật tư', () => {
    const gs = groupLines([line({ grp: 'packaging', cooked: false, unit: 'cai', name: 'Chai' }), line({ grp: 'additive', cooked: false, name: 'Bột cacao' }), line({}), line({ grp: 'main', cooked: false, name: 'Hạt điều gốc' })], 2);
    expect(gs.map((x) => x.title)).toEqual(['Đồ đã nấu · nấu 08/12 · bán đến hết 10/12', 'Hạt khô, nguyên liệu', 'Bột, syrup', 'Vật tư']);
  });
  it('tổng gam không cộng dòng tính bằng cái, dòng đã chốt lấy số chốt', () => {
    expect(totalGrams([line({}), line({ unit: 'cai', qty: 200 }), line({ chosen: 'receiver', final_qty: 95 })])).toBe(195);
  });
  it('cuối ngày: chỉ mặt hàng hết hạn bán, phần sẵn dùng vừa cân mới trả về bếp (cấp đông giữ lại, 0181)', () => {
    const items = [{ ingredient_id: 'a', name: 'Hạt điều', unit: 'g', returns: true, kitchen: 'Bếp chính 01' }, { ingredient_id: 'b', name: 'Đậu đỏ', unit: 'g', returns: false }, { ingredient_id: 'c', name: 'Mè đen', unit: 'g', returns: true }];
    const r = returnSummary(items, { a: { lines: [{ state: 'san', gross: '520', tare: '0', n: 1, box: 'bag' }, { state: 'dong', gross: '100', tare: '', n: 1, box: '' }] }, b: { lines: [{ state: 'san', gross: '300', tare: '', n: 1, box: '' }] }, c: { empty: true } });
    expect(r).toEqual({ rows: [{ name: 'Hạt điều', qty: 520, kitchen: 'Bếp chính 01' }], total: 520, kitchen: 'Bếp chính 01' });
  });
});

import { boxLabel } from '../../components/BoxPicker';
describe('chọn hộp (CN10)', () => {
  const boxes = [{ id: 'a', name: 'Hộp vuông lớn', tare_g: 110 }];
  it('nhãn nút hộp: túi, hộp trong danh sách, số gõ tay', () => {
    expect(boxLabel(boxes, '')).toBe('Túi');
    expect(boxLabel(boxes, '110')).toBe('Hộp vuông lớn · 110 g');
    expect(boxLabel(boxes, '42')).toBe('Hộp 42 g');
  });
});
