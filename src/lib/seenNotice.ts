/** Thông báo chỉ hiện một lần trên máy này, theo người dùng (Tùng 25/12/2026 16:28). Không lưu được thì coi như chưa xem. */
const KEY = (user: string) => `baba-da-xem-phieu:${user}`;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const read = (user: string, s: Store): string[] => { try { const v = JSON.parse(s.getItem(KEY(user)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
export function unseen<T extends { key: string }>(rows: T[], user: string, s: Store = localStorage): T[] { const l = read(user, s); return rows.filter((r) => !l.includes(r.key)); }
export function markSeen(keys: string[], user: string, s: Store = localStorage): void { try { s.setItem(KEY(user), JSON.stringify([...new Set([...read(user, s), ...keys])].slice(-200))); } catch { /* máy không cho lưu */ } }
