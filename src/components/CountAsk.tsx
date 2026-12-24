import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../lib/app';
import type { CashEntry } from '../lib/cashCount';
import { errorText, supabase } from '../lib/supabase';
import { vnd } from '../lib/format';
import { saleTime } from '../lib/backdate';
import { Icon, Loading, confirmDialog } from './ui';

/** Ô nhắc nền vàng đầu màn Kiểm tiền (KF01, KF07; Tùng 24/12 10:03). Chỉ nhắc, không khóa: có đơn khách chưa trả tiền thật (Tùng 10:07). */
export function CountAsk({ nExpenses, orders, onExpense, onOrders }: {
  nExpenses: number; orders: { cash: number; transfer: number; unpaid: number }; onExpense: () => void; onOrders: () => void;
}) {
  const row = (q: string, v: ReactNode, btn: string, onClick: () => void, top = false) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, ...(top ? { borderTop: '1px solid rgba(0,0,0,.1)', paddingTop: 10 } : {}) }}>
      <b>{q}</b>
      <div className="row between" style={{ gap: 8 }}>{v}<button type="button" className="btn secondary sm" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={onClick}>{btn}</button></div>
    </div>
  );
  const none = !orders.cash && !orders.transfer && !orders.unpaid;
  return (
    <section className="alert warn small" aria-label="Nhắc trước khi đếm tiền"><Icon name="warn" size={20} sw={2} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {row('Bạn đã ghi đủ chi phí chưa?', <span>{nExpenses ? `Đã ghi ${nExpenses} khoản` : 'Chưa ghi khoản nào'}</span>, '+ Khoản chi', onExpense)}
        {row('Bạn đã đánh dấu đủ tiền mặt đã nhận cho từng đơn chưa?', orders.unpaid
          ? <b style={{ color: 'var(--warn)' }}>Còn {orders.unpaid} đơn chưa đánh dấu</b>
          : <span>{none ? 'Chưa có đơn nào' : `${orders.cash} tiền mặt, ${orders.transfer} chuyển khoản`}</span>, orders.unpaid ? 'Đánh dấu' : 'Xem đơn', onOrders, true)}
      </div>
    </section>
  );
}

type Row = { id: string; seq_in_day: number; placed_at: string; backdated?: boolean; total_vnd: number; payment_method: 'cash' | 'transfer' | null; is_gift: boolean; customer_name: string | null; order_lines: { product_id: string; qty: number }[] };

