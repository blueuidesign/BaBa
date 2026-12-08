import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { vnToday } from '../lib/format';
import { Empty, Header, Loading, Stepper } from '../components/ui';
import { cupsOf, defaultCups, fetchDeliveryPlan, outletDeliver, planTotals, type PlanCups } from '../lib/deliveryPlan';
import { qtyLabel } from '../lib/transfers';

/** Kế hoạch giao của bếp (thiết kế BC02, BC03): nhập số ly từng món cho từng chi nhánh, app ra gam cần giao và cần nấu, rồi lập phiếu giao điền sẵn. */
export default function DeliveryPlan() {
  const { outlet } = useApp();
  const nav = useNavigate();
  const [cups, setCups] = useState<PlanCups>({});
  const [tab, setTab] = useState<string>('');
  const { data: plan, loading, error } = useLoad((oid) => fetchDeliveryPlan(oid), []);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Kế hoạch giao" sub={outlet.name} back="/tai-khoan" />
        <main className="main no-nav">
          <Empty icon="truck" title="Kế hoạch giao chỉ lập ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}>
            <Link to="/co-so" className="btn secondary">Đổi cơ sở</Link>
          </Empty>
        </main>
      </div>
    );

  const outlets = plan?.outlets || [];
  const cur = outlets.find((o) => o.id === tab) || outlets[0] || null;
  const totals = plan ? planTotals(plan, cups) : [];
  const nameOf = (id: string) => plan?.ingredients.find((i) => i.ingredient_id === id)?.name || '';
  const give = plan && cur ? outletDeliver(plan, cups, cur) : {};

  return (
    <div className="screen">
      <Header title="Kế hoạch giao" sub={outlet.name} back="/tai-khoan" />
      <main className="main no-nav">
        {loading && !plan ? <Loading /> : error && !plan ? (
          <Empty icon="warn" title="Chưa tải được kế hoạch" text="Kiểm tra mạng rồi mở lại màn này." />
        ) : !plan || !cur ? (
          <Empty icon="truck" title="Chưa có chi nhánh nào dùng bếp" text="Kế hoạch giao tính cho các chi nhánh bán đồ bếp nấu. Hiện chưa chi nhánh nào được bật." />
        ) : (
          <>
            <span className="small muted">Mỗi món mặc định {plan.cups_per_day} ly × {plan.days} ngày = {defaultCups(plan)} ly. Sửa số ly theo sức bán; app tính ra gam cần giao và cần nấu. Kế hoạch không lưu và không đụng sổ kho.</span>
            {outlets.length > 1 && (
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {outlets.map((o) => <button key={o.id} type="button" className={`chip ${cur.id === o.id ? 'on' : ''}`} onClick={() => setTab(o.id)}>{o.name}</button>)}
              </div>
            )}
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Số ly cho {cur.name}</div>
              {cur.products.map((p) => (
                <div key={p.product_id} className="list-row">
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{p.name}</span>
                    <span className="xs muted">Đã bán {p.sold_recent} ly trong {plan.days} ngày qua</span>
                  </span>
                  <Stepper label={`Số ly ${p.name}`} value={cupsOf(plan, cups, cur.id, p.product_id)} editable
                    onChange={(v) => setCups({ ...cups, [cur.id]: { ...cups[cur.id], [p.product_id]: v } })} />
                </div>
              ))}
              {!cur.products.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chi nhánh này chưa bật món nào có nguyên liệu do bếp nấu.</span>}
            </section>
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Cần giao cho {cur.name}</div>
              {Object.entries(give).map(([id, g]) => (
                <div key={id} className="list-row">
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{nameOf(id)} (đã nấu)</span>
                    <span className="xs muted" style={(cur.stock[id] || 0) < 0 ? { color: 'var(--danger)' } : undefined}>Chi nhánh còn {qtyLabel(Math.round(cur.stock[id] || 0), 'g')} trên sổ</span>
                  </span>
                  <strong className="num">{qtyLabel(g, 'g')}</strong>
                </div>
              ))}
              {!Object.keys(give).length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chi nhánh còn đủ cho số ly đã nhập, chưa cần giao thêm.</span>}
            </section>
            {Object.keys(give).length > 0 && (
              <button type="button" className="btn lg block"
                onClick={() => nav('/giao-hang/moi', { state: { to: cur.id, qty: Object.fromEntries(Object.entries(give).map(([id, g]) => [id, String(g)])), cookedOn: vnToday() } })}>
                Lập phiếu giao cho {cur.name}
              </button>
            )}
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Cần nấu · cả {outlets.length} chi nhánh</div>
              {totals.map((t) => (
                <div key={t.ingredient_id} className="list-row">
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{t.name}</span>
                    <span className="xs muted">Cần giao {qtyLabel(t.deliver, 'g')} · bếp có sẵn đã nấu {qtyLabel(Math.round(t.kitchen_cooked), 'g')} · hạt gốc còn <span style={t.kitchen_raw < t.cook ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>{qtyLabel(Math.round(t.kitchen_raw), 'g')}</span></span>
                  </span>
                  <strong className="num" style={{ color: t.cook > 0 ? undefined : 'var(--ok)' }}>{t.cook > 0 ? `nấu ${qtyLabel(t.cook, 'g')}` : 'đủ'}</strong>
                </div>
              ))}
              {!totals.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chưa cần nấu gì cho số ly đã nhập.</span>}
              <span className="xs muted" style={{ display: 'block', padding: '8px 0' }}>Lượng cần nấu ghi theo gam đã nấu. Hạt gốc tạm tính 1:1; khi bếp ghi đủ mẻ nấu thì có tỷ lệ thật ở màn Mẻ nấu.</span>
            </section>
            <Link to="/bep/me-nau" className="btn secondary block" style={{ textDecoration: 'none' }}>Sang Mẻ nấu</Link>
          </>
        )}
      </main>
    </div>
  );
}
