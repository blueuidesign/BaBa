import { describe, expect, it } from 'vitest';
import { drawRows, lineDiff, sizeText, transferNotices, qtyLabel, waitingToReceive, waitingToResolve, type Transfer, type TransferLine } from '../transfers';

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
  it('cỡ phiếu: số ly và số loại', () => {
    expect(sizeText([line({ product_id: 'p', unit: 'ly', final_qty: 5, qty: 5 }), line({}), line({})])).toBe('5 ly · 2 loại');
  });
  it('kho bếp đã trừ gì: gộp theo nguyên liệu, cần chỉ tính một lần mỗi dòng dù lấy từ hai kho', () => {
    const d = (from: 'san' | 'goc', qty: number) => ({ raw_id: 'do', name: 'Đậu đỏ', unit: 'g', need: 100, qty, from, label: null });
    const r = drawRows([line({ draws: [d('goc', 40), d('san', 30)] }), line({ draws: [d('goc', 100)] })]);
    expect(r).toHaveLength(1);
    expect(r[0].need).toBe(200);
    expect(r[0].takes.map((t) => [t.from, t.qty])).toEqual([['san', 30], ['goc', 140]]);
  });
});

import { groupLines, pairCups, stateLabel, totalGrams } from '../transfers';
import { returnSummary } from '../weigh';
describe('phiếu theo thiết kế BC06, BC07', () => {
  const line = (o: Partial<TransferLine>) => ({ id: 'l', ingredient_id: 'i', name: 'Hạt điều', unit: 'g', grp: 'made', cooked: true, qty: 100, cooked_on: '2026-12-08', reweighed: null, chosen: null, final_qty: 100, ...o }) as TransferLine;
  it('nhãn trạng thái', () => {
    expect((['sent', 'disputed', 'received', 'cancelled'] as const).map((state) => stateLabel({ state }))).toEqual(['Chờ nhận', 'Chờ chốt', 'Đã nhận', 'Đã hủy']);
  });
  it('gom dòng: ly, đã chế biến, gốc và bột, vật tư (PG04)', () => {
    const gs = groupLines([line({ grp: 'packaging', state: 'goc', unit: 'cai' }), line({ grp: 'additive', state: 'goc' }), line({ state: 'dong' }), line({ state: 'ngam' }), line({ product_id: 'p', state: 'san' })]);
    expect(gs.map((x) => [x.title, x.lines.length])).toEqual([['Đã chia theo ly', 1], ['Nguyên liệu sẵn dùng', 1], ['Gốc, bột, syrup', 2], ['Vật tư', 1]]);
  });
  it('ly sẵn dùng, cấp đông cùng món gộp một dòng, đứng trước hay sau đều được; đếm lệch thì tách', () => {
    const f = line({ id: 'f', product_id: 'p', cup_state: 'fresh' }), z = line({ id: 'z', product_id: 'p', cup_state: 'frozen' });
    expect(pairCups([f, z]).map((x) => [x.l.id, x.o?.id])).toEqual([['f', 'z']]);
    expect(pairCups([z, f]).map((x) => [x.l.id, x.o?.id])).toEqual([['f', 'z']]);
    expect(pairCups([f, { ...z, reweighed: 1 }]).map((x) => x.l.id)).toEqual(['f', 'z']);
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

describe('thẻ phiếu trên Trang chủ (PG20–PG22)', () => {
  const o = { canManage: false, today: '2026-12-23' }, at = '2026-12-23T00:10:00Z';
  const base = { kind: 'deliver', from_name: 'Bếp chính 01', from_model: 'KITCHEN', to_name: 'Gò Dầu', created_at: at, received_at: null, note: null } as Partial<Transfer>;
  it('phiếu tới là việc phải làm, chữ khác nhau giữa nhân viên và chủ', () => {
    const list = [tr({ ...base, id: 'a', lines: [line({ product_id: 'p', qty: 5, final_qty: 5 })] })];
    expect(transferNotices(list, o).urgent[0]).toMatchObject({ title: 'Bếp giao hàng, chờ bạn nhận', sub: 'PG-0812-01 · Bếp chính 01 gửi 07:10', more: '5 ly', to: '/giao-hang/a', action: 'Nhận hàng' });
    expect(transferNotices(list, { ...o, canManage: true }).urgent[0].title).toBe('Bếp giao hàng, chưa ai nhận');
  });
  it('bếp thấy phiếu trả về; bên gửi thấy phiếu chưa nhận và phiếu vừa nhận hôm nay', () => {
    const back = tr({ ...base, kind: 'return_other', from_name: 'Gò Dầu', from_model: 'BRANCH' });
    expect(transferNotices([back], o).urgent[0]).toMatchObject({ title: 'Gò Dầu trả hàng về', action: 'Nhận hàng trả' });
    const out = { ...base, direction: 'out' } as Partial<Transfer>;
    const r = transferNotices([tr({ ...out, id: '1' }), tr({ ...out, id: '2', state: 'received', received_at: at }), tr({ ...out, id: '3', state: 'received', received_at: '2026-12-22T00:10:00Z' }), tr({ ...out, id: '4', state: 'cancelled' })], o);
    expect(r.urgent).toEqual([]);
    expect(r.soft.map((x) => x.title)).toEqual(['Gò Dầu chưa nhận hàng', 'Gò Dầu đã nhận đủ']);
  });
  it('phiếu lệch chỉ nhắc người chốt được, ghi rõ hai con số', () => {
    const l = line({ product_id: 'p', name: 'Mầm Đỏ Hồng Hào', unit: 'ly', qty: 5, reweighed: 4 });
    const r = transferNotices([tr({ ...base, state: 'disputed', can_resolve: true, lines: [l] })], o).urgent;
    expect(r).toHaveLength(1);
    expect(r[0].sub).toContain('phiếu ghi 5 ly, nơi nhận đếm 4 ly');
    expect(transferNotices([tr({ ...base, state: 'disputed', lines: [l] })], o).urgent).toEqual([]);
  });
});
