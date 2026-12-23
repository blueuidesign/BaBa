import { describe, expect, it } from 'vitest';
import { countItems, coverText, missingStates, overviewTotals, supplyQty, supplyRows, withLow, type OverviewItem, type StockOverview } from '../stockOverview';
import type { StockRow } from '../data';

const item = (p: Partial<OverviewItem>): OverviewItem => ({ ingredient_id: 'dieu', name: 'Hạt điều', unit: 'g', raw_label: 'Chỉ ngâm', prep_label: null, prep_next: null, ready_label: 'đã ngâm', has_ready: true, soaked_id: null, ready_id: 'dieu2', frozen_id: null, dry: 0, soaked: 0, ready: 189, frozen: 0, ratio: 1.3, total_raw: 145, use_raw: 100, low: false, lots: [], ...p });
const st = (p: Partial<StockRow>): StockRow => ({ ingredient_id: 'x', name: 'x', grp: 'packaging', unit: 'cai', qty_on_hand: 0, enabled: true, needs_order: false, ...p } as StockRow);
const view = (p: Partial<StockOverview> = {}): StockOverview => ({ kitchen: false, weighed: null, schedule: null, cups: [{ product_id: 'a', name: 'Mầm Đỏ', fresh: 4, frozen: 3, held: 0, fresh_id: 'lya', frozen_id: 'lyb', lots: [], frozen_since: null }], counted: ['tem'], items: [item({}), item({ ingredient_id: 'do', name: 'Đậu đỏ', prep_label: 'đã ngâm', dry: 50, ready: -20, frozen: 292, low: true })], ...p });
const stock = [st({ ingredient_id: 'dieu', grp: 'main', needs_order: true }), st({ ingredient_id: 'dieu2', name: 'Hạt điều (đã nấu)', grp: 'made', unit: 'g', qty_on_hand: 5 }), st({ ingredient_id: 'chai', name: 'Chai', qty_on_hand: -142, needs_order: true }), st({ ingredient_id: 'tem', name: 'Tem', qty_on_hand: 0, needs_order: true }), st({ ingredient_id: 'tui', name: 'Túi', qty_on_hand: 60 }), st({ ingredient_id: 'cacao', name: 'Bột cacao', grp: 'additive', unit: 'g', qty_on_hand: 224 }), st({ ingredient_id: 'cu', name: 'Card cũ', qty_on_hand: 9, enabled: false })];

describe('tồn kho (0194, TK07, TK10–TK19)', () => {
  it('vật tư chi nhánh chưa đếm mà sổ âm thì ghi chưa đếm, không tính sắp thiếu; đã nhập thì hiện số; sắp thiếu đứng trước', () => {
    const r = supplyRows(stock, view(), 'packaging');
    expect(r.map((x) => [x.name, supplyQty(x), x.low])).toEqual([['Tem', 'hết', true], ['Chai', 'chưa đếm', false], ['Túi', '60', false]]);
    expect(supplyRows(stock, view({ kitchen: true }), 'packaging').find((x) => x.name === 'Chai')).toMatchObject({ unknown: false, low: true });
    expect(supplyQty({ qty: 156, unit: 'm', unknown: false })).toBe('156 m');
  });
  it('bếp lấy sắp thiếu theo mức tối thiểu, chi nhánh theo máy chủ', () => {
    expect(withLow(view(), stock).map((i) => i.low)).toEqual([false, true]);
    expect(withLow(view({ kitchen: true }), stock).map((i) => i.low)).toEqual([true, false]);
  });
  it('thẻ Trang chủ: cộng phần dương, đếm ly', () => {
    expect(overviewTotals(view(), stock)).toEqual({ low: ['Đậu đỏ', 'Tem'], raw: 2, pack: 1, packUnknown: 1, ready: 189, frozen: 292, cups: 7 });
  });
  it('đủ mấy ngày tính trên gam sẵn dùng', () => {
    expect(coverText(item({}))).toBe('đủ khoảng 1 ngày');
    expect(coverText(item({ ready: 27, frozen: 14 }))).toBe('chưa đủ 1 ngày, mỗi ngày dùng 130 g');
    expect(coverText(item({ ready: 0 }))).toBe('mỗi ngày dùng 130 g');
    expect(coverText(item({ use_raw: 0 }))).toBe('chưa dùng trong 14 ngày qua');
    expect(coverText(item({ ready: 9000 }))).toBe('đủ hơn 14 ngày');
  });
  it('danh sách kiểm kho: hạt có đủ trạng thái, bột chỉ có gốc, không có vật tư', () => {
    expect(countItems(view(), stock).map((i) => [i.name, i.states])).toEqual([['Hạt điều', ['goc', 'san', 'dong']], ['Đậu đỏ', ['goc', 'ngam', 'san', 'dong']], ['Bột cacao', ['goc']]]);
  });
  it('nhắc phần app đang ghi có mà chưa cân; bấm Hết thì không nhắc', () => {
    const d = item({ dry: 1321, ready: 300, frozen: 0 }), l = { state: 'san' as const, box: '', tare: '', n: 1, gross: '280' };
    expect(missingStates(d, { lines: [l] })).toBe('Gốc 1.321 g');
    expect(missingStates(d, { lines: [l, { ...l, state: 'goc' }] })).toBeNull();
    expect(missingStates(d, { empty: true })).toBeNull();
  });
});
