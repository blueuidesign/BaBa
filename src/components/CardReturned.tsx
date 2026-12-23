import { useState } from 'react';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { num, timeHM, vnd, vnToday } from '../lib/format';
import { cardFixes, type CardMove } from '../lib/cardReturned';
import { Icon } from './ui';

type CardOrder = { id: string; outlet_id: string; seq_in_day: number; business_date: string; created_at: string; card_count: number; card_unit_vnd: number; card_returned: number };

/** Chi tiết đơn: card khách đưa đã cộng vào kho bao nhiêu, sửa được khi card rách, hỏng (0200; thiết kế TC12, TC13).
 *  Sửa ở đây không đổi tiền của đơn. Nhân viên sửa đơn hôm nay, chủ cơ sở trong 7 ngày; máy chủ kiểm lại. */
export default function CardReturned({ order: o, active, canManage, person, onSaved }: { order: CardOrder; active: boolean; canManage: boolean; person: (id?: string | null) => string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const { data: fixes } = useLoad(async () => {
    const { data } = await supabase.from('stock_movements').select('qty_delta,created_at,created_by').eq('ref_id', o.id).eq('reason', 'card_return').order('created_at');
    return cardFixes((data || []) as CardMove[], o.created_at);
  }, [o.id, o.card_returned]);
  const broken = o.card_count - o.card_returned;
  const canFix = active && o.business_date >= vnToday(canManage ? -6 : 0);
  const last = fixes?.length ? fixes[fixes.length - 1] : null;
  return (
    <section className="card" style={{ gap: 6 }}>
      <div className="row between">
        <div className="h2">Card thu lại</div>
        {canFix && <button type="button" className="small strong" style={{ border: 0, background: 'transparent', color: 'var(--ink-brand)', cursor: 'pointer', minHeight: 44, margin: '-10px 0', padding: '0 0 0 12px' }} onClick={() => setOpen(true)}>Sửa số cộng kho</button>}
      </div>
      <div className="row between small"><span>Cộng vào kho</span><span className="num strong">{o.card_returned} card</span></div>
      {broken > 0 && <div className="row between small" style={{ color: 'var(--warn)' }}><span>Rách, hỏng, không cộng</span><span className="num strong">{broken} card</span></div>}
      {last && <span className="xs muted">{timeHM(last.at)} · {person(last.by)} sửa từ {last.from} {last.to < last.from ? 'xuống' : 'lên'} {last.to}</span>}
      {!active && <span className="xs muted">Đơn đã hủy nên số card này đã được trừ lại khỏi kho.</span>}
      {open && <FixSheet order={o} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(); }} />}
    </section>
  );
}

function FixSheet({ order: o, onClose, onSaved }: { order: CardOrder; onClose: () => void; onSaved: () => void }) {
  const [n, setN] = useState(o.card_returned);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: stock } = useLoad(async () => {
    const { data } = await supabase.from('v_stock_balance').select('name,qty_on_hand').eq('outlet_id', o.outlet_id).eq('code', 'card_moi').maybeSingle();
    return data ? { name: data.name as string, qty: Number(data.qty_on_hand) } : null;
  }, [o.id]);
  async function save() {
    if (busy) return;
    if (n === o.card_returned) return onClose();
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('fn_set_card_returned', { p_order: o.id, p_returned: n });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onSaved();
  }
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-labelledby="card-fix-t">
        <h2 id="card-fix-t" style={{ fontSize: 18 }}>Sửa số card cộng kho</h2>
        <p className="small muted" style={{ margin: 0 }}>Đơn số {o.seq_in_day}, khách đưa {o.card_count} card, giảm {vnd(o.card_count * o.card_unit_vnd)}. Sửa ở đây không đổi tiền của đơn.</p>
        <div className="row" style={{ gap: 10, minHeight: 56 }}>
          <span className="grow">
            <span className="strong" style={{ display: 'block' }}>Cộng vào kho</span>
            {n < o.card_count ? <span className="xs strong" style={{ color: 'var(--warn)' }}>{o.card_count - n} card rách, hỏng</span> : <span className="xs muted">Đủ số khách đưa</span>}
          </span>
          <span className="stepper">
            <button type="button" aria-label="Bớt một card" disabled={n <= 0} onClick={() => setN(n - 1)}><Icon name="minus" size={20} sw={2.4} /></button>
            <span className="val" aria-live="polite">{n}</span>
            <button type="button" className="plus" aria-label="Thêm một card" disabled={n >= o.card_count} onClick={() => setN(n + 1)}><Icon name="plus" size={20} sw={2.4} /></button>
          </span>
        </div>
        {stock && (
          <div className="row between small" style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--bg-200)' }}>
            <span>Tồn {stock.name}</span>
            <span className="num">{n === o.card_returned ? <span className="strong">{num(stock.qty)} cái</span> : <>{num(stock.qty)} → <span className="strong">{num(stock.qty + n - o.card_returned)} cái</span></>}</span>
          </div>
        )}
        {err && <span className="err" role="alert">{err}</span>}
        <div className="row" style={{ gap: 10 }}>
          <button type="button" className="btn secondary lg grow" onClick={onClose}>Đóng</button>
          <button type="button" className="btn lg grow" disabled={busy || n === o.card_returned} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </div>
    </>
  );
}
