import { describe, expect, it } from 'vitest';
import { beforeAnchor, countDiff, diffText, fundSums, historyDays, money, moveEffect, whyRows, type FundCount, type FundHistory, type FundItem, type FundLine } from '../fund';

// Quỹ chủ cơ sở (0204, việc 21; Tùng 23/12 09:58–11:18). Số theo bản thiết kế QY04.
const nameOf = (id: string) => ({ gd: 'Gò Dầu', pvh: 'Phan Văn Hớn' })[id] || '?';
const L = (kind: FundLine['kind'], cash: number, bank: number, n: number, x: Partial<FundLine> = {}): FundLine => ({ kind, cash, bank, n, source: null, outlet_id: null, ...x });
const lines: FundLine[] = [
  L('expense', 0, -752400, 3, { source: 'bank' }), L('withdraw', 200000, -200000, 1), L('deposit', -1000000, 1000000, 1), L('expense', -480000, 0, 8, { source: 'cash' }),
  L('in', 0, 1000000, 1, { source: 'investor' }), L('transfer', 0, 59000, 1, { outlet_id: 'pvh' }), L('transfer', 0, 216000, 8, { outlet_id: 'gd' }), L('handover', 307000, 0, 2, { outlet_id: 'gd' })
];

describe('vì sao ra số này', () => {
  it('xếp tiền vào trước, chuyển chỗ, rồi tiền ra; cộng lại đúng số đang có', () => {
    const r = whyRows(lines, nameOf);
    expect(r.map((x) => x.title)).toEqual(['Bàn giao từ Gò Dầu', 'Khách chuyển khoản', 'Khách chuyển khoản', 'Nhập từ quỹ chủ đầu tư', 'Nộp vào tài khoản', 'Rút tiền', 'Chi phí bằng tiền mặt', 'Chi phí bằng tài khoản']);
    expect(1500000 + r.reduce((a, x) => a + (x.cash || 0), 0)).toBe(527000);
    expect(4000000 + r.reduce((a, x) => a + (x.bank || 0), 0)).toBe(5322600);
  });
  it('nộp vào tài khoản có số ở cả hai cột, chi phí chỉ có số ở cột của nó', () => {
    const r = whyRows(lines, nameOf);
    expect(r.find((x) => x.title === 'Nộp vào tài khoản')).toMatchObject({ cash: -1000000, bank: 1000000 });
    expect(r.find((x) => x.title === 'Chi phí bằng tài khoản')).toMatchObject({ cash: null, bank: -752400 });
  });
  it('bảng đối chiếu cộng trừ ra đúng tổng quỹ, nộp rút không tính vào thu hay chi', () => {
    const s = fundSums(lines);
    expect(s).toEqual({ revenue: 582000, investor: 1000000, other: 0, expense: 1232400, give: 0, back: 0, out: 0 });
    expect(5500000 + s.revenue + s.investor + s.other - s.expense - s.give - s.out).toBe(5849600);
  });
});

describe('ghi tiền vào ra', () => {
  it('nộp và rút không đổi tổng quỹ', () => {
    expect(moveEffect('deposit', 5, null)).toEqual({ cash: -5, bank: 5 });
    expect(moveEffect('withdraw', 5, null)).toEqual({ cash: 5, bank: -5 });
  });
  it('nhập và lấy ra chỉ đổi một chỗ', () => {
    expect(moveEffect('in', 5, 'bank')).toEqual({ cash: 0, bank: 5 });
    expect(moveEffect('out', 5, 'cash')).toEqual({ cash: -5, bank: 0 });
  });
});

describe('kiểm đếm', () => {
  it('lệch 0 đồng ở cả hai chỗ mới là khớp', () => {
    expect(countDiff(507000, 5322600, 527000, 5322600)).toEqual({ cash: -20000, bank: 0, total: -20000, match: false });
    expect(countDiff(537000, 5312600, 527000, 5322600)).toMatchObject({ total: 0, match: false });
    expect(countDiff(1, 2, 1, 2).match).toBe(true);
    expect(diffText(-20000, 'Tiền mặt')).toBe('Tiền mặt thiếu 20.000 đ');
  });
  it('chỉ hỏi ghi bù khi ngày chi trước ngày kiểm, tính theo giờ Việt Nam', () => {
    const at = '2026-12-22T18:30:00Z'; // 01:30 ngày 23/12 giờ Việt Nam
    expect(beforeAnchor('2026-12-22', at)).toBe(true);
    expect(beforeAnchor('2026-12-23', at)).toBe(false);
    expect(beforeAnchor('2026-12-01', null)).toBe(false);
  });
});

describe('lịch sử', () => {
  const I = (kind: FundItem['kind'], at: string, ref_id: string, cash: number, bank: number, x: Partial<FundItem> = {}): FundItem => ({ kind, at, ref_id, cash, bank, outlet_id: null, title: null, day: at.slice(0, 10), skipped: false, amount: Math.abs(cash || bank), source: null, by: 'Hà', ...x });
  const count: FundCount = { id: 'c1', kind: 'count', at: '2026-12-22T14:00:00Z', cash: 507000, bank: 100, app_cash: 527000, app_bank: 100, action: 'keep', reason: null, edit_reason: null, edited: false, by: 'Hà' };
  const h: FundHistory = {
    items: [I('transfer', '2026-12-22T03:00:00Z', 'o1', 0, 20000, { outlet_id: 'gd' }), I('transfer', '2026-12-22T04:00:00Z', 'o2', 0, 30000, { outlet_id: 'gd' }), I('deposit', '2026-12-22T15:00:00Z', 'm1', -5000, 5000),
      I('expense', '2026-12-22T18:00:00Z', 'e1', 0, 0, { outlet_id: 'gd', title: 'Bí đỏ', day: '2026-12-20', skipped: true, amount: 50000, source: 'cash' }), I('handover', '2026-12-22T19:00:00Z', 'h1', 120000, 0, { outlet_id: 'gd' })],
    counts: [count], cancelled: [{ at: '2026-12-22T02:00:00Z', kind: 'out', amount: 7000, reason: 'Gõ nhầm' }],
    days: [{ day: '2026-12-23', cash: 1, bank: 2 }, { day: '2026-12-22', cash: 3, bank: 4 }]
  };
  it('chia theo ngày Việt Nam, mới trên cũ dưới, đơn chuyển khoản gộp một dòng', () => {
    const d = historyDays(h, nameOf, 'all');
    expect(d.map((x) => [x.day, x.cash + x.bank, x.rows.length])).toEqual([['2026-12-23', 3, 2], ['2026-12-22', 7, 4]]);
    expect(d[1].rows.find((r) => r.title.startsWith('Khách'))).toMatchObject({ vnd: 50000, sub: '2 đơn · Tài khoản' });
  });
  it('nộp tài khoản, khoản không trừ quỹ không ghi dấu cộng trừ', () => {
    const rows = historyDays(h, nameOf, 'all').flatMap((d) => d.rows);
    expect(rows.find((r) => r.key === 'deposit-m1')).toMatchObject({ vnd: null, amount: 5000, cancelId: 'm1' });
    expect(rows.find((r) => r.key === 'expense-e1')).toMatchObject({ vnd: null, amount: 50000, skipped: true });
  });
  it('lọc Kiểm chỉ còn lần kiểm và nói rõ lệch bao nhiêu', () => {
    const d = historyDays(h, nameOf, 'count');
    expect(d).toHaveLength(1);
    expect(d[0].rows[0].sub).toContain('Tiền mặt thiếu 20.000 đ');
  });
  it('số âm viết dấu trừ thật', () => expect(money(-1500)).toBe('−1.500 đ'));
});
