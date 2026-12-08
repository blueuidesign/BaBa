import { useState } from 'react';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Header, Icon, Loading, MoneyInput, reasonDialog, useToast } from '../components/ui';
import { fetchCashHandovers, isWaiting, receivedOf, splitBox, STATE_LABEL, type CashHandover as Row } from '../lib/cash';

const TONE: Record<string, string> = { pending: 'warn', unreceived: 'warn', skipped: '', received: 'ok', short: 'bad', over: 'bad', cancelled: '' };
const toneStyle = (s: string): React.CSSProperties => {
  const t = TONE[s];
  return { color: t === 'ok' ? 'var(--ink-brand)' : t === 'bad' ? 'var(--danger)' : t === 'warn' ? '#a8571e' : 'var(--ink-muted)', fontWeight: 700 };
};

function eventText(h: Row, e: Row['events'][number]) {
  const who = e.by_name || 'Chủ';
  if (e.kind === 'received') return `${who} ${h.self_received && e === h.events[0] ? 'lấy' : 'bấm Đã nhận đủ'} ${vnd(e.received_vnd)}`;
  if (e.kind === 'short') return `${who} nhận ${vnd(e.received_vnd)}, thiếu ${vnd(h.declared_vnd - (e.received_vnd || 0))}`;
  if (e.kind === 'over') return `${who} nhận ${vnd(e.received_vnd)}, thừa ${vnd((e.received_vnd || 0) - h.declared_vnd)}`;
  if (e.kind === 'unreceived') return `${who} đổi thành Chưa nhận`;
  return `${who} hủy lần báo giao`;
}

/**
 * Tiền mặt (thiết kế TM03–TM09; Hà và Tùng 08/12/2026): nhân viên báo giao tiền cho chủ, mặc định để lại 200k trong két;
 * không bắt giao mỗi ngày; chủ bấm đã nhận đủ hoặc ghi thiếu; đổi đã nhận thành chưa nhận phải có lý do; mọi lần bấm vào lịch sử.
 */
