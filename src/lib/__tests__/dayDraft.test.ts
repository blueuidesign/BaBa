import { describe, expect, it } from 'vitest';
import { clearDraft, draftFits, draftKey, hasInput, missingParts, purgeDrafts, readDraft, writeDraft, type DayDraft, type DayDraftForm } from '../dayDraft';
import { holdReload, onNewVersion, setReloadForTest } from '../appUpdate';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const form = (p: Partial<DayDraftForm> = {}): DayDraftForm => ({ waste: {}, left: {}, milk: {}, uses: {}, damage: {}, who: null, weighIn: {}, cups: {}, weighCheck: null, weighSend: null, cash: '', cashReason: '', countDone: false, note: '', ...p });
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
    for (const p of [{ waste: { a: 1 } }, { left: { a: 1 } }, { milk: { a: 80 } }, { uses: { a: 'discard' as const } }, { weighIn: { a: { empty: true } } }, { cups: { a: { fresh: 1, frozen: 0 } } }, { cash: '0' }]) expect(hasInput(form(p), [])).toBe(true);
    expect(hasInput(form(), [1])).toBe(true);
  });
  it('còn phần nào chưa làm thì không cho lưu; cân chỉ xong khi đã Đối chiếu', () => {
    expect(missingParts([6], false, true)).toEqual([1, 2, 3, 6, 4]);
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
