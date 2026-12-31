import { DayOdd, DayOps } from '../components/DayOps';
import { useMemo, useState, useEffect, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { OwnerReportLinks } from './OwnerReports';
import { OverviewBody } from './ChainOverview';
import { OutletOverride, scopeName, useApp } from '../lib/app';
import { GROUP_COLOR, monthLabel } from '../lib/reports';
import { addDays, addMonths, rangeOf, type Range } from '../lib/period';
import UnpaidOrders from '../components/UnpaidOrders';
import { GiftCostLine, GiftPackReport } from '../components/GiftPack';
import { CoolBagLine, CoolBagReport } from '../components/Bags';
import TopCustomers from './TopCustomers';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, num, vnd, vndShort, vnToday } from '../lib/format';
import { BellLink, DateRange, Header, Icon, Loading, Nav } from '../components/ui';
import { ReportTabs } from '../components/ReportTabs';
import { daysInMonth, fetchNet, fetchProfit, netOfMonth, pct, reportProductId, sumNet } from '../lib/profit';

type Mode = 'revenue' | 'profit' | 'bottles';

type Day = { key: string; revenue: number; sold: number; gift: number; waste: number };

const BAR_H = 116;

/**
 * Tab Báo cáo. Đang chọn bếp hoặc Cả chuỗi (Tùng 09/12 16:26, 16:38, 16:47): mở đầu là phần tổng của cụm hoặc chuỗi
 * (doanh thu là tổng các chi nhánh), kèm hàng chọn chi nhánh để xem báo cáo của từng chi nhánh ngay tại đây.
 */
export default function Revenue() {
  const { outlet, chain, canManage, scopeOutlets } = useApp();
  const [sp, setSp] = useSearchParams();
  if (!outlet) return null;
  if (!canManage || (!chain && outlet.model !== 'KITCHEN')) return <RevenueInner />;
  const shops = scopeOutlets.filter((o) => o.model !== 'KITCHEN');
  const cn = shops.some((o) => o.id === sp.get('cn')) ? sp.get('cn') : null;
  const go = (id: string | null) => { const p = new URLSearchParams(sp); if (id) p.set('cn', id); else p.delete('cn'); setSp(p, { replace: true }); };
  const chips = shops.length > 0 && (
    <div className="chips" role="group" aria-label="Chọn chi nhánh">
      <button type="button" className={`chip ${!cn ? 'on' : ''}`} onClick={() => go(null)}>{chain ? 'Cả chuỗi' : 'Cả cụm'}</button>
      {shops.map((o) => <button key={o.id} type="button" className={`chip ${cn === o.id ? 'on' : ''}`} onClick={() => go(o.id)}>{o.name}</button>)}
    </div>
  );
  if (cn) return <OutletOverride id={cn}><RevenueInner chips={chips} /></OutletOverride>;
  return (
    <div className="screen">
      <Header title="Báo cáo" sub={scopeName(outlet, chain)} right={<BellLink />} />
      <main className="main">
        {chips}
        <OverviewBody />
        <OwnerReportLinks />
      </main>
      <Nav />
    </div>
  );
}