export default function CashHandover() {
  const { outlet, canManage, bump } = useApp();
  const toast = useToast();
  const today = vnToday();
  const [ver, setVer] = useState(0);
  const [tab, setTab] = useState<'wait' | 'hist'>('wait');
  const [keepIn, setKeepIn] = useState<string | null>(null);
  const [boxIn, setBoxIn] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [short, setShort] = useState<{ h: Row; amount: string; note: string } | null>(null);

  const { data, loading } = useLoad(async (oid) => {
    const [rows, end, keep] = await Promise.all([
      fetchCashHandovers(canManage ? null : oid, vnToday(-45)),
      supabase.from('day_ends').select('cash_counted_vnd').eq('outlet_id', oid).eq('business_date', today).eq('status', 'active').limit(1),
      supabase.rpc('cash_keep_default', { p_outlet: oid })
    ]);
    return { rows, counted: (end.data || [])[0]?.cash_counted_vnd as number | null | undefined, ended: !!(end.data || []).length, keepDefault: (keep.data as number) ?? 200000 };
  }, [ver, canManage]);
  if (!outlet) return null;

  const reload = () => { setVer((v) => v + 1); bump(); };
  const rows = data?.rows || [];
  const mine = rows.find((r) => r.outlet_id === outlet.id && r.business_date === today && r.state !== 'cancelled');
  const waiting = rows.filter((r) => isWaiting(r));
  const history = rows.filter((r) => r.state !== 'cancelled' || r.events.length > 1);
  const box = data?.counted != null ? data.counted : boxIn === '' ? null : Number(boxIn);
  const keepWanted = keepIn == null ? data?.keepDefault ?? 200000 : Number(keepIn || 0);
  const { keep, give } = box == null ? { keep: 0, give: 0 } : splitBox(box, keepWanted);

  async function run(fn: string, p: Record<string, unknown>, done: string) {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc(fn, { p: { ...p, client_id: uuid() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return false; }
    toast.show(done);
    reload();
    return true;
  }
  const declare = (k: number) => run('fn_declare_cash_handover', { outlet_id: outlet.id, keep_vnd: k, ...(data?.counted == null ? { box_vnd: box } : {}) },
    box != null && box - k > 0 ? (canManage ? `Đã ghi: chủ lấy ${vnd(box - k)} khỏi két` : `Đã báo giao ${vnd(box - k)} cho chủ`) : 'Đã ghi: hôm nay chưa giao, tiền nằm lại trong két');

  async function unreceive(h: Row) {
    const reason = await reasonDialog({ title: 'Đổi thành chưa nhận?', text: `${h.outlet_name} · ${ddmm(h.business_date)} · ${vnd(h.declared_vnd)}. Lần bấm trước vẫn nằm trong lịch sử.`,
      ok: 'Đổi', cancel: 'Hủy', reason: { label: 'Lý do (bắt buộc)', placeholder: 'Ví dụ: bấm nhầm, đếm lại thấy thiếu', required: true } });
    if (reason) await run('fn_unreceive_cash_handover', { handover_id: h.id, reason }, 'Đã đổi thành chưa nhận');
  }

  return (
    <div className="screen">
      <Header title="Tiền mặt" sub={canManage ? 'Nhận tiền từ nhân viên · mọi cơ sở bạn quản lý' : outlet.name} back="/" />
      <main className="main no-nav">
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        {loading && !data ? <Loading /> : (
          <>
            {/* Giao tiền hôm nay ở cơ sở đang làm việc */}
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row between">
                <span className="strong">{canManage ? 'Lấy tiền khỏi két' : 'Giao tiền cho chủ'}</span>
                <span className="small muted">{outlet.name} · {weekdayLabel(today)} {ddmm(today)}</span>
              </div>
              {mine ? (
                <>
                  <div className="row between"><span>Trong két cuối ngày</span><span className="num strong">{vnd(mine.box_vnd)}</span></div>
                  <div className="row between"><span>Để lại cho ngày mai</span><span className="num strong">{vnd(mine.keep_vnd)}</span></div>
                  <div className="row between"><span className="strong">{mine.self_received ? 'Chủ lấy khỏi két' : 'Giao cho chủ'}</span><span className="num strong" style={{ fontSize: 20 }}>{vnd(mine.declared_vnd)}</span></div>
                  <span className="small" style={toneStyle(mine.state)}>
                    {STATE_LABEL[mine.state]}{mine.state === 'short' ? ` ${vnd(mine.declared_vnd - (receivedOf(mine) || 0))}` : mine.state === 'over' ? ` ${vnd((receivedOf(mine) || 0) - mine.declared_vnd)}` : ''}
                  </span>
                  {(mine.state === 'pending' || mine.state === 'skipped' || mine.state === 'unreceived') && (
                    <button className="btn secondary" disabled={busy} onClick={() => run('fn_cancel_cash_handover', { handover_id: mine.id }, 'Đã hủy lần báo giao, có thể báo lại')}>Báo nhầm, hủy để báo lại</button>
                  )}
                </>
              ) : (
                <>
                  {data?.counted != null ? (
                    <div className="row between"><span>Trong két, đếm lúc ghi cuối ngày</span><span className="num strong">{vnd(data.counted)}</span></div>
                  ) : (
                    <>
                      <span className="small muted">{data?.ended ? 'Bản ghi cuối ngày hôm nay chưa đếm tiền.' : 'Hôm nay chưa ghi cuối ngày.'} Đếm tiền trong két rồi nhập ở đây.</span>
                      <MoneyInput value={boxIn} onChange={setBoxIn} label="Tiền đang có trong két" placeholder="Tiền đang có trong két" />
                    </>
                  )}
                  {box != null && (
                    <>
                      <span className="small strong">Để lại trong két cho ngày mai</span>
                      <MoneyInput value={keepIn == null ? String(keep) : keepIn} onChange={setKeepIn} label="Để lại trong két" />
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className={`chip ${keepWanted === data?.keepDefault ? 'on' : ''}`} onClick={() => setKeepIn(null)}>Để lại {vnd(data?.keepDefault)}</button>
                        <button type="button" className={`chip ${keepWanted === 0 ? 'on' : ''}`} onClick={() => setKeepIn('0')}>{canManage ? 'Lấy hết' : 'Giao hết'}</button>
                      </div>
                      {keepWanted > box && <span className="small muted">Trong két chỉ có {vnd(box)} nên để lại hết.</span>}
                      <div className="row between">
                        <span className="strong">{canManage ? 'Chủ lấy khỏi két' : 'Giao cho chủ'}</span>
                        <span className="num strong" style={{ fontSize: 22 }}>{vnd(give)}</span>
                      </div>
                      {canManage && <span className="small muted">Bạn là chủ cơ sở này: bấm là tiền chuyển từ két sang chủ, không chờ người khác xác nhận.</span>}
                      <div className="row" style={{ gap: 8 }}>
                        <button className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={() => declare(box)}>{canManage ? 'Hôm nay chưa lấy' : 'Hôm nay chưa giao'}</button>
                        <button className="btn" style={{ flex: 1 }} disabled={busy || give <= 0} onClick={() => declare(keep)}>{canManage ? 'Lấy' : 'Giao'} {vnd(give)}</button>
                      </div>
                      <span className="xs muted">Chưa giao thì tiền nằm lại trong két và cộng vào lần giao hôm sau.</span>
                    </>
                  )}
                </>
              )}
            </section>

            <div className="row" style={{ gap: 8 }}>
              <button type="button" className={`chip ${tab === 'wait' ? 'on' : ''}`} onClick={() => setTab('wait')}>Chờ nhận {waiting.length || ''}</button>
              <button type="button" className={`chip ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Lịch sử</button>
              {tab === 'wait' && waiting.length > 0 && <span className="small muted num" style={{ marginLeft: 'auto' }}>{vnd(waiting.reduce((a, r) => a + r.declared_vnd, 0))}</span>}
            </div>

            {tab === 'wait' && (waiting.length === 0 ? (
              <Empty icon="coin" title="Không có tiền chờ nhận" text={canManage ? 'Khi nhân viên báo giao tiền, phiếu hiện ở đây để bạn bấm nhận.' : 'Sau khi bạn báo giao tiền, phiếu nằm ở đây tới khi chủ bấm nhận.'} />
            ) : waiting.map((h) => (
              <section key={h.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="row between">
                  <span className="strong">{h.outlet_name} · {ddmm(h.business_date)}</span>
                  <span className="num strong" style={{ fontSize: 18 }}>{vnd(h.declared_vnd)}</span>
                </div>
                <span className="small muted">{h.created_by_name || 'Nhân viên'} báo giao lúc {timeHM(h.created_at)} · trong két {vnd(h.box_vnd)}, để lại {vnd(h.keep_vnd)}</span>
                {h.state === 'unreceived' && <span className="small" style={toneStyle('unreceived')}>Đã đổi thành chưa nhận: {h.events[h.events.length - 1]?.note}</span>}
                {h.can_manage ? (
                  <div className="row" style={{ gap: 8, marginTop: 4 }}>
                    <button className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={() => { setErr(null); setShort({ h, amount: '', note: '' }); }}>Chưa đủ</button>
                    <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => run('fn_confirm_cash_handover', { handover_id: h.id }, `Đã nhận đủ ${vnd(h.declared_vnd)}`)}>Đã nhận đủ</button>
                  </div>
                ) : <span className="small" style={toneStyle('pending')}>Chờ chủ bấm đã nhận</span>}
              </section>
            )))}

            {tab === 'hist' && (history.length === 0 ? (
              <Empty icon="history" title="Chưa có lần giao tiền nào" text="Mỗi lần báo giao, nhận tiền hay đổi trạng thái đều được ghi lại ở đây." />
            ) : history.map((h) => (
              <section key={h.id} className="card tight" style={{ padding: '10px 14px' }}>
                <div className="row between">
                  <span className="strong">{h.outlet_name} · {ddmm(h.business_date)}</span>
                  <span className="small" style={toneStyle(h.state)}>{STATE_LABEL[h.state]}</span>
                </div>
                <span className="xs muted" style={{ display: 'block' }}>{timeHM(h.created_at)} · {h.created_by_name || 'Nhân viên'} {h.declared_vnd > 0 ? `báo giao ${vnd(h.declared_vnd)}` : 'ghi chưa giao'}, để lại {vnd(h.keep_vnd)}</span>
                {h.events.map((e) => (
                  <span key={e.id} className="xs muted" style={{ display: 'block' }}>{ddmm(e.created_at.slice(0, 10)) !== ddmm(h.business_date) ? `${ddmm(e.created_at.slice(0, 10))} ` : ''}{timeHM(e.created_at)} · {eventText(h, e)}{e.note ? ` · "${e.note}"` : ''}</span>
                ))}
                {h.can_manage && ['received', 'short', 'over'].includes(h.state) && (
                  <button type="button" className="chip" style={{ marginTop: 8 }} disabled={busy} onClick={() => unreceive(h)}>Đổi thành chưa nhận</button>
                )}
              </section>
            )))}
            <span className="xs muted">Hiện 45 ngày gần nhất. Mỗi lần bấm là một dòng mới, có giờ và tên người; không dòng nào bị sửa hay xóa.</span>
          </>
        )}
      </main>

      {short && (
        <>
          <div className="sheet-back" onClick={() => setShort(null)} />
          <div className="sheet" role="dialog" aria-label="Chưa đủ tiền">
            <strong style={{ fontSize: 17 }}>{short.h.outlet_name} · {ddmm(short.h.business_date)} · chưa đủ</strong>
            <div className="row between"><span>{short.h.created_by_name || 'Nhân viên'} báo giao</span><span className="num strong">{vnd(short.h.declared_vnd)}</span></div>
            <span className="small strong">Thực nhận</span>
            <MoneyInput value={short.amount} onChange={(v) => setShort({ ...short, amount: v })} label="Thực nhận" big />
            {short.amount !== '' && Number(short.amount) !== short.h.declared_vnd && (
              <div className="row between"><span className="strong">{Number(short.amount) < short.h.declared_vnd ? 'Thiếu' : 'Thừa'}</span>
                <span className="num strong" style={{ color: 'var(--danger)' }}>{vnd(Math.abs(short.h.declared_vnd - Number(short.amount)))}</span></div>
            )}
            <label className="field">
              <span className="small strong">Ghi chú (bắt buộc)</span>
              <textarea rows={2} value={short.note} placeholder="Ví dụ: đếm 2 lần, thiếu 1 tờ 10k" onChange={(e) => setShort({ ...short, note: e.target.value })} />
            </label>
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => setShort(null)}>Hủy</button>
              <button className="btn" style={{ flex: 1 }} disabled={busy || short.amount === '' || Number(short.amount) === short.h.declared_vnd || !short.note.trim()}
                onClick={async () => { if (await run('fn_confirm_cash_handover', { handover_id: short.h.id, received_vnd: Number(short.amount), note: short.note.trim() }, 'Đã lưu số thực nhận')) setShort(null); }}>Lưu</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
