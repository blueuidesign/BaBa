import { describe, expect, it } from 'vitest';
import { changeText, clearDraft, draftFits, draftKey, hasInput, lastMove, missingParts, purgeDrafts, readDraft, snapChanges, writeDraft, type DayDraft, type DayDraftForm, type DaySnap } from '../dayDraft';
import { holdReload, onNewVersion, setReloadForTest } from '../appUpdate';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const form = (p: Partial<DayDraftForm> = {}): DayDraftForm => ({ waste: {}, left: {}, milk: {}, uses: {}, damage: {}, who: null, weighIn: {}, cups: {}, weighCheck: null, weighSend: null, ...p });
const draft = (p: Partial<DayDraft> = {}): DayDraft => ({ v: 1, day: '2026-12-22', at: '2026-12-22T03:48:00Z', editId: null, step: 6, done: [1, 2, 3], form: form({ waste: { a: 1 } }), ...p });

describe('lưu tạm Ghi cuối ngày', () => {
  it('đọc lại đúng số đã nhập, tách theo người, cơ sở, ngày', () => {
    const s = mem(); const k = draftKey('u1', 'gd', '2026-12-22');
    expect(writeDraft(k, draft(), s)).toBe(true);
    expect(readDraft(k, '2026-12-22', s)).toEqual(draft());
    expect(readDraft(draftKey('u2', 'gd', '2026-12-22'), '2026-12-22', s)).toBeNull();
    expect(readDraft(draftKey('u1', 'pvh', '2026-12-22'), '2026-12-22', s)).toBeNull();
    clearDraft(k, s); expect(readDraft(k, '2026-12-22', s)).toBeNull();
  });
  it('không giữ số tiền: bản tạm cũ còn số tiền thì bỏ, Kiểm tiền luôn là chưa làm (Tùng 24/12 09:58)', () => {
    const s = mem(); const k = draftKey('u1', 'gd', '2026-12-22');
    s.setItem(k, JSON.stringify({ ...draft({ done: [1, 2, 3, 4] }), form: { ...form({ waste: { a: 1 } }), cash: '390000', cashReason: 'Khác', countDone: true, note: 'x', way: 'bu', topupRaw: '1' } }));
    expect(readDraft(k, '2026-12-22', s)).toEqual(draft());
    expect(hasInput(form(), [4])).toBe(false);
  });
  it('qua ngày mới thì không dùng nữa và bị dọn, kể cả bản ghi bù; khóa khác không đụng tới', () => {
    const s = mem(); const k = draftKey('u1', 'gd', '2026-12-21'), n = draftKey('u1', 'gd', '2026-12-23');
    writeDraft(k, draft(), s); writeDraft(n, draft({ day: '2026-12-23' }), s); s.setItem('kho-baba-queue', '[]');
    expect(readDraft(k, '2026-12-23', s)).toBeNull();
    purgeDrafts('2026-12-23', s);
    expect(s.getItem(k)).toBeNull(); expect(s.getItem(n)).not.toBeNull(); expect(s.getItem('kho-baba-queue')).toBe('[]');
  });
  it('bản hỏng thì bỏ qua; máy không cho lưu thì báo false', () => {
    const s = mem(); s.setItem('x', '{hỏng'); expect(readDraft('x', '2026-12-22', s)).toBeNull();
    expect(writeDraft('x', draft(), { ...mem(), setItem: () => { throw new Error('QuotaExceeded'); } })).toBe(false);
  });
  it('ngày đã có người lưu, hoặc bản đang sửa đã bị thay, thì bản tạm không còn khớp', () => {
    expect(draftFits(draft(), null)).toBe(true);
    expect(draftFits(draft(), 'de1')).toBe(false);
    expect(draftFits(draft({ editId: 'de1' }), 'de1')).toBe(true);
    expect(draftFits(draft({ editId: 'de1' }), 'de2')).toBe(false);
  });
  it('nhập ở bước nào cũng tính là có số', () => {
    expect(hasInput(form(), [])).toBe(false);
    for (const p of [{ waste: { a: 1 } }, { left: { a: 1 } }, { milk: { a: 80 } }, { uses: { a: 'discard' as const } }, { weighIn: { a: { empty: true } } }, { cups: { a: { fresh: 1, frozen: 0 } } }]) expect(hasInput(form(p), [])).toBe(true);
    expect(hasInput(form(), [1])).toBe(true);
  });
  it('còn phần nào chưa làm thì không cho lưu; cân chỉ xong khi đã Đối chiếu', () => {
    expect(missingParts([6], false, true)).toEqual([4, 2, 1, 3, 6]);
    expect(missingParts([1, 2, 3, 6, 4], false, true)).toEqual([6]);
    expect(missingParts([1, 2, 3, 4], false, false)).toEqual([]);
  });
});

