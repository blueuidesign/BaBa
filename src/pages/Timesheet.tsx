import { useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { fetchAttendance, fetchAttSettings, hoursLabel, signedPhotoUrls, type AttRow } from '../lib/attendance';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
const bad: React.CSSProperties = { color: 'var(--danger)', fontWeight: 700 };

/** Bảng công tháng (thiết kế CC04–CC07; Tùng 08/12/2026: xem ở màn Tài khoản của chủ cơ sở). Nhân viên chỉ thấy công của mình. */
export default function Timesheet() {
  const { outlet, canManage } = useApp();
  const [month, setMonth] = useState(vnToday().slice(0, 7));
  const [open, setOpen] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const thisMonth = vnToday().slice(0, 7);
  const { data, loading } = useLoad(async (oid) => {
    const [rows, st] = await Promise.all([fetchAttendance(oid, `${month}-01`, monthEnd(month)), fetchAttSettings(oid)]);
    return { rows, st };
  }, [month]);
  if (!outlet) return null;
  const rows = data?.rows || [];
  const people = Object.values(rows.reduce((acc, r) => {
    const p = (acc[r.user_id] ||= { name: r.name, days: 0, minutes: 0, inLate: 0, outBad: 0, endBad: 0 });
    p.days += 1; p.minutes += r.work_minutes; p.inLate += r.in_late ? 1 : 0; p.outBad += r.out_late || r.out_missing ? 1 : 0; p.endBad += r.day_end_late || r.day_end_missing ? 1 : 0;
    return acc;
  }, {} as Record<string, { name: string; days: number; minutes: number; inLate: number; outBad: number; endBad: number }>));
  const key = (r: AttRow) => `${r.user_id}-${r.business_date}`;
  async function toggle(r: AttRow) {
    const k = key(r);
    if (open === k) return setOpen(null);
    setOpen(k);
    const need = [...r.in_photos, ...r.out_photos].filter((p) => !urls[p]);
    if (need.length) { const u = await signedPhotoUrls(need); setUrls((old) => ({ ...old, ...u })); }
  }

  return (
    <div className="screen">
      <Header title={canManage ? 'Bảng công' : 'Công của tôi'} sub={outlet.name} back="/tai-khoan" />
      <main className="main no-nav">
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <span className="chip on">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</span>
          <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        {loading && !data ? <Loading /> : outlet.model === 'KITCHEN' ? (
          <Empty icon="history" title="Bếp chính chưa dùng chấm công" text="Chọn một chi nhánh để xem bảng công." />
        ) : !rows.length ? (
          <Empty icon="history" title="Tháng này chưa có ngày công nào" text="Ngày công được ghi khi nhân viên bấm Chấm công ở Ghi đầu ngày." />
        ) : (
          <>
            <section className="card">
              <div className="strong" style={{ marginBottom: 6 }}>Theo người</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr className="muted" style={{ textAlign: 'right' }}><th style={{ textAlign: 'left', fontWeight: 600 }}>Tên</th><th style={{ fontWeight: 600 }}>Ngày</th><th style={{ fontWeight: 600 }}>Giờ công</th><th style={{ fontWeight: 600 }}>Vào trễ</th><th style={{ fontWeight: 600 }}>Ra trễ, quên</th><th style={{ fontWeight: 600 }}>Cuối ngày trễ</th></tr></thead>
                <tbody>{people.map((p) => (
                  <tr key={p.name} style={{ textAlign: 'right', borderTop: '1px solid var(--border)' }}>
                    <td style={{ textAlign: 'left', padding: '6px 0' }}>{p.name}</td><td className="num">{p.days}</td><td className="num">{hoursLabel(p.minutes)}</td>
                    <td className="num" style={p.inLate ? bad : undefined}>{p.inLate}</td><td className="num" style={p.outBad ? bad : undefined}>{p.outBad}</td><td className="num" style={p.endBad ? bad : undefined}>{p.endBad}</td>
                  </tr>))}</tbody>
              </table>
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Chấm trước {data?.st.checkin_deadline} thì công tính từ {data?.st.work_start}; sau đó thì tính từ giờ chấm. Giờ công kết thúc {data?.st.work_end}; về sớm thì tính tới giờ chấm ra. Quá {data?.st.checkout_last} chưa chấm ra thì ngày đó không tính công. App chỉ ghi giờ và các lần trễ, không tính lương.</span>
            </section>
            <section className="card tight">
              {rows.map((r) => (
                <div key={key(r)} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <button type="button" onClick={() => toggle(r)} style={{ all: 'unset', display: 'block', width: '100%', cursor: 'pointer' }}>
                    <div className="row between"><span className="strong">{weekdayLabel(r.business_date)} {ddmm(r.business_date)}{canManage ? ` · ${r.name}` : ''}</span><span className="num strong" style={r.no_credit ? bad : undefined}>{r.no_credit ? 'không tính công' : hoursLabel(r.work_minutes)}</span></div>
                    <span className="xs muted" style={{ display: 'block' }}>
                      Vào <span style={r.in_late ? bad : undefined}>{r.in_time}{r.in_late ? ' trễ' : ''}</span>
                      {' · '}Ra {r.out_time ? <span style={r.out_late ? bad : undefined}>{r.out_time}{r.out_late ? ' trễ' : r.out_early ? ' về sớm' : ''}</span> : <span style={r.out_missing ? bad : undefined}>{r.out_missing ? 'quên chấm' : 'chưa chấm'}</span>}
                      {' · '}Cuối ngày {r.day_end_at ? <span style={r.day_end_late ? bad : undefined}>{r.day_end_late ? 'ghi trễ' : 'đã ghi'}</span> : <span style={r.day_end_missing ? bad : undefined}>chưa ghi</span>}
                      {' · '}{r.in_photos.length + r.out_photos.length} ảnh
                    </span>
                  </button>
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
