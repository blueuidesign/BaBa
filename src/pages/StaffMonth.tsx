import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnToday } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { csvDownload } from '../lib/reports';
import { fetchAttendance, timesheetCsvRows } from '../lib/attendance';
import { fetchStaffMonth, onTime, staffEvents } from '../lib/staffMonth';

const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const hm = (min: number) => `${Math.floor(min / 60)} g ${String(min % 60).padStart(2, '0')}`;

/** Báo cáo một nhân viên trong tháng (thiết kế CC05). Mở từ Bảng công. Chủ xem mọi người, nhân viên xem của mình. */
export default function StaffMonth() {
  const { outlet } = useApp();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const [month, setMonth] = useState(params.get('m') || vnToday().slice(0, 7));
  const thisMonth = vnToday().slice(0, 7);
  const { data, loading, error } = useLoad(async (oid) => {
    const from = `${month}-01`, to = monthEnd(month);
    const [all, s] = await Promise.all([fetchAttendance(oid, from, to), fetchStaffMonth(oid, id, from, to)]);
    return { rows: all.filter((r) => r.user_id === id), s };
  }, [month, id]);
  if (!outlet) return null;
  const rows = data?.rows || [];
  const name = rows[0]?.name || params.get('n') || 'Nhân viên';
  const t = onTime(rows);
  const minutes = rows.reduce((a, r) => a + r.work_minutes, 0);
  const ev = data ? staffEvents(rows, data.s.events, (ts) => { const d = new Date(new Date(ts).getTime() + 7 * 3600e3).toISOString().slice(0, 10); return `${timeHM(ts)}${d ? ` ${ddmm(d)}` : ''}`; }) : [];
  const stat = (label: string, value: React.ReactNode, sub?: string) => (
    <div style={{ flex: 1, minWidth: 0 }}><div className="xs muted">{label}</div><div className="strong" style={{ fontSize: 20 }}>{value}</div>{sub && <div className="xs muted">{sub}</div>}</div>
  );
  const line = (label: string, value: React.ReactNode, warn = false) => (
    <div className="row between small" style={{ padding: '4px 0' }}><span>{label}</span><span className="num" style={warn ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>{value}</span></div>
  );
  return (
    <div className="screen">
      <Header title={name} sub={`${outlet.name} · Tháng ${month.slice(5, 7)}/${month.slice(0, 4)} · báo cáo nhân viên`} back="/bang-cong"
        right={rows.length ? <button type="button" className="btn quiet" onClick={() => csvDownload(timesheetCsvRows(rows), `Cong_${name}_${month}.csv`)}>Xuất file</button> : undefined} />
      <main className="main no-nav">
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="Tháng trước" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <span className="chip on">Tháng {month.slice(5, 7)}/{month.slice(0, 4)}</span>
          <button type="button" className="chip" aria-label="Tháng sau" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được báo cáo" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data ? null : (
          <>
            <section className="card" style={{ display: 'flex', flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              {stat('Ngày công', rows.length, `trên ${data.s.selling_days} ngày có bán`)}
              {stat('Giờ công', hm(minutes), 'theo bảng công')}
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Đúng giờ</div>
              {line('Chấm vào đúng giờ', `${t.inOk} / ${t.days} ngày`, t.inOk < t.days)}
              {line('Chấm ra đúng giờ', `${t.outOk} / ${t.days} ngày`, t.outOk < t.days)}
              {line('Ghi cuối ngày đúng hạn', `${t.endOk} / ${t.days} ngày`, t.endOk < t.days)}
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Trong các ca của {name}</div>
              {line('Lệch tiền két', data.s.cash_diff ? `${data.s.cash_diff < 0 ? '−' : '+'} ${g(Math.abs(data.s.cash_diff))} đ · ${data.s.cash_days} ngày` : '0 đ', data.s.cash_diff < 0)}
              {data.s.cash_topup > 0 && line('Đã bù tiền thiếu', `${g(data.s.cash_topup)} đ`)}
              {line('Nguyên liệu lệch vượt mức', data.s.weigh_over ? `${data.s.weigh_over} lần · ${data.s.weigh_vnd < 0 ? '−' : '+'}${g(Math.abs(data.s.weigh_vnd))} đ` : '0 lần', data.s.weigh_over > 0)}
              {data.s.cup_short > 0 && line('Thiếu ly chia sẵn', `${data.s.cup_short} ly · −${g(Math.abs(data.s.cup_vnd))} đ`, true)}
              {line('Bán khi sổ báo hết nguyên liệu', `${data.s.out_of_stock} lần`, data.s.out_of_stock > 0)}
              {line('Bán trước khi nhận hàng', `${data.s.not_received} lần`, data.s.not_received > 0)}
              {line('Chai hủy', `${data.s.waste_bottles} chai`)}
              <span className="xs muted">Ca là ngày {name} có chấm vào. Ngày hai người cùng đứng thì số được tính cho cả hai.</span>
            </section>
            <section className="card tight">
              <div className="strong" style={{ padding: '8px 0 4px' }}>Việc đã ghi nhận</div>
              {ev.length ? ev.map((e, n) => {
                const body = (
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span className="small">{ddmm(e.d)} · {e.title}</span>
                    {e.sub && <span className="xs muted">{e.sub}</span>}
                  </span>
                );
                return e.link
                  ? <Link key={n} to={e.link} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>{body}<span className="muted">›</span></Link>
                  : <div key={n} className="list-row">{body}</div>;
              }) : <span className="small muted" style={{ display: 'block', padding: '4px 0 10px' }}>Tháng này chưa có việc gì cần ghi nhận.</span>}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
