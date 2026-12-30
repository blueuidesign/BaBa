import { supabase } from './supabase';
import { fetchCashGives, givenSplit, type CashGive } from './cashGive';
import { fetchCashHandovers, takenOf, type CashHandover } from './cash';
import { cashOnSaleDay, fetchOldCash, oldCashSum, type OldCash } from './backdate';
import { afterLabel, fetchAfterCount, type AfterCount } from './afterCount';
import { tillAfter } from './till';
import { ddmm, vnd } from './format';

/**
 * Trong két còn bao nhiêu (thiết kế TM29, TM30; Tùng 11/12 11:29, 11:35).
 * - Chưa ghi cuối ngày: két đầu ca + chủ giao trong ca − tiền chi + bán tiền mặt − giao chủ trong ca (cùng cách tính lẽ ra trong hộp ở Kiểm tiền).
 * - Đã ghi cuối ngày: số đếm được lúc Kiểm tiền, trừ các lần giao sau đó; bàn giao thì cộng lại phần chủ đưa lại làm két.
 * Đây là số app tính từ các bản ghi, không phải số đếm thật.
 */
export type KetLine = { label: string; sign: '' | '+' | '−'; vnd: number; sub?: string };
export type Ket = { outletId: string; total: number; ended: boolean; lines: KetLine[]; note: string; /** Đã ghi két đầu ca (chưa ghi thì chưa đủ căn cứ để nói đủ, thiếu) */ opened: boolean };

const hm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' });

export async function fetchKet(oid: string, date: string): Promise<Ket> {
  const [end, pays, open, shift, gives, hands, after, old] = await Promise.all([
    supabase.from('day_ends').select('cash_counted_vnd,cash_topup_vnd,created_at,created_by').eq('outlet_id', oid).eq('business_date', date).eq('status', 'active').maybeSingle(),
    supabase.from('orders').select('total_vnd,payment_method,paid_on').eq('outlet_id', oid).eq('business_date', date).eq('status', 'active').eq('is_gift', false),
    supabase.from('cash_opens').select('amount_vnd,created_at,created_by').eq('outlet_id', oid).eq('business_date', date).order('created_at', { ascending: false }).limit(1),
    supabase.rpc('fn_shift_expense', { p_outlet: oid, p_date: date }),
    fetchCashGives(oid, date, date).catch(() => [] as CashGive[]),
    fetchCashHandovers(oid, date, date).catch(() => [] as CashHandover[]),
    fetchAfterCount(oid, date),
    fetchOldCash(oid, date).catch(() => [] as OldCash[])
  ]);
  const e = end.data as KetEnd | null;
  const o = ((open.data || [])[0] as KetOpen | undefined) || null;
  const ids = [...new Set([e?.created_by, o?.created_by].filter(Boolean))] as string[];
  const people = ids.length ? (await supabase.from('profiles').select('id,full_name,email').in('id', ids)).data : [];
  return buildKet(oid, date, { e, o, pays: (pays.data || []) as KetPay[], spent: Number(shift.data) || 0, gives, hands, after, old, people: (people || []) as Person[] });
}