function RevenueInner({ chips }: { chips?: ReactNode }) {
  const { outlet, catalog, canManage, viewing, selectOutlet } = useApp();
  const thisMonth = vnToday().slice(0, 7) + '-01';
  const [sp, setSp] = useSearchParams();
  const ky = sp.get('ky');
  const [range, setRange] = useState<Range>(ky === 'week' || ky === 'month' || ky === 'all' ? ky : 'day');
  // Nhân viên chỉ xem Ngày, Tuần (Tùng 17/11 08:44): mở bằng ?ky=month hoặc quyền tải chậm thì đưa về Ngày
  useEffect(() => { if (!canManage && (range === 'month' || range === 'all')) setRange('day'); }, [canManage, range]);
  const [off, setOff] = useState(() => (ky ? Math.min(0, Math.trunc(Number(sp.get('off')) || 0)) : 0));
  // Ghi kỳ đang xem lên địa chỉ để mở đơn rồi quay lại vẫn đúng kỳ
  useEffect(() => {
    setSp((old) => {
      const p = new URLSearchParams(old);
      if (range === 'day' && off === 0) { p.delete('ky'); p.delete('off'); } else { p.set('ky', range); if (off) p.set('off', String(off)); else p.delete('off'); }
      return p;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, off]);
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('revenue');
  // Toàn bộ: lọc từ ngày đến ngày (cả hai đầu đều tính)
  const [cust, setCust] = useState<{ f: string; t: string } | null>(null);

  // Tháng đầu tiên có số liệu (kể cả số nhập tay tháng cũ) để làm khung cho tab Tất cả
  const { data: span } = useLoad(async (oid) => {
    const [pnl, sales, last] = await Promise.all([
      canManage ? supabase.from('v_monthly_pnl').select('month').eq('outlet_id', oid).order('month').limit(1) : Promise.resolve({ data: [] as any[] }),
      supabase.from('v_daily_sales').select('business_date').eq('outlet_id', oid).order('business_date').limit(1),
      supabase.from('v_daily_sales').select('business_date').eq('outlet_id', oid).order('business_date', { ascending: false }).limit(1)
    ]);
    const a = (pnl.data || [])[0]?.month as string | undefined;
    const b = (sales.data || [])[0]?.business_date as string | undefined;
    const cands = [a, b && `${b.slice(0, 7)}-01`].filter(Boolean) as string[];
    const firstDates = [a, b].filter(Boolean) as string[];
    return {
      month: cands.length ? cands.sort()[0] : thisMonth,
      first: firstDates.length ? firstDates.sort()[0] : vnToday(),
      last: ((last.data || [])[0]?.business_date as string | undefined) || vnToday()
    };
  });
  const firstMonth = span?.month;
  // Ngày đầu và ngày cuối có dữ liệu: giá trị điền sẵn của ô Từ ngày – Đến ngày
  const dataFirst = span?.first || vnToday();
  const dataLast = span?.last || vnToday();
  const base = rangeOf(range, off, firstMonth || thisMonth);
  const custOn = range === 'all' && !!cust && cust.f <= cust.t;
  const from = custOn ? cust!.f : base[0];
  const to = custOn ? addDays(cust!.t, 1) : base[1];
  const [pFrom, pTo, rangeLabel] = [base[2], base[3], custOn ? `${ddmm(cust!.f)} – ${ddmm(cust!.t)}` : base[4]];
  const custDays = custOn ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) : 0;

  const { data } = useLoad(
    async (oid) => {
      const [days, prods, prev, closes, pnlQ, extra, pays, ends] = await Promise.all([
        supabase.from('v_daily_sales').select('*').eq('outlet_id', oid).gte('business_date', from).lt('business_date', to).order('business_date'),
        supabase.from('v_sales_by_product').select('*').eq('outlet_id', oid).gte('business_date', from).lt('business_date', to),
        pFrom ? supabase.from('v_daily_sales').select('revenue_vnd').eq('outlet_id', oid).gte('business_date', pFrom).lt('business_date', pTo!) : Promise.resolve({ data: [] as any[] }),
        supabase.from('day_closes').select('business_date,waste_total,gift_total,day_close_lines(cooked_qty,carried_qty),day_close_wastes(product_id,qty)').eq('outlet_id', oid).eq('is_current', true).gte('business_date', from).lt('business_date', to),
        // Lãi lỗ theo nhóm chi phí (view 0022). Toàn bộ: lấy từ ngày đầu
        canManage ? supabase.from('v_daily_pnl_groups').select('*').eq('outlet_id', oid).gte('business_date', range === 'all' && !custOn ? '2000-01-01' : from).lt('business_date', to) : Promise.resolve({ data: [] as any[] }),
        // Đơn có giảm giá hoặc nhập từ Knote trong kỳ
        supabase.from('orders').select('discount_vnd,source').eq('outlet_id', oid).eq('status', 'active').gte('business_date', from).lt('business_date', to).or('discount_vnd.gt.0,source.eq.import'),
        supabase.from('v_daily_payments').select('business_date,payment_method,revenue_vnd,orders_count').eq('outlet_id', oid).gte('business_date', from).lt('business_date', to),
        supabase.from('day_ends').select('business_date,waste_total,left_total,day_end_lines(product_id,waste_qty)').eq('outlet_id', oid).eq('status', 'active').gte('business_date', from).lt('business_date', to)
      ]);
      const rows = (pnlQ.data || []) as any[];
      const sum = (k: string) => rows.reduce((s: number, r: any) => s + (r[k] || 0), 0);
      const pnl = {
        revenue: sum('revenue_vnd'), nguyen_lieu: sum('nguyen_lieu'), vat_tu: sum('vat_tu'), van_hanh: sum('van_hanh'), dau_tu: sum('dau_tu'),
        has_historical: rows.some((r: any) => r.has_historical)
      };
      const ex = (extra.data || []) as any[];
      return {
        days: (days.data || []) as any[], prods: (prods.data || []) as any[], prevRev: (prev.data || []).reduce((s: number, r: any) => s + r.revenue_vnd, 0),
        closes: [
          ...((closes.data || []) as any[]),
          // Ghi cuối ngày kiểu mới (từ 17/11): đưa về cùng dạng với bản đối chiếu cũ
          ...((ends.data || []) as any[]).map((e) => ({
            business_date: e.business_date, waste_total: e.waste_total, gift_total: 0, day_close_lines: [], end_avail: e.waste_total + e.left_total,
            day_close_wastes: (e.day_end_lines || []).filter((l: any) => l.waste_qty > 0).map((l: any) => ({ product_id: l.product_id, qty: l.waste_qty }))
          }))
        ], pnl, pnlRows: rows, pays: (pays.data || []) as any[],
        discount: ex.reduce((s, o) => s + (o.discount_vnd || 0), 0), knoteOrders: ex.filter((o) => o.source === 'import').length
      };
    },
    [range, from, to]
  );

  // Lãi gộp (ngày, tuần, khoảng ngày tự chọn) và lãi ròng theo tháng (tháng, toàn bộ). Chỉ chủ cơ sở xem được.
  const lastDay = addDays(to, -1);
  const netMode = (range === 'month' || range === 'all') && !custOn;
  const { data: prof } = useLoad(
    async (oid) => {
      if (!canManage) return null;
      const [g, n] = await Promise.all([fetchProfit(oid, from, lastDay), netMode ? fetchNet(oid, from, lastDay) : Promise.resolve(null)]);
      return { g, n };
    },
    [range, from, to, canManage]
  );

  // Ngày mở ở màn Các đơn trong ngày: tab Ngày, hoặc ngày đang bấm chọn trên biểu đồ; không thì ngày cuối có dữ liệu
  const listDay = range === 'day' ? from : picked && !(range === 'all' && (!custOn || custDays > 62)) ? picked : dataLast;

  // Gom theo ngày (tháng) hoặc theo tháng (tab Tất cả): đã bán, tặng, hủy, doanh thu
  const byMonth = range === 'all' && (!custOn || custDays > 62);
  const series = useMemo(() => {
    const keyOf = (d: string) => (byMonth ? d.slice(0, 7) + '-01' : d);
    const m = new Map<string, Day>();
    const get = (k: string) => m.get(k) || (m.set(k, { key: k, revenue: 0, sold: 0, gift: 0, waste: 0 }), m.get(k)!);
    (data?.days || []).forEach((d) => {
      const x = get(keyOf(d.business_date));
      x.revenue += d.revenue_vnd;
      x.sold += d.bottles - d.gift_bottles;
      x.gift += d.gift_bottles;
    });
    (data?.closes || []).forEach((c) => {
      const x = get(keyOf(c.business_date));
      x.gift += c.gift_total;
      x.waste += c.waste_total;
    });
    // Toàn bộ: doanh thu tháng lấy từ lãi lỗ theo ngày để gồm cả số nhập tay tháng cũ
    if (byMonth && data?.pnlRows.length) {
      const mrev = new Map<string, number>();
      data.pnlRows.forEach((p: any) => mrev.set(keyOf(p.business_date), (mrev.get(keyOf(p.business_date)) || 0) + p.revenue_vnd));
      mrev.forEach((v, k) => (get(k).revenue = v));
    }
    return m;
  }, [data, byMonth]);

  const view = useMemo(() => {
    if (!data) return null;
    const rows = [...series.values()].filter((r) => !picked || r.key === picked);
    const revenue = rows.reduce((s, r) => s + r.revenue, 0);
    const sold = rows.reduce((s, r) => s + r.sold, 0);
    const gift = rows.reduce((s, r) => s + r.gift, 0);
    const waste = rows.reduce((s, r) => s + r.waste, 0);
    const inPick = (d: string) => !picked || (byMonth ? d.slice(0, 7) + '-01' === picked : d === picked);
    const closes = data.closes.filter((c) => inPick(c.business_date));
    // Tỉ lệ hủy = chai hủy ÷ (chai nấu + chai tồn qua) của các ngày đã chốt
    const madeAvail = closes.reduce((s: number, c: any) => s + (c.day_close_lines || []).reduce((t: number, l: any) => t + l.cooked_qty + l.carried_qty, 0), 0);
    const salesDays = data.days.filter((d) => inPick(d.business_date));
    // Ngày ghi cuối ngày kiểu mới không có số nấu: số chai có trong ngày = bán + hủy + tồn
    const soldOn = new Map(data.days.map((d) => [d.business_date, d.bottles] as [string, number]));
    const endAvail = closes.reduce((s: number, c: any) => s + (c.end_avail != null ? c.end_avail + (soldOn.get(c.business_date) || 0) : 0), 0);
    const catchup = salesDays.reduce((s, d) => s + d.catchup_bottles, 0);
    const byProduct = new Map<string, { qty: number; rev: number }>();
    data.prods.filter((r) => inPick(r.business_date)).forEach((r) => {
      const pid = reportProductId(catalog?.allProducts, r.product_id);
      const x = byProduct.get(pid) || { qty: 0, rev: 0 };
      x.qty += r.qty;
      x.rev += r.revenue_vnd;
      byProduct.set(pid, x);
    });
    const ranked = [...byProduct.entries()].sort((a, b) => b[1].rev - a[1].rev);
    const wasteBy = new Map<string, number>();
    closes.forEach((c: any) => (c.day_close_wastes || []).forEach((w: any) => {
      const pid = reportProductId(catalog?.allProducts, w.product_id);
      wasteBy.set(pid, (wasteBy.get(pid) || 0) + w.qty);
    }));
    const wasteRank = [...wasteBy.entries()].sort((a, b) => b[1] - a[1]);
    const pay = { cash: 0, transfer: 0, unknown: 0, nCash: 0, nTransfer: 0, nUnknown: 0 };
    data.pays.filter((r) => inPick(r.business_date)).forEach((r) => {
      if (r.payment_method === 'cash') { pay.cash += r.revenue_vnd; pay.nCash += r.orders_count; }
      else if (r.payment_method === 'transfer') { pay.transfer += r.revenue_vnd; pay.nTransfer += r.orders_count; }
      else { pay.unknown += r.revenue_vnd; pay.nUnknown += r.orders_count; }
    });
    return { revenue, sold, gift, waste, total: sold + gift + waste, madeAvail: madeAvail + endAvail, catchup, ranked, nSalesDays: salesDays.length, pay, wasteRank };
  }, [data, series, picked, byMonth, catalog]);

  if (!outlet) return null;
  const staffLimited = !canManage;
  const product = (pid: string) => catalog?.allProducts.find((p) => p.id === pid);

  // Trục ngang: mọi ngày trong tháng, hoặc mọi tháng trong khoảng đã chọn
  const slots: string[] = [];
  if (range !== 'day') {
    if (byMonth) for (let m = from; m < to; m = addMonths(m, 1)) slots.push(m);
    else for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) < to; d.setUTCDate(d.getUTCDate() + 1)) slots.push(d.toISOString().slice(0, 10));
  }
  const val = (r?: Day) => (!r ? 0 : mode === 'bottles' ? r.sold + r.gift + r.waste : r.revenue);
  const label = (k: string) => (byMonth ? monthLabel(k, true) : ddmm(k));
  const delta = data && data.prevRev && !picked && range !== 'all' ? Math.round(((view!.revenue - data.prevRev) / data.prevRev) * 100) : null;
  const activeSlots = slots.filter((s) => {
    const r = series.get(s);
    return r && (r.revenue || r.sold || r.gift || r.waste);
  }).length;
  // Trung bình chai chỉ tính các ngày/tháng có bán (tháng nhập tay từ sổ cũ chỉ có tiền, không có chai)
  const soldSlots = slots.filter((s) => (series.get(s)?.sold || 0) > 0).length;
  const revSlots = slots.filter((s) => (series.get(s)?.revenue || 0) > 0).length;
  const avgSold = soldSlots ? slots.reduce((s, k) => s + (series.get(k)?.sold || 0), 0) / soldSlots : 0;
  const avgRev = revSlots ? slots.reduce((s, k) => s + (series.get(k)?.revenue || 0), 0) / revSlots : 0;
  const unit = byMonth ? 'tháng' : 'ngày';
  const pickedRow = picked ? series.get(picked) : undefined;
  const periodLabel = range === 'all' && !custOn ? 'toàn bộ' : rangeLabel.toLowerCase();
  const N = prof?.n ? sumNet(prof.n.months) : null;
  // Lãi của một cột: lãi gộp (theo ngày), lãi ròng (theo ngày trong tháng: trừ phần vận hành và khấu hao chia đều mỗi ngày; theo tháng ở Toàn bộ)
  const profitOf = (k: string): number | null => {
    if (!prof) return null;
    if (byMonth) {
      const m = prof.n?.months.find((x) => x.month === k);
      return m ? netOfMonth(m) : null;
    }
    if (k > vnToday()) return null;
    const d = prof.g.by_day.find((x) => x.d === k);
    const gross = d ? d.revenue - d.cogs - (d.gift_pack_cost || 0) : 0;
    if (range === 'month' && prof.n?.months[0]) {
      const m = prof.n.months[0];
      return gross - (m.opex_total + m.depreciation) / daysInMonth(m.month);
    }
    return gross;
  };
  // Quà tặng mỗi đơn (0228) là mục riêng sau lãi gộp
  const packCost = Number(prof?.g.gift_pack_cost) || 0;
  const afterGift = prof ? prof.g.revenue - prof.g.cogs - packCost : 0;
  const profitName = (range === 'month' && netMode) || byMonth ? 'lãi ròng' : packCost > 0 ? 'lãi sau quà tặng' : 'lãi gộp';
  const hasProfit = canManage && !!prof && (!byMonth || !!prof.n);
  const maxV = Math.max(1, ...slots.map((s) => {
    const r = series.get(s);
    const pf = hasProfit ? profitOf(s) : null;
    if (mode === 'profit') return Math.abs(pf || 0);
    if (mode === 'bottles') return val(r);
    return (r?.revenue || 0) + Math.max(0, -(pf || 0));
  }));
  const P = data?.pnl;
  const opCost = P ? P.nguyen_lieu + P.vat_tu + P.van_hanh : 0;
  const profit = P ? P.revenue - opCost : 0;
  const after = P ? profit - P.dau_tu : 0;
  const payback = P && P.dau_tu > 0 ? Math.max(0, profit / P.dau_tu) : null;
  const neg = (v: number) => (v < 0 ? 'var(--danger)' : 'var(--ink-brand)');
  const money = (v: number) => (v < 0 ? `− ${vnd(-v)}` : vnd(v));

  return (
    <div className="screen">
      <Header title="Báo cáo" sub={outlet.name} right={<BellLink />} />
      <main className="main">
        {chips}
        {/* Ngày · Tuần · Tháng · Khác▾ (Toàn bộ thời gian, Mô hình một cơ sở, Bán theo giờ và thứ) */}
        <ReportTabs
          active={range}
          staffLimited={staffLimited}
          onPick={(k) => {
            setRange(k);
            setCust(null);
            setOff(0);
            setPicked(null);
            if (mode === 'profit' && k === 'day') setMode('revenue');
          }}
        />
        {range === 'all' && !staffLimited && (
          <>
            <DateRange from={custOn ? cust!.f : dataFirst} to={custOn ? cust!.t : dataLast} max={vnToday()} onChange={(f, t) => { setPicked(null); setCust({ f, t }); }} />
            {custOn && (
              <button className="btn quiet sm" style={{ alignSelf: 'flex-start', marginTop: -6 }} onClick={() => { setCust(null); setPicked(null); }}>Đặt lại: xem toàn bộ</button>
            )}
          </>
        )}
        {range !== 'all' && (
          <div className="row between" style={{ marginTop: -6 }}>
            <button className="icon-btn" aria-label="Kỳ trước" onClick={() => { setOff(off - 1); setPicked(null); }}>
              <Icon name="back" size={20} sw={2} />
            </button>
            <span className="strong">{rangeLabel}</span>
            <button className="icon-btn" aria-label="Kỳ sau" disabled={off >= 0} style={off >= 0 ? { opacity: 0.3 } : undefined} onClick={() => { setOff(off + 1); setPicked(null); }}>
              <Icon name="chev" size={20} sw={2} />
            </button>
          </div>
        )}

        {!view ? (
          <Loading />
        ) : (
          <>
            {range === 'day' && outlet.model !== 'KITCHEN' && <DayOps outletId={outlet.id} date={from} part="top" />}
            <div className="grid2">
              <section className="card" style={{ gap: 2 }}>
                <span className="small strong muted">{picked ? `Doanh thu ${label(picked)}` : 'Doanh thu'}</span>
                <span style={{ fontSize: 26, fontWeight: 700 }} className="num">{vndShort(view.revenue)}</span>
                <span className="xs muted">{delta == null ? ' ' : `${delta >= 0 ? '+' : ''}${delta}% so với kỳ trước`}</span>
              </section>
              <section className="card" style={{ gap: 2 }}>
                <span className="small strong muted">{picked ? `Tổng số chai ${label(picked)}` : 'Tổng số chai'}</span>
                <span style={{ fontSize: 26, fontWeight: 700 }} className="num">{num(view.total)}</span>
                <span className="xs muted">{view.sold} bán · {view.gift} tặng · {view.waste} hủy</span>
              </section>
            </div>

            {canManage && range === 'month' && !picked && outlet.model !== 'KITCHEN' && <UnpaidOrders from={from} to={to} off={off} onOpen={() => { if (viewing) selectOutlet(outlet.id); }} />}
            {(range === 'day' || range === 'month') && !picked && outlet.model !== 'KITCHEN' && <GiftPackReport from={from} to={to} />}
            {(range === 'day' || range === 'month') && !picked && outlet.model !== 'KITCHEN' && <CoolBagReport from={from} to={to} />}
            {!picked && data!.discount > 0 && (
              <Link to={`/bao-cao/giam-gia?tu=${from}&den=${lastDay}`} className="card list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                <span className="grow small">Giảm giá trong kỳ <span className="muted">· card, phần trăm, theo tiền</span></span>
                <span className="small strong num" style={{ whiteSpace: 'nowrap', color: 'var(--ink-brand)' }}>{vnd(data!.discount)} ›</span>
              </Link>
            )}
            {range === 'day' && outlet.model !== 'KITCHEN' && <DayOps outletId={outlet.id} date={from} part="body" />}
            {canManage && !picked && prof && (netMode && prof.n ? (
              <section className="card">
                <div className="row between">
                  <span className="h2">Lãi ròng {periodLabel}</span>
                  <Link to="/chi-phi" className="small strong" style={{ textDecoration: 'none' }}>Chi phí →</Link>
                </div>
                <div className="pl-line"><span>Doanh thu</span><span>{vnd(N!.revenue)}</span></div>
                <Link className="pl-line pl-link" to={`/bao-cao/gia-von?${new URLSearchParams({ tu: from, den: lastDay, nhan: range === 'all' && !custOn ? 'Toàn bộ' : rangeLabel }).toString()}`}><span>Giá vốn hàng đã bán <Icon name="chev" size={14} sw={2.4} /></span><span>− {vnd(N!.cogs)}</span></Link>
                <CoolBagLine qty={N!.cool_bag_qty} cost={N!.cool_bag_cost} />
                <div className="pl-line"><span>Lãi gộp<small>{pct(N!.gross, N!.revenue)}% doanh thu</small></span><span>{money(N!.gross)}</span></div>
                <GiftCostLine qty={N!.gift_pack_qty} cost={N!.gift_pack_cost} />
                <div className="pl-line"><span>Hao hụt</span><span>− {vnd(N!.loss)}</span></div>
                <div className="pl-line sub"><span>Chai tặng, dùng thử · {N!.gift_qty} chai</span><span>{vnd(N!.gift_cost)}</span></div>
                <div className="pl-line sub"><span>Chai hủy · {N!.waste_qty} chai</span><span>{vnd(N!.waste_cost)}</span></div>
                {N!.ing_waste_cost > 0 && <div className="pl-line sub"><span>Nguyên liệu, vật tư hỏng · {N!.ing_waste_count} lần</span><span>{vnd(N!.ing_waste_cost)}</span></div>}
                <div className="pl-line"><span className="row" style={{ gap: 6 }}><span className="sw" style={{ width: 8, height: 8, borderRadius: 2, background: GROUP_COLOR.van_hanh }} />Vận hành</span><span>− {vnd(N!.opex_total)}</span></div>
                {prof.n.opex_cats.map((c) => {
                  const v = N!.opex.get(c.code) || 0;
                  const core = c.code === 'mat_bang' || c.code === 'luong' || c.code === 'dien_nuoc';
                  if (!v && !core) return null;
                  return <div key={c.code} className="pl-line sub"><span>{c.name}</span><span>{v ? vnd(Math.round(v)) : 'chưa nhập'}</span></div>;
                })}
                <div className="pl-line">
                  <span className="row" style={{ gap: 6, alignItems: 'baseline' }}><span className="sw" style={{ width: 8, height: 8, borderRadius: 2, background: GROUP_COLOR.dau_tu }} />
                    <span>Khấu hao thiết bị<small>{vnd(prof.n.invest_depr_total ?? prof.n.invest_total)} ÷ {prof.n.depr_months} tháng{prof.n.depr_start ? `, từ ${monthLabel(prof.n.depr_start, true)}` : ''}</small></span></span>
                  <span>− {vnd(N!.depreciation)}</span>
                </div>
                <div className="pl-total">
                  <span>Lãi ròng<small>{pct(N!.net, N!.revenue)}% doanh thu</small></span>
                  <span style={{ color: neg(N!.net) }}>{money(N!.net)}</span>
                </div>
                {range === 'all' && (prof.n.invest_depr_total ?? prof.n.invest_total) > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', background: 'var(--bg-200)', borderRadius: 'var(--radius-md)' }}>
                    <div className="row between small"><span>Đã thu hồi vốn thiết bị</span><strong className="num">{num(Math.max(0, N!.recovered / (prof.n.invest_depr_total ?? prof.n.invest_total)) * 100, 0)}%</strong></div>
                    <span className="progress"><span style={{ width: `${Math.min(100, Math.max(0, (N!.recovered / (prof.n.invest_depr_total ?? prof.n.invest_total)) * 100))}%`, background: GROUP_COLOR.dau_tu }} /></span>
                    <span className="xs muted">Đã thu hồi {money(N!.recovered)} ÷ đầu tư thiết bị {vnd(prof.n.invest_depr_total ?? prof.n.invest_total)}. Đã thu hồi = lãi gộp −{N!.gift_pack_cost > 0 ? ' quà tặng −' : ''} hao hụt − vận hành, không trừ khấu hao. Đạt 100% là đã lấy lại đủ tiền mua thiết bị.</span>
                  </div>
                )}
                {(prof.n.deposit_total || 0) > 0 && (
                  <p className="xs muted" style={{ margin: 0 }}>Cọc mặt bằng {vnd(prof.n.deposit_total || 0)}: tính vào tiền đầu tư ban đầu, không trừ vào lãi tháng nào, nhận lại khi hết thuê.</p>
                )}
                {N!.parts_no_cost > 0 && <p className="xs" style={{ color: 'var(--warn)', margin: 0 }}>{N!.parts_no_cost} chai chưa có giá vốn (món chưa có công thức) nên lãi đang cao hơn thật.</p>}
                <p className="xs muted">
                  {range === 'month' ? 'Tháng chưa hết vẫn trừ đủ vận hành và khấu hao của cả tháng. ' : ''}Loại ghi "chưa nhập" chưa được trừ. Tiền mua nguyên liệu không trừ ở đây: hàng mua về chỉ tính vào giá vốn khi bán ra.
                </p>
                {N!.historical_revenue > 0 && <p className="xs muted">Chưa gồm {vnd(N!.historical_revenue)} doanh thu nhập tay từ sổ cũ (không có số chai để tính giá vốn).</p>}
                {range === 'all' && (
                  <Link to="/thang-cu" className="small strong" style={{ textDecoration: 'none' }}>Nhập doanh thu, chi phí tháng cũ →</Link>
                )}
              </section>
            ) : (
              <section className="card">
                <span className="h2">Lãi gộp {periodLabel}</span>
                <div className="pl-line"><span>Doanh thu</span><span>{vnd(prof.g.revenue)}</span></div>
                <Link className="pl-line pl-link" to={`/bao-cao/gia-von?${new URLSearchParams({ tu: from, den: lastDay, nhan: range === 'all' && !custOn ? 'Toàn bộ' : rangeLabel }).toString()}`}><span>Giá vốn hàng đã bán <Icon name="chev" size={14} sw={2.4} /></span><span>− {vnd(prof.g.cogs)}</span></Link>
                <CoolBagLine qty={prof.g.cool_bag_qty} cost={prof.g.cool_bag_cost} />
                {packCost > 0 && <div className="pl-line"><span>Lãi gộp<small>{pct(prof.g.revenue - prof.g.cogs, prof.g.revenue)}% doanh thu</small></span><span>{money(prof.g.revenue - prof.g.cogs)}</span></div>}
                <GiftCostLine qty={prof.g.gift_pack_qty} cost={packCost} />
                <div className="pl-total">
                  <span>{packCost > 0 ? 'Lãi sau quà tặng' : 'Lãi gộp'}<small>{pct(afterGift, prof.g.revenue)}% doanh thu</small></span>
                  <span style={{ color: neg(afterGift) }}>{money(afterGift)}</span>
                </div>
                {prof.g.parts_no_cost > 0 && <p className="xs" style={{ color: 'var(--warn)', margin: 0 }}>{prof.g.parts_no_cost} chai chưa có giá vốn (món chưa có công thức) nên lãi gộp đang cao hơn thật.</p>}
                <p className="xs muted">Giá vốn là nguyên liệu, syrup, bao bì của {prof.g.parts} chai đã bán và túi đựng, tính theo giá chuẩn. Bấm vào dòng giá vốn để xem chi tiết. Chưa trừ vận hành và khấu hao; xem báo cáo tháng.</p>
                {range === 'day' && prof.g.parts > 0 && <Link to={`/bao-cao/lai-gop?d=${from}`} className="text-link">Xem lãi gộp từng món →</Link>}
                {data!.knoteOrders > 0 && <p className="xs muted">Gồm {data!.knoteOrders} đơn chép từ Knote (trước khi dùng app).</p>}
              </section>
            ))}

            {range === 'day' && outlet.model !== 'KITCHEN' && <DayOdd key={`${outlet.id}:${from}`} outletId={outlet.id} date={from} />}

            {range !== 'day' && (
              <section className="card">
                <div className="row between" style={{ gap: 8 }}>
                  <span className="h2">{byMonth ? 'Theo tháng' : 'Theo ngày'}</span>
                  <div className="seg sm" role="tablist" aria-label="Chế độ biểu đồ">
                    <button className={mode === 'revenue' ? 'on' : ''} onClick={() => setMode('revenue')}>Doanh thu</button>
                    {hasProfit && <button className={mode === 'profit' ? 'on' : ''} onClick={() => setMode('profit')}>Chỉ lãi</button>}
                    <button className={mode === 'bottles' ? 'on' : ''} onClick={() => setMode('bottles')}>Số chai</button>
                  </div>
                </div>
                {activeSlots === 0 ? (
                  <p className="small muted">Chưa có số liệu trong khoảng này.</p>
                ) : (
                  // Vẽ bằng SVG: cột dựng bằng <button> + flex không hiện trên Safari iPhone
                  <svg className="bars-svg" viewBox={`0 0 ${slots.length * 10} ${BAR_H + 4}`} preserveAspectRatio="none" width="100%" height={BAR_H + 4} role="img" aria-label={mode === 'revenue' ? 'Biểu đồ doanh thu' : 'Biểu đồ số chai: bán, tặng, hủy'}>
                    {slots.map((s, i) => {
                      const r = series.get(s);
                      const h = (v: number) => (v > 0 ? Math.max(2, Math.round((v / maxV) * BAR_H)) : 0);
                      const on = picked === s;
                      const pf = hasProfit && mode !== 'bottles' ? profitOf(s) : null;
                      const rev = r?.revenue || 0;
                      // Doanh thu: cả cột là doanh thu, gồm chi phí (nhạt) và lãi (đậm); lỗ vẽ đỏ trên đỉnh. Chỉ lãi: một cột lãi hoặc lỗ.
                      const parts: [number, string][] = mode === 'bottles'
                        ? (r ? [[h(r.sold), 'var(--brand)'], [h(r.gift), 'var(--gift)'], [h(r.waste), 'var(--danger)']] : [])
                        : mode === 'profit'
                          ? (pf == null ? [] : [[h(Math.abs(pf)), pf < 0 ? 'var(--danger)' : 'var(--brand)']])
                          : pf == null
                            ? [[h(rev), 'var(--brand)']]
                            : pf < 0
                              ? [[h(rev), 'var(--cost)'], [h(-pf), 'var(--danger)']]
                              : [[h(rev - Math.min(pf, rev)), 'var(--cost)'], [h(Math.min(pf, rev)), 'var(--brand)']];
                      let y = BAR_H + 4;
                      return (
                        <g key={s} onClick={() => setPicked(on ? null : s)} style={{ cursor: 'pointer' }}>
                          <rect x={i * 10} y={0} width={10} height={BAR_H + 4} fill="transparent" />
                          {parts.map(([ph, col], k) => {
                            if (!ph) return null;
                            y -= ph;
                            return <rect key={k} x={i * 10 + 1.5} y={y} width={7} height={ph} fill={col} opacity={on || !picked ? 1 : 0.55} />;
                          })}
                        </g>
                      );
                    })}
                  </svg>
                )}
                <div className="row between xs muted">
                  <span>{label(slots[0] || from)}</span>
                  {pickedRow && (
                    <button className="strong" style={{ color: 'var(--ink)', border: 0, background: 'transparent', padding: 0, font: 'inherit', cursor: 'pointer' }} onClick={() => setPicked(null)} aria-label="Bỏ chọn, xem cả kỳ">
                      {label(picked!)}: {mode === 'bottles' ? `${pickedRow.sold} bán · ${pickedRow.gift} tặng · ${pickedRow.waste} hủy` : `${mode === 'profit' ? '' : vnd(pickedRow.revenue)}${hasProfit && profitOf(picked!) != null ? `${mode === 'profit' ? '' : ' · '}${profitName} ${money(Math.round(profitOf(picked!)!))}` : ''}`} ✕
                    </button>
                  )}
                  <span>{label(slots[slots.length - 1] || from)}</span>
                </div>
                {mode !== 'bottles' && hasProfit && (
                  <div className="row xs muted" style={{ gap: 12 }}>
                    {mode === 'revenue' && <span className="row" style={{ gap: 4 }}><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--cost)' }} />Chi phí</span>}
                    <span className="row" style={{ gap: 4 }}><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--brand)' }} />{profitName.charAt(0).toUpperCase() + profitName.slice(1)}</span>
                    <span className="row" style={{ gap: 4 }}><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--danger)' }} />Lỗ</span>
                  </div>
                )}
                {mode !== 'bottles' && hasProfit && range === 'month' && netMode && prof?.n?.months[0] && (
                  <p className="xs muted" style={{ margin: 0 }}>Mỗi ngày gánh {vndShort(Math.round((prof.n.months[0].opex_total + prof.n.months[0].depreciation) / daysInMonth(prof.n.months[0].month)))} vận hành và khấu hao, nên ngày không bán hiện cột đỏ.</p>
                )}
                {mode === 'bottles' && (
                  <div className="row xs muted" style={{ gap: 12 }}>
                    <span className="row" style={{ gap: 4 }}><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--brand)' }} />Đã bán</span>
                    <span className="row" style={{ gap: 4 }}><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--gift)' }} />Tặng</span>
                    <span className="row" style={{ gap: 4 }}><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--danger)' }} />Hủy</span>
                  </div>
                )}
                {activeSlots > 0 && (
                  <p className="small" style={{ margin: 0 }}>
                    Trung bình bán <strong>{num(avgSold, 1)} chai/{unit}</strong> ({soldSlots} {unit} có bán) · {vndShort(Math.round(avgRev))}/{unit}.
                  </p>
                )}
              </section>
            )}

            <section className="card">
              <div className="h2">Theo món</div>
              {view.ranked.length === 0 && <p className="small muted">Chưa có đơn trong khoảng này.</p>}
              {!picked && data!.discount > 0 && (
                <p className="xs muted">Tiền theo món tính theo giá niêm yết. Kỳ này có giảm giá {vnd(data!.discount)} ở cấp đơn, đã trừ trong doanh thu.</p>
              )}
              {view.ranked.map(([pid, x]) => {
                const p = product(pid);
                const top = view.ranked[0][1].rev || 1;
                return (
                  <div key={pid} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div className="row small">
                      <span className="dot-color" style={{ background: p?.color || '#ddd' }} />
                      <span className="grow strong">{p?.name}</span>
                      <span className="muted">{x.qty} chai</span>
                      <strong className="num" style={{ minWidth: 84, textAlign: 'right' }}>{vndShort(x.rev)}</strong>
                    </div>
                    <span className="progress"><span style={{ width: `${(x.rev / top) * 100}%` }} /></span>
                  </div>
                );
              })}
            </section>

            <section className="card">
              <div className="h2">Tặng, hủy, bổ sung</div>
              <div className="row between small"><span>Chai tặng, dùng thử</span><span className="num strong">{view.gift} chai</span></div>
              <div className="row between small"><span>Chai hủy (từ các ngày có ghi cuối ngày)</span><span className="num strong">{view.waste} chai{view.madeAvail ? ` · ${num((view.waste / view.madeAvail) * 100, 1)}%` : ''}</span></div>
              <p className="xs muted">Tỉ lệ hủy = chai hủy ÷ (chai nấu + chai tồn qua) của các ngày đã chốt.</p>
              {view.wasteRank.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 12 }}>
                  {view.wasteRank.map(([pid, q]) => (
                    <div key={pid} className="row between small"><span className="muted">Hủy · {product(pid)?.short_name || product(pid)?.name || 'Món đã bỏ'}</span><span className="num">{q} chai</span></div>
                  ))}
                </div>
              )}
              <div className="row between small"><span>Đơn bổ sung cuối ngày</span><span className="num strong">{view.catchup} chai</span></div>
            </section>

            <section className="card">
              <div className="h2">Tiền mặt và chuyển khoản</div>
              <div className="row between small"><span>Tiền mặt <span className="muted">· {view.pay.nCash} đơn</span></span><span className="num strong">{vnd(view.pay.cash)}</span></div>
              <div className="row between small"><span>Chuyển khoản <span className="muted">· {view.pay.nTransfer} đơn</span></span><span className="num strong">{vnd(view.pay.transfer)}</span></div>
              {view.pay.nUnknown > 0 && (
                <div className="row between small"><span>Chưa ghi cách nhận tiền <span className="muted">· {view.pay.nUnknown} đơn</span></span><span className="num strong" style={{ color: 'var(--warn)' }}>{vnd(view.pay.unknown)}</span></div>
              )}
              <p className="xs muted">Tính theo đơn đã đánh dấu sau khi lưu. Đơn tặng không tính.</p>
            </section>

            <TopCustomers
              from={picked ? picked : from}
              to={picked ? (byMonth ? addMonths(picked, 1) : addDays(picked, 1)) : to}
              whole={range === 'all' && !custOn && !picked}
            />

            {outlet?.model !== 'KITCHEN' && (
            <Link to={`/bao-cao/don?d=${listDay}`} onClick={() => { if (viewing) selectOutlet(outlet.id); }} className="list-row card tight" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="ico-box"><Icon name="cart" size={20} /></span>
              <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="strong">Hóa đơn ngày {ddmm(listDay)}</span>
                <span className="small muted">Từng đơn: giờ, khách, món, cách nhận tiền</span>
              </span>
              <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
            </Link>
            )}

            {canManage && !viewing && <OwnerReportLinks />}
            {canManage && (
              <Link to="/bao-cao/xuat" className="list-row card tight" style={{ textDecoration: 'none', color: 'inherit' }}>
                <span className="ico-box"><Icon name="box" size={20} /></span>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">Xuất file Excel (CSV)</span>
                  <span className="small muted">Đơn hàng, theo ngày, theo tháng</span>
                </span>
                <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
              </Link>
            )}

          </>
        )}
      </main>
      <Nav />
    </div>
  );
}
