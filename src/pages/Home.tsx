import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { fetchBottles, fetchDaySales, fetchStock, useLoad } from '../lib/data';
import { fetchCashHandovers, isWaiting } from '../lib/cash';
import { fetchAttendance, fetchAttSettings, fetchPendingDay } from '../lib/attendance';
import { todaySteps } from '../lib/today';
import { fetchLabelDay } from '../lib/label';
import { allCards, fetchPrep, STEP_LABEL, stepCount, type Step } from '../lib/prep';
import { fetchKitchenStates } from '../lib/kitchenStates';
import { fetchTransfers, qtyLabel, waitingToReceive, waitingToResolve } from '../lib/transfers';
import { fetchCookBatches, kitchenSteps } from '../lib/cookBatch';
import { fetchKitchenStock, freshGrams, frozenGrams } from '../lib/kitchenStock';
import { attentionIn, fetchAttention, KIND_LABEL } from '../lib/ownerReports';
import { fetchOutletPhotos } from '../lib/shopPhotos';
import { ddmm, timeHM, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import CashGiveInbox from '../components/CashGiveInbox';
import CashWaiting from '../components/CashWaiting';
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
  const { outlet, profile, catalog, bump, canManage, viewIds } = useApp();
  const [cashSheet, setCashSheet] = useState(false);
  const [cashIn, setCashIn] = useState('');
  const [cashErr, setCashErr] = useState<string | null>(null);
  const today = vnToday();
  const yesterday = vnToday(-1);

  const { data, loading, reload } = useLoad(async (oid) => {
    // Bước Báo cáo cuối ngày xong khi đã bấm Sao chép báo cáo (0123, Tùng 09/12 16:36)
    const copiedP = supabase.from('day_end_copies').select('at').eq('outlet_id', oid).eq('business_date', today).order('at').limit(1);
    const [sales, stock, recent, closes, cashOpen, handovers, att, attSt, pendingDay, grants, transfers, kitchen, kstock, photos, attn, labels, soak, states] = await Promise.all([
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
      supabase.from('day_ends').select('id,business_date,left_total,waste_total,cash_counted_vnd,transfer_counted_vnd,cash_open_vnd,expected_cash_vnd,expected_transfer_vnd,shift_expense_vnd,cash_given_vnd,cash_taken_vnd')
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
      outlet?.model !== 'KITCHEN' ? fetchOutletPhotos(oid).catch(() => null) : Promise.resolve(null),
      fetchAttention().then((x) => ({ ...x, items: attentionIn(x.items, viewIds) })).catch(() => null),
      // Dán tem (0135). Lỗi thì coi như chưa ghi.
      outlet?.model !== 'KITCHEN' ? fetchLabelDay(oid).catch(() => null) : Promise.resolve(null),
      // Bếp (0136, KH08): bước Ngâm hạt và thẻ Kho theo loại. Lỗi thì coi như chưa có.
      outlet?.model === 'KITCHEN' ? fetchPrep(oid).catch(() => null) : Promise.resolve(null),
      outlet?.model === 'KITCHEN' ? fetchKitchenStates(oid).catch(() => null) : Promise.resolve(null)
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
    // Tiền chờ nhận chỉ tính các cơ sở trong phạm vi đang chọn (Tùng 09/12 16:26)
    const waiting = handovers.filter((h) => isWaiting(h) && viewIds.includes(h.outlet_id));
    return {
      toReceive: waitingToReceive(transfers), toResolve: waitingToResolve(transfers), kitchen, kstock, attn,
      editGrant: ((grants.data || [])[0] as { business_date: string; reason: string | null } | undefined) || null,
      // Tùng 10/12 10:59: mỗi cơ sở mỗi ngày một người chấm công (0123); người khác (chủ, admin) xem thẻ Hôm nay theo dòng của người đã chấm
      att: att && attSt ? { me: att.find((r) => r.user_id === profile?.id && !!r.in_id) || att.find((r) => !!r.in_id) || null, other: !att.some((r) => r.user_id === profile?.id && !!r.in_id) && att.some((r) => !!r.in_id), st: attSt, pending: pendingDay, photosDone: !!photos?.done_at, photosCount: Object.keys(photos?.photos || {}).filter((k) => k !== 'card').length } : null,
      cashHint,
      cashWaiting: { count: waiting.length, total: waiting.reduce((a, h) => a + h.declared_vnd, 0), rows: waiting },
      // 0154: giao nhiều lần trong ngày được
      cashToday: handovers.filter((h) => h.outlet_id === oid && h.business_date === today && h.state !== 'cancelled' && h.declared_vnd > 0),
      sales, stock, recent: recent.data || [], labels, soak, states,
      ended: (closes.data || [])[0]?.business_date === today, lastEnd: ((closes.data || [])[0] as any) || null,
      cashOpen: (cashOpen.data || [])[0]?.amount_vnd as number | undefined,
      reportCopiedAt: (((await copiedP).data || [])[0] as { at: string } | undefined)?.at || null
    };
  }, [viewIds.join(",")]);

  if (!outlet) return null;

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


  return (
    <div className="screen">
      {header}
      <main className="main">
        {/* Chủ giao tiền mặt chờ nhân viên xác nhận (GT02, 0148) */}
        <CashGiveInbox />
        {outlet.model === 'KITCHEN' ? null : (
          // Đã bán hôm nay gộp Đơn gần đây (Tùng 09/12 15:25): bấm cả thẻ mở trang Hóa đơn
          <Link to="/hoa-don" className="card" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit' }} aria-label="Đã bán hôm nay. Mở danh sách hóa đơn">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 16, flex: 1 }}>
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
            <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
          </Link>
        )}

        {data.attn && (data.attn.items.length > 0 || (canManage && outlet.model === 'KITCHEN')) && (
          // Cần xử lý (thiết kế BK01, BK02): việc bất thường hôm nay của cơ sở đang chọn (Tùng 09/12 14:29)
          <section className="card tight">
            <div className="row between" style={{ padding: '12px 0 2px' }}><span className="h2">Cần xử lý {data.attn.items.length > 0 && <span className="badge danger">{data.attn.items.length}</span>}</span>
              <Link to="/bao-cao/can-xu-ly" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Xem hết ›</Link></div>
            {data.attn.items.length === 0 && <span className="small muted" style={{ display: 'block', padding: '8px 0 12px' }}>Bếp và các chi nhánh của bếp chưa có việc gì cần xử lý.</span>}
            {data.attn.items.slice(0, 3).map((i, n, arr) => {
              const st = { gap: 8, padding: '8px 0', borderBottom: n < arr.length - 1 ? '1px solid var(--border)' : 0, textDecoration: 'none', color: 'inherit', alignItems: 'flex-start' } as const;
              const body = (<>
                <span className="badge muted" style={{ flexShrink: 0 }}>{KIND_LABEL[i.kind]}</span>
                <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">{i.title}</span><span className="xs muted">{i.sub}</span></span>
              </>);
              // Nhân viên chỉ xem, không mở chi tiết (Tùng 09/12 16:16)
              return canManage ? <Link key={n} to={i.link} className="row" style={st}>{body}</Link> : <div key={n} className="row" style={st}>{body}</div>;
            })}
          </section>
        )}

        {/* CH01 (Tùng 11/12 08:51, 09:04): tiền nhân viên giao chờ chủ nhận, ngay dưới Cần xử lý; chỉ chủ thấy, không có phiếu thì ẩn */}
        {canManage && data.cashWaiting.count > 0 && <CashWaiting rows={data.cashWaiting.rows} variant="home" onDone={() => { reload(); bump(); }} />}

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
          const pp = data.soak;
          const pc = pp ? allCards(pp.items) : [];
          const prep = pp ? { closed: !!pp.closed, steps: ([1, 2, 3] as Step[]).map((x) => ({ label: STEP_LABEL[x], ...stepCount(pc, x) })) } : null;
          const steps = kitchenSteps({ plan: data.kitchen?.plan || null, returns: data.toReceive, returnTo: data.toReceive.length === 1 ? `/giao-hang/${data.toReceive[0].id}` : '/giao-hang', branches: data.kstock?.branches, prep });
          const items = data.kitchen?.items || [];
          const low = data.stock.filter((r) => r.needs_order);
          return (
            <>
              <section className="card tight">
                <div className="h2" style={{ padding: '12px 0 2px' }}>Việc của bếp</div>
                {steps.map((x, i) => (
                  <Link key={x.key} to={x.to} className="list-row" style={{ textDecoration: 'none', color: 'inherit', opacity: x.state === 'todo' || x.state === 'none' ? 0.45 : 1 }}>
                    <span className="ico-box" style={{ fontWeight: 700, fontSize: 14, ...(x.state === 'done' ? { background: 'var(--brand)', color: '#fff' } : {}) }}>{x.state === 'done' ? '✓' : x.state === 'wait' || x.state === 'none' ? '·' : i + 1}</span>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                      <span className="strong">{x.title}</span>
                      <span className="small muted">{x.sub}</span>
                    </span>
                    {x.state === 'now' && <span className="btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, whiteSpace: 'nowrap' }}>{x.action}</span>}
                  </Link>
                ))}
              </section>
              {data.states && data.states.items.length > 0 && (
                // Kho theo loại (KH08): ba loại đầu, đủ 4 cột ở màn Kho theo loại
                <Link to="/bep/kho-theo-loai" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Kho theo loại</span><span className="small" style={{ color: 'var(--ink-brand)' }}>Xem tất cả ›</span></div>
                  {data.states.items.slice(0, 3).map((r) => {
                    const f = (v: number | null) => (v == null ? '–' : Math.round(v).toLocaleString('vi-VN'));
                    return <div key={r.ingredient_id} className="row between small" style={{ padding: '3px 0' }}><span>{r.name}</span><span className="num">{[r.dry, r.soaked, r.cooked, r.frozen].map(f).join(' · ')}</span></div>;
                  })}
                  <span className="xs muted">Gốc · Sơ chế · Sẵn dùng · Cấp đông (gam).</span>
                </Link>
              )}
              <Link to="/kho" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Kho bếp</span><span className="small" style={{ color: 'var(--ink-brand)' }}>Xem ›</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Hàng khô</span><span>{data.stock.filter((r) => r.grp !== 'packaging' && r.qty_on_hand > 0 && !r.name.endsWith('(đã nấu)') && !r.name.endsWith('(cấp đông)') && !r.name.endsWith('(đã ngâm)')).length} loại</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Đồ đã nấu còn hạn</span><span className="num">{data.kstock ? `${Math.round(freshGrams(data.kstock)).toLocaleString('vi-VN')} g` : '–'}</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Đồ cấp đông</span><span className="num">{data.kstock ? `${Math.round(frozenGrams(data.kstock)).toLocaleString('vi-VN')} g` : '–'}</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Vật tư</span><span>{data.stock.filter((r) => r.grp === 'packaging' && r.qty_on_hand > 0).length} loại</span></div>
              </Link>
              {low.length > 0 && (
                <Link to="/kho/nhap" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Kho khô sắp thiếu</span><span className="small" style={{ color: 'var(--ink-brand)' }}>Nhập hàng ›</span></div>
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
          const steps = todaySteps({ me: data.att.me, st: data.att.st, pending: data.att.pending, cashOpen: data.cashOpen ?? null, ended: data.ended, reportCopiedAt: data.reportCopiedAt, reportTo: `/bao-cao-ngay?o=${outlet.id}&d=${today}`, nowHM, photosDone: data.att.photosDone, photosCount: data.att.photosCount, labels: data.labels ? { cups: data.labels.cups, bottles: data.labels.bottles } : null, other: data.att.other,
            handover: (() => { const hb = data.cashToday.filter((h) => h.handback); return hb.length ? { give: hb.reduce((a, h) => a + h.box_vnd, 0), keep: hb.reduce((a, h) => a + h.keep_vnd, 0), waiting: hb.some(isWaiting) } : null; })(),
            syrupMl: (() => { const sid = catalog?.ingredients.find((i) => i.code === 'syrup')?.id; return sid ? Number(data.stock.find((r) => r.ingredient_id === sid)?.qty_on_hand ?? 0) : null; })() });
          if (steps.every((x) => x.state === 'done' || x.state === 'optional')) return null;
          return (
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Hôm nay</div>
              {steps.map((x, i) => x.state === 'optional' ? (
                <Link key={x.key} to={x.to || '/'} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span className="ico-box" style={{ fontWeight: 700, fontSize: 14 }}>·</span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{x.title}</span>
                    <span className="small muted">{x.sub}</span>
                  </span>
                  {x.right && <span className="small strong num" style={{ color: 'var(--ink-brand)', whiteSpace: 'nowrap' }}>{x.right}</span>}
                  <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />
                </Link>
              ) : (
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

        {/* Nấu nước đường (0120, Tùng 09/12 15:57): chi nhánh và bếp ghi số ml nấu ra */}
        {/* Giao tiền mặt cho chi nhánh (GT01, Tùng 10/12 20:26): chủ ở bếp chính */}
        {outlet.model === 'KITCHEN' && canManage && <section className="card tight"><Task icon="coin" title="Giao tiền mặt" sub="Đưa tiền lẻ cho chi nhánh, nhân viên xác nhận trên app" to="/giao-tien" /></section>}
        {outlet.model === 'KITCHEN' && <section className="card tight"><Task icon="blender" title="Nấu nước đường" sub="Gõ số ml syrup nấu ra, kho tự trừ đường thốt nốt và hoa nhài" to="/nuoc-duong" /></section>}

        {canManage && outlet.model !== 'KITCHEN' && (
          <section className="card tight"><Task icon="chart" title="Báo cáo cuối ngày" sub="Xem báo cáo từng chi nhánh, đổi ngày, danh sách theo ngày" to="/bao-cao-ngay" /></section>
        )}

        {/* Tiền mặt (TM10) chỉ hiện cho chủ; Giao tiền cho chủ (GH01) cho mọi người ở chi nhánh: chủ có đủ chức năng như nhân viên (Tùng 11/12 09:16) */}
        {canManage && (
          <Link to="/tien-mat" className="list-row card tight">
            <span className="ico-box"><Icon name="coin" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">{data.cashWaiting.count > 0 ? `Tiền mặt chờ nhận · ${vnd(data.cashWaiting.total)}` : 'Tiền mặt'}</span>
              <span className="small muted">{data.cashWaiting.count > 0 ? `${data.cashWaiting.count} phiếu nhân viên báo giao` : 'Nhận tiền nhân viên giao, lịch sử'}</span>
            </span>
            <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
          </Link>
        )}
        {outlet.model !== 'KITCHEN' && (
          <Link to="/giao-tien-chu" className="list-row card tight">
            <span className="ico-box"><Icon name="coin" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">Bàn giao tiền</span>
              <span className="small muted">
                {data.cashToday.length ? `Hôm nay đã giao ${data.cashToday.length} lần · ${vnd(data.cashToday.reduce((a, h) => a + h.declared_vnd, 0))}${data.cashToday.some(isWaiting) ? ' · chờ chủ nhận' : ''}`
                  : 'Đưa chủ toàn bộ tiền mặt, nhận lại tiền làm két ngày mai.'}
              </span>
            </span>
            <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
          </Link>
        )}

        {data.lastEnd && (() => {
          const e = data.lastEnd;
          // 0145: két lệch chỉ tính tiền mặt
          const counted = e.cash_counted_vnd != null;
          const diff = (e.cash_counted_vnd || 0) - ((e.cash_open_vnd || 0) + (e.cash_given_vnd || 0) - (e.cash_taken_vnd || 0) - (e.shift_expense_vnd || 0) + (e.expected_cash_vnd || 0));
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

        {/* Bỏ thẻ Việc hôm nay (Tùng 09/12 15:34, 15:37): nhắc đặt vật tư, hạn dùng xem ở Kho */}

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
