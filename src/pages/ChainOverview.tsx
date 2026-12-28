import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { Empty, Header, Loading, Nav } from '../components/ui';
import { branches, chainNet, chainSales, fetchChain, kitchens, short } from '../lib/chain';
import { attentionIn, fetchAttention, KIND_LABEL } from '../lib/ownerReports';
import { scopeName, useApp } from '../lib/app';
import { fetchShrinkage, lossLabel, shrinkTotals } from '../lib/shrinkage';
import { fetchCashHandovers, isWaiting } from '../lib/cash';
import { fetchNet } from '../lib/profit';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const plus = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const monthEnd = (d: string) => { const t = new Date(`${d.slice(0, 8)}01T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() + 1); t.setUTCDate(0); return t.toISOString().slice(0, 10); };
const weekStart = (d: string) => { const t = new Date(`${d}T00:00:00Z`); const w = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - w); return t.toISOString().slice(0, 10); };
const red = { color: 'var(--danger)', fontWeight: 700 } as const;
const row = (a: React.ReactNode, b: React.ReactNode, strong = false, style?: React.CSSProperties) => (
  <div className={`row between small${strong ? ' strong' : ''}`} style={{ padding: '3px 0' }}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8, ...style }}>{b}</span></div>
);
const mini = (label: string, value: React.ReactNode, style?: React.CSSProperties) => (
  <div style={{ minWidth: 0 }}><div className="xs muted">{label}</div><div className="small strong num" style={style}>{value}</div></div>
);

/**
 * Tổng quan (thiết kế BK01 ngày, BK03 tuần và tháng) theo phạm vi đang chọn (0124, Tùng 09/12 16:26, 16:38):
 * chọn bếp thì là Tổng quan cụm (bếp và các chi nhánh của bếp, doanh thu là tổng các chi nhánh, Tùng 16:47);
 * chọn Cả chuỗi thì mọi cơ sở mình quản lý.
 */
export default function ChainOverview() {
  const { outlet, chain } = useApp();
  return (
    <div className="screen">
      <Header title={chain ? 'Tổng quan chuỗi' : 'Tổng quan cụm'} sub={scopeName(outlet, chain)} back="/bao-cao" />
      <main className="main no-nav"><OverviewBody /></main>
    </div>
  );
}

/** Trang chủ khi chọn "Cả chuỗi" ở thanh chọn cơ sở (thiết kế BK19) */
export function ChainHome() {
  const { scopeOutlets } = useApp();
  const nb = scopeOutlets.filter((o) => o.model !== 'KITCHEN').length;
  const nk = scopeOutlets.length - nb;
  return (
    <div className="screen">
      <Header title="Tổng quan · Cả chuỗi" sub={`${nb} chi nhánh${nk ? ` + ${nk > 1 ? `${nk} bếp` : 'bếp'}` : ''}`}
        right={<Link to="/co-so" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Đổi ▾</Link>} />
      <main className="main"><OverviewBody /></main>
      <Nav />
    </div>
  );
}

/** Phần thân của Tổng quan; tab Báo cáo của bếp và của Cả chuỗi nhúng thẳng phần này */
export function OverviewBody() {
  const { chain, scopeId, viewIds } = useApp();
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');
  const [date, setDate] = useState(vnToday());
  const from = period === 'day' ? date : period === 'week' ? weekStart(date) : monthStart(date);
  const to = period === 'day' ? date : period === 'week' ? plus(weekStart(date), 6) : monthEnd(date);
  const label = period === 'day' ? ddmm(date) : period === 'week' ? `Tuần ${ddmm(from)}–${ddmm(to)}` : `Tháng ${date.slice(5, 7)}/${date.slice(0, 4)}`;
  const { data, loading, error } = useLoad(async () => {
    const [c, sh, cash, att] = await Promise.all([fetchChain(from, to, scopeId), fetchShrinkage(from, to, scopeId), fetchCashHandovers(null, vnToday(-45)),
      period === 'day' ? fetchAttention(date).then((x) => attentionIn(x.items, viewIds)) : Promise.resolve([])]);
    const nets = period === 'day' ? {} : Object.fromEntries(await Promise.all(c.outlets.map(async (o) => [o.id, await fetchNet(o.id, from, to)] as const)));
    return { c, sh, waiting: cash.filter((h) => isWaiting(h) && viewIds.includes(h.outlet_id)), att, nets };
  }, [from, to, period, scopeId, viewIds.join(',')]);
  const s = data ? chainSales(data.c) : null;
  const b = data ? branches(data.c) : [];
  const k = data ? kitchens(data.c) : [];
  const step = period === 'day' ? 1 : period === 'week' ? 7 : 30;
  return (
      <>
        <div className="seg">{(['day', 'week', 'month'] as const).map((p) => <button key={p} type="button" className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'day' ? 'Ngày' : p === 'week' ? 'Tuần' : 'Tháng'}</button>)}</div>
        <div className="row between">
          <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} aria-label="Kỳ trước" onClick={() => setDate(plus(date, -step))}>‹</button>
          <strong className="small">{label}</strong>
          <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} aria-label="Kỳ sau" disabled={to >= vnToday()} onClick={() => setDate(plus(date, step))}>›</button>
        </div>
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được tổng quan" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data || !s ? null
          : !data.c.outlets.length ? <Empty icon="chart" title="Bạn chưa là chủ cơ sở nào" text="Tổng quan chuỗi dành cho chủ cơ sở và admin." /> : period === 'day' ? (
          <>
            {data.att.length > 0 && (
              <section className="card tight">
                <div className="row between" style={{ padding: '8px 0 2px' }}><span className="strong">Cần xử lý <span className="badge danger">{data.att.length}</span></span><Link to="/bao-cao/can-xu-ly" className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem hết ›</Link></div>
                {data.att.slice(0, 3).map((a, n) => (
                  <Link key={n} to={a.link || '/bao-cao/can-xu-ly'} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="xs muted">{KIND_LABEL[a.kind]}</span><span className="small strong">{a.title}</span>{a.sub && <span className="xs muted">{a.sub}</span>}</span>
                    <span className="muted">›</span>
                  </Link>
                ))}
              </section>
            )}
            <section className="card" style={{ display: 'flex', flexDirection: 'row', gap: 12 }}>
              <div style={{ flex: 1 }}><div className="xs muted">Doanh thu</div><div className="strong" style={{ fontSize: 22 }}>{short(s.revenue)}</div>{s.vsPrev !== null && <div className="xs muted">{s.vsPrev >= 0 ? '+' : '−'}{Math.abs(s.vsPrev)}% so với kỳ trước</div>}</div>
              <div style={{ flex: 1 }}><div className="xs muted">Tổng số ly</div><div className="strong" style={{ fontSize: 22 }}>{s.parts + s.gift}</div><div className="xs muted">{s.parts} bán · {s.gift} tặng · {s.waste} hủy</div></div>
            </section>
            <span className="small strong muted">Theo cơ sở</span>
            {b.map((o) => (
              <section key={o.id} className="card">
                <div className="row between"><span className="strong">{o.name}</span>
                  {o.ended_at ? <Link to={`/bao-cao-ngay?o=${o.id}&d=${date}`} className="small strong" style={{ color: 'var(--ink-brand)' }}>Báo cáo {timeHM(o.ended_at)} ›</Link> : <span className="small muted">Chưa ghi cuối ngày</span>}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 6 }}>
                  {mini('Doanh thu', short(o.revenue))}{mini('Ly', o.parts)}{mini('Lãi gộp', short(o.revenue - o.cogs))}
                  {mini('Két', !o.ended ? '–' : o.cash_diff ? short(o.cash_diff) : 'khớp', o.cash_diff < 0 ? red : undefined)}
                </div>
                <div className="xs muted" style={{ marginTop: 6 }}>Kho: <span style={o.weigh_over || o.cup_short ? red : undefined}>{[o.weigh_over ? `${o.weigh_over} vượt mức` : '', o.cup_short ? `thiếu ${o.cup_short} ly` : ''].filter(Boolean).join(', ') || 'khớp'}</span> · Công: <span style={o.late_in || !o.checked_in ? red : undefined}>{!o.checked_in ? 'chưa ai chấm' : o.late_in ? `${o.late_in} vào trễ` : 'đúng giờ'}</span></div>
              </section>
            ))}
            {k.map((o) => (
              <section key={o.id} className="card">
                <div className="row between"><span className="strong">{o.name}</span><Link to="/bao-cao/bep" className="small strong" style={{ color: 'var(--ink-brand)' }}>Báo cáo bếp ›</Link></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 6 }}>
                  {mini('Giao hôm nay', o.deliveries)}{mini('Chờ nhận', `${o.to_receive} phiếu`, o.to_receive ? { color: 'var(--warn)' } : undefined)}
                  {mini('Hủy', o.waste_vnd ? short(-o.waste_vnd) : '0')}{mini('Kế hoạch', o.plan_at ? `chốt ${ddmm(new Date(new Date(o.plan_at).getTime() + 7 * 3600e3).toISOString().slice(0, 10))}` : 'chưa lập')}
                </div>
              </section>
            ))}
            {data.waiting.length > 0 && (
              <Link to="/tien-mat" className="card list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">Tiền mặt chờ nhận</span>
                  <span className="xs muted">{data.waiting.map((h) => `${h.outlet_name} ${g(h.declared_vnd)}`).join(' · ')}</span></span>
                <span className="strong num">{g(data.waiting.reduce((a, h) => a + h.declared_vnd, 0))}</span><span className="muted">›</span>
              </Link>
            )}
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Lãi gộp ngày</div>
              {row('Doanh thu', g(s.revenue))}{row('Giá vốn hàng đã bán', `− ${g(s.cogs)}`)}
              <div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>{row(`Lãi gộp${s.grossPct !== null ? ` ${s.grossPct}%` : ''}`, g(s.gross), !s.packCost)}</div>
              {s.packCost > 0 && <>{row(`Quà tặng · ${s.packs} phần`, `− ${g(s.packCost)}`)}<div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>{row('Lãi sau quà tặng', g(s.gross - s.packCost), true)}</div></>}
            </section>
            <ShrinkCard sh={data.sh} title="Hao hụt ngày" />
          </>
        ) : (
          <MonthView data={data} s={s} chain={chain} />
        )}
        {data && <span className="xs muted">{b.length} chi nhánh{k.length ? ` + ${k.length > 1 ? `${k.length} bếp` : 'bếp'}` : ''}. Doanh thu là tổng các chi nhánh; bếp không bán.</span>}
      </>
  );
}

function ShrinkCard({ sh, title }: { sh: Awaited<ReturnType<typeof fetchShrinkage>>; title: string }) {
  const t = shrinkTotals(sh);
  return (
    <Link to="/bao-cao/hao-hut" className="card" style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
      <div className="row between"><span className="strong">{title}</span><span className="muted">›</span></div>
      {row('Tặng', lossLabel(t.gift))}{row('Hủy', lossLabel(t.waste))}{row('Chênh lệch khi cân', lossLabel(t.diff))}
      <div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>{row('Cộng', lossLabel(t.total), true)}</div>
    </Link>
  );
}

function MonthView({ data, s, chain }: { data: any; s: ReturnType<typeof chainSales>; chain: boolean }) {
  const [open, setOpen] = useState(false);
  const n = chainNet(data.c, data.nets);
  const b = branches(data.c);
  const days = Math.max(0, ...b.map((o) => o.sell_days));
  const th = { textAlign: 'right' as const, fontWeight: 600, padding: '4px 0 4px 8px' };
  return (
    <>
      <section className="card" style={{ display: 'flex', flexDirection: 'row', gap: 12 }}>
        <div style={{ flex: 1 }}><div className="xs muted">Doanh thu</div><div className="strong" style={{ fontSize: 22 }}>{short(s.revenue)}</div><div className="xs muted">{days} ngày có bán</div></div>
        <div style={{ flex: 1 }}><div className="xs muted">Lãi ròng</div><div className="strong" style={{ fontSize: 22, color: n.net < 0 ? 'var(--danger)' : undefined }}>{short(n.net)}</div>
          {data.c.to >= vnToday() && <div className="xs muted">kỳ chưa hết</div>}</div>
      </section>
      <section className="card" style={{ overflowX: 'auto' }}>
        <div className="strong" style={{ marginBottom: 4 }}>So sánh cơ sở</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, whiteSpace: 'nowrap' }}>
          <thead><tr className="muted"><th style={{ ...th, textAlign: 'left', paddingLeft: 0 }}>Cơ sở</th><th style={th}>D.thu</th><th style={th}>Lãi ròng</th><th style={th}>Ly/ngày</th><th style={th}>Hủy</th><th style={th}>Lệch kho</th><th style={th}>Lệch két</th></tr></thead>
          <tbody>{data.c.outlets.map((o: any) => {
            const r = n.rows.find((x) => x.id === o.id)!;
            const link = o.kitchen ? '/bao-cao/bep' : `/bao-cao-ngay?o=${o.id}`;
            return (
              <tr key={o.id} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={{ padding: '6px 0' }}><Link to={link} style={{ color: 'inherit' }}>{o.kitchen ? 'Bếp' : o.name}</Link></td>
                <td className="num" style={{ textAlign: 'right' }}>{o.kitchen ? '–' : short(o.revenue)}</td>
                <td className="num" style={{ textAlign: 'right', ...(r.net < 0 ? red : {}) }}>{short(r.net)}</td>
                <td className="num" style={{ textAlign: 'right' }}>{o.kitchen || !o.sell_days ? '–' : Math.round(o.parts / o.sell_days)}</td>
                <td className="num" style={{ textAlign: 'right' }}>{o.kitchen ? short(o.waste_vnd) : o.parts ? `${Math.round((o.waste_qty / o.parts) * 100)}%` : '–'}</td>
                <td className="num" style={{ textAlign: 'right' }}>{o.diff_vnd ? short(-o.diff_vnd) : '0'}</td>
                <td className="num" style={{ textAlign: 'right' }}>{o.kitchen ? '–' : o.cash_diff ? short(o.cash_diff) : '0'}</td>
              </tr>
            );
          })}</tbody>
        </table>
        <span className="xs muted">Lệch kho là tiền của phần lệch khi cân, cộng dồn trong kỳ. Bấm một dòng vào báo cáo của cơ sở đó.</span>
      </section>
      <section className="card">
        <div className="row between"><span className="strong">Lãi ròng · {chain ? 'cả chuỗi' : 'cả cụm'}</span><button type="button" className="btn quiet" onClick={() => setOpen(!open)}>{open ? 'Thu gọn' : 'Xem từng dòng'} {open ? '▴' : '▾'}</button></div>
        {row(`Lãi gộp ${b.length} chi nhánh`, g(n.gross))}
        {n.packs > 0 && row(`Quà tặng · ${s.packs} phần`, `− ${g(n.packs)}`)}
        {row('Hao hụt', `− ${g(n.loss)}`)}
        {open && <div style={{ paddingLeft: 12 }} className="muted">{row('Tặng', `− ${g(n.gift)}`)}{row('Hủy', `− ${g(n.waste)}`)}{row('Chênh lệch khi cân', lossLabel(n.diff))}</div>}
        {row(`Vận hành ${b.length} chi nhánh`, `− ${g(n.opexBranch)}`)}
        {kitchens(data.c).length > 0 && row('Vận hành bếp', `− ${g(n.opexKitchen)}`)}
        {row('Khấu hao thiết bị', `− ${g(n.depr)}`)}
        <div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>{row('Lãi ròng', `${n.net < 0 ? '− ' : ''}${g(Math.abs(n.net))}`, true, n.net < 0 ? red : undefined)}</div>
        <span className="xs muted">Bằng lãi ròng các cơ sở cộng lại. Chi phí của bếp đứng riêng, không chia về chi nhánh. Ở đây hao hụt có cả chênh lệch khi cân nên có thể khác màn Doanh thu của từng cơ sở. Chi tiết theo ngày, theo món, tiền mặt xem ở <Link to="/bao-cao">Báo cáo</Link>.</span>
      </section>
      <Link to="/bao-cao/hao-hut" className="card list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Hao hụt theo loại và theo nơi chịu</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Hao hụt ›</span></Link>
    </>
  );
}
