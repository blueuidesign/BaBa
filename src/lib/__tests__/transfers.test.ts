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