type Person = { id: string; full_name: string | null; email: string | null };
type KetEnd = { cash_counted_vnd: number | null; cash_topup_vnd: number; created_at: string; created_by: string | null };
type KetOpen = { amount_vnd: number; created_at: string; created_by: string | null };
type KetPay = { total_vnd: number; payment_method: string | null; paid_on: string | null };
/** Tính két từ số liệu đã có. Trang chủ lấy số liệu trong fn_home (0237), các màn khác qua fetchKet. gives phải chỉ gồm phiếu của ngày date. */
export function buildKet(oid: string, date: string, d: { e: KetEnd | null; o: KetOpen | null; pays: KetPay[]; spent: number; gives: CashGive[]; hands: CashHandover[]; after: AfterCount | null; old: OldCash[]; people: Person[] }): Ket {
  const { e, o, gives, hands, after, old, spent } = d;
  const who = new Map(d.people.map((p) => [p.id, (p.full_name || '').trim() || p.email || '']));
  const mine = hands.filter((h) => h.outlet_id === oid && h.business_date === date && h.state !== 'cancelled');

  if (e && e.cash_counted_vnd != null) {
    const lines: KetLine[] = [{ label: 'Đếm được lúc Kiểm tiền', sign: '', vnd: e.cash_counted_vnd, sub: `Ghi cuối ngày ${hm(e.created_at)}${e.created_by && who.get(e.created_by) ? ` · ${who.get(e.created_by)}` : ''}` }];
    if (e.cash_topup_vnd) lines.push({ label: 'Nhân viên bù tiền thiếu', sign: '+', vnd: e.cash_topup_vnd });
    // 0171 (Tùng 12/12 20:25): tiền mặt đổi sau lúc đếm vẫn nằm trong két tới lần bàn giao hoặc sang két đầu ngày mai.
    // 0213: đi theo thứ tự thời gian; bàn giao có đếm lại thì phần đếm lệch thành một dòng, sau đó két còn đúng số chủ đưa lại.
    const { steps, total } = tillAfter({ business_date: date, ...e }, oid, after?.items || [], gives, mine);
    for (const s of steps) {
      if (s.kind === 'item') lines.push({ label: afterLabel(s.item), sign: s.vnd > 0 ? '+' : '−', vnd: Math.abs(s.vnd), sub: s.item.at ? `Sau khi đếm · ${hm(s.item.at)}` : 'Sau khi đếm' });
      else if (s.kind === 'give') lines.push({ label: 'Chủ giao tiền mặt', sign: '+', vnd: s.vnd, sub: `${s.give.by || 'Chủ'} · ${hm(s.give.created_at)}` });
      else {
        const h = s.hand;
        if (s.lech) lines.push({ label: s.lech < 0 ? 'Đếm lúc bàn giao thiếu' : 'Đếm lúc bàn giao thừa', sign: s.lech < 0 ? '−' : '+', vnd: Math.abs(s.lech), sub: `Đếm được ${vnd(h.counted_vnd || 0)} lúc ${hm(h.created_at)}` });
        if (h.topup_vnd) lines.push({ label: 'Nhân viên bù lúc bàn giao', sign: '+', vnd: h.topup_vnd });
        if (h.cancel_topup) lines.push({ label: 'Lần bàn giao đã hủy', sign: '', vnd: 0, sub: h.note || undefined }); // 0216, HB04
        else if (h.handback) {
          lines.push({ label: 'Nhân viên đưa chủ', sign: '−', vnd: h.box_vnd ?? h.declared_vnd, sub: `Bàn giao ${hm(h.created_at)}` });
          if (h.keep_vnd) lines.push({ label: 'Chủ đưa lại làm két', sign: '+', vnd: h.keep_vnd });
        } else lines.push({ label: 'Giao chủ', sign: '−', vnd: h.declared_vnd, sub: `${hm(h.created_at)}` });
      }
    }
    return { outletId: oid, total, ended: true, opened: !!o, lines, note: 'Tính từ số đếm lúc ghi cuối ngày, các khoản tiền mặt ghi sau lúc đếm và các lần giao sau đó.' };
  }

  const ps = d.pays;
  const cash = cashOnSaleDay(ps), oldVnd = oldCashSum(old); // 0219: đơn ngày trước khách trả hôm nay cũng vào két này
  const transfer = ps.filter((x) => x.payment_method === 'transfer').reduce((a, x) => a + x.total_vnd, 0);
  const given = givenSplit(gives, oid, date, o?.created_at || null);
  const taken = takenOf(hands, oid, date, o?.created_at || null);
  const lines: KetLine[] = [
    { label: 'Tiền két đầu ca', sign: '', vnd: o?.amount_vnd || 0, sub: o ? `Đếm lúc Ghi đầu ngày ${hm(o.created_at)}${o.created_by && who.get(o.created_by) ? ` · ${who.get(o.created_by)}` : ''}${given.open ? ` · gồm chủ giao ${given.open.toLocaleString('vi-VN')}` : ''}` : 'Chưa ghi đầu ngày' },
    ...(given.shift ? [{ label: 'Chủ giao tiền mặt trong ca', sign: '+' as const, vnd: given.shift }] : []),
    { label: 'Chi từ két', sign: '−', vnd: spent },
    { label: 'Tiền bán hàng (tiền mặt)', sign: '+', vnd: cash, sub: transfer ? `Chuyển khoản ${transfer.toLocaleString('vi-VN')} không tính` : undefined },
    ...(oldVnd ? [{ label: 'Thu tiền đơn ngày trước', sign: '+' as const, vnd: oldVnd, sub: old.map((x) => `đơn #${x.seq_in_day} ngày ${ddmm(x.business_date)}`).join(', ') }] : []),
    ...(taken.total ? [{ label: 'Giao chủ trong ca', sign: '−' as const, vnd: taken.total }] : [])
  ];
  const total = (o?.amount_vnd || 0) + given.shift - spent + cash + oldVnd - taken.total;
  return { outletId: oid, total, ended: false, opened: !!o, lines, note: 'Đây là số app tính từ các bản ghi, chưa phải số đếm thật. Muốn đối chiếu thì đếm lúc Ghi cuối ngày, bước Kiểm tiền.' };
}
