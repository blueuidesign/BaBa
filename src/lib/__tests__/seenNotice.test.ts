import { expect, it } from 'vitest';
import { markSeen, unseen } from '../seenNotice';
const box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
it('thông báo đã tắt thì không hiện lại, phiếu mới vẫn hiện, mỗi người một danh sách', () => {
  const s = box(), a = { key: 'a' }, b = { key: 'b' };
  expect(unseen([a], 'u', s)).toEqual([a]);
  markSeen(['a'], 'u', s); markSeen(['a'], 'u', s);
  expect(unseen([a, b], 'u', s)).toEqual([b]);
  expect(unseen([a], 'khac', s)).toEqual([a]);
});
it('dữ liệu lưu hỏng thì coi như chưa xem', () => { const s = box(); s.setItem('baba-da-xem-phieu:u', '{x'); expect(unseen([{ key: 'a' }], 'u', s)).toHaveLength(1); });
