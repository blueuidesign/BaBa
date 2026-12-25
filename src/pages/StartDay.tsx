import { fetchCashGives, type CashGive } from '../lib/cashGive';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Header, Loading, MoneyInput, useToast } from '../components/ui';
import { AttendancePhotos } from '../components/AttendancePhotos';
import { fetchAttendance, fetchAttSettings, fetchPendingDay, hoursLabel, minutesBetween, needsLateNote, serverHM, workFrom } from '../lib/attendance';
import { fetchCashHandovers } from '../lib/cash';
import { fetchAfterCount } from '../lib/afterCount';
import { openEstimate } from '../lib/till';
import ReceiveFirst, { useWaiting } from '../components/ReceiveFirst';

// 0170 (Tùng 12/12): đồng hồ theo giờ máy chủ, không theo giờ điện thoại
const nowHM = () => serverHM();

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
 * kind="out" là Chấm công cuối ngày (CC03): chấm ra rồi chụp ảnh. Từ 0187 (Tùng 21/12 11:13, thiết kế CR01–CR03): photos_per_check = 0
 * thì chấm ra là xong, màn hiện việc tiếp theo (Gửi báo cáo nếu đã ghi cuối ngày, không thì Ghi cuối ngày).
 */
export default function StartDay({ kind = 'in' }: { kind?: 'in' | 'out' }) {
  const { outlet, profile, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const today = vnToday();
  const waiting = useWaiting(kind === 'in' ? outlet?.id : undefined);
  const [ver, setVer] = useState(0);
  const [clock, setClock] = useState(nowHM());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [cashIn, setCashIn] = useState('');
  const [lateNote, setLateNote] = useState('');
  // Máy chủ đòi lý do mà màn chưa hiện ô (ví dụ đồng hồ lệch): hiện ô ngay để gõ rồi bấm lại (Tùng 12/12)
  const [askNote, setAskNote] = useState(false);
  // 5 giây một lần và ngay khi mở lại app, để không hiện giờ cũ ở phút sát hạn (sự cố 12/12 06:10)
  useEffect(() => {
    const tick = () => setClock(nowHM());
    const t = setInterval(tick, 5000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []);

  const { data, loading } = useLoad(async (oid) => {
    const [st, rows, open, hand, lastEnd, pending, gives, endToday] = await Promise.all([
      fetchAttSettings(oid),
      fetchAttendance(oid, today, today),
      supabase.from('cash_opens').select('amount_vnd').eq('outlet_id', oid).eq('business_date', today).order('created_at', { ascending: false }).limit(1),
      fetchCashHandovers(oid, vnToday(-45)).catch(() => []),
      supabase.from('day_ends').select('business_date,cash_counted_vnd,cash_topup_vnd,created_at').eq('outlet_id', oid).eq('status', 'active').lt('business_date', today)
        .not('cash_counted_vnd', 'is', null).order('business_date', { ascending: false }).limit(1),
      fetchPendingDay(oid),
      fetchCashGives(oid, today, today).catch(() => [] as CashGive[]),
      supabase.from('day_ends').select('id').eq('outlet_id', oid).eq('business_date', today).eq('status', 'active').limit(1)
    ]);
    // Ước lượng két (Tùng 11/12 09:22, 09:46): số đếm lúc ghi cuối ngày gần nhất − các lần giao chủ sau lúc đếm + tiền chủ giao hôm nay
    const end = lastEnd.data?.[0] as { business_date: string; cash_counted_vnd: number | null; cash_topup_vnd: number; created_at: string } | undefined;
    // 0148 (Tùng 10/12 20:29): két đầu ca đếm gộp tiền chủ giao hôm nay, ghi rõ chủ giao bao nhiêu
    const given = gives.filter((g) => g.outlet_id === oid && g.state !== 'cancelled').reduce((a, g) => a + g.effective_vnd, 0);
    // 0171 (Tùng 12/12 20:25): tiền mặt đổi sau lúc đếm hôm trước (bán thêm, đánh dấu tiền mặt…) vẫn nằm trong két, chuyển sang hôm nay
    // 0213: cùng cách tính với "Trong két còn" (src/lib/till.ts), gồm lần giao trước khi báo cáo được ghi lại và phần đếm lệch lúc bàn giao
    const hint = end ? openEstimate(end, oid, (await fetchAfterCount(oid, end.business_date))?.items || [], await fetchCashGives(oid, end.business_date, end.business_date).catch(() => [] as CashGive[]), hand, given) : null;
    return { ended: !!endToday.data?.length, given: gives.filter((g) => g.outlet_id === oid && g.state !== 'cancelled').reduce((a, g) => a + g.effective_vnd, 0), st, pending, me: rows.find((r) => r.user_id === profile?.id && !!r.in_id) || null, cashOpen: (open.data || [])[0]?.amount_vnd as number | undefined, hint };
  }, [ver, profile?.id]);
  // Tải xong mốc giờ thì đã có độ lệch đồng hồ mới: tính lại giờ ngay
  useEffect(() => { if (data?.st) setClock(nowHM()); }, [data?.st]);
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
  // 0187: chấm ra không cần ảnh thì chỉ một bước, không hiện thanh bước
  const noPhoto = kind === 'out' && need === 0;
  const total = noPhoto ? 1 : 2;
  const step = kind === 'in' ? (!eventId ? 1 : !cashDone ? 2 : 3) : (!eventId ? 1 : photos.length < need ? 2 : 3);
  const title = kind === 'in' ? 'Ghi đầu ngày' : 'Chấm công cuối ngày';
  const deadline = kind === 'in' ? st?.checkin_deadline : st?.checkout_deadline;
  const left = deadline ? minutesBetween(clock, deadline) : 0;
  const late = kind === 'in' && (left < 0 || askNote);

  async function rpc(fn: string, p: Record<string, unknown>) {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc(fn, { p: { ...p, client_id: uuid() } });
    setBusy(false);
    if (error) { const m = errorText(error); setErr(m); if (needsLateNote(m)) { setAskNote(true); setClock(nowHM()); } return false; }
    setVer((v) => v + 1); bump();
    return true;
  }
  // 0186 (Tùng 21/12 11:05, L2): lưu kèm các dòng tạo ra số ước lượng để Lịch sử bản ghi hiện lại đúng như lúc ghi
  const saveCash = async (amount: number, expected: number | null, n: string, detail?: Record<string, unknown> | null) => {
    if (await rpc('fn_confirm_cash_open', { outlet_id: outlet.id, amount_vnd: amount, expected_vnd: expected, note: n, expected_detail: detail || undefined })) { toast.show(waiting?.length ? 'Đã ghi đầu ngày. Nhận hàng rồi hãy bán.' : 'Đã ghi đầu ngày. Bắt đầu bán được rồi.'); if (!waiting?.length) nav('/'); }
  };

  return (
    <div className="screen">
      <Header title={title} sub={`${outlet.name} · ${weekdayLabel(today)}${step <= total && total > 1 ? ` · bước ${step}/${total}` : ''}`} back="/" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !st ? <p className="err">Chưa tải được mốc giờ chấm công. Kiểm tra mạng rồi mở lại.</p> : (
          <>
            {total > 1 && <StepBar step={Math.min(step, total)} total={total} />}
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
                <span className="small muted">Bây giờ <b className="num">{clock}</b>. Từ {st.checkout_open} chấm ra được; chấm trước {st.work_end} thì công tính tới giờ chấm ra và chờ chủ duyệt.</span>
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
                {kind === 'out' && (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="row between"><span>Chấm vào</span><span className="strong num">{me?.in_time}{me?.in_late ? ' · trễ' : ''}</span></div>
                    <div className="row between"><span>Giờ công hôm nay</span><span className="strong">{hoursLabel(me?.work_minutes || 0)}</span></div>
                    <span className="xs muted">Công tính từ {me?.work_from} tới {st.work_end}. Chấm ra trước {st.work_end} thì tính tới giờ chấm ra, chờ chủ duyệt (chủ chọn trừ {vnd(st.late_penalty_vnd ?? 30000)} hay không). Chấm ra sau {st.checkout_deadline} vẫn tính công, chủ xem lại. Không chấm ra thì chờ chủ duyệt mới tính công.</span>
                  </section>
                )}
                {late && (
                  <label className="field"><span className="small strong">Lý do chấm muộn (bắt buộc)</span>
                    <textarea rows={2} value={lateNote} placeholder="Ví dụ: xe hỏng giữa đường" onChange={(e) => setLateNote(e.target.value)} />
                    <span className="xs muted">{minutesBetween(clock, st.late_cutoff || '07:00') >= 0
                      ? `Chấm sau ${st.checkin_deadline}: vẫn tính công từ ${st.work_start}, trừ ${vnd(st.late_penalty_vnd ?? 30000)}.`
                      : `Chấm sau ${st.late_cutoff || '07:00'}: hôm nay chưa tính công, chờ chủ cơ sở duyệt.`}</span></label>
                )}
                <button className="btn lg block" disabled={busy || (late && !lateNote.trim())} onClick={() => rpc('fn_check_attendance', { outlet_id: outlet.id, kind, note: late ? lateNote.trim() : undefined })}>
                  {kind === 'in' ? 'Chấm công' : 'Chấm ra'} {clock}
                </button>
                {noPhoto && <span className="xs muted" style={{ textAlign: 'center' }}>Bấm là xong, không cần chụp ảnh.</span>}
                <ReceiveFirst rows={waiting} later="Chấm công trước cho kịp giờ, xong thì nhận hàng." />
                {kind === 'in' && (
                  <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span className="strong">Cách tính công</span>
                    <div className="row between"><span>Chấm {st.checkin_earliest || '05:45'}–{st.checkin_deadline}</span><span className="strong">tính công từ {st.work_start}</span></div>
                    <div className="row between"><span>Chấm {st.checkin_deadline}–{st.late_cutoff || '07:00'}</span><span className="strong">từ {st.work_start}, trừ {vnd(st.late_penalty_vnd ?? 30000)}</span></div>
                    <div className="row between"><span>Chấm trước {st.checkin_earliest || '05:45'}</span><span className="strong">từ {st.work_start}, chủ xem lại</span></div>
                    <div className="row between"><span>Chấm sau {st.late_cutoff || '07:00'}</span><span className="strong">chờ chủ duyệt</span></div>
                    <div className="row between"><span>Giờ công kết thúc</span><span className="strong">{st.work_end}</span></div>
                    <span className="xs muted">Giờ lấy theo máy chủ, không theo giờ điện thoại.</span>
                  </section>
                )}
              </>
            ) : (
              <>
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {noPhoto ? (
                    // CR02, CR03: dấu ✓, giờ chấm ra, chấm vào, giờ công
                    <>
                      <div className="row" style={{ gap: 10 }}>
                        <span className="ico-box" style={{ background: 'var(--brand)', color: '#fff', fontWeight: 700 }}>✓</span>
                        <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                          <span className="strong" style={{ color: 'var(--ink-brand)' }}>Đã chấm công cuối ngày</span>
                          <span className="small" style={{ color: me?.out_late ? 'var(--danger)' : 'var(--ink-muted)' }}>Chấm ra {me?.out_time} · {me?.out_late ? 'trễ' : 'đúng giờ'}</span>
                        </span>
                      </div>
                      <div className="row between" style={{ marginTop: 4 }}><span>Chấm vào</span><span className="strong num">{me?.in_time}</span></div>
                      <div className="row between"><span>Giờ công hôm nay</span><span className="strong">{hoursLabel(me?.work_minutes || 0)}</span></div>
                    </>
                  ) : (
                  <div className="row between"><span>{kind === 'in' ? 'Đã chấm công' : 'Đã chấm ra'}</span>
                    <span className="strong num" style={{ color: (kind === 'in' ? me?.in_late : me?.out_late) ? 'var(--danger)' : 'var(--ink-brand)' }}>
                      {kind === 'in' ? me?.in_time : me?.out_time} · {(kind === 'in' ? me?.in_late : me?.out_late) ? 'trễ' : 'đúng giờ'}
                    </span></div>
                  )}
                  {kind === 'in' && me && (!me.pending || me.pending === 'in_early') && <span className="xs muted">Công tính từ {workFrom(me.in_time || st.work_start, st.late_cutoff || '07:00', st.work_start)} tới {st.work_end}: {hoursLabel(me.work_minutes)}{me.penalty_vnd ? `, trừ ${vnd(me.penalty_vnd)} vì chấm muộn` : ''}.</span>}
                  {me?.pending === 'out_early' && <span className="xs muted">Bạn chấm ra trước {st.work_end}: công tính tới giờ chấm ra ({hoursLabel(me.work_minutes)}), chờ chủ cơ sở duyệt.</span>}
                  {(me?.pending === 'in_early' || me?.pending === 'out_late') && <span className="xs muted">Bạn chấm {me.pending === 'in_early' ? `vào trước ${st.checkin_earliest || '05:45'}` : `ra sau ${st.checkout_deadline}`}: công vẫn tính {hoursLabel(me.work_minutes)}, chủ cơ sở xem lại lúc duyệt bảng công.</span>}
                  {me?.pending && me.pending !== 'in_early' && me.pending !== 'out_late' && me.pending !== 'out_early' && <span className="xs" style={{ color: 'var(--danger)' }}>Bạn {me.pending === 'in_too_late' ? `chấm vào sau ${st.late_cutoff || '07:00'}` : `chưa chấm ra trước ${st.checkout_deadline}`} nên hôm nay chờ chủ cơ sở duyệt mới được tính công.</span>}
                  {step > 2 && kind === 'out' && !noPhoto && <div className="row between"><span>Ảnh cơ sở</span><span className="strong" style={{ color: 'var(--ink-brand)' }}>{photos.length} ảnh</span></div>}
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
                    {/* DN01, DN02 (Tùng 11/12 08:36, 09:04): chỉ một ô nhập số đếm được, không nút Đủ / Không đủ; trên ô có số ước lượng.
                        Gõ khác số ước lượng thì không hỏi lại, máy chủ vẫn ngầm báo chủ két lệch (expected_vnd). */}
                    <span className="small muted">Đếm toàn bộ tiền trong két{data?.given ? ', gồm cả tiền chủ vừa giao' : ''}, rồi gõ số đếm được.</span>
                    {data?.hint ? (
                      <div style={{ background: 'var(--bg-000)', borderRadius: 10, padding: '8px 12px', display: 'grid', gap: 4 }}>
                        <div className="row between small"><span>Lần đếm cuối ngày gần nhất ({ddmm(data.hint.date)})</span><span className="num">{vnd(data.hint.prev)}</span></div>
                        {data.hint.topup > 0 && <div className="row between small"><span>Nhân viên bù tiền thiếu</span><span className="num">+ {vnd(data.hint.topup)}</span></div>}
                        {data.hint.changed !== 0 && <div className="row between small"><span>Tiền mặt ghi sau lúc đếm</span><span className="num">{data.hint.changed > 0 ? '+' : '−'} {vnd(Math.abs(data.hint.changed))}</span></div>}
                        {!!data.hint.lech && <div className="row between small"><span>Đếm lúc bàn giao {data.hint.lech < 0 ? 'thiếu' : 'thừa'}</span><span className="num">{data.hint.lech > 0 ? '+' : '−'} {vnd(Math.abs(data.hint.lech))}</span></div>}
                        {data.hint.after > 0 && <div className="row between small"><span>Đã giao chủ sau lúc đếm</span><span className="num">− {vnd(data.hint.after)}</span></div>}
                        {data.hint.given > 0 && <div className="row between small"><span>Chủ giao tiền mặt hôm nay</span><span className="num">+ {vnd(data.hint.given)}</span></div>}
                        <div className="row between"><span className="strong">Ước lượng có khoảng</span><span className="num strong" style={{ fontSize: 17 }}>{vnd(data.hint.amount)}</span></div>
                      </div>
                    ) : data?.given ? (
                      <div className="row between small"><span>Chủ giao tiền mặt hôm nay</span><span className="num">{vnd(data.given)}</span></div>
                    ) : null}
                    <span className="small strong">Số tiền đếm được</span>
                    <MoneyInput value={cashIn} onChange={setCashIn} label="Số tiền đếm được" placeholder="Gõ số tiền" big />
                    <span className="xs muted">App lưu giờ và tên người ghi. Số này là tiền két đầu ca của hôm nay.</span>
                    <button className="btn block" disabled={busy || cashIn === ''} onClick={() => saveCash(Number(cashIn), data?.hint ? data.hint.amount : null, '', data?.hint || (data?.given ? { given: data.given, amount: data.given } : null))}>{waiting?.length ? 'Xong' : 'Xong, bắt đầu bán'}</button>
                  </section>
                )}

                {step > total && noPhoto && (
                  // CR02 (đã ghi cuối ngày) và CR03 (chưa ghi): việc tiếp theo theo thẻ Hôm nay
                  <>
                    <section className="card"><span className="strong">{data?.ended ? 'Việc tiếp theo: gửi báo cáo cho chủ' : 'Việc tiếp theo: ghi cuối ngày'}</span>
                      <span className="small muted" style={{ display: 'block', marginTop: 4 }}>{data?.ended ? 'Mở báo cáo, bấm Sao chép rồi dán gửi chủ. Sau đó bàn giao tiền.' : `Hôm nay chưa ghi cuối ngày. Nhớ ghi trước ${st.day_end_deadline}.`}</span></section>
                    <button className="btn lg block" onClick={() => nav(data?.ended ? `/bao-cao-ngay?o=${outlet.id}&d=${today}` : '/cuoi-ngay')}>{data?.ended ? 'Gửi báo cáo' : 'Ghi cuối ngày'}</button>
                    <button className="btn secondary block" onClick={() => nav('/')}>Về trang chủ</button>
                  </>
                )}
                {step > total && !noPhoto && (
                  <>
                    <section className="card"><span className="strong" style={{ color: 'var(--ink-brand)' }}>{kind === 'in' ? 'Đã ghi đầu ngày xong' : 'Đã chấm công cuối ngày'}</span>
                      <span className="small muted" style={{ display: 'block', marginTop: 4 }}>{kind === 'in' ? `Tiền có sẵn trong két: ${vnd(data?.cashOpen)}.${waiting?.length ? ' Việc tiếp theo: nhận hàng vừa giao, rồi chụp ảnh cơ sở.' : ''}` : `Nhớ ghi cuối ngày trước ${st.day_end_deadline}.`}</span></section>
                    <ReceiveFirst rows={waiting} />
                    <button className={`btn block${waiting?.length ? ' secondary' : ''}`} onClick={() => nav(kind === 'in' ? '/chup-anh' : '/cuoi-ngay')}>{kind === 'in' ? `${waiting?.length ? 'Để sau, chụp' : 'Chụp'} ảnh cơ sở (${st.photo_from || '07:00'}–${st.photo_until || '08:00'})` : 'Ghi cuối ngày'}</button>
                  </>
                )}
                {step === 2 && kind === 'out' && photos.length >= need && <button className="btn block" onClick={() => nav('/')}>Xong</button>}
              </>
            )}
          </>
        )}
      </main>

    </div>
  );
}
