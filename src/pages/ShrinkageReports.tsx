import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLoad } from '../lib/data';
import { scopeName, useApp } from '../lib/app';
import { ddmm, vnToday } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { DIFF_LABEL, fetchShrinkage, fetchStockValue, GROUP_LABEL, lossLabel, shrinkTotals } from '../lib/shrinkage';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const plus = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const monthEnd = (d: string) => { const t = new Date(`${d.slice(0, 8)}01T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() + 1); t.setUTCDate(0); return t.toISOString().slice(0, 10); };
const weekStart = (d: string) => { const t = new Date(`${d}T00:00:00Z`); const w = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - w); return t.toISOString().slice(0, 10); };
const row = (a: React.ReactNode, b: React.ReactNode, strong = false) => (
  <div className={`row between small${strong ? ' strong' : ''}`} style={{ padding: '3px 0' }}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8 }}>{b}</span></div>
);
const COLORS = { gift: '#6C8FB8', waste: '#D08A3C', diff: '#C0392B' };

/** Hao hụt (thiết kế BK07): tặng, hủy, chênh lệch khi cân của các cơ sở mình quản lý. Lệch tiền két và chênh tỷ lệ nấu xem riêng. */
export function ShrinkageReport() {
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('month');
  const [date, setDate] = useState(vnToday());
  const from = period === 'day' ? date : period === 'week' ? weekStart(date) : monthStart(date);
  const to = period === 'day' ? date : period === 'week' ? plus(weekStart(date), 6) : monthEnd(date);
  const { outlet, chain, scopeId } = useApp();
  const { data, loading, error } = useLoad(() => fetchShrinkage(from, to, scopeId), [from, to, scopeId]);
  const label = period === 'day' ? ddmm(date) : period === 'week' ? `Tuần ${ddmm(from)}–${ddmm(to)}` : `Tháng ${date.slice(5, 7)}/${date.slice(0, 4)}`;
  const t = data ? shrinkTotals(data) : null;
  const max = t ? Math.max(t.gift, t.waste, t.diff, 1) : 1;
  return (
    <div className="screen">
      <Header title="Hao hụt" sub={`${scopeName(outlet, chain)} · ${label}`} back="/bao-cao" />
      <main className="main no-nav">
        <div className="seg">{(['day', 'week', 'month'] as const).map((p) => <button key={p} type="button" className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'day' ? 'Ngày' : p === 'week' ? 'Tuần' : 'Tháng'}</button>)}</div>
        <div className="row between">
          <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} aria-label="Kỳ trước" onClick={() => setDate(plus(date, period === 'day' ? -1 : period === 'week' ? -7 : -30))}>‹</button>
          <strong className="small">{label}</strong>
          <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} aria-label="Kỳ sau" disabled={to >= vnToday()} onClick={() => setDate(plus(date, period === 'day' ? 1 : period === 'week' ? 7 : 30))}>›</button>
        </div>
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được hao hụt" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data || !t ? null : !data.outlets
          ? <Empty icon="chart" title="Bạn chưa là chủ cơ sở nào" text="Hao hụt dành cho chủ cơ sở và admin." /> : (
          <>
            <section className="card">
              {([['gift', 'Tặng', t.gift], ['waste', 'Hủy', t.waste], ['diff', 'Chênh lệch khi cân', t.diff]] as const).map(([k, l, v]) => (
                <div key={k} style={{ padding: '4px 0' }}>
                  {row(l, lossLabel(v))}
                  <div style={{ height: 6, borderRadius: 3, background: 'var(--bg-200)' }}><i style={{ display: 'block', height: 6, borderRadius: 3, width: `${Math.max(0, Math.round((v / max) * 100))}%`, background: COLORS[k] }} /></div>
                </div>
              ))}
              <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 6 }}>{row(`Cộng${t.pct !== null ? ` · ${t.pct.toLocaleString('vi-VN')}% doanh thu` : ''}`, lossLabel(t.total), true)}</div>
              <span className="xs muted">Hủy gồm chai hủy cuối ngày và nguyên liệu, hàng hỏng đã ghi hủy. Tiền theo giá chuẩn; đồ đã nấu tính theo giá hạt khô, tỷ lệ 1:1.</span>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Chênh lệch theo loại</div>
              {data.diff_kinds.length ? data.diff_kinds.map((k) => (
                <div key={k.kind} style={{ padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                  {row(DIFF_LABEL[k.kind]?.label || k.kind, lossLabel(k.vnd))}
                  {(k.by_outlet?.length || DIFF_LABEL[k.kind]?.sub) && <span className="xs muted">{DIFF_LABEL[k.kind]?.sub || k.by_outlet!.map((o) => `${o.name} ${lossLabel(o.vnd).replace(' ', '')}`).join(' · ')}</span>}
                </div>
              )) : <span className="small muted">Kỳ này chưa có lần cân hay kiểm kho nào lệch.</span>}
              {data.diff_kinds.length > 0 && row('Cộng', lossLabel(t.diff), true)}
            </section>
            {data.places.length > 1 && (
              <section className="card">
                <div className="strong" style={{ marginBottom: 4 }}>Chênh lệch theo nơi chịu</div>
                {data.places.map((p) => <div key={p.id}>{row(p.name, lossLabel(p.diff))}</div>)}
              </section>
            )}
            <section className="card tight">
              <div className="xs muted strong" style={{ padding: '4px 0' }}>Xem riêng, không tính vào hao hụt</div>
              <Link to="/bao-cao/can-xu-ly" className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Lệch tiền két</span><span className="small strong num" style={{ color: 'var(--ink-brand)' }}>{lossLabel(-data.cash_diff)} ›</span></Link>
              <Link to="/bao-cao/bep" className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Chênh tỷ lệ nấu ở bếp (do đang đặt 1:1)</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Báo cáo bếp ›</span></Link>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

/** Giá trị hàng tồn (thiết kế BK09): hàng đang có theo giá chuẩn, nằm ở đâu, là hàng gì. Bấm một dòng ra danh sách mặt hàng. */
export function StockValueReport() {
  const [date, setDate] = useState(vnToday());
  const [open, setOpen] = useState<string | null>(null);
  const { outlet, chain, scopeId, canManage } = useApp();
  const { data, loading, error } = useLoad(() => fetchStockValue(date, scopeId), [date, scopeId]);
  const list = (pred: (i: NonNullable<typeof data>['items'][number]) => boolean) => data!.items.filter(pred).slice(0, 40);
  const detail = (key: string, pred: (i: NonNullable<typeof data>['items'][number]) => boolean) => open === key && (
    <div style={{ padding: '2px 0 8px 12px' }}>
      {list(pred).map((i, n) => <div key={n} className="row between xs muted"><span>{i.name} · {g(i.qty)} {i.unit === 'cai' ? 'cái' : i.unit}</span><span className="num">{g(i.vnd)}</span></div>)}
    </div>
  );
  const line = (key: string, label: string, vnd: number) => (
    <button type="button" className="row between small" style={{ width: '100%', padding: '6px 0', background: 'none', border: 0, color: 'inherit', textAlign: 'left' }} onClick={() => setOpen(open === key ? null : key)}>
      <span>{label}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{g(vnd)} <span className="muted">{open === key ? '▴' : '▾'}</span></span>
    </button>
  );
  return (
    <div className="screen">
      <Header title="Giá trị hàng tồn" sub={`${scopeName(outlet, chain)} · cuối ngày ${ddmm(date)}`} back="/bao-cao" />
      <main className="main no-nav">
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="Ngày trước" onClick={() => setDate(plus(date, -1))}>‹</button>
          <span className="chip on">Cuối ngày {ddmm(date)}</span>
          <button type="button" className="chip" aria-label="Ngày sau" disabled={date >= vnToday()} onClick={() => setDate(plus(date, 1))}>›</button>
          {date !== vnToday() && <button type="button" className="chip" onClick={() => setDate(vnToday())}>Hôm nay</button>}
        </div>
        {!canManage ? <Empty icon="warn" title="Chỉ chủ cơ sở xem được" text="Giá trị hàng tồn có giá vốn nên nhân viên không xem. Số lượng từng loại xem ở Tồn kho."><Link to="/kho" className="btn secondary">Mở Tồn kho</Link></Empty> : loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được giá trị hàng tồn" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data ? null : (
          <>
            <section className="card">
              <span className="small muted">Tổng hàng đang có, theo giá chuẩn</span>
              <div style={{ fontSize: 26, fontWeight: 700 }} className="num">{g(data.total)} đ</div>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 2 }}>Hàng nằm ở đâu</div>
              {data.places.map((p) => <div key={p.id || 'transit'}>{line(`p:${p.id}`, p.name, p.vnd)}{detail(`p:${p.id}`, (i) => i.outlet_id === p.id)}</div>)}
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 2 }}>Là hàng gì</div>
              {data.groups.map((x) => <div key={x.grp}>{line(`g:${x.grp}`, GROUP_LABEL[x.grp] || x.grp, x.vnd)}{detail(`g:${x.grp}`, (i) => i.grp === x.grp)}</div>)}
              <div style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 4 }}>{row('Cộng', g(data.total), true)}</div>
              <span className="xs muted">Đồ đã nấu và đồ cấp đông tính theo giá hạt khô, tỷ lệ 1:1. Sổ âm tính là 0. Bấm một dòng ra danh sách mặt hàng.{data.no_price ? ` ${data.no_price} mặt hàng chưa có giá chuẩn nên chưa tính tiền.` : ''}</span>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
