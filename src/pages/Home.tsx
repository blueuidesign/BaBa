import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { fetchBottles, fetchDaySales, fetchStock, useLoad } from '../lib/data';
import { fetchCashHandovers, isWaiting } from '../lib/cash';
import { fetchAttendance, fetchAttSettings, fetchPendingDay } from '../lib/attendance';
import { todaySteps } from '../lib/today';
import { fetchTransfers, qtyLabel, waitingToReceive, waitingToResolve } from '../lib/transfers';
import { fetchCookBatches, kitchenSteps } from '../lib/cookBatch';
import { fetchKitchenStock, freshGrams, frozenGrams } from '../lib/kitchenStock';
import { attentionFor, fetchAttention, KIND_LABEL } from '../lib/ownerReports';
import { ddmm, timeHM, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import { BellLink, Icon, Loading, MoneyInput, Nav, Header } from '../components/ui';

function Task({ icon, title, sub, to, kind }: { icon: string; title: string; sub: string; to: string; kind?: string }) {
  return (
    <Link to={to} className="list-row">
      <span className={`ico-box ${kind || ''}`}>
        <Icon name={icon} size={20} />
      </span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
        <span className="strong">{title}</span>
        <span className="small muted">{sub}</span>
      </span>
      <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
    </Link>
  );
}

export default function Home() {
  const { outlet, profile, catalog, bump, canManage } = useApp();
  const [cashSheet, setCashSheet] = useState(false);
  const [cashIn, setCashIn] = useState('');
  const [cashErr, setCashErr] = useState<string | null>(null);
  const today = vnToday();
  const yesterday = vnToday(-1);

  const { data, loading } = useLoad(async (oid) => {
    const [sales, stock, recent, closes, cashOpen, handovers, att, attSt, pendingDay, grants, transfers, kitchen, kstock, attn] = await Promise.all([
      fetchDaySales(oid, today),
      fetchStock(oid),
      supabase
        .from('orders')
        .select('id,seq_in_day,placed_at,total_vnd,is_gift,channel,order_lines(qty,product_id,container)')
        .eq('outlet_id', oid)
        .eq('business_date', today)
        .eq('status', 'active')
        .order('placed_at', { ascending: false })
        .limit(5),
      // Bản ghi cuối ngày gần nhất (hôm nay hoặc ngày trước) để hiện báo cáo trên Trang chủ
      supabase.from('day_ends').select('id,business_date,left_total,waste_total,cash_counted_vnd,transfer_counted_vnd,cash_open_vnd,expected_cash_vnd,expected_transfer_vnd')
        .eq('outlet_id', oid).eq('status', 'active').lte('business_date', today).order('business_date', { ascending: false }).limit(1),
      supabase.from('cash_opens').select('amount_vnd').eq('outlet_id', oid).eq('business_date', today).order('created_at', { ascending: false }).limit(1),
      // Bàn giao tiền mặt (0088): chủ thấy mọi cơ sở mình quản lý, nhân viên thấy cơ sở của mình. Lỗi thì coi như chưa có.
      fetchCashHandovers(canManage ? null : oid, vnToday(-45)).catch(() => []),
      // Chấm công (0090). Lỗi thì coi như chưa có, Trang chủ vẫn chạy.
      fetchAttendance(oid, today, today).catch(() => null),
      fetchAttSettings(oid).catch(() => null),
      fetchPendingDay(oid).catch(() => null),
      // Chủ cho ghi lại cuối ngày (0091): quyền chưa dùng
      supabase.from('day_end_edit_grants').select('business_date,reason').eq('outlet_id', oid).is('used_at', null).order('business_date', { ascending: false }).limit(1),
      // Phiếu chuyển kho (0095). Lỗi thì coi như chưa có.
      fetchTransfers(oid).catch(() => []),
      outlet?.model === 'KITCHEN' ? fetchCookBatches(oid).catch(() => null) : Promise.resolve(null),
      outlet?.model === 'KITCHEN' ? fetchKitchenStock(oid).catch(() => null) : Promise.resolve(null),
      canManage ? fetchAttention().then((x) => ({ ...x, items: attentionFor(x.items, oid) })).catch(() => null) : Promise.resolve(null)
    ]);
    // Gợi ý tiền đầu ngày: số tiền mặt đếm được trong hộp ở lần ghi cuối ngày gần nhất
    let cashHint: { amount: number; date: string; kept?: boolean } | null = null;
    if (!(cashOpen.data || []).length) {
      const { data: last } = await supabase.from('day_ends').select('business_date,cash_counted_vnd')
        .eq('outlet_id', oid).eq('status', 'active').lt('business_date', today).not('cash_counted_vnd', 'is', null).order('business_date', { ascending: false }).limit(1);
      if (last?.[0]) cashHint = { amount: last[0].cash_counted_vnd || 0, date: last[0].business_date };
      // Đã báo giao tiền ở ngày gần nhất thì trong két chỉ còn phần để lại
      const kept = handovers.find((h) => h.outlet_id === oid && h.business_date < today && h.state !== 'cancelled');
      if (kept && (!cashHint || kept.business_date >= cashHint.date)) cashHint = { amount: kept.keep_vnd, date: kept.business_date, kept: true };
    }
    const waiting = handovers.filter(isWaiting);
    return {
      toReceive: waitingToReceive(transfers), toResolve: waitingToResolve(transfers), kitchen, kstock, attn,
      editGrant: ((grants.data || [])[0] as { business_date: string; reason: string | null } | undefined) || null,
      att: att && attSt ? { me: att.find((r) => r.user_id === profile?.id && !!r.in_id) || null, st: attSt, pending: pendingDay } : null,
      cashHint,
      cashWaiting: { count: waiting.length, total: waiting.reduce((a, h) => a + h.declared_vnd, 0) },
      cashToday: handovers.find((h) => h.outlet_id === oid && h.business_date === today && h.state !== 'cancelled') || null,
      sales, stock, recent: recent.data || [],
      ended: (closes.data || [])[0]?.business_date === today, lastEnd: ((closes.data || [])[0] as any) || null,
      cashOpen: (cashOpen.data || [])[0]?.amount_vnd as number | undefined
    };
  });

  if (!outlet) return null;
  const nameOf = (pid: string) => catalog?.allProducts.find((p) => p.id === pid)?.short_name || '';

  const header = (
    <Header
      title={outlet.name}
      sub={weekdayLabel(today)}
      right={<BellLink />}
    />
  );

  if (loading && !data)
    return (
      <div className="screen">
        {header}
        <Loading />
        <Nav />
      </div>
    );
  if (!data) return null;

  const needs = data.stock.filter((s) => s.needs_order);
  const supplierCount = new Set(needs.map((s) => s.supplier_id || 'none')).size;
  const expiring = data.stock.filter((s) => s.expiring);
  const hour = new Date(Date.now() + 7 * 3600000).getUTCHours();
  const fresh = data.sales.bottles === 0 && !data.sales.gift_orders_count;

  const tasks: React.ReactElement[] = [];
  if (needs.length)
    tasks.push(
      <Task
        key="need"
        icon="truck"
        kind="warn"
        title={`Nên đặt ${needs.length} vật tư${supplierCount > 1 ? ` · ${supplierCount} nhà cung cấp` : ''}`}
        sub={needs.slice(0, 4).map((s) => s.name).join(', ') + (needs.length > 4 ? '…' : '')}
        to="/kho?loc=can-dat"
      />
    );
  expiring.forEach((s) => tasks.push(<Task key={s.ingredient_id} icon="warn" kind="warn" title={`${s.name} sắp hết hạn`} sub={`Hạn ${ddmm(s.nearest_expiry!)}`} to={s.kind === 'made' ? '/nau/me' : `/kho/${s.ingredient_id}`} />));
  if (outlet.model !== 'KITCHEN' && data.sales.bottles > 0 && !data.ended)
    tasks.push(<Task key="c" icon="scale" title="Ghi cuối ngày" sub="Chai hủy, chai tồn, kiểm tiền. Không ghi cũng không sao." to="/cuoi-ngay" />);

  return (
    <div className="screen">
      {header}
      <main className="main">
        {outlet.model === 'KITCHEN' ? null : fresh ? (
          <section className="card" style={{ padding: 20 }}>
            <div className="empty" style={{ padding: '8px 0 4px' }}>
              <span className="circle">
                <Icon name="sprout" size={28} />
              </span>
              <strong>Hôm nay chưa có đơn nào</strong>
              <span className="small muted">Bán chai đầu tiên thì ghi đơn. Kho tự trừ nguyên liệu và bao bì theo từng đơn.</span>
            </div>
            <Link to="/ban" className="btn block">
              <Icon name="plus" size={20} sw={2} /> Ghi đơn
            </Link>
          </section>
        ) : (
          <section className="card" style={{ padding: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 16 }}>
              <div className="stat">
                <div className="l">Đã bán hôm nay</div>
                <div className="v">{data.sales.bottles} chai</div>
                <div className="small muted">
                  {data.sales.orders_count + (data.sales.gift_orders_count || 0)} đơn
                  {data.sales.gift_orders_count ? ` · ${data.sales.gift_orders_count} tặng` : ''}
                </div>
              </div>
              <span className="divider" />
              <div className="stat">
                <div className="l">Doanh thu</div>
                <div className="v">{vnd(data.sales.revenue_vnd)}</div>
                <div className="small muted">{data.ended ? 'Đã ghi cuối ngày' : 'Chưa ghi cuối ngày'}</div>
              </div>
            </div>
          </section>
        )}

        {canManage && data.attn && data.attn.items.length > 0 && (
          // Cần xử lý (thiết kế BK01, BK02): việc bất thường hôm nay của cơ sở đang chọn (Tùng 09/12 14:29)
          <section className="card tight">
            <div className="row between" style={{ padding: '12px 0 2px' }}><span className="h2">Cần xử lý <span className="badge danger">{data.attn.items.length}</span></span>
              <Link to="/bao-cao/can-xu-ly" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Xem hết ›</Link></div>
            {data.attn.items.slice(0, 3).map((i, n) => (
              <Link key={n} to={i.link} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)', textDecoration: 'none', color: 'inherit', alignItems: 'flex-start' }}>
                <span className="badge muted" style={{ flexShrink: 0 }}>{KIND_LABEL[i.kind]}</span>
                <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">{i.title}</span><span className="xs muted">{i.sub}</span></span>
              </Link>
            ))}
          </section>
        )}

        {data.editGrant && !canManage && (
          <section className="card tight"><Task icon="scale" title={`Chủ cho ghi lại cuối ngày ${ddmm(data.editGrant.business_date)}`} sub={data.editGrant.reason ? `Lý do: "${data.editGrant.reason}". Bấm Sửa rồi đi lại đủ các bước.` : 'Bấm Sửa rồi đi lại đủ các bước. Dùng được một lần.'} to={`/cuoi-ngay${data.editGrant.business_date === today ? '' : `?ngay=${data.editGrant.business_date}`}`} kind="warn" /></section>
        )}

        {((outlet.model !== 'KITCHEN' && data.toReceive.length > 0) || data.toResolve.length > 0) && (
          <section className="card tight">
            {outlet.model !== 'KITCHEN' && data.toReceive.map((t) => <Task key={t.id} icon="truck" kind="warn" title={`Nhận hàng từ ${t.from_name}`} sub={`${t.code} · ${t.lines.length} dòng · ${t.created_by} gửi ${timeHM(t.created_at)}. Kiểm rồi xác nhận để hàng vào kho.`} to={`/giao-hang/${t.id}`} />)}
            {data.toResolve.map((t) => <Task key={t.id} icon="scale" kind="warn" title={`Chốt khối lượng · ${t.code}`} sub={`${t.from_name} → ${t.to_name}: nơi nhận cân lại khác số trên phiếu`} to={`/giao-hang/${t.id}`} />)}
          </section>
        )}

        {outlet.model === 'KITCHEN' && (() => {
          // Thẻ Việc của bếp (thiết kế BC01): các việc theo đúng thứ tự làm, việc tới lượt có nút bấm
          const steps = kitchenSteps({ plan: data.kitchen?.plan || null, returns: data.toReceive, returnTo: data.toReceive.length === 1 ? `/giao-hang/${data.toReceive[0].id}` : '/giao-hang', branches: data.kstock?.branches });
          const items = data.kitchen?.items || [];
          const low = data.stock.filter((r) => r.needs_order);
          return (
            <>
              <section className="card tight">
                <div className="h2" style={{ padding: '12px 0 2px' }}>Việc của bếp</div>
                {steps.map((x, i) => (
                  <Link key={x.key} to={x.to} className="list-row" style={{ textDecoration: 'none', color: 'inherit', opacity: x.state === 'todo' ? 0.55 : 1 }}>
                    <span className="ico-box" style={{ fontWeight: 700, fontSize: 14, ...(x.state === 'done' ? { background: 'var(--brand)', color: '#fff' } : {}) }}>{x.state === 'done' ? '✓' : x.state === 'wait' ? '·' : i + (steps[0].key === 'ended' ? 0 : 1)}</span>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                      <span className="strong">{x.title}</span>
                      <span className="small muted">{x.sub}</span>
                    </span>
                    {x.state === 'now' && <span className="btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, whiteSpace: 'nowrap' }}>{x.action}</span>}
                  </Link>
                ))}
              </section>
              <Link to="/kho" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Kho bếp</span><span className="small" style={{ color: 'var(--ink-brand)' }}>Xem ›</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Hạt gốc</span><span>{data.stock.filter((r) => r.grp !== 'packaging' && r.qty_on_hand > 0 && !r.name.endsWith('(đã nấu)') && !r.name.endsWith('(cấp đông)')).length} loại</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Đồ đã nấu còn hạn</span><span className="num">{data.kstock ? `${Math.round(freshGrams(data.kstock)).toLocaleString('vi-VN')} g` : '–'}</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Đồ cấp đông</span><span className="num">{data.kstock ? `${Math.round(frozenGrams(data.kstock)).toLocaleString('vi-VN')} g` : '–'}</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Vật tư</span><span>{data.stock.filter((r) => r.grp === 'packaging' && r.qty_on_hand > 0).length} loại</span></div>
              </Link>
              {low.length > 0 && (
                <Link to="/kho/nhap" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Kho gốc sắp thiếu</span><span className="small" style={{ color: 'var(--ink-brand)' }}>Nhập hàng ›</span></div>
                  {low.slice(0, 5).map((r) => <div key={r.ingredient_id} className="row between small" style={{ padding: '3px 0' }}><span>{r.name}</span><span style={{ color: 'var(--warn)', fontWeight: 600 }}>còn {qtyLabel(Math.round(r.qty_on_hand), r.unit)}</span></div>)}
                  {low.length > 5 && <span className="xs muted">… {low.length - 5} loại nữa</span>}
                </Link>
              )}
            </>
          );
        })()}

        {data.att && outlet.model !== 'KITCHEN' && (() => {
          // Thẻ Hôm nay (thiết kế CN01): các việc trong ngày theo thứ tự, việc tới lượt có nút bấm
          const nowHM = data.att.st.server_now || new Date(Date.now() + 7 * 3600000).toISOString().slice(11, 16); // giờ máy chủ, dạng HH:MM
          const steps = todaySteps({ me: data.att.me, st: data.att.st, pending: data.att.pending, cashOpen: data.cashOpen ?? null, ended: data.ended, nowHM });
          if (steps.every((x) => x.state === 'done')) return null;
          return (
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Hôm nay</div>
              {steps.map((x, i) => (
                <div key={x.key} className="list-row" style={{ opacity: x.state === 'todo' ? 0.55 : 1 }}>
                  <span className="ico-box" style={{ fontWeight: 700, fontSize: 14, ...(x.state === 'done' ? { background: 'var(--brand)', color: '#fff' } : x.late ? { color: 'var(--danger)' } : {}) }}>{x.state === 'done' ? '✓' : i + 1}</span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{x.title}</span>
                    <span className="small muted" style={x.late ? { color: 'var(--danger)' } : undefined}>{x.sub}</span>
                  </span>
                  {x.state === 'now' && x.to && <Link to={x.to} className="btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' }}>{x.action}</Link>}
                </div>
              ))}
            </section>
          );
        })()}

        {!data.ended && (data.cashOpen != null || !data.att || outlet.model === 'KITCHEN') && (
          <button
            className="list-row card tight"
            style={{ border: 0, width: '100%', textAlign: 'left', cursor: 'pointer' }}
            onClick={() => {
              setCashIn(data.cashOpen != null ? String(data.cashOpen) : data.cashHint && data.cashHint.amount > 0 ? String(data.cashHint.amount) : '');
              setCashErr(null);
              setCashSheet(true);
            }}
          >
            <span className="ico-box"><Icon name="coin" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">Tiền đầu ngày</span>
              <span className="small muted">{data.cashOpen != null ? `${vnd(data.cashOpen)} trong hộp lúc mở bán` : data.cashHint && data.cashHint.amount > 0 ? `Chưa lưu. Ngày ${ddmm(data.cashHint.date)} ${data.cashHint.kept ? 'để lại' : 'đếm được'} ${vnd(data.cashHint.amount)}, bấm để kiểm lại và lưu.` : 'Chưa nhập. Nhập để cuối ngày app tự trừ ra.'}</span>
            </span>
            <span className="small strong" style={{ color: 'var(--ink-brand)' }}>{data.cashOpen != null ? 'Sửa' : 'Nhập'}</span>
          </button>
        )}

        {canManage && outlet.model !== 'KITCHEN' && (
          <section className="card tight"><Task icon="chart" title="Báo cáo cuối ngày" sub="Xem báo cáo từng chi nhánh, đổi ngày, danh sách theo ngày" to="/bao-cao-ngay" /></section>
        )}

        {(data.ended || data.cashToday || data.cashWaiting.count > 0) && (
          <Link to="/tien-mat" className="list-row card tight">
            <span className="ico-box"><Icon name="coin" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">{canManage ? (data.cashWaiting.count > 0 ? `Tiền mặt chờ nhận · ${vnd(data.cashWaiting.total)}` : 'Tiền mặt') : 'Giao tiền cho chủ'}</span>
              <span className="small muted">
                {canManage && data.cashWaiting.count > 0 ? `${data.cashWaiting.count} lần nhân viên báo giao, bấm để nhận`
                  : data.cashToday ? (data.cashToday.declared_vnd > 0 ? `Hôm nay ${canManage ? 'lấy' : 'giao'} ${vnd(data.cashToday.declared_vnd)}, để lại ${vnd(data.cashToday.keep_vnd)}${isWaiting(data.cashToday) ? ' · chờ chủ nhận' : ''}` : `Hôm nay chưa giao, ${vnd(data.cashToday.keep_vnd)} nằm lại trong két`)
                  : canManage ? 'Lấy tiền khỏi két, lịch sử bàn giao' : 'Đã ghi cuối ngày. Báo số tiền giao cho chủ.'}
              </span>
            </span>
            <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
          </Link>
        )}

        {data.lastEnd && (() => {
          const e = data.lastEnd;
          const counted = e.cash_counted_vnd != null || e.transfer_counted_vnd != null;
          const diff = (e.cash_counted_vnd || 0) - (e.cash_counted_vnd != null ? e.cash_open_vnd || 0 : 0) + (e.transfer_counted_vnd || 0) - (e.expected_cash_vnd || 0) - (e.expected_transfer_vnd || 0);
          return (
            <Link to={e.business_date === today ? '/cuoi-ngay' : `/cuoi-ngay?ngay=${e.business_date}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="row between">
                <span className="h2">Báo cáo cuối ngày · {e.business_date === today ? 'hôm nay' : ddmm(e.business_date)}</span>
                <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
              </div>
              <div className="row between small"><span>Hủy</span><strong style={{ color: e.waste_total ? 'var(--danger)' : undefined }}>{e.waste_total} chai</strong></div>
              <div className="row between small"><span>Tồn sang ngày mai</span><strong>{e.left_total} chai</strong></div>
              <div className="row between small"><span>Kiểm tiền</span><strong className="num" style={{ color: counted && diff ? 'var(--danger)' : undefined }}>{!counted ? 'không kiểm' : diff === 0 ? 'khớp với đơn' : `lệch ${diff > 0 ? '+ ' : '− '}${vnd(Math.abs(diff))}`}</strong></div>
              <span className="xs muted">Bấm để xem chi tiết và các ngày trước.</span>
            </Link>
          );
        })()}

        <section className="card tight">
          <div className="h2" style={{ padding: '12px 0 2px' }}>Việc hôm nay</div>
          {tasks.length ? (
            tasks
          ) : (
            <div className="list-row">
              <span className="ico-box">
                <Icon name="check" size={20} />
              </span>
              <span className="small muted">Kho đủ dùng, không có việc nào cần làm ngay.</span>
            </div>
          )}
        </section>

        {outlet.model !== 'KITCHEN' && data.recent.length > 0 && (
          <section className="card tight">
            <div className="row between" style={{ padding: '12px 0 2px' }}>
              <span className="h2">Đơn gần đây</span>
              <Link to="/hoa-don" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', minHeight: 32, display: 'inline-flex', alignItems: 'center' }}>Tất cả</Link>
            </div>
            {data.recent.map((o: any) => (
              <Link key={o.id} to={`/bao-cao/don/${o.id}?from=home`} className="list-row" style={{ minHeight: 48, textDecoration: 'none', color: 'inherit' }}
                aria-label={`Đơn lúc ${timeHM(o.placed_at)}, ${vnd(o.total_vnd)}. Mở chi tiết`}>
                <span className="small muted num" style={{ width: 44 }}>{timeHM(o.placed_at)}</span>
                <span className="grow">
                  {/* gộp dòng cùng món, cùng bao bì (dòng ít đường tách riêng trong sổ) */}
                  {[...o.order_lines.reduce((m: Map<string, any>, l: any) => {
                    const k = `${l.product_id}-${l.container}`;
                    return m.set(k, { ...l, qty: (m.get(k)?.qty || 0) + l.qty });
                  }, new Map<string, any>()).values()].map((l: any) => `${l.qty} ${nameOf(l.product_id)}${l.container === 'coc' ? ' (cốc)' : ''}`).join(' · ')}
                  {o.is_gift ? ' · tặng' : o.channel === 'aggregate' ? ' · bổ sung' : ''}
                </span>
                <span className="strong num">{vnd(o.total_vnd)}</span>
                <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />
              </Link>
            ))}
          </section>
        )}
      </main>
      <Nav />
      {cashSheet && (
        <>
          <div className="sheet-back" onClick={() => setCashSheet(false)} />
          <div className="sheet" role="dialog" aria-label="Tiền đầu ngày">
            <strong style={{ fontSize: 17 }}>Tiền đầu ngày</strong>
            <span className="small muted">Số tiền có sẵn trong hộp trước khi bán (tiền lẻ để thối). Cuối ngày bạn có thể đếm cả hộp, app tự trừ số này.</span>
            <MoneyInput value={cashIn} onChange={setCashIn} label="Tiền đầu ngày" big />
            {data.cashOpen == null && data.cashHint && data.cashHint.amount > 0 && (
              <div className="alert warn small" role="note">
                <Icon name="warn" size={18} sw={2} />
                <span>Điền sẵn {vnd(data.cashHint.amount)}: đây là {data.cashHint.kept ? 'số để lại trong két sau khi giao tiền ngày' : 'tổng tiền mặt đếm được lúc ghi cuối ngày'} {ddmm(data.cashHint.date)}. Số này chưa được lưu. Đếm lại, sửa nếu khác, rồi bấm Lưu để ghi tiền đầu ngày.</span>
              </div>
            )}
            {cashErr && <span className="err">{cashErr}</span>}
            <button
              className="btn lg block"
              disabled={cashIn === ''}
              onClick={async () => {
                const { error } = await supabase.rpc('fn_set_cash_open', { p: { outlet_id: outlet.id, client_id: uuid(), amount_vnd: Number(cashIn) } });
                if (error) return setCashErr(errorText(error));
                setCashSheet(false);
                bump();
              }}
            >
              Lưu tiền đầu ngày
            </button>
          </div>
        </>
      )}
    </div>
  );
}
