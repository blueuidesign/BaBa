import { supabase } from './supabase';
import { fetchCashGives, givenSplit, type CashGive } from './cashGive';
import { fetchCashHandovers, takenOf, type CashHandover } from './cash';
import { afterLabel, fetchAfterCount } from './afterCount';

/**
 * Trong két còn bao nhiêu (thiết kế TM29, TM30; Tùng 11/12 11:29, 11:35).
 * - Chưa ghi cuối ngày: két đầu ca + chủ giao trong ca − tiền chi + bán tiền mặt − giao chủ trong ca (cùng cách tính lẽ ra trong hộp ở Kiểm tiền).
 * - Đã ghi cuối ngày: số đếm được lúc Kiểm tiền, trừ các lần giao sau đó; bàn giao thì cộng lại phần chủ đưa lại làm két.
 * Đây là số app tính từ các bản ghi, không phải số đếm thật.
 */
export type KetLine = { label: string; sign: '' | '+' | '−'; vnd: number; sub?: string };
export type Ket = { outletId: string; total: number; ended: boolean; lines: KetLine[]; note: string; /** Đã ghi két đầu ca (chưa ghi thì chưa đủ căn cứ để nói đủ, thiếu) */ opened: boolean };

const hm = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' });

async function names(ids: (string | null | undefined)[]) {
  const xs = [...new Set(ids.filter(Boolean))] as string[];
  if (!xs.length) return new Map<string, string>();
  const { data } = await supabase.from('profiles').select('id,full_name,email').in('id', xs);
  return new Map(((data || []) as { id: string; full_name: string | null; email: string | null }[]).map((p) => [p.id, (p.full_name || '').trim() || p.email || '']));
}

