import { laterTopupFor, laterTopups, topupTail } from '../lib/topup';
import { cashDiff, withLive } from '../lib/dayReport';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { isWaiting } from '../lib/cash';
import { fetchHome } from '../lib/home';
import { draftKey, readDraft } from '../lib/dayDraft';
import { optionalSteps, todaySteps } from '../lib/today';
import { allCards, STEP_LABEL, stepCount, type Step } from '../lib/prep';
import { qtyLabel, transferNotices, waitingToReceive } from '../lib/transfers';
import { taskTitle } from '../lib/dueStock';
import FlowTasks from '../components/FlowTasks';
import NoticeCard from '../components/NoticeCard';
import ReceivedPopup from '../components/ReceivedPopup';
import { kitchenSteps } from '../lib/cookBatch';
import { attentionIn, fetchAttention, KIND_LABEL } from '../lib/ownerReports';
import { ddmm, timeHM, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import CashGiveInbox from '../components/CashGiveInbox';
import CashWaiting from '../components/CashWaiting';
import ReminderCard from '../components/ReminderCard';
import { remindersOn, weekdayOf } from '../lib/reminders';
import { BellLink, Icon, Loading, Nav, Header } from '../components/ui';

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
  const today = vnToday();
  const yesterday = vnToday(-1);

  // Cả màn lấy số liệu trong một lượt (fn_home, 0237, Tùng 30/12 15:31). Cần thêm dữ liệu thì thêm vào fn_home, đừng gửi thêm lệnh riêng.
  // Bàn giao tiền mặt (0088): chủ thấy mọi cơ sở mình quản lý, nhân viên thấy cơ sở của mình.
  const { data: got, loading, error, reload } = useLoad(async (oid) => {
    const h = await fetchHome(oid, today, canManage);
    const { transfers, handovers, att, attSt, photos, lastEnd } = h;
    // Tiền chờ nhận chỉ tính các cơ sở trong phạm vi đang chọn (Tùng 09/12 16:26)
    const waiting = handovers.filter((x) => isWaiting(x) && viewIds.includes(x.outlet_id));
    const ended = lastEnd?.business_date === today;
    return {
      oid, flowErr: !!h.err.flow, flow: h.flow, sales: h.sales, reminders: h.reminders, syrupPlan: h.syrupPlan, syrupMl: h.syrupMl, tasks: h.tasks, kitchen: h.kitchen, kstock: h.kstock, soak: h.prep, gives: h.gives, ket: h.ket, live: h.live, handovers,
      toReceive: waitingToReceive(transfers), receivedToday: transfers.filter((t) => t.direction === 'in' && t.kind === 'deliver' && (t.state === 'received' || t.state === 'disputed') && !!t.received_at && new Date(Date.parse(t.received_at) + 7 * 3600000).toISOString().slice(0, 10) === today), notices: transferNotices(transfers, { canManage, today }),
      editGrant: h.grant,
      // Tùng 10/12 10:59: mỗi cơ sở mỗi ngày một người chấm công (0123); người khác (chủ, admin) xem thẻ Hôm nay theo dòng của người đã chấm
      att: att && attSt ? { me: att.find((r) => r.user_id === profile?.id && !!r.in_id) || att.find((r) => !!r.in_id) || null, other: !att.some((r) => r.user_id === profile?.id && !!r.in_id) && att.some((r) => !!r.in_id), st: attSt, pending: h.pendingDay, photosDone: !!photos?.done_at, photosCount: Object.keys(photos?.photos || {}).filter((k) => k !== 'card').length } : null,
      cashWaiting: { count: waiting.length, total: waiting.reduce((a, x) => a + x.declared_vnd, 0), rows: waiting },
      // 0154: giao nhiều lần trong ngày được
      cashToday: handovers.filter((x) => x.outlet_id === oid && x.business_date === today && x.state !== 'cancelled' && x.declared_vnd > 0),
      ended, endedAt: ended ? (lastEnd.created_at as string) : null, lastEnd,
      cashOpen: h.open?.amount_vnd as number | undefined,
      reportCopiedAt: h.copiedAt
    };
  }, [viewIds.join(',')], 'home');

  // Cần xử lý (BK01, BK02) tính lâu nhất nên tải riêng, không giữ cả màn. Quá giờ hoặc lỗi thì nói ra, không lặng lẽ ẩn thẻ.
  const attn = useLoad(async () => attentionIn((await fetchAttention(undefined, viewIds)).items, viewIds), [viewIds.join(',')], 'home-attn');

  // Vừa đổi cơ sở mà số liệu mới chưa về thì không hiện số của cơ sở cũ
  const data = got && got.oid === outlet?.id ? got : null;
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
  if (!data)
    return (
      <div className="screen">
        {header}
        <main className="main">
          <section className="card">
            <span className="strong">Chưa tải được Trang chủ</span>
            <span className="small muted">{error ? errorText({ message: error }) : 'Máy chủ chưa trả lời.'} Bấm Tải lại nếu cần.</span>
            <button className="btn" onClick={() => reload()}>Tải lại</button>
          </section>
        </main>
        <Nav />
      </div>
    );

  const ket = data.ket?.outletId === outlet.id ? data.ket : null;

  // Phiếu nơi nhận đã nhận đủ chỉ báo một lần bằng popup, không nằm lại trên Trang chủ (Tùng 25/12 16:28)
  const sales = data.sales || { bottles: 0, revenue_vnd: 0, orders_count: 0, gift_orders_count: 0 };
  const soft = data.notices.soft.filter((x) => !x.done);
  return (
    <div className="screen">
      {header}
      <main className="main">
        {/* Phiếu giao, phiếu trả đứng trên cùng (Tùng 23/12 16:39, thay quyết định 11/12 15:47; PG20–PG22) */}
        <ReceivedPopup rows={data.notices.soft.filter((x) => x.done)} />
        <NoticeCard rows={data.notices.urgent} />
        <NoticeCard soft rows={[
          ...(data.tasks.length ? [{ key: 'viec', icon: 'box', title: canManage ? `Đã nhờ nhân viên ${data.tasks.length} việc` : `Chủ nhờ làm ${data.tasks.length} việc`, sub: data.tasks.slice(0, 2).map((t, i) => (i ? taskTitle(t).replace(/^./, (c) => c.toLowerCase()) : taskTitle(t))).join(', ') + (data.tasks.length > 2 ? ` và ${data.tasks.length - 2} việc nữa` : ''), to: '/kho/viec-nho' }] : []),
          ...soft.slice(0, 3),
          ...(soft.length > 3 ? [{ key: 'them', title: `Còn ${soft.length - 3} phiếu khác`, sub: 'Xem ở Giao hàng', to: '/giao-hang' }] : [])
        ]} />
        {/* Chủ giao tiền mặt chờ nhân viên xác nhận (GT02, 0148) */}
        <CashGiveInbox rows={data.gives} />
        {outlet.model === 'KITCHEN' ? null : (
          // Đã bán hôm nay gộp Đơn gần đây (Tùng 09/12 15:25): bấm cả thẻ mở trang Hóa đơn
          <Link to="/hoa-don" className="card" style={{ padding: 20, display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit' }} aria-label="Đã bán hôm nay. Mở danh sách hóa đơn">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 16, flex: 1 }}>
              <div className="stat">
                <div className="l">Đã bán hôm nay</div>
                <div className="v">{sales.bottles} chai</div>
                {/* Tùng 11/12 15:40: dấu > đặt cạnh số đơn; bấm cả thẻ vẫn mở Hóa đơn */}
                <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  {sales.orders_count + (sales.gift_orders_count || 0)} đơn
                  {sales.gift_orders_count ? ` · ${sales.gift_orders_count} tặng` : ''}
                  <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
                </div>
              </div>
              <span className="divider" />
              <div className="stat">
                <div className="l">Doanh thu</div>
                <div className="v">{vnd(sales.revenue_vnd)}</div>
                <div className="small muted">{data.ended ? 'Đã ghi cuối ngày' : 'Chưa ghi cuối ngày'}</div>
              </div>
            </div>
          </Link>
        )}

        {!attn.data ? (
          <section className="card tight">
            <div className="h2" style={{ padding: '12px 0 2px' }}>Cần xử lý</div>
            {attn.loading ? <span className="small muted" style={{ display: 'block', padding: '8px 0 12px' }}>Đang tải…</span> : (
              <div className="row between" style={{ padding: '4px 0 8px' }}><span className="small muted">Chưa tải được danh sách này.</span>
                <button className="btn secondary" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, whiteSpace: 'nowrap' }} onClick={() => attn.reload()}>Tải lại</button></div>
            )}
          </section>
        ) : (attn.data.length > 0 || (canManage && outlet.model === 'KITCHEN')) && (
          // Cần xử lý (thiết kế BK01, BK02): việc bất thường hôm nay của cơ sở đang chọn (Tùng 09/12 14:29)
          <section className="card tight">
            <div className="row between" style={{ padding: '12px 0 2px' }}><span className="h2">Cần xử lý {attn.data.length > 0 && <span className="badge danger">{attn.data.length}</span>}</span>
              <Link to="/bao-cao/can-xu-ly" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Xem hết ›</Link></div>
            {attn.data.length === 0 && <span className="small muted" style={{ display: 'block', padding: '8px 0 12px' }}>Bếp và các chi nhánh của bếp chưa có việc gì cần xử lý.</span>}
            {attn.data.slice(0, 2).map((i, n, arr) => {
              const st = { gap: 8, padding: '8px 0', borderBottom: n < arr.length - 1 ? '1px solid var(--border)' : 0, textDecoration: 'none', color: 'inherit', alignItems: 'flex-start' } as const;
              const body = (<>
                <span className="badge muted" style={{ flexShrink: 0 }}>{KIND_LABEL[i.kind]}</span>
                <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">{i.title}</span><span className="xs muted">{i.sub}</span></span>
              </>);
              // Nhân viên chỉ xem, không mở chi tiết (Tùng 09/12 16:16)
              // Nhận hàng, nhận tiền chủ giao là việc của nhân viên nên nhân viên bấm được (Tùng 11/12 11:35)
              return canManage || /^\/(giao-hang|tien-mat|kho\/het-han|kho\/viec-nho)/.test(i.link) ? <Link key={n} to={i.link} className="row" style={st}>{body}</Link> : <div key={n} className="row" style={st}>{body}</div>;
            })}
          </section>
        )}

        {/* CH01 (Tùng 11/12 08:51, 09:04): tiền nhân viên giao chờ chủ nhận, ngay dưới Cần xử lý; chỉ chủ thấy, không có phiếu thì ẩn */}
        {canManage && data.cashWaiting.count > 0 && <CashWaiting rows={data.cashWaiting.rows} variant="home" onDone={() => { reload(); bump(); }} />}

        {data.editGrant && !canManage && (
          <section className="card tight"><Task icon="scale" title={`Chủ cho ghi lại cuối ngày ${ddmm(data.editGrant.business_date)}`} sub={data.editGrant.reason ? `Lý do: "${data.editGrant.reason}". Bấm Sửa rồi đi lại đủ các bước.` : 'Bấm Sửa rồi đi lại đủ các bước. Dùng được một lần.'} to={`/cuoi-ngay${data.editGrant.business_date === today ? '' : `?ngay=${data.editGrant.business_date}`}`} kind="warn" /></section>
        )}

        {outlet.model === 'KITCHEN' && (() => {
          // Thẻ Việc của bếp (thiết kế BC01): các việc theo đúng thứ tự làm, việc tới lượt có nút bấm
          const pp = data.soak;
          const pc = pp ? allCards(pp.items) : [];
          const prep = pp ? { closed: !!pp.closed, steps: ([1, 2, 3] as Step[]).map((x) => ({ label: STEP_LABEL[x], ...stepCount(pc, x) })) } : null;
          if (data.flow) return <FlowTasks f={data.flow} returns={data.toReceive} />;
          // Tải lỗi thì nói ra, không hiện thẻ kiểu cũ như thể bếp chưa bật Kế hoạch nấu-giao (30/12)
          if (data.flowErr) return (
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Việc của bếp</div>
              <div className="row between" style={{ padding: '4px 0 8px' }}><span className="small muted">Chưa tải được kế hoạch.</span>
                <button className="btn secondary" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, whiteSpace: 'nowrap' }} onClick={() => reload()}>Tải lại</button></div>
            </section>
          );
          const steps = kitchenSteps({ plan: data.kitchen?.plan || null, returns: data.toReceive, returnTo: data.toReceive.length === 1 ? `/giao-hang/${data.toReceive[0].id}` : '/giao-hang', branches: data.kstock?.branches, prep });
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
            </>
          );
        })()}

        {/* 0224: chi nhánh tự ngâm, tự nấu theo kế hoạch của mình; tắt cờ thì ẩn */}
        {outlet.model !== 'KITCHEN' && data.flow && <FlowTasks f={data.flow} />}

        {/* Nhắc việc theo thứ (HN06, HN07; Tùng duyệt 22/12): chỉ để đọc, hôm nào không có thì ẩn */}
        {outlet.model !== 'KITCHEN' && <ReminderCard list={remindersOn(data.reminders, outlet.id, weekdayOf(today))} wd={weekdayOf(today)} />}

        {data.att && outlet.model !== 'KITCHEN' && (() => {
          // Thẻ Hôm nay (thiết kế CN01): các việc trong ngày theo thứ tự, việc tới lượt có nút bấm
          const nowHM = data.att.st.server_now || new Date(Date.now() + 7 * 3600000).toISOString().slice(11, 16); // giờ máy chủ, dạng HH:MM
          const steps = todaySteps({ draftAt: profile ? readDraft(draftKey(profile.id, outlet.id, today), today)?.at : null, pendingDraftAt: profile && data.att.pending ? readDraft(draftKey(profile.id, outlet.id, data.att.pending), today)?.at : null, me: data.att.me, st: data.att.st, pending: data.att.pending, cashOpen: data.cashOpen ?? null, ended: data.ended, endedAt: data.endedAt, reportCopiedAt: data.reportCopiedAt, reportTo: `/bao-cao-ngay?o=${outlet.id}&d=${today}`, nowHM, photosDone: data.att.photosDone, photosCount: data.att.photosCount, other: data.att.other,
            receive: { waiting: data.toReceive.map((t) => ({ id: t.id, code: t.code, from: t.from_name })), received: data.receivedToday.map((t) => ({ code: t.code, at: t.received_at! })) },
            handover: (() => { const hb = data.cashToday; return hb.length ? { give: hb.reduce((a, h) => a + (h.handback ? h.box_vnd : h.declared_vnd), 0), keep: hb.reduce((a, h) => a + h.keep_vnd, 0), waiting: hb.some(isWaiting) } : null; })() });
          // Tùng 11/12 16:39: thẻ luôn hiện kể cả khi mọi bước đã xong, các bước có dấu ✓
          return (
            <section className="card tight">
              {/* HN01 (Tùng 11/12 15:53): nút Xem quy trình chỉ chữ và chevron */}
              {/* Hai nhóm Bắt buộc và Không bắt buộc, ngăn bằng một gạch (Tùng 22/12 20:48, 20:58; HN08–HN09) */}
              <div style={{ display: 'flex', alignItems: 'center', padding: '12px 0 2px' }}>
                <div className="h2 grow" style={{ textTransform: 'none' }}>HÔM NAY (Bắt buộc)</div>
                <Link to="/quy-trinh" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 2 }}>Xem quy trình<Icon name="chev" size={16} /></Link>
              </div>
              {steps.map((x, i) => x.state === 'done' && x.detail ? (
                // Bước đã xong xem lại được: cả dòng bấm được (Tùng 15/12 11:36, HN03)
                <Link key={x.key} to={x.detail} className="list-row" style={{ textDecoration: 'none', color: 'inherit', borderBottom: i === steps.length - 1 ? 0 : undefined }}>
                  <span className="ico-box" style={{ fontWeight: 700, fontSize: 14, background: 'var(--brand)', color: '#fff' }}>✓</span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{x.title}</span>
                    <span className="small muted">{x.sub}</span>
                  </span>
                  <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
                </Link>
              ) : (
                <div key={x.key} className="list-row" style={{ opacity: x.state === 'todo' || x.state === 'none' ? 0.55 : 1, borderBottom: i === steps.length - 1 ? 0 : undefined }}>
                  <span className="ico-box" style={{ fontWeight: 700, fontSize: 14, ...(x.state === 'done' ? { background: 'var(--brand)', color: '#fff' } : x.late ? { color: 'var(--danger)' } : {}) }}>{x.state === 'done' ? '✓' : i + 1}</span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{x.title}</span>
                    <span className="small muted" style={x.late ? { color: 'var(--danger)' } : undefined}>{x.sub}</span>
                  </span>
                  {x.state === 'now' && x.to && <Link to={x.to} className="btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' }}>{x.action}</Link>}
                </div>
              ))}
              <div className="h2" style={{ textTransform: 'none', padding: '14px 0 2px', borderTop: '1px solid var(--border)' }}>Không bắt buộc</div>
              {optionalSteps({ syrupPlan: data.syrupPlan, syrupMl: data.syrupMl ?? 'loi' }).map((x) => (
                <div key={x.key} className="list-row">
                  <span className="ico-box"><Icon name={x.icon} size={20} /></span>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{x.title}</span>
                    <span className="small muted">{x.sub}</span>
                  </span>
                  <Link to={x.to} className="btn secondary" style={{ minHeight: 36, padding: '0 12px', fontSize: 14, textDecoration: 'none', whiteSpace: 'nowrap' }}>{x.action}</Link>
                </div>
              ))}
            </section>
          );
        })()}

        {/* Tùng 11/12 11:13: bỏ Tiền đầu ngày ở Trang chủ, két đầu ngày chỉ ghi ở bước Ghi đầu ngày */}
        {/* Nấu nước đường (0120, Tùng 09/12 15:57): bếp vào từ đây; chi nhánh ở nhóm Không bắt buộc của thẻ Hôm nay (Tùng 22/12) */}
        {outlet.model === 'KITCHEN' && <section className="card tight"><Task icon="blender" title="Nấu nước đường" sub={data.syrupPlan ? `Đang nấu, dự tính ${data.syrupPlan.ml.toLocaleString('vi-VN')} ml. Nấu xong thì bấm vào ghi` : 'Lên kế hoạch, nấu xong ghi số ml và kiểm phần còn dư'} to={data.syrupPlan ? '/nuoc-duong?buoc=2' : '/nuoc-duong'} /></section>}

        {/* Tiền mặt (TM20, TM21; Tùng 11/12 11:13–11:37): một lối vào chung cho chủ và nhân viên */}
        {(outlet.model !== 'KITCHEN' || canManage) && (
          <Link to="/tien-mat" className="list-row card tight">
            <span className="ico-box"><Icon name="coin" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">{canManage && data.cashWaiting.count > 0 ? `Tiền mặt · chờ nhận ${vnd(data.cashWaiting.total)}` : ket ? `Tiền mặt · két còn ${vnd(ket.total)}` : 'Tiền mặt'}</span>
              <span className="small muted">{outlet.model === 'KITCHEN' ? 'Két các chi nhánh, giao tiền cho chi nhánh, bàn giao, lịch sử'
                : canManage ? `${ket && data.cashWaiting.count > 0 ? `Két còn ${vnd(ket.total)} · ` : ''}Giao tiền cho chi nhánh, bàn giao, lịch sử` : 'Giao tiền cho chủ, bàn giao tiền, lịch sử'}</span>
            </span>
            <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
          </Link>
        )}

        {data.lastEnd && (() => {
          const l = data.live?.get(`${outlet.id}|${data.lastEnd.business_date}`);
          const ready = !!data.live;
          const e = withLive(data.lastEnd, l) as any;
          // 0145: két lệch chỉ tính tiền mặt
          const counted = e.cash_counted_vnd != null;
          const diff = cashDiff(e) ?? 0;
          return (
            <Link to={e.business_date === today ? '/cuoi-ngay' : `/cuoi-ngay?ngay=${e.business_date}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="row between">
                <span className="h2">Báo cáo cuối ngày · {e.business_date === today ? 'hôm nay' : ddmm(e.business_date)}</span>
                <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
              </div>
              <div className="row between small"><span>Hủy</span><strong style={{ color: e.waste_total ? 'var(--danger)' : undefined }}>{e.waste_total} chai</strong></div>
              <div className="row between small"><span>Tồn sang ngày mai</span><strong>{e.left_total} chai</strong></div>
              <div className="row between small"><span>Kiểm tiền</span><strong className="num" style={{ color: ready && counted && diff ? 'var(--danger)' : undefined }}>{!ready ? 'chưa tải được' : !counted ? 'không kiểm' : diff === 0 ? 'khớp với đơn' : `lệch ${diff > 0 ? '+ ' : '− '}${vnd(Math.abs(diff))}${topupTail(diff, (e.cash_topup_vnd || 0) + laterTopupFor(diff, e.cash_topup_vnd, laterTopups(data.handovers, outlet.id, e.business_date)))}`}</strong></div>
              <span className="xs muted">Bấm để xem chi tiết và các ngày trước.</span>
            </Link>
          );
        })()}

        {/* Thông tin kho: một dòng menu như Tiền mặt, không ghi loại nào đang thiếu (Tùng 30/12 15:15, thay thẻ số liệu TK07) */}
        <Link to="/kho" className="list-row card tight">
          <span className="ico-box"><Icon name="box" size={20} /></span>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="strong">Thông tin kho</span>
            <span className="small muted">Tồn kho, nhập hàng</span>
          </span>
          <Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} />
        </Link>

        {/* Bỏ thẻ Việc hôm nay (Tùng 09/12 15:34, 15:37): nhắc đặt vật tư, hạn dùng xem ở Kho */}

      </main>
      <Nav />
    </div>
  );
}