describe('tải bản app mới', () => {
  it('đang nhập thì chờ, rời màn mới tải; không nhập thì tải ngay', () => {
    let n = 0; setReloadForTest(() => { n += 1; });
    const free = holdReload(); onNewVersion(); expect(n).toBe(0);
    free(); free(); expect(n).toBe(1);
    onNewVersion(); expect(n).toBe(2);
    holdReload()(); expect(n).toBe(2);
  });
});

describe('có gì đổi từ lúc nhập dở (Tùng 22/12 21:43)', () => {
  const snap = (p: Partial<DaySnap> = {}): DaySnap => ({ sold: { a: 2 }, cash: 50000, transfer: 0, unpaid: 0, open: 200000, expense: 0, given: 0, taken: 0, mv: '2026-12-22T01:00:00Z', items: ['i1', 'i2'], ...p });
  const nameP = (id: string) => ({ a: 'Mầm Đỏ', b: 'Mầm Đen' })[id] || id, nameI = (id: string) => ({ i1: 'Mè đen', i2: 'Bắp', i3: 'Óc chó' })[id] || id;
  const say = (was: DaySnap, now: DaySnap, moves: Parameters<typeof snapChanges>[2] = []) => snapChanges(was, now, moves).map((c) => changeText(c, nameP, nameI));
  it('không đổi gì thì không báo', () => { expect(snapChanges(snap(), snap(), [{ created_at: '2026-12-22T01:00:00Z', ref_table: 'purchases', ingredient_id: 'i1' }])).toEqual([]); });
  it('đơn mới, đơn hủy: nói rõ món, nhắc xem lại Chai tồn và Cân', () => {
    const now = snap({ sold: { a: 1, b: 3 } });
    expect(say(snap(), now)).toEqual(['Bán thêm 3 Mầm Đen. Đơn hủy hoặc sửa, bớt 1 Mầm Đỏ']);
    expect(snapChanges(snap(), now, [])[0].parts).toEqual([2, 6]);
  });
  it('tiền trong két đổi thì nhắc Kiểm tiền; chuyển khoản chỉ báo', () => {
    const c = snapChanges(snap(), snap({ cash: 80000, transfer: 20000, expense: 15000 }), []);
    expect(c.map((x) => x.parts)).toEqual([[4], [], [4]]);
    expect(changeText(c[0], nameP, nameI)).toBe('Tiền mặt bán hàng: 50.000 đ, nay là 80.000 đ');
  });
  it('kho đổi: chỉ tính phát sinh sau lúc nhập dở, gộp theo loại', () => {
    const mv = (created_at: string, ref_table: string, ingredient_id: string) => ({ created_at, ref_table, ingredient_id });
    const moves = [mv('2026-12-22T00:30:00Z', 'purchases', 'i3'), mv('2026-12-22T03:00:00Z', 'stock_transfers', 'i1'), mv('2026-12-22T03:00:00Z', 'stock_transfers', 'i2')];
    expect(lastMove(moves)).toBe('2026-12-22T03:00:00Z'); expect(lastMove([])).toBe('');
    expect(say(snap(), snap(), moves)).toEqual(['Nhận, giao hàng: Mè đen, Bắp']);
  });
  it('danh sách cân đổi thì báo; một bên rỗng (tải lỗi) thì không so', () => {
    expect(say(snap(), snap({ items: ['i2', 'i3'] }))).toEqual(['Danh sách cân thêm Óc chó. Danh sách cân bớt Mè đen']);
    expect(say(snap(), snap({ items: [] }))).toEqual([]);
  });
});