export async function fetchKet(oid: string, date: string): Promise<Ket> {
  const [end, pays, open, shift, gives, hands, after] = await Promise.all([
    supabase.from('day_ends').select('cash_counted_vnd,cash_topup_vnd,created_at,created_by').eq('outlet_id', oid).eq('business_date', date).eq('status', 'active').maybeSingle(),
    supabase.from('orders').select('total_vnd,payment_method').eq('outlet_id', oid).eq('business_date', date).eq('status', 'active').eq('is_gift', false),
    supabase.from('cash_opens').select('amount_vnd,created_at,created_by').eq('outlet_id', oid).eq('business_date', date).order('created_at', { ascending: false }).limit(1),
    supabase.rpc('fn_shift_expense', { p_outlet: oid, p_date: date }),
    fetchCashGives(oid, date, date).catch(() => [] as CashGive[]),
    fetchCashHandovers(oid, date, date).catch(() => [] as CashHandover[]),
    fetchAfterCount(oid, date)
  ]);
  const e = end.data as { cash_counted_vnd: number | null; cash_topup_vnd: number; created_at: string; created_by: string | null } | null;
  const o = ((open.data || [])[0] as { amount_vnd: number; created_at: string; created_by: string | null } | undefined) || null;
  const who = await names([e?.created_by, o?.created_by]);
  const mine = hands.filter((h) => h.outlet_id === oid && h.business_date === date && h.state !== 'cancelled');

  if (e && e.cash_counted_vnd != null) {
    const lines: KetLine[] = [{ label: 'Đếm được lúc Kiểm tiền', sign: '', vnd: e.cash_counted_vnd, sub: `Ghi cuối ngày ${hm(e.created_at)}${e.created_by && who.get(e.created_by) ? ` · ${who.get(e.created_by)}` : ''}` }];
    let total = e.cash_counted_vnd;
    if (e.cash_topup_vnd) { lines.push({ label: 'Nhân viên bù tiền thiếu', sign: '+', vnd: e.cash_topup_vnd }); total += e.cash_topup_vnd; }
    // 0171 (Tùng 12/12 20:25): tiền mặt đổi sau lúc đếm (bán thêm, đánh dấu tiền mặt, hủy đơn…) vẫn nằm trong két tới lần bàn giao
    // hoặc sang két đầu ngày mai. Chủ giao sau lúc đếm tính ở vòng bên dưới.
    for (const x of (after?.items || []).filter((x) => x.kind !== 'other:cash_given_vnd')) {
      lines.push({ label: afterLabel(x), sign: x.amount_vnd > 0 ? '+' : '−', vnd: Math.abs(x.amount_vnd), sub: x.at ? `Sau khi đếm · ${hm(x.at)}` : 'Sau khi đếm' });
      total += x.amount_vnd;
    }
    for (const h of mine.filter((x) => !x.in_shift).sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      if (h.handback) {
        // 0205: tiền bù lúc bàn giao bỏ vào rồi đưa chủ luôn
        if (h.topup_vnd) { lines.push({ label: 'Nhân viên bù lúc bàn giao', sign: '+', vnd: h.topup_vnd }); total += h.topup_vnd; }
        lines.push({ label: 'Nhân viên đưa chủ', sign: '−', vnd: h.box_vnd ?? h.declared_vnd, sub: `Bàn giao ${hm(h.created_at)}` });
        if (h.keep_vnd) lines.push({ label: 'Chủ đưa lại làm két', sign: '+', vnd: h.keep_vnd });
        total += -(h.box_vnd ?? h.declared_vnd) + (h.keep_vnd || 0);
      } else {
        lines.push({ label: 'Giao chủ', sign: '−', vnd: h.declared_vnd, sub: `${hm(h.created_at)}` });
        total -= h.declared_vnd;
      }
    }
    // Chủ giao sau lúc ghi cuối ngày cũng nằm trong két
    for (const g of gives.filter((g) => g.outlet_id === oid && g.business_date === date && g.state !== 'cancelled' && g.created_at > e.created_at && !g.before_count)) {
      lines.push({ label: 'Chủ giao tiền mặt', sign: '+', vnd: g.effective_vnd, sub: `${g.by || 'Chủ'} · ${hm(g.created_at)}` });
      total += g.effective_vnd;
    }
    return { outletId: oid, total, ended: true, opened: !!o, lines, note: 'Tính từ số đếm lúc ghi cuối ngày, các khoản tiền mặt ghi sau lúc đếm và các lần giao sau đó.' };
  }

  const ps = (pays.data || []) as { total_vnd: number; payment_method: string | null }[];
  const cash = ps.filter((x) => x.payment_method === 'cash').reduce((a, x) => a + x.total_vnd, 0);
  const transfer = ps.filter((x) => x.payment_method === 'transfer').reduce((a, x) => a + x.total_vnd, 0);
  const given = givenSplit(gives, oid, date, o?.created_at || null);
  const taken = takenOf(hands, oid, date, o?.created_at || null);
  const spent = Number(shift.data) || 0;
  const lines: KetLine[] = [
    { label: 'Tiền két đầu ca', sign: '', vnd: o?.amount_vnd || 0, sub: o ? `Đếm lúc Ghi đầu ngày ${hm(o.created_at)}${o.created_by && who.get(o.created_by) ? ` · ${who.get(o.created_by)}` : ''}${given.open ? ` · gồm chủ giao ${given.open.toLocaleString('vi-VN')}` : ''}` : 'Chưa ghi đầu ngày' },
    ...(given.shift ? [{ label: 'Chủ giao tiền mặt trong ca', sign: '+' as const, vnd: given.shift }] : []),
    { label: 'Chi từ két', sign: '−', vnd: spent },
    { label: 'Tiền bán hàng (tiền mặt)', sign: '+', vnd: cash, sub: transfer ? `Chuyển khoản ${transfer.toLocaleString('vi-VN')} không tính` : undefined },
    ...(taken.total ? [{ label: 'Giao chủ trong ca', sign: '−' as const, vnd: taken.total }] : [])
  ];
  const total = (o?.amount_vnd || 0) + given.shift - spent + cash - taken.total;
  return { outletId: oid, total, ended: false, opened: !!o, lines, note: 'Đây là số app tính từ các bản ghi, chưa phải số đếm thật. Muốn đối chiếu thì đếm lúc Ghi cuối ngày, bước Kiểm tiền.' };
}