/** Đánh dấu cách nhận tiền ngay trong Kiểm tiền (KF06), không sang Hóa đơn vì thoát màn là phải đếm lại. */
export function MarkOrdersSheet({ outletId, date, nameOf, onChanged, onClose }: { outletId: string; date: string; nameOf: (pid: string) => string; onChanged: () => void; onClose: () => void }) {
  const { bump } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [first, setFirst] = useState<Set<string>>(new Set()); // đơn chưa đánh dấu lúc mở: đánh dấu xong vẫn nằm ở trên để nhìn lại
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; text: string } | null>(null);
  async function load(init = false) {
    const { data, error } = await supabase.from('orders').select('id,seq_in_day,placed_at,backdated,total_vnd,payment_method,is_gift,customer_name,order_lines(product_id,qty)')
      .eq('outlet_id', outletId).eq('business_date', date).eq('status', 'active').order('placed_at');
    if (error) { setErr({ id: '', text: errorText(error) }); return; }
    const xs = (data || []) as unknown as Row[];
    setRows(xs);
    if (init) setFirst(new Set(xs.filter((o) => !o.payment_method && !o.is_gift && o.total_vnd > 0).map((o) => o.id)));
  }
  useEffect(() => { load(true); }, [outletId, date]);
  async function mark(o: Row, k: 'cash' | 'transfer' | 'gift') {
    if (busy || o.payment_method || o.is_gift) return;
    if (k === 'gift' && !(await confirmDialog({ title: 'Đánh dấu đơn tặng?', text: `Đơn ${vnd(o.total_vnd)} sẽ tính 0 đ, hàng vẫn trừ, số đơn giữ nguyên. Sau khi đánh dấu, muốn đổi lại phải vào Sửa đơn.`, ok: 'Đơn tặng', cancel: 'Thôi' }))) return;
    setBusy(o.id); setErr(null);
    const { error } = k === 'gift' ? await supabase.rpc('fn_set_order_gift', { p_order: o.id, p_gift: true }) : await supabase.rpc('fn_set_order_info', { p_order: o.id, p_payment: k });
    setBusy(null);
    if (error) { setErr({ id: o.id, text: errorText(error) }); return; }
    await load(); bump(); onChanged();
  }
  const top = (rows || []).filter((o) => first.has(o.id)), rest = (rows || []).filter((o) => !first.has(o.id));
  const sum = (o: Row) => { const m = new Map<string, number>(); o.order_lines.forEach((l) => m.set(l.product_id, (m.get(l.product_id) || 0) + l.qty)); return [...m].map(([id, q]) => `${nameOf(id)} × ${q}`).join(', '); };
  const way = (o: Row) => (o.is_gift ? 'Đơn tặng' : o.payment_method === 'cash' ? 'Tiền mặt' : o.payment_method === 'transfer' ? 'Chuyển khoản' : 'Chưa đánh dấu');
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="mark-t">
        <div className="row between"><h2 id="mark-t" className="h2">{first.size ? 'Đơn chưa đánh dấu' : 'Đơn trong ngày'}</h2><button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}><Icon name="x" size={22} sw={2} /></button></div>
        <div className="sheet-scroll" style={{ gap: 10 }}>
          {err && !err.id && <span className="err">{err.text}</span>}
          {!rows && !err && <Loading />}
          {top.length > 0 && <span className="small muted">Khách chưa trả tiền thì để nguyên, app không tính đơn đó vào két.</span>}
          {top.map((o) => {
            const on = o.is_gift ? 'gift' : o.payment_method;
            return (
              <div key={o.id} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                <div className="row between small"><span className="muted">{saleTime(o)} · đơn số {o.seq_in_day}{o.customer_name ? ` · ${o.customer_name}` : ''}</span><strong className="num">{vnd(o.total_vnd)}</strong></div>
                <span className="small">{sum(o)}</span>
                <div className="seg3" role="group" aria-label={`Đánh dấu đơn số ${o.seq_in_day}`}>
                  {([['gift', 'Tặng'], ['cash', 'Tiền mặt'], ['transfer', 'C.khoản']] as const).map(([k, l]) => (
                    <button key={k} type="button" aria-pressed={on === k} className={on === k ? 'on' : ''} disabled={busy === o.id || (!!on && on !== k)} onClick={() => mark(o, k)}>{on === k && <Icon name="check" size={15} sw={2.6} />}{l}</button>
                  ))}
                </div>
                {err?.id === o.id && <span className="err">{err.text}</span>}
              </div>
            );
          })}
          {rows && rest.length > 0 && (
            <div style={{ flexShrink: 0 }}>
              {top.length > 0 && <strong className="small">Đơn đã đánh dấu từ trước</strong>}
              {rest.map((o) => (
                <div key={o.id} className="row between small" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ minWidth: 0 }}><span className="muted">{saleTime(o)} · đơn số {o.seq_in_day}</span><br />{sum(o)}</span>
                  <span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><strong className="num">{vnd(o.total_vnd)}</strong><br /><span className="xs muted">{way(o)}</span></span>
                </div>
              ))}
              <span className="xs muted" style={{ display: 'block', paddingTop: 8 }}>Đơn đánh dấu nhầm thì sửa ở màn Hóa đơn. Sang đó là thoát Ghi cuối ngày, quay lại phải đếm lại tiền.</span>
            </div>
          )}
          {rows && !rows.length && <span className="small muted">Ngày này chưa có đơn nào.</span>}
        </div>
        <button type="button" className="btn lg block" onClick={onClose}>Xong, đếm tiền</button>
      </div>
    </>
  );
}

/** Máy chủ không cho lưu vì két đổi sau khi đếm (KF04): nói rõ khoản nào. */
export function RecountCard({ items }: { items: CashEntry[] }) {
  return (
    <section className="card" role="alert" style={{ borderColor: 'var(--danger)' }}>
      <div className="row" style={{ gap: 8, color: 'var(--danger)' }}><Icon name="warn" size={20} sw={2} /><span className="strong">Chưa lưu được, cần đếm lại tiền</span></div>
      <span className="small">{items.length ? 'Sau khi bạn đếm tiền, két này vừa có thay đổi:' : 'Sau khi bạn đếm tiền, két này vừa có khoản ghi thêm hoặc sửa.'}</span>
      {items.map((x) => <div key={x.id} className="row between small" style={{ gap: 8 }}><strong>{x.label}</strong><strong className="num" style={{ whiteSpace: 'nowrap' }}>{x.vnd < 0 ? '−' : '+'} {vnd(Math.abs(x.vnd))}</strong></div>)}
      <span className="small muted">Đếm lại tiền rồi lưu. Các phần khác giữ nguyên, không phải nhập lại.</span>
    </section>
  );
}
