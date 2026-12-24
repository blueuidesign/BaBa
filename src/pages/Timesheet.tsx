import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useOutletParam } from '../lib/useOutletParam';
import { useLoad } from '../lib/data';
import { supabase } from '../lib/supabase';
import { ddmm, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Header, Loading, useToast } from '../components/ui';
import { csvDownload } from '../lib/reports';
import { adjustAttendance, fetchAttendance, fetchAttSettings, hoursLabel, payOf, PENDING_LABEL, signedPhotoUrls, sumByPerson, timesheetCsvRows, toHM, type AttRow } from '../lib/attendance';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
const bad: React.CSSProperties = { color: 'var(--danger)', fontWeight: 700 };

/** Bảng công tháng (thiết kế CC04–CC07; Tùng 08/12/2026: xem ở màn Tài khoản của chủ cơ sở). Nhân viên chỉ thấy công của mình. */
export default function Timesheet() {
  const { outlet, canManage } = useApp();
  useOutletParam();
  const [month, setMonth] = useState(vnToday().slice(0, 7));
  const [open, setOpen] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const thisMonth = vnToday().slice(0, 7);
  const [who, setWho] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ key: string; from: string; to: string; reason: string; fine: boolean; err: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState<{ user: string; date: string; from: string; to: string; reason: string; err: string | null } | null>(null);
  const toast = useToast();
  const { data, loading, reload } = useLoad(async (oid) => {
    const [rows, st, mem] = await Promise.all([fetchAttendance(oid, `${month}-01`, monthEnd(month)), fetchAttSettings(oid),
      canManage ? supabase.rpc('fn_list_members', { p_outlet: oid }) : Promise.resolve({ data: [] as any[] })]);
    const members = ((mem.data || []) as any[]).filter((m) => m.user_id && m.status === 'active').map((m) => ({ user_id: m.user_id as string, name: (m.full_name || '').trim() || String(m.email || '').split('@')[0] }));
    return { rows, st, members };
  }, [month]);
  if (!outlet) return null;
  const rows = data?.rows || [];
  const people = sumByPerson(rows);
  const rate = data?.st.hourly_wage_vnd ?? null;
  const shown = who ? rows.filter((r) => r.user_id === who) : rows;
  const key = (r: AttRow) => `${r.user_id}-${r.business_date}`;
  async function toggle(r: AttRow) {
    const k = key(r);
    if (open === k) return setOpen(null);
    setOpen(k);
    const need = [...r.in_photos, ...r.out_photos].filter((p) => !urls[p]);
    if (need.length) { const u = await signedPhotoUrls(need); setUrls((old) => ({ ...old, ...u })); }
  }

  function startEdit(r: AttRow) {
    const a = r.adjustments?.[0];
    const fromMin = Number(r.work_from.slice(0, 2)) * 60 + Number(r.work_from.slice(3, 5));
    setEdit({ key: key(r), from: a?.work_from || r.work_from, to: a?.work_to || toHM(fromMin + r.work_minutes), reason: '', fine: (r.penalty_vnd || 0) > 0, err: null });
  }
  async function saveEdit(r: AttRow) {
    if (!edit || !outlet) return;
    if (!edit.reason.trim()) return setEdit({ ...edit, err: 'Chưa lưu: cần ghi lý do sửa công để sau này xem lại.' });
    if (edit.to < edit.from) return setEdit({ ...edit, err: 'Chưa lưu: giờ kết thúc đang trước giờ bắt đầu. Sửa lại giờ rồi lưu.' });
    setBusy(true);
    try {
      await adjustAttendance({ outlet_id: outlet.id, user_id: r.user_id, business_date: r.business_date, work_from: edit.from, work_to: edit.to, reason: edit.reason.trim(), client_id: crypto.randomUUID(), penalty_vnd: edit.fine ? (r.late_penalty_vnd ?? 30000) : 0 });
      setEdit(null);
      toast.show('Đã sửa giờ công. Bản cũ vẫn nằm trong lịch sử.');
      reload();
    } catch (e) {
      setEdit({ ...edit, err: `Chưa sửa được giờ công: ${(e as Error).message}. Kiểm tra lại rồi bấm Lưu lần nữa.` });
    } finally { setBusy(false); }
  }

  // Duyệt ngày chờ duyệt (Tùng 09/12 14:47): tính như chấm đúng giờ, ghi bằng một lần sửa công có lý do
  async function approve(r: AttRow, fine: number) {
    if (!outlet || !r.approve_from || !r.approve_to) return;
    setBusy(true);
    try {
      await adjustAttendance({ outlet_id: outlet.id, user_id: r.user_id, business_date: r.business_date, work_from: r.approve_from, work_to: r.approve_to,
        reason: `Chủ duyệt công (${PENDING_LABEL[r.pending || ''] || 'chờ duyệt'})`, client_id: crypto.randomUUID(), penalty_vnd: fine });
      toast.show(`Đã duyệt: tính ${r.approve_from} – ${r.approve_to}${fine ? `, trừ ${vnd(fine)}` : ', không trừ tiền'}.`);
      reload();
    } catch (e) {
      toast.show(`Chưa duyệt được: ${(e as Error).message}. Bấm Duyệt lần nữa.`);
    } finally { setBusy(false); }
  }

  async function saveAdd() {
    if (!add || !outlet) return;
    if (!add.user) return setAdd({ ...add, err: 'Chưa lưu: chưa chọn người được ghi công.' });
    if (!add.reason.trim()) return setAdd({ ...add, err: 'Chưa lưu: cần ghi lý do để sau này xem lại.' });
    if (add.to < add.from) return setAdd({ ...add, err: 'Chưa lưu: giờ kết thúc đang trước giờ bắt đầu. Sửa lại giờ rồi lưu.' });
    setBusy(true);
    try {
      await adjustAttendance({ outlet_id: outlet.id, user_id: add.user, business_date: add.date, work_from: add.from, work_to: add.to, reason: add.reason.trim(), client_id: crypto.randomUUID() });
      setAdd(null);
      toast.show('Đã ghi công. Người đó nhận được thông báo.');
      reload();
    } catch (e) {
      setAdd({ ...add, err: `Chưa ghi được công: ${(e as Error).message}. Kiểm tra lại rồi bấm Lưu lần nữa.` });
    } finally { setBusy(false); }
  }

  return (
    <div className="screen">
      <Header title={canManage ? 'Bảng công' : 'Công của tôi'} sub={outlet.name} back="/tai-khoan"
        right={rows.length ? <button type="button" className="btn quiet" onClick={() => csvDownload(timesheetCsvRows(rows, rate ?? undefined), `Bang-cong_${outlet.name}_${month}.csv`)}>Xuất file</button> : undefined} />
      {toast.node}
      <main className="main no-nav">
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <span className="chip on">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</span>
          <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        {canManage && outlet.model !== 'KITCHEN' && data && !add && (
          <button type="button" className="btn secondary block" onClick={() => setAdd({ user: data.members.length === 1 ? data.members[0].user_id : '', date: vnToday() < `${month}-01` ? `${month}-01` : month === thisMonth ? vnToday() : monthEnd(month), from: data.st.work_start, to: data.st.work_end, reason: '', err: null })}>Ghi công cho ngày quên chấm</button>
        )}
        {add && data && (
          <section className="card" style={{ display: 'grid', gap: 8 }}>
            <span className="strong">Ghi công cho ngày quên chấm</span>
            <span className="xs muted">Dùng khi nhân viên có đi làm mà quên chấm công vào. Ngày đã có chấm vào thì bấm vào ngày đó rồi chọn Sửa công.</span>
            <select className="input sm" value={add.user} onChange={(e) => setAdd({ ...add, user: e.target.value, err: null })}>
              <option value="">Chọn người</option>
              {data.members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
            <input type="date" className="input sm" max={vnToday()} value={add.date} onChange={(e) => setAdd({ ...add, date: e.target.value, err: null })} />
            <div className="row" style={{ gap: 8 }}>
              <label className="xs muted" style={{ flex: 1 }}>Tính từ<input type="time" className="input sm" value={add.from} onChange={(e) => setAdd({ ...add, from: e.target.value, err: null })} /></label>
              <label className="xs muted" style={{ flex: 1 }}>Tới<input type="time" className="input sm" value={add.to} onChange={(e) => setAdd({ ...add, to: e.target.value, err: null })} /></label>
            </div>
            <input className="input sm" placeholder="Lý do (bắt buộc)" value={add.reason} onChange={(e) => setAdd({ ...add, reason: e.target.value, err: null })} />
            {add.err && <span className="xs" style={bad}>{add.err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => setAdd(null)}>Thôi</button>
              <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={saveAdd}>Lưu công</button>
            </div>
          </section>
        )}
        {loading && !data ? <Loading /> : outlet.model === 'KITCHEN' ? (
          <Empty icon="history" title="Bếp chính chưa dùng chấm công" text="Chọn một chi nhánh để xem bảng công." />
        ) : !rows.length ? (
          <Empty icon="history" title="Tháng này chưa có ngày công nào" text="Ngày công được ghi khi nhân viên bấm Chấm công ở Ghi đầu ngày." />
        ) : (
          <>
            <section className="card">
              <div className="strong" style={{ marginBottom: 6 }}>Theo người</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr className="muted" style={{ textAlign: 'right' }}><th style={{ textAlign: 'left', fontWeight: 600 }}>Tên</th><th style={{ fontWeight: 600 }}>Ngày</th><th style={{ fontWeight: 600 }}>Giờ công</th><th style={{ fontWeight: 600 }}>Trừ</th>{rate != null && <th style={{ fontWeight: 600 }}>Lương</th>}<th style={{ fontWeight: 600 }}>Vào trễ</th><th style={{ fontWeight: 600 }}>Ra trễ, quên</th><th style={{ fontWeight: 600 }}>Cuối ngày trễ</th></tr></thead>
                <tbody>{people.map((p) => (
                  <tr key={p.user_id} onClick={() => setWho(who === p.user_id ? null : p.user_id)} style={{ textAlign: 'right', borderTop: '1px solid var(--border)', cursor: 'pointer', background: who === p.user_id ? 'var(--bg-200, #eceeed)' : undefined }}>
                    <td style={{ textAlign: 'left', padding: '6px 0' }}>{p.name}</td><td className="num">{p.days}</td><td className="num">{hoursLabel(p.minutes)}</td><td className="num" style={p.penalty ? bad : undefined}>{p.penalty ? vnd(p.penalty) : '0'}</td>{rate != null && <td className="num strong">{vnd(payOf(p.minutes, p.penalty, rate))}</td>}
                    <td className="num" style={p.inLate ? bad : undefined}>{p.inLate}</td><td className="num" style={p.outBad ? bad : undefined}>{p.outBad}</td><td className="num" style={p.endBad ? bad : undefined}>{p.endBad}</td>
                  </tr>))}</tbody>
              </table>
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Chấm vào {data?.st.checkin_earliest || '05:45'}–{data?.st.checkin_deadline} thì công tính từ {data?.st.work_start}. Chấm vào sau {data?.st.checkin_deadline} tới {data?.st.late_cutoff || '07:00'} vẫn tính từ {data?.st.work_start}, trừ {vnd(data?.st.late_penalty_vnd ?? 30000)}; sau {data?.st.late_cutoff || '07:00'} thì chờ chủ duyệt. Chấm ra {data?.st.work_end}–{data?.st.checkout_deadline}; chấm ra trước {data?.st.work_end} thì tính tới giờ chấm ra và chờ chủ duyệt, chủ chọn trừ {vnd(data?.st.late_penalty_vnd ?? 30000)} hay không. Chấm vào trước {data?.st.checkin_earliest || '05:45'} hoặc chấm ra sau {data?.st.checkout_deadline} vẫn tính công, chủ xem lại. Không chấm ra thì chờ chủ duyệt, duyệt rồi mới tính công. {rate != null ? ` Lương tạm tính = giờ công × ${vnd(rate)} một giờ − tiền trừ, chưa có thưởng, tạm ứng, nghỉ; sửa lương một giờ ở Thiết lập.` : ''}{people.length > 1 ? ' Bấm một dòng để chỉ xem ngày công của người đó.' : ''}</span>
            </section>
            <section className="card tight">
              {who && <div className="row between" style={{ padding: '8px 0' }}><span className="strong">{people.find((p) => p.user_id === who)?.name}</span><button type="button" className="btn quiet" onClick={() => setWho(null)}>Xem tất cả</button></div>}
              {who && <Link to={`/bang-cong/nguoi/${who}?m=${month}&n=${encodeURIComponent(people.find((p) => p.user_id === who)?.name || '')}`} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Két, nguyên liệu, việc đã ghi nhận trong tháng</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Báo cáo nhân viên ›</span></Link>}
              {shown.map((r) => (
                <div key={key(r)} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <button type="button" onClick={() => toggle(r)} style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer' }}>
                    <div className="row between"><span className="strong">{weekdayLabel(r.business_date)}{canManage ? ` · ${r.name}` : ''}</span><span className="num strong" style={r.pending || r.no_credit ? bad : undefined}>{r.pending === 'out_late' || r.pending === 'in_early' ? `${hoursLabel(r.work_minutes)} · chủ xem lại` : r.pending === 'out_early' ? `${hoursLabel(r.work_minutes)} · chờ chủ duyệt` : r.pending ? 'chờ chủ duyệt' : r.no_credit ? 'không tính công' : hoursLabel(r.work_minutes)}{r.penalty_vnd ? ` · trừ ${vnd(r.penalty_vnd)}` : ''}{r.adjusted ? ' · đã sửa' : ''}</span></div>
                    <span className="xs muted" style={{ display: 'block' }}>
                      {r.manual ? <span style={bad}>Quên chấm công, chủ ghi</span> : <>Vào <span style={r.in_late || r.in_early ? bad : undefined}>{r.in_time}{r.in_too_late ? ' quá muộn' : r.in_late ? ' trễ' : r.in_early ? ' quá sớm' : ''}</span>{r.in_note ? ` "${r.in_note}"` : ''}</>}
                      {!r.manual && ' · '}{!r.manual && 'Ra '}{r.manual ? null : r.out_time ? <span style={r.out_late ? bad : undefined}>{r.out_time}{r.out_late ? ' trễ' : r.out_early ? ' về sớm' : ''}</span> : <span style={r.out_missing ? bad : undefined}>{r.out_missing ? 'quên chấm' : 'chưa chấm'}</span>}
                      {' · '}Cuối ngày {r.day_end_at ? <span style={r.day_end_late ? bad : undefined}>{r.day_end_late ? 'ghi trễ' : 'đã ghi'}</span> : <span style={r.day_end_missing ? bad : undefined}>chưa ghi</span>}
                      {' · '}{r.in_photos.length + r.out_photos.length} ảnh
                    </span>
                  </button>
                  {r.pending && (
                    <div className="row between" style={{ marginTop: 6, gap: 8 }}>
                      <span className="xs muted">Chờ duyệt vì {PENDING_LABEL[r.pending]}. {r.pending === 'out_late' || r.pending === 'in_early' ? `Vẫn tính ${r.approve_from} – ${r.approve_to}; chủ xem lại khi duyệt bảng công.` : r.pending === 'out_early' ? `Tính ${r.approve_from} – ${r.approve_to} (tới giờ chấm ra). ${canManage ? `Chủ chọn trừ ${vnd(r.late_penalty_vnd ?? 30000)} hay không.` : 'Chủ cơ sở duyệt, chọn trừ tiền hay không.'}` : canManage ? `Duyệt thì tính ${r.approve_from} – ${r.approve_to}; không duyệt thì không tính công.` : 'Chủ cơ sở duyệt thì mới tính công.'}</span>
                    </div>
                  )}
                  {r.pending && canManage && (
                    <div className="row" style={{ gap: 8, marginTop: 6 }}>
                      {(r.pending === 'in_too_late' || r.pending === 'out_early' || (r.auto_penalty_vnd || 0) > 0) && (
                        <button type="button" className="btn secondary sm" style={{ flex: 1 }} disabled={busy} onClick={() => approve(r, r.late_penalty_vnd ?? 30000)}>Duyệt, trừ {vnd(r.late_penalty_vnd ?? 30000)}</button>
                      )}
                      <button type="button" className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={() => approve(r, 0)}>{r.pending === 'in_too_late' || r.pending === 'out_early' || (r.auto_penalty_vnd || 0) > 0 ? 'Duyệt đủ công' : 'Duyệt'}</button>
                    </div>
                  )}
                  {open === key(r) && (r.adjusted || canManage) && (
                    <div style={{ marginTop: 8 }}>
                      {(r.adjustments || []).map((a, i) => (
                        <span key={a.at} className="xs muted" style={{ display: 'block' }}>{i === 0 ? 'Đang tính: ' : 'Lần sửa cũ: '}{a.work_from} – {a.work_to} ({hoursLabel(a.minutes)}) · {a.by} sửa: "{a.reason}"</span>
                      ))}
                      {r.adjusted && <span className="xs muted" style={{ display: 'block' }}>App tự tính: {hoursLabel(r.orig_minutes || 0)}</span>}
                      {canManage && edit?.key !== key(r) && <button type="button" className="btn quiet" style={{ paddingLeft: 0 }} onClick={() => startEdit(r)}>Sửa công</button>}
                      {canManage && edit?.key === key(r) && (
                        <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
                          <div className="row" style={{ gap: 8 }}>
                            <label className="xs muted" style={{ flex: 1 }}>Tính từ<input type="time" className="input sm" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value, err: null })} /></label>
                            <label className="xs muted" style={{ flex: 1 }}>Tới<input type="time" className="input sm" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value, err: null })} /></label>
                          </div>
                          <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={edit.fine} onChange={(e) => setEdit({ ...edit, fine: e.target.checked, err: null })} />Trừ {vnd(r.late_penalty_vnd ?? 30000)} chấm muộn</label>
                          <input className="input sm" placeholder="Lý do sửa (bắt buộc)" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value, err: null })} />
                          {edit.err && <span className="xs" style={bad}>{edit.err}</span>}
                          <div className="row" style={{ gap: 8 }}>
                            <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => setEdit(null)}>Thôi</button>
                            <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => saveEdit(r)}>Lưu giờ công</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {open === key(r) && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 8 }}>
                      {[...r.in_photos, ...r.out_photos].map((p) => urls[p]
                        ? <a key={p} href={urls[p]} target="_blank" rel="noreferrer"><img src={urls[p]} alt="Ảnh chấm công" style={{ width: '100%', height: 72, objectFit: 'cover', borderRadius: 10 }} /></a>
                        : <div key={p} style={{ height: 72, borderRadius: 10, background: 'var(--bg-100, #eceeed)' }} />)}
                      {!r.in_photos.length && !r.out_photos.length && <span className="xs muted" style={{ gridColumn: '1 / -1' }}>Không có ảnh, hoặc ảnh đã quá {data?.st.photo_keep_days} ngày.</span>}
                    </div>
                  )}
                </div>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
