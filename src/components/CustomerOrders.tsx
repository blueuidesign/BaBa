import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { byMonth, orderItems, periodName, periodOf, pickOrders, sumOrders, type CustomerOrder } from '../lib/customers';
import { saleTime } from '../lib/backdate';
import { ddmm, vnd, weekdayLabel } from '../lib/format';
import { Icon } from './ui';

const STEP = 30;
const more = { border: 0, background: 'transparent', padding: '8px 0', color: 'var(--ink-brand)', cursor: 'pointer', textAlign: 'left' } as const;
const Kpi = ({ l, v }: { l: string; v: ReactNode }) => <div className="kpi"><span className="l">{l}</span><span className="v" style={{ whiteSpace: 'nowrap', fontSize: 18 }}>{v}</span></div>;

/**
 * Khách đã mua những đơn nào (0238, thiết kế KQ19–KQ21, Tùng 31/12 21:07).
 * Kỳ (from, to), chi nhánh (cn), đang xem tất cả (tat-ca) nằm trên địa chỉ, nên mở một đơn rồi quay lại vẫn đúng chỗ.
 * here: chi nhánh đang chọn; đơn của chi nhánh khác chưa mở được chi tiết.
 */
export default function CustomerOrders({ name, orders, here }: { name: string; orders: CustomerOrder[]; here: string }) {
  const [sp, setSp] = useSearchParams();
  const [allDishes, setAllDishes] = useState(false);
  const [max, setMax] = useState(STEP);
  const put = (k: string, v: string) => { setMax(STEP); setAllDishes(false); setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true }); };
  const period = periodOf(sp.get('from'), sp.get('to'));
  const cur = sp.get('tat-ca') ? null : period;
  const shops = [...new Map(orders.map((o) => [o.outlet_id, o.outlet])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  const cn = shops.some(([id]) => id === sp.get('cn')) ? sp.get('cn') : null;
  const list = pickOrders(orders, cur, cn);
  const sum = sumOrders(list);
  const dishes = allDishes ? sum.dishes : sum.dishes.slice(0, 3);
  const last = pickOrders(orders, null, cn)[0];
  const label = period ? periodName(period) : '';
  const months = byMonth(list, max);
  const groups = cur ? [{ key: 'ky', name: '', orders: sum.orders, rows: list.slice(0, max) }] : months;
  const title = (g: { name: string; orders: number }) => (cur ? `${g.orders} đơn · ${label}` : `${g.name} · ${g.orders} đơn`);

  return (
    <>
      {period && (
        <div className="seg" role="group" aria-label="Khoảng thời gian" style={{ flexShrink: 0 }}>
          <button type="button" className={cur ? 'on' : ''} aria-pressed={!!cur} onClick={() => put('tat-ca', '')}>{label}</button>
          <button type="button" className={cur ? '' : 'on'} aria-pressed={!cur} onClick={() => put('tat-ca', '1')}>Từ trước tới nay</button>
        </div>
      )}
      {shops.length > 1 && (
        <div className="chips" style={{ flexShrink: 0 }}>
          {[['', `Cả ${shops.length} chi nhánh`], ...shops].map(([id, l]) => <button key={id} type="button" className={`chip sm ${(cn || '') === id ? 'on' : ''}`} style={{ whiteSpace: 'nowrap' }} aria-pressed={(cn || '') === id} onClick={() => put('cn', id)}>{l}</button>)}
        </div>
      )}
      {list.length === 0 ? (
        <section className="card" style={{ alignItems: 'center', textAlign: 'center', padding: '28px 16px' }}>
          <span className="ico-box"><Icon name="cart" size={20} /></span>
          <span className="strong">{cur && last ? `${label} chưa có đơn nào` : 'Khách chưa có đơn nào'}</span>
          <span className="small muted">{cur && last ? `Đơn gần nhất của khách là ngày ${ddmm(last.business_date)}, ở ${last.outlet}.` : 'Chọn khách này lúc lưu đơn thì đơn sẽ hiện ở đây.'}</span>
          {cur && last && <button type="button" className="btn secondary" onClick={() => put('tat-ca', '1')}>Xem từ trước tới nay</button>}
        </section>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.6fr', gap: 8 }}>
            <Kpi l="Đơn" v={sum.orders} /><Kpi l="Phần" v={sum.parts} /><Kpi l="Tổng tiền" v={vnd(sum.vnd)} />
          </div>
          {sum.dishes.length > 0 && (
            <section className="card">
              <div className="h2">Món đã mua</div>
              {dishes.map((d) => <div key={d.name} className="row between small" style={{ gap: 8 }}><span>{d.name} <span className="muted">· {d.note}</span></span><strong className="num">{d.qty}</strong></div>)}
              {sum.dishes.length > 3 && <button type="button" className="small strong" style={more} onClick={() => setAllDishes((v) => !v)}>{allDishes ? 'Thu gọn' : `Xem thêm ${sum.dishes.length - 3} món`}</button>}
            </section>
          )}
          {groups.map((g) => (
            <section key={g.key} className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>{title(g)}</div>
              {g.rows.map((o) => {
                const sub = [shops.length > 1 && !cn && o.outlet, o.customer_name && o.customer_name !== name && `ghi tên “${o.customer_name}”`, o.is_gift ? 'đơn tặng, không tính vào số trên' : o.discount_vnd > 0 && `đã giảm ${vnd(o.discount_vnd)}`].filter(Boolean).join(' · ');
                const body = (
                  <>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span className="small strong">{weekdayLabel(o.business_date)} <span className="muted" style={{ fontWeight: 400 }}>· {saleTime(o)}</span></span>
                      <span className="small">{orderItems(o)}</span>
                      {sub && <span className="xs muted">{sub[0].toUpperCase() + sub.slice(1)}</span>}
                    </span>
                    <span className="num small strong" style={{ whiteSpace: 'nowrap' }}>{vnd(o.total_vnd)}</span>
                  </>
                );
                return o.outlet_id === here
                  ? <Link key={o.id} to={`/bao-cao/don/${o.id}`} className="list-row" style={{ gap: 8 }}>{body}<Icon name="chev" size={18} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} /></Link>
                  : <div key={o.id} className="list-row" style={{ gap: 8 }}>{body}<span style={{ width: 18 }} /></div>;
              })}
            </section>
          ))}
          {list.length > max && <button type="button" className="btn secondary block" onClick={() => setMax((n) => n + STEP)}>Xem thêm {Math.min(STEP, list.length - max)} đơn</button>}
          {list.some((o) => o.outlet_id !== here) && <p className="xs muted">Muốn mở chi tiết đơn của chi nhánh khác thì chọn chi nhánh đó ở Trang chủ trước.</p>}
        </>
      )}
    </>
  );
}
