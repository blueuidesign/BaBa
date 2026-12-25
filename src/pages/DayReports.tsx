import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DayNav, KitchenDayPanel, OUTLET_DOT } from './KitchenReports';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Header, Icon, Loading, reasonDialog, useToast } from '../components/ui';
import { errorText, supabase } from '../lib/supabase';
import { uuid } from '../lib/format';
import { usePeople } from '../lib/waste';
import { fetchAttSettings, hoursLabel } from '../lib/attendance';
import { giverLabel, isWaiting } from '../lib/cash';
import { AfterCountPart, UnpaidAtCount } from '../components/CashAtCount';
import { CashFixPart, FixedVnd, TopupBack } from '../components/CashFix';
import { TopupRows } from '../components/CashTopup';
import { topupTail } from '../lib/topup';
import HandoverShort from '../components/HandoverShort';
import { lateOrderNote } from '../lib/backdate';
import { OLD_CASH, OldCashRows } from '../components/OldCash';
import { buVnd, cashDiff, fetchDayReport, moneyBlock, fetchMonthSummaries, localDate, localHM, pendingSteps, reportText } from '../lib/dayReport';

const shiftDay = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
const ok: React.CSSProperties = { color: 'var(--ink-brand)', fontWeight: 700 };
const bad: React.CSSProperties = { color: 'var(--danger)', fontWeight: 700 };
const warn: React.CSSProperties = { color: '#a8571e', fontWeight: 700 };
const Row = ({ a, b, total, sub, ind, top }: { a: React.ReactNode; b: React.ReactNode; total?: boolean; sub?: boolean; ind?: boolean; top?: boolean }) => (
  <div className="row between" style={{ padding: '3px 0', borderTop: total || top ? '1px solid var(--border)' : undefined, marginTop: total || top ? 4 : 0, fontWeight: total ? 700 : undefined, paddingLeft: sub || ind ? 12 : 0 }}>
    <span className={sub ? 'small muted' : undefined}>{a}</span><span className="num" style={{ fontWeight: sub || ind ? 500 : 700, whiteSpace: 'nowrap' }}>{b}</span>
  </div>
);
const Sec = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <div style={{ marginTop: 10 }}><div className="xs strong muted" style={{ letterSpacing: 0.4 }}>{t}</div>{children}</div>
);
const diffLabel = (d: number | null, topup?: number | null) => (d == null ? <span className="muted">chưa đếm</span> : d === 0 ? <span style={ok}>khớp</span> : <span style={bad}>{d < 0 ? `thiếu ${vnd(-d)}${topupTail(d, topup)}` : `thừa ${vnd(d)}`}</span>);

/**
 * Báo cáo cuối ngày (thiết kế BK13, BK14, BK15, CN15; Tùng 08/12/2026 15:13): mở là thấy báo cáo hôm nay của cơ sở đang chọn,
 * đổi nhanh sang cơ sở khác và ngày khác, có danh sách theo ngày. Nhân viên thấy báo cáo của cơ sở mình.
 */
