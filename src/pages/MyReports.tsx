import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { fetchAttSettings } from '../lib/attendance';
import { fetchMyReports, localDate, localHM, myReportLine } from '../lib/dayReport';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };

/** Báo cáo của tôi (thiết kế CN15): nhân viên xem lại báo cáo cuối ngày các ca mình ghi, theo tháng. Bấm một ngày mở lại báo cáo, chỉ xem và sao chép. */
export default function MyReports() {
  const { outlet, profile } = useApp();
  const [month, setMonth] = useState(vnToday().slice(0, 7));
  const thisMonth = vnToday().slice(0, 7);
  const { data, loading, error } = useLoad(async (oid) => {
    const st = await fetchAttSettings(oid).catch(() => null);
    const deadline = (st?.day_end_deadline || '14:00').slice(0, 5);
    return { ...(await fetchMyReports(oid, profile!.id, `${month}-01`, monthEnd(month), deadline)), deadline };
  }, [month, profile?.id]);
  if (!outlet || !profile) return null;
  const arrow = (dir: -1 | 1) => (
    <button type="button" aria-label={dir < 0 ? 'Tháng trước' : 'Tháng sau'} disabled={dir > 0 && month >= thisMonth} onClick={() => setMonth(shiftMonth(month, dir))}
      style={{ all: 'unset', cursor: 'pointer', padding: '4px 10px', fontSize: 20, fontWeight: 700, color: 'var(--ink-brand)', opacity: dir > 0 && month >= thisMonth ? 0.3 : 1 }}>{dir < 0 ? '‹' : '›'}</button>
  );
  return (
    <div className="screen">
      <Header title="Báo cáo của tôi" sub={`${profile.full_name || profile.email} · ${outlet.name}`} back="/tai-khoan" />
      <main className="main no-nav">
        <div className="row between" style={{ alignItems: 'center' }}>{arrow(-1)}<strong style={{ fontSize: 16 }}>Tháng {month.slice(5, 7)}/{month.slice(0, 4)}</strong>{arrow(1)}</div>
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được báo cáo" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data ? null : (
          <>
            <section className="card" style={{ display: 'flex', flexDirection: 'row', gap: 12 }}>
              <div style={{ flex: 1 }}><div className="xs muted">Đã ghi cuối ngày</div><div className="strong" style={{ fontSize: 22 }}>{data.rows.length} / {data.shiftDays}</div><div className="xs muted">ngày có chấm công</div></div>
              <div style={{ flex: 1 }}><div className="xs muted">Trễ hạn {data.deadline}</div><div className="strong" style={{ fontSize: 22, color: data.late.length ? 'var(--danger)' : undefined }}>{data.late.length}</div>
                <div className="xs muted">{data.late.length ? data.late.map((r) => `ghi bù ${ddmm(r.date)}`).slice(0, 2).join(', ') : 'đều đúng hạn'}</div></div>
            </section>
            {data.rows.length ? (
              <section className="card tight">
                {data.rows.map((r) => (
                  <Link key={r.date} to={`/bao-cao-ngay?o=${outlet.id}&d=${r.date}`} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span className="row between"><span className="small strong">{weekdayLabel(r.date).replace(',', '')}</span>
                        <span className="small" style={{ color: r.late ? 'var(--danger)' : 'var(--ink-brand)' }}>{localDate(r.ended_at) !== r.date ? `ghi bù ${localHM(r.ended_at)} ${ddmm(localDate(r.ended_at))}` : localHM(r.ended_at)}</span></span>
                      <span className="xs muted">{myReportLine(r)}</span>
                    </span>
                    <span className="muted">›</span>
                  </Link>
                ))}
              </section>
            ) : <Empty icon="history" title="Tháng này bạn chưa ghi cuối ngày" text="Ghi cuối ngày xong thì báo cáo hiện ở đây để xem lại và sao chép." />}
            <span className="xs muted">Bấm một ngày để mở lại báo cáo đã gửi chủ, chỉ xem và sao chép. Chỉ có báo cáo của các ca bạn ghi.</span>
          </>
        )}
      </main>
    </div>
  );
}
