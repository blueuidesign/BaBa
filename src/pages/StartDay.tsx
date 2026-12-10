import { fetchCashGives, type CashGive } from '../lib/cashGive';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Header, Loading, MoneyInput, useToast } from '../components/ui';
import { AttendancePhotos } from '../components/AttendancePhotos';
import { fetchAttendance, fetchAttSettings, fetchPendingDay, hoursLabel, minutesBetween, workFrom } from '../lib/attendance';
import { fetchCashHandovers } from '../lib/cash';

const nowHM = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

function StepBar({ step, total }: { step: number; total: number }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {Array.from({ length: total }).map((_, i) => <i key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < step ? 'var(--brand)' : 'var(--border)' }} />)}
    </div>
  );
}

/**
 * Ghi đầu ngày (thiết kế CC01, CC01b, CC01c; Tùng 08/12/2026 16:05): một chức năng chia 3 bước.
 * 1 Chấm công: bấm là ghi giờ ngay theo máy chủ. 2 Tiền có sẵn trong két (số để lại hôm trước). Ảnh cơ sở là bước riêng /chup-anh (0118).
 * kind="out" là Chấm công cuối ngày (CC03): chấm ra rồi chụp ảnh.
 */
export default function StartDay({ kind = 'in' }: { kind?: 'in' | 'out' }) {
  const { outlet, profile, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const today = vnToday();
  const [ver, setVer] = useState(0);
  const [clock, setClock] = useState(nowHM());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [shortBox, setShortBox] = useState(false);
  const [cashIn, setCashIn] = useState('');
  const [note, setNote] = useState('');
  const [lateNote, setLateNote] = useState('');
  useEffect(() => { const t = setInterval(() => setClock(nowHM()), 15000); return () => clearInterval(t); }, []);

  const { data, loading } = useLoad(async (oid) => {
    const [st, rows, open, hand, lastEnd, pending, gives] = await Promise.all([
      fetchAttSettings(oid),
      fetchAttendance(oid, today, today),
      supabase.from('cash_opens').select('amount_vnd').eq('outlet_id', oid).eq('business_date', today).order('created_at', { ascending: false }).limit(1),
      fetchCashHandovers(oid, vnToday(-45)).catch(() => []),
      supabase.from('day_ends').select('business_date,cash_counted_vnd').eq('outlet_id', oid).eq('status', 'active').lt('business_date', today)
        .not('cash_counted_vnd', 'is', null).order('business_date', { ascending: false }).limit(1),
      fetchPendingDay(oid),
      fetchCashGives(oid, today, today).catch(() => [] as CashGive[])
    ]);
    // Số có sẵn trong két: phần để lại ở lần giao tiền gần nhất; chưa có giao tiền thì số đếm lúc ghi cuối ngày gần nhất
    const kept = hand.find((h) => h.outlet_id === oid && h.business_date < today && h.state !== 'cancelled');
    const end = lastEnd.data?.[0];
    // 0146 (Tùng 10/12 20:29): két đầu ca đếm gộp tiền chủ giao hôm nay, ghi rõ chủ giao bao nhiêu
    const given = gives.filter((g) => g.outlet_id === oid && g.state !== 'cancelled').reduce((a, g) => a + g.effective_vnd, 0);
    const base = kept && (!end || kept.business_date >= end.business_date) ? { amount: kept.keep_vnd, date: kept.business_date, kept: true }
      : end ? { amount: end.cash_counted_vnd || 0, date: end.business_date, kept: false } : null;
    const hint = base ? { ...base, prev: base.amount, given, amount: base.amount + given } : null;
    return { given: gives.filter((g) => g.outlet_id === oid && g.state !== 'cancelled').reduce((a, g) => a + g.effective_vnd, 0), st, pending, me: rows.find((r) => r.user_id === profile?.id && !!r.in_id) || null, cashOpen: (open.data || [])[0]?.amount_vnd as number | undefined, hint };
  }, [ver, profile?.id]);
  if (!outlet) return null;
  if (outlet.model === 'KITCHEN') {
    return (<div className="screen"><Header title="Ghi đầu ngày" sub={outlet.name} back="/" /><main className="main no-nav"><p className="muted">Bếp chính chưa dùng chấm công.</p></main></div>);
  }

  const st = data?.st;
  const me = data?.me || null;
  const eventId = kind === 'in' ? me?.in_id : me?.out_id;
  const photos = [...new Set([...(kind === 'in' ? me?.in_photos || [] : me?.out_photos || []), ...added])];
  const need = st?.photos_per_check ?? 2;
  const cashDone = data?.cashOpen != null;
  // Ghi đầu ngày: chấm công, tiền két (ảnh cơ sở là bước Chụp ảnh riêng, Tùng 09/12 15:25). Chấm ra: chấm, ảnh.
  const total = 2;
  const step = kind === 'in' ? (!eventId ? 1 : !cashDone ? 2 : 3) : (!eventId ? 1 : photos.length < need ? 2 : 3);
  const title = kind === 'in' ? 'Ghi đầu ngày' : 'Chấm công cuối ngày';
  const deadline = kind === 'in' ? st?.checkin_deadline : st?.checkout_deadline;
  const left = deadline ? minutesBetween(clock, deadline) : 0;

  async function rpc(fn: string, p: Record<string, unknown>) {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc(fn, { p: { ...p, client_id: uuid() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return false; }
    setVer((v) => v + 1); bump();
    return true;
  }
  const saveCash = async (amount: number, expected: number | null, n: string) => {
    if (await rpc('fn_confirm_cash_open', { outlet_id: outlet.id, amount_vnd: amount, expected_vnd: expected, note: n })) { setShortBox(false); toast.show('Đã ghi đầu ngày. Bắt đầu bán được rồi.'); nav('/'); }
  };

  return (
    <div className="screen">
      <Header title={title} sub={`${outlet.name} · ${weekdayLabel(today)}${step <= total ? ` · bước ${step}/${total}` : ''}`} back="/" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !st ? <p className="err">Chưa tải được mốc giờ chấm công. Kiểm tra mạng rồi mở lại.</p> : (
          <>
            <StepBar step={Math.min(step, total)} total={total} />
            {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}

            {kind === 'in' && !me && data?.pending ? (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="strong">Ghi cuối ngày {ddmm(data.pending)} trước</span>
                <span className="small muted">Ngày {ddmm(data.pending)} chưa ghi cuối ngày nên hôm nay chưa chấm công được. Ghi xong thì quay lại Ghi đầu ngày. Nên cân và đếm trước khi bán, để số vẫn là số cuối ngày hôm đó.</span>
                <span className="small">Hạn chấm công hôm nay: <b>{st.checkin_deadline}</b> · bây giờ <b className="num">{clock}</b></span>
                <button className="btn lg block" onClick={() => nav(`/cuoi-ngay?ngay=${data.pending}`)}>Ghi cuối ngày {ddmm(data.pending)}</button>
              </section>
            ) : kind === 'out' && !me?.out_id && me && st.checkout_open && minutesBetween(clock, st.checkout_open) > 0 ? (
              // 0137 (Tùng 10/12 10:36): chấm công cuối ngày mở từ checkout_open
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="strong">Chấm công cuối ngày mở từ {st.checkout_open}</span>
                <span className="small muted">Bây giờ <b className="num">{clock}</b>. Từ {st.checkout_open} chấm ra được; chấm trước {st.work_end} thì công tính tới giờ chấm ra.</span>
                <button className="btn secondary block" onClick={() => nav('/ban')}>Về màn Bán</button>
              </section>
            ) : kind === 'out' && !me?.out_id && me && minutesBetween(clock, st.checkout_last) < 0 ? (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="strong" style={{ color: 'var(--danger)' }}>Đã quá hạn chấm công cuối cùng {st.checkout_last}</span>
                <span className="small muted">Hôm nay bạn chưa chấm ra nên ngày này chờ chủ cơ sở duyệt mới được tính công. Báo chủ cơ sở lý do.</span>
              </section>
            ) : step === 1 && kind === 'out' && !me ? (
              <section className="card"><span className="strong">Hôm nay bạn chưa chấm công đầu ngày</span>
                <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Chưa chấm vào thì chưa chấm ra được.</span>
                <button className="btn block" style={{ marginTop: 10 }} onClick={() => nav('/dau-ngay')}>Ghi đầu ngày</button></section>
            ) : step === 1 ? (
              <>
                <section className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
                  <div className="small muted">Bây giờ</div>
                  <div className="num" style={{ fontSize: 56, fontWeight: 700, lineHeight: '62px' }}>{clock}</div>
                  <div className="small strong" style={{ color: left >= 0 ? 'var(--ink-brand)' : 'var(--danger)', marginTop: 6 }}>
                    {left >= 0 ? `Còn ${left} phút tới hạn ${deadline}` : `Đã quá hạn ${deadline} ${-left} phút`}
                  </div>
                </section>
                {kind === 'in' ? (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span className="strong">Cách tính công</span>
                    <div className="row between"><span>Chấm {st.checkin_earliest || '05:45'}–{st.checkin_deadline}</span><span className="strong">tính công từ {st.work_start}</span></div>
                                        <div className="row between"><span>Chấm {st.checkin_deadline}–{st.late_cutoff || '07:00'}</span><span className="strong">từ {st.work_start}, trừ {vnd(st.late_penalty_vnd ?? 30000)}</span></div>
                    <div className="row between"><span>Chấm sau {st.late_cutoff || '07:00'} hoặc trước {st.checkin_earliest || '05:45'}</span><span className="strong">chờ chủ duyệt</span></div>
                    <div className="row between"><span>Giờ công kết thúc</span><span className="strong">{st.work_end}</span></div>
                    <span className="xs muted">Giờ lấy theo máy chủ, không theo giờ điện thoại.</span>
                  </section>
                ) : (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="row between"><span>Chấm vào</span><span className="strong num">{me?.in_time}{me?.in_late ? ' · trễ' : ''}</span></div>
                    <div className="row between"><span>Giờ công hôm nay</span><span className="strong">{hoursLabel(me?.work_minutes || 0)}</span></div>
                    <span className="xs muted">Công tính từ {me?.work_from} tới {st.work_end}. Chấm ra trước {st.work_end} thì tính tới giờ chấm ra. Chấm ra sau {st.checkout_deadline} hoặc không chấm ra thì ngày này chờ chủ duyệt mới tính công.</span>
                  </section>
                )}
                {kind === 'in' && left < 0 && (
                  <label className="field"><span className="small strong">Lý do chấm muộn (bắt buộc)</span>
                    <textarea rows={2} value={lateNote} placeholder="Ví dụ: xe hỏng giữa đường" onChange={(e) => setLateNote(e.target.value)} />
                    <span className="xs muted">{minutesBetween(clock, st.late_cutoff || '07:00') >= 0
                      ? `Chấm sau ${st.checkin_deadline}: vẫn tính công từ ${st.work_start}, trừ ${vnd(st.late_penalty_vnd ?? 30000)}.`
                      : `Chấm sau ${st.late_cutoff || '07:00'}: hôm nay chưa tính công, chờ chủ cơ sở duyệt.`}</span></label>
                )}
                <button className="btn lg block" disabled={busy || (kind === 'in' && left < 0 && !lateNote.trim())} onClick={() => rpc('fn_check_attendance', { outlet_id: outlet.id, kind, note: kind === 'in' && left < 0 ? lateNote.trim() : undefined })}>
                  {kind === 'in' ? 'Chấm công' : 'Chấm ra'} {clock}
                </button>
              </>
            ) : (
              <>
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="row between"><span>{kind === 'in' ? 'Đã chấm công' : 'Đã chấm ra'}</span>
                    <span className="strong num" style={{ color: (kind === 'in' ? me?.in_late : me?.out_late) ? 'var(--danger)' : 'var(--ink-brand)' }}>
                      {kind === 'in' ? me?.in_time : me?.out_time} · {(kind === 'in' ? me?.in_late : me?.out_late) ? 'trễ' : 'đúng giờ'}
                    </span></div>
                  {kind === 'in' && me && !me.pending && <span className="xs muted">Công tính từ {workFrom(me.in_time || st.work_start, st.late_cutoff || '07:00', st.work_start)} tới {st.work_end}: {hoursLabel(me.work_minutes)}{me.penalty_vnd ? `, trừ ${vnd(me.penalty_vnd)} vì chấm muộn` : ''}.</span>}
                  {me?.pending && <span className="xs" style={{ color: 'var(--danger)' }}>Bạn chấm {me.pending === 'in_early' ? `vào trước ${st.checkin_earliest || '05:45'}` : me.pending === 'in_too_late' ? `vào sau ${st.late_cutoff || '07:00'}` : `ra sau ${st.checkout_deadline}`} nên hôm nay chờ chủ cơ sở duyệt mới được tính công.</span>}
                  {step > 2 && kind === 'out' && <div className="row between"><span>Ảnh cơ sở</span><span className="strong" style={{ color: 'var(--ink-brand)' }}>{photos.length} ảnh</span></div>}
                </section>

                {step === 2 && kind === 'out' && eventId && (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="row between"><span className="strong">Ảnh cơ sở đã dọn xong</span><span className="small muted">{need} ảnh</span></div>
                    <AttendancePhotos outletId={outlet.id} date={today} eventId={eventId} paths={photos} need={need} onAdded={(p) => setAdded((a) => [...a, p])} />
                    <span className="xs muted">Chụp quầy và đồ đạc. Không cần chụp mặt. Ảnh giữ {st.photo_keep_days} ngày.</span>
                    <span className="small muted">{photos.length < need ? `Còn thiếu ${need - photos.length} ảnh` : ''}</span>
                  </section>
                )}

                {step === 2 && kind === 'in' && (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className="strong">Tiền có sẵn trong két</span>
                    {data?.hint ? (
                      <>
                        {data.hint.given > 0 && <div className="small" style={{ background: '#fff4e0', borderRadius: 10, padding: '8px 10px' }}><b>Hôm nay chủ giao {vnd(data.hint.given)}.</b> Đếm gộp vào số tiền trong két.</div>}
                        <div className="row between">
                          <span>{data.hint.kept ? 'Hôm trước để lại' : 'Lần đếm cuối ngày gần nhất'} <span className="small muted">({ddmm(data.hint.date)})</span></span>
                          <span className="num strong" style={{ fontSize: data.hint.given ? undefined : 18 }}>{vnd(data.hint.prev)}</span>
                        </div>
                        {data.hint.given > 0 && <>
                          <div className="row between"><span>Chủ giao tiền mặt</span><span className="num strong">+ {vnd(data.hint.given)}</span></div>
                          <div className="row between"><span className="strong">Lẽ ra có trong két</span><span className="num strong" style={{ fontSize: 18 }}>{vnd(data.hint.amount)}</span></div>
                        </>}
                        <span className="xs muted">Đếm lại rồi bấm. App lưu giờ và tên người bấm.</span>
                        <div className="row" style={{ gap: 8 }}>
                          <button className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={() => { setErr(null); setCashIn(''); setNote(''); setShortBox(true); }}>Không đủ</button>
                          <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => saveCash(data.hint!.amount, data.hint!.amount, '')}>Đủ {vnd(data.hint.amount)}</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="small muted">Chưa có số của ngày trước. Đếm tiền trong két rồi nhập.{data?.given ? ` Gồm cả ${vnd(data.given)} chủ giao hôm nay.` : ''}</span>
                        <MoneyInput value={cashIn} onChange={setCashIn} label="Tiền có sẵn trong két" big />
                        <button className="btn block" disabled={busy || cashIn === ''} onClick={() => saveCash(Number(cashIn), null, '')}>Xong, bắt đầu bán</button>
                      </>
                    )}
                  </section>
                )}

                {step > total && (
                  <>
                    <section className="card"><span className="strong" style={{ color: 'var(--ink-brand)' }}>{kind === 'in' ? 'Đã ghi đầu ngày xong' : 'Đã chấm công cuối ngày'}</span>
                      <span className="small muted" style={{ display: 'block', marginTop: 4 }}>{kind === 'in' ? `Tiền có sẵn trong két: ${vnd(data?.cashOpen)}.` : `Nhớ ghi cuối ngày trước ${st.day_end_deadline}.`}</span></section>
                    <button className="btn block" onClick={() => nav(kind === 'in' ? '/chup-anh' : '/cuoi-ngay')}>{kind === 'in' ? `Chụp ảnh cơ sở (${st.photo_from || '07:00'}–${st.photo_until || '07:15'})` : 'Ghi cuối ngày'}</button>
                  </>
                )}
                {step === 2 && kind === 'out' && photos.length >= need && <button className="btn block" onClick={() => nav('/')}>Xong</button>}
              </>
            )}
          </>
        )}
      </main>

      {shortBox && data?.hint && (
        <>
          <div className="sheet-back" onClick={() => setShortBox(false)} />
          <div className="sheet" role="dialog" aria-label="Tiền trong két không đủ">
            <strong style={{ fontSize: 17 }}>Tiền trong két không đủ</strong>
            <span className="small muted">Ghi đúng số đang có. Két hôm nay bắt đầu bằng số này.</span>
            <div className="row between"><span>{data.hint.given ? 'Lẽ ra có (gồm chủ giao)' : 'Hôm trước để lại'}</span><span className="num strong">{vnd(data.hint.amount)}</span></div>
            <span className="small strong">Đếm được</span>
            <MoneyInput value={cashIn} onChange={setCashIn} label="Đếm được" big />
            {cashIn !== '' && Number(cashIn) !== data.hint.amount && (
              <div className="row between"><span className="strong">{Number(cashIn) < data.hint.amount ? 'Thiếu' : 'Thừa'}</span>
                <span className="num strong" style={{ color: 'var(--danger)' }}>{vnd(Math.abs(data.hint.amount - Number(cashIn)))}</span></div>
            )}
            <label className="field"><span className="small strong">Ghi chú (bắt buộc)</span>
              <textarea rows={2} value={note} placeholder="Ví dụ: trong hộp chỉ có 150k" onChange={(e) => setNote(e.target.value)} /></label>
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => setShortBox(false)}>Hủy</button>
              <button className="btn" style={{ flex: 1 }} disabled={busy || cashIn === '' || Number(cashIn) === data.hint.amount || !note.trim()} onClick={() => saveCash(Number(cashIn), data.hint!.amount, note.trim())}>Lưu</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