export default function DayReports() {
  const { outlet, outlets, catalog, canManage, bump, scopeOutlets } = useApp();
  const toast = useToast();
  const today = vnToday();
  // Chỉ các cơ sở trong phạm vi đang chọn (Tùng 09/12 16:26): chi nhánh thì chỉ nó; bếp thì bếp và các chi nhánh của bếp
  const pool = canManage && scopeOutlets.length ? scopeOutlets : outlets.filter((o) => o.id === outlet?.id);
  const shops = pool.filter((o) => o.model !== 'KITCHEN');
  // Bếp là một nút trong hàng chọn cơ sở (thiết kế BK20); ở cơ sở bếp thì mở báo cáo bếp
  const kitchens = pool.filter((o) => o.model === 'KITCHEN');
  // Mở từ Cần xử lý: ?o=<cơ sở>&d=<ngày> thì mở đúng báo cáo đó
  const [params] = useSearchParams();
  const [oid, setOid] = useState<string | null>(params.get('o'));
  const [kid, setKid] = useState<string | null>(!params.get('o') && outlet?.model === 'KITCHEN' ? outlet.id : null);
  const [date, setDate] = useState(params.get('d') && params.get('d')! <= today ? params.get('d')! : today);
  const [tab, setTab] = useState<'one' | 'list'>('one');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [ver, setVer] = useState(0);
  const cur = shops.find((o) => o.id === (oid || outlet?.id)) || shops[0] || null;
  const people = usePeople(cur?.id);
  const pname = (id: string | null) => (id && people.find((p) => p.user_id === id)?.name) || null;
  const prod = (id: string) => catalog?.allProducts.find((p) => p.id === id)?.name || 'Món';

  const { data, loading } = useLoad(async () => {
    if (!cur) return null;
    const [rep, st, grants, olds] = await Promise.all([fetchDayReport(cur.id, date), fetchAttSettings(cur.id).catch(() => null),
      supabase.from('day_end_edit_grants').select('id,reason,created_at,used_at,granted_by').eq('outlet_id', cur.id).eq('business_date', date).order('created_at', { ascending: false }),
      supabase.from('day_ends').select('id,created_at,created_by,cash_counted_vnd,transfer_counted_vnd,left_total,waste_total').eq('outlet_id', cur.id).eq('business_date', date).eq('status', 'reversed').order('created_at')]);
    return { rep, st, grants: (grants.data || []) as { id: string; reason: string | null; created_at: string; used_at: string | null; granted_by: string | null }[],
      olds: (olds.data || []) as { id: string; created_at: string; created_by: string | null; cash_counted_vnd: number | null; transfer_counted_vnd: number | null; left_total: number; waste_total: number }[] };
  }, [cur?.id, date, ver]);
  const { data: ended } = useLoad(async () => {
    const { data: rows } = await supabase.from('day_ends').select('outlet_id').eq('business_date', date).eq('status', 'active');
    return new Set((rows || []).map((x: { outlet_id: string }) => x.outlet_id));
  }, [date, ver]);
  const { data: list, loading: listLoading } = useLoad(async () => (tab === 'list' ? fetchMonthSummaries(shops.map((o) => o.id), `${month}-01`, monthEnd(month)) : null), [tab, month, shops.length]);
  if (!outlet) return null;

  const r = data?.rep?.outletId === cur?.id && data?.rep?.date === date ? data.rep : null;
  const st = data?.st || null;
  const lateEnd = (ts: string, d: string) => !!st && (localDate(ts) > d || localHM(ts) > st.day_end_deadline);
  const copy = async () => {
    if (!r || !cur) return;
    try { await navigator.clipboard.writeText(reportText(r, cur.name, prod, pname)); toast.show('Đã sao chép nội dung'); } catch { toast.show('Máy không cho sao chép. Bấm giữ vào báo cáo để chọn chữ.'); return; }
    // Bấm Sao chép là xong bước Báo cáo cuối ngày ở thẻ Hôm nay (0123, Tùng 09/12 16:36). Lỗi ghi thì bỏ qua, không chặn việc sao chép.
    if (r.end) void supabase.rpc('fn_mark_report_copied', { p: { day_end_id: r.end.id, client_id: uuid() } }).then(() => bump());
  };
  const openGrant = (data?.grants || []).find((g) => !g.used_at) || null;
  const lastGrant = (data?.grants || [])[0] || null;
  const olds = data?.olds || [];
  const daysOld = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000);
  const iManage = !!cur && (cur.role === 'owner' || cur.role === 'admin');
  async function allowEdit() {
    if (!cur) return;
    const reason = await reasonDialog({ title: `Cho sửa báo cáo ${ddmm(date)}?`, text: 'Nhân viên sẽ ghi cuối ngày lại một lần, đủ các bước. Bản hiện tại vẫn được giữ để xem. Quyền này dùng được một lần.',
      ok: 'Cho sửa', cancel: 'Hủy', tone: 'info', reason: { label: 'Lý do (không bắt buộc)', placeholder: 'Ví dụ: cân nhầm hộp hạt điều' } });
    if (reason == null) return;
    const { error } = await supabase.rpc('fn_grant_day_end_edit', { p: { outlet_id: cur.id, business_date: date, reason, client_id: uuid() } });
    if (error) return toast.show(errorText(error));
    toast.show('Đã cho sửa. Nhân viên mở Ghi cuối ngày để ghi lại.');
    setVer((v) => v + 1);
  }
  // Hàng chọn cơ sở (thiết kế BK13, BK20): ô màu theo thứ tự, ✓ khi ngày đó đã có báo cáo, ! khi chưa; bếp luôn ✓ vì app tự tạo
  const chips = (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      {[...shops, ...kitchens].map((o, n) => {
        const on = o.model === 'KITCHEN' ? kid === o.id : !kid && cur?.id === o.id;
        const done = o.model === 'KITCHEN' || !!ended?.has(o.id);
        return (
          <button key={o.id} type="button" onClick={() => (o.model === 'KITCHEN' ? setKid(o.id) : (setKid(null), setOid(o.id)))}
            style={{ border: `1.5px solid ${on ? 'var(--brand)' : 'var(--border)'}`, borderRadius: 999, padding: '4px 10px', fontSize: 12, fontWeight: 600,
              color: on ? 'var(--ink-brand)' : 'var(--ink-2, #555)', background: on ? 'var(--brand-50, #EAF2EC)' : 'var(--bg-100, #fff)', whiteSpace: 'nowrap', cursor: 'pointer' }}>
            <i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: OUTLET_DOT[n % OUTLET_DOT.length], marginRight: 6 }} />
            {o.name} {ended !== undefined && <b style={{ color: done ? 'var(--ink-brand)' : 'var(--danger)' }}>{done ? '✓' : '!'}</b>}
          </button>
        );
      })}
    </div>
  );
  const dayNav = <DayNav date={date} today={today} onChange={setDate} />;

  return (
    <div className="screen">
      <Header title="Báo cáo cuối ngày" sub={tab === 'one' ? `${(kid && kitchens.find((k) => k.id === kid)?.name) || cur?.name || ''} · ${weekdayLabel(date).replace(',', '')}` : 'Danh sách theo ngày'} back="/"
        right={<button type="button" onClick={() => setTab(tab === 'one' ? 'list' : 'one')} style={{ all: 'unset', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, color: 'var(--ink-brand)' }}>{tab === 'one' ? 'Danh sách' : 'Một ngày'}</button>} />
      {toast.node}
      <main className={`main no-nav${kid && tab === 'one' ? ' with-bar' : ''}`}>
        {kid && tab === 'one' ? <KitchenDayPanel kitchenId={kid} date={date} chips={chips} dayNav={dayNav} />
          : !cur ? <Empty icon="chart" title="Chưa có chi nhánh nào" text="Báo cáo cuối ngày dành cho chi nhánh bán hàng." /> : tab === 'one' ? (
          <>
            {shops.length + kitchens.length > 1 && chips}
            {dayNav}
            {loading && !r ? <Loading /> : !r ? null : (
              <>
                {r.end ? (
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <span className="chip" style={lateEnd(r.end.created_at, date) ? bad : ok}>Nộp {localHM(r.end.created_at)}{localDate(r.end.created_at) !== date ? ` ngày ${ddmm(localDate(r.end.created_at))}` : ''} · {lateEnd(r.end.created_at, date) ? 'trễ hạn' : 'đúng hạn'}</span>
                    <span className="chip">Két {diffLabel(cashDiff(r.end), buVnd(r.end, cashDiff(r.end), r.laterBu || []))}</span>
                    {r.handover && isWaiting(r.handover) && <Link to="/tien-mat" className="chip" style={warn}>Tiền mặt chờ nhận</Link>}
                  </div>
                ) : (
                  <div className="alert danger" role="status"><Icon name="warn" size={18} sw={2} />
                    <span><b>Chưa ghi cuối ngày.</b> {r.att.length === 0 && r.sales.orders_count === 0 ? `Ngày ${ddmm(date)} không ai chấm công và không có đơn: coi là ngày nghỉ bán.`
                      : date < today || (st && new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()) > st.day_end_deadline)
                        ? `Đã quá hạn ghi cuối ngày${st ? ` ${st.day_end_deadline}` : ''}. Dưới đây là số app đang có từ đơn bán và chấm công.` : `Chưa tới hạn ghi cuối ngày${st ? ` ${st.day_end_deadline}` : ''}. Dưới đây là số app đang có.`}</span></div>
                )}
                <section className="card">
                  <div className="strong">BÁO CÁO CUỐI NGÀY {ddmm(date)} · {cur.name.toUpperCase()}</div>
                  <div className="small muted">{r.end ? `${pname(r.end.created_by) || 'Nhân viên'} ghi cuối ngày lúc ${localHM(r.end.created_at)}${localDate(r.end.created_at) !== date ? ` ngày ${ddmm(localDate(r.end.created_at))} (ghi bù)` : ''}` : 'Chưa ghi cuối ngày'} · <b>số liệu cập nhật {localHM(new Date().toISOString())}</b></div>
                  {/* 0162 (BL01, BL02, Tùng 11/12 14:28): tiền tính lại từ dữ liệu mới nhất, dạng phép tính; chỉ Đếm được giữ số đã gõ */}
                  {(() => { const m = moneyBlock(r); const e = r.end; return (
                    <Sec t="TIỀN MẶT">
                      {/* 0173 (Tùng 13/12 20:35, S8; ST08): số đã sửa thay vào số cũ, số cũ gạch */}
                      <Row a="Két đầu ca" b={m.open == null ? 'chưa ghi' : e?.fix?.cash_open_vnd ? <FixedVnd now={m.open} before={e.snap?.cash_open_vnd} /> : vnd(m.open)} />
                      {m.givenOpen > 0 && <Row sub a="gồm chủ cơ sở giao" b={vnd(m.givenOpen)} />}
                      {(m.givenShift > 0 || !!e?.fix?.cash_given_vnd) && <Row ind a="+ Chủ giao trong ca" b={e?.fix?.cash_given_vnd ? <FixedVnd now={m.givenShift} before={e.snap?.cash_given_vnd} /> : vnd(m.givenShift)} />}
                      {m.spent > 0 && <Row ind a={<>− Chi từ két{m.spentNote ? <span className="muted"> ({m.spentNote})</span> : null}</>} b={vnd(m.spent)} />}
                      <Row ind a="+ Bán tiền mặt" b={e?.fix?.expected_cash_vnd ? <FixedVnd now={m.cash - m.cashOld} before={(e.snap?.expected_cash_vnd || 0) - m.cashOld} /> : vnd(m.cash - m.cashOld)} />
                      {m.cashOld > 0 && <Row ind a={`+ ${OLD_CASH}`} b={vnd(m.cashOld)} />}
                      {m.cashOld > 0 && <OldCashRows rows={r.oldCash || []} link />}
                      {(m.taken > 0 || !!e?.fix?.cash_taken_vnd) && <Row ind a="− Giao chủ trong ca" b={e?.fix?.cash_taken_vnd ? <FixedVnd now={m.taken} before={e.snap?.cash_taken_vnd} /> : vnd(m.taken)} />}
                      {m.taken > 0 && r.taken.length > 1 && r.taken.map((h) => <Row key={h.id} sub a={`${localHM(h.created_at)} ${giverLabel(h)}`} b={vnd(h.declared_vnd)} />)}
                      <div style={{ paddingLeft: 12 }}><Row a="= Lẽ ra trong hộp" b={vnd(m.total)} /></div>
                      <Row top a={<>Đếm được{e && e.cash_counted_vnd != null ? <span className="muted"> (lúc {localHM(e.created_at)})</span> : null}</>} b={e && e.cash_counted_vnd != null ? vnd(e.cash_counted_vnd) : <span style={bad}>chưa đếm</span>} />
                      {e && e.cash_counted_vnd != null && <div style={{ textAlign: 'right', textTransform: 'uppercase' }}>{diffLabel(cashDiff(e))}</div>}
                      {e && e.cash_counted_vnd != null && <TopupRows small counted={e.cash_counted_vnd} topup={e.cash_topup_vnd} />}
                      {/* 0205 (BU13): bù lúc bàn giao, ghi rõ bù lúc nào */}
                      {e && (r.laterBu || []).map((h) => <Row key={h.id} a={<>+ Nhân viên bù <span className="muted">(lúc bàn giao {localHM(h.created_at)})</span></>} b={vnd(h.topup_vnd || 0)} />)}
                      <HandoverShort rows={r.taken} />
                      {e?.cash_diff_reason && <div className="small muted">Lý do lệch{e.fix ? ' lúc đếm' : ''}: {e.cash_diff_reason}</div>}
                      {e && <CashFixPart e={e} outletId={cur.id} date={date} canManage={canManage} onSaved={() => { setVer((v) => v + 1); bump(); }} />}
                      {/* 0206 (SD14): bù dư vì nhớ khoản chi muộn */}
                      {e && <TopupBack e={e} later={r.laterBu || []} outletId={cur.id} date={date} canManage={canManage} inBox={r.after && !r.after.handover_at && r.after.items.every((x) => x.kind === 'topup_back') ? (e.cash_counted_vnd || 0) + (e.cash_topup_vnd || 0) + r.after.delta_vnd : null} />}
                      {/* 0171 (BL05–BL09, Tùng 12/12 20:25–20:38): số trên là lúc đếm; khoản đổi sau khi đếm tách riêng */}
                      {r.after && <UnpaidAtCount a={r.after} date={date} />}
                      {r.after && <AfterCountPart a={r.after} date={date} outAt={r.att.map((a) => a.out_at).filter((x): x is string => !!x).sort()[0] || null} />}
                      {e?.money_note && <div className="small muted">Ghi chú tiền: {e.money_note}</div>}
                      {m.transfer > 0 && <Row top a={<>Chuyển khoản <span className="muted">(chỉ ghi ra)</span></>} b={vnd(m.transfer)} />}
                      {/* 0168 (Tùng 11/12 16:44): khoản chi ghi sau lúc chấm ra, không trừ két, chỉ ghi để theo dõi */}
                      {(r.offShiftExpenses || []).length > 0 && <Row top a={<>Chi không lấy từ két <span className="muted">(chỉ ghi ra: {r.offShiftExpenses!.map((x) => `${x.name} ${vnd(x.amount)}`).join(', ')})</span></>} b={vnd(r.offShiftExpenses!.reduce((a, x) => a + x.amount, 0))} />}
                    </Sec>); })()}
                  {/* Tùng 10/12 20:19: chấm công dưới phần Tiền */}
                  {r.att.length === 0 && <Sec t="CHẤM CÔNG"><div className="muted">Chưa ai chấm công</div></Sec>}
                  {r.att.length > 0 && (
                    <Sec t="CHẤM CÔNG">{r.att.map((a) => (
                      <Row key={a.user_id} a={<>{a.name} · vào <span style={a.in_late ? bad : undefined}>{a.in_time}{a.in_late ? ' trễ' : ''}</span> · ra {a.out_time || <span style={a.out_missing ? bad : undefined}>{a.out_missing ? 'quên chấm' : 'chưa chấm'}</span>}</>}
                        b={a.no_credit ? <span style={bad}>không tính công</span> : hoursLabel(a.work_minutes)} />))}</Sec>
                  )}
                  <Sec t="BÁN HÀNG">
                    <Row total a="Doanh thu" b={vnd(r.sales.revenue_vnd)} />
                    <div>{r.sales.bottles} ly bán · {r.sales.gift_bottles || 0} tặng</div>
                  </Sec>
                  {/* 0219 (NB07): đơn ghi vào sau ngày bán, hoặc bán chịu và khách trả tiền mặt ngày khác */}
                  {(r.late || []).length > 0 && (
                    <Sec t={r.late!.some((o) => o.backdated) ? 'ĐƠN GHI BÙ, TRẢ TIỀN SAU' : 'ĐƠN TRẢ TIỀN SAU'}>{r.late!.map((o) => (
                      <Link key={o.id} to={`/bao-cao/don/${o.id}?from=ds`} className="row" style={{ gap: 8, minHeight: 44, color: 'inherit', textDecoration: 'none' }}>
                        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}><span className="small strong">Đơn #{o.seq_in_day}</span><span className="xs muted">{lateOrderNote(o, pname(o.created_by), localDate)}</span></span>
                        <b className="num small">{vnd(o.total_vnd)}</b><Icon name="chev" size={16} style={{ color: 'var(--ink-muted)' }} />
                      </Link>))}</Sec>
                  )}
                  {!r.end && <Sec t="CHAI HỦY · CHAI TỒN · HÀNG HỎNG"><div style={bad}>Chưa ghi (ghi ở Ghi cuối ngày)</div></Sec>}
                  {r.end && (
                    <Sec t="CHAI HỦY · CHAI TỒN · HÀNG HỎNG">
                      <Row a="Chai hủy" b={r.end.waste_total} />
                      {r.end.day_end_lines.filter((l) => l.waste_qty > 0).map((l) => <Row key={`w${l.product_id}`} sub a={prod(l.product_id)} b={l.waste_qty} />)}
                      <Row a="Chai tồn sang mai" b={r.end.left_total} />
                      {r.end.day_end_lines.filter((l) => l.left_qty > 0).map((l) => <Row key={`l${l.product_id}`} sub a={prod(l.product_id)} b={l.left_qty} />)}
                      <Row a="Hàng hỏng" b={r.damageCount ? vnd(r.damageVnd) : 'không có'} />
                    </Sec>
                  )}
                  {/* BL02 (Tùng 11/12 14:28): việc chưa làm ghi thẳng vào báo cáo */}
                  {pendingSteps(r).length > 0 && <Sec t="CHƯA LÀM"><div style={bad}>{pendingSteps(r).join(' · ')}</div></Sec>}
                </section>
                {r.end && (olds.length > 0 || lastGrant) && (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="strong">Bản {olds.length + 1}{olds.length > 0 ? ' · đã ghi lại' : ''}</span>
                    {olds.map((o, i) => (
                      <span key={o.id} className="small muted">Bản {i + 1} · {pname(o.created_by) || 'Nhân viên'} ghi {localHM(o.created_at)}{localDate(o.created_at) !== date ? ` ngày ${ddmm(localDate(o.created_at))}` : ''} · két đếm {o.cash_counted_vnd != null ? vnd(o.cash_counted_vnd) : 'chưa đếm'} · hủy {o.waste_total} · tồn {o.left_total}</span>
                    ))}
                    {lastGrant && <span className="small" style={openGrant ? warn : undefined}>{openGrant ? 'Đã cho sửa' : 'Lần cho sửa gần nhất'} lúc {localHM(lastGrant.created_at)} ngày {ddmm(localDate(lastGrant.created_at))}{lastGrant.reason ? ` · "${lastGrant.reason}"` : ''}{openGrant ? ' · chờ nhân viên ghi lại' : ' · đã dùng'}</span>}
                  </section>
                )}
                {iManage && r.end && !openGrant && (
                  daysOld <= 3
                    ? <button className="btn secondary block" onClick={allowEdit}>Cho sửa báo cáo</button>
                    : <span className="xs muted">Đã quá 3 ngày kể từ ngày của báo cáo nên không cho nhân viên sửa được nữa. Chủ cơ sở vẫn tự sửa được ở Ghi cuối ngày.</span>
                )}
                <div className="row" style={{ gap: 8 }}>
                  <Link className="btn secondary" style={{ flex: 1 }} to={`/cuoi-ngay${date === today ? '' : `?ngay=${date}`}`}>{r.end ? 'Mở bản ghi cuối ngày' : canManage ? 'Ghi cuối ngày' : 'Xem ngày này'}</Link>
                  <button className="btn" style={{ flex: 1 }} onClick={copy}>Sao chép</button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
              <span className="chip on">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</span>
              <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            </div>
            {listLoading && !list ? <Loading /> : !list?.length ? (
              <Empty icon="chart" title="Tháng này chưa có ngày nào" text="Ngày có đơn bán, có chấm công hoặc đã ghi cuối ngày sẽ hiện ở đây." />
            ) : [...new Set(list.map((s) => s.date))].map((d) => (
              <section key={d} className="card tight" style={{ padding: '8px 14px' }}>
                <div className="xs strong muted" style={{ padding: '4px 0' }}>{weekdayLabel(d).toUpperCase()}</div>
                {list.filter((s) => s.date === d).map((s) => {
                  const name = shops.find((o) => o.id === s.outletId)?.name || '';
                  const overdue = !s.ended_at && (s.attended || s.revenue > 0) && d < today;
                  return (
                    <button key={s.outletId} type="button" onClick={() => { setOid(s.outletId); setDate(d); setTab('one'); }} style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer', padding: '7px 0', borderTop: '1px solid var(--border)' }}>
                      <div className="row between"><span className="strong">{name}</span>
                        <span className="small" style={s.ended_at ? (localDate(s.ended_at) !== d ? bad : ok) : overdue ? bad : undefined}>{s.ended_at ? `${localDate(s.ended_at) !== d ? `ghi bù ${ddmm(localDate(s.ended_at))} ` : ''}${localHM(s.ended_at)}` : overdue ? 'chưa ghi cuối ngày' : 'chưa ghi'}</span></div>
                      <span className="xs muted" style={{ display: 'block' }}>
                        {vnd(s.revenue)} · két {s.ended_at ? diffLabel(s.cashDiff, s.topup) : '–'} · tiền mặt {s.handover ? <span style={isWaiting(s.handover) ? warn : s.handover.state === 'short' ? bad : undefined}>{s.handover.declared_vnd === 0 ? 'chưa giao' : isWaiting(s.handover) ? `chờ nhận ${vnd(s.handover.declared_vnd)}` : s.handover.state === 'short' ? 'nhận thiếu' : 'đã nhận'}</span> : 'chưa báo giao'}
                        {!s.attended && ' · không chấm công'}
                      </span>
                    </button>
                  );
                })}
              </section>
            ))}
          </>
        )}
      </main>
    </div>
  );
}
