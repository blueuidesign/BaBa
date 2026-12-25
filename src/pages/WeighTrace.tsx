import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, num, timeHM, unitLabel, vnToday } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { dayBadge, fetchWeighTrace, traceLines } from '../lib/weighTrace';

const line: CSSProperties = { borderTop: '1px solid var(--border)' };
const total: CSSProperties = { borderTop: '1.5px solid var(--ink)' };
const Row = ({ a, b, s }: { a: ReactNode; b: ReactNode; s?: CSSProperties }) => (
  <div className="row between small" style={{ padding: '6px 0', ...s }}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8 }}>{b}</span></div>
);

/** Vì sao một nguyên liệu lệch trong một ngày (thiết kế DG04). Mở từ Đối chiếu kho, chủ cơ sở xem. */
export default function WeighTrace() {
  const { scopeOutlets } = useApp();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const oid = params.get('o') || '';
  const date = params.get('d') || vnToday();
  const [open, setOpen] = useState(false);
  const { data, loading, error } = useLoad(() => fetchWeighTrace(oid, id, date), [oid, id, date]);
  const shop = scopeOutlets.find((o) => o.id === oid)?.name || '';
  const u = unitLabel(data?.unit || 'g');
  const q = (n: number) => `${num(Math.abs(n) < 0.05 ? 0 : n, 1).replace('-', '−')} ${u}`;
  const sq = (n: number) => (n > 0.05 ? `+${q(n)}` : q(n));
  const r = data?.row;
  const orders = data?.orders || [];
  const after = data?.after;
  const when = (d: string, at: string | null) => `${ddmm(d)}${at ? ` lúc ${timeHM(at)}` : ''}`;
  const link = (d: string) => `/bao-cao/doi-chieu-kho/${id}?o=${oid}&d=${d}`;
  return (
    <div className="screen">
      <Header title={data?.name || 'Vì sao lệch'} sub={`${shop} · ${ddmm(date)}${data?.raw === false ? '' : ' · quy ra gam gốc'}`} back={`/bao-cao/doi-chieu-kho?o=${oid}&d=${date}`} />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data ? null : (
          <>
            {!r ? (
              <Empty icon="scale" title={`Ngày ${ddmm(date)} không cân ${data.name}`} text="Nguyên liệu này không có số cân trong ngày. Chọn một ngày bên dưới hoặc quay lại Đối chiếu kho." />
            ) : (
              <section className="card" style={{ gap: 0 }}>
                <span className="strong" style={{ marginBottom: 6 }}>{r.prev != null ? 'Từ lần cân trước tới lần này' : 'Trong ngày'}</span>
                {r.prev != null && r.since_date
                  ? <Row a={<>Cân {when(r.since_date, r.since_at)}</>} b={<b>{q(r.prev)}</b>} />
                  : <Row a="Sổ trước khi trừ phần bán" b={<b>{q(r.open || 0)}</b>} />}
                {traceLines(r).map((l) => (<Fragment key={l.label}>
                  <Row s={line} b={sq(l.qty)} a={l.kind === 'used' && orders.length ? (
                    <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} style={{ border: 0, background: 'none', padding: '6px 0', margin: '-6px 0', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                      {l.label} <span className="strong" style={{ color: 'var(--ink-brand)' }}>· {open ? 'ẩn' : 'xem'} {orders.length} đơn</span>
                    </button>) : l.label} />
                {open && l.kind === 'used' && (
                    <div style={{ background: 'var(--bg)', borderRadius: 12, padding: '4px 12px', margin: '4px 0 8px' }}>
                      {orders.map((o, n) => (
                        <Link key={o.id} to={`/bao-cao/don/${o.id}`} className="row between xs" style={{ ...(n ? line : {}), padding: '9px 0', gap: 8, color: 'inherit', textDecoration: 'none' }}>
                          <span style={{ minWidth: 0 }}><b>{o.date !== date ? `${ddmm(o.date)} ` : ''}{timeHM(o.at)}</b> {o.names}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{q(-o.qty)} ›</span>
                        </Link>))}
                    </div>
                  )}
                </Fragment>))}
                <Row s={total} a={<b>Lẽ ra còn</b>} b={<b>{q(r.expected)}</b>} />
                <Row s={line} a={r.estimated ? 'Chưa cân, app tự tính' : <>Cân {when(date, r.timed ? r.at : null)}</>} b={<b>{q(r.estimated ? r.expected : r.net)}</b>} />
                <div className="row between" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: r.over ? 'var(--danger-bg)' : 'var(--bg)', color: r.over ? 'var(--danger)' : undefined }}>
                  <span className="strong">{r.baseline ? 'Số khởi đầu' : r.diff === 0 ? 'Khớp' : r.diff < 0 ? 'Thiếu' : 'Thừa'}</span>
                  {r.diff !== 0 && <strong className="num" style={{ whiteSpace: 'nowrap' }}>{q(Math.abs(r.diff))}{r.money ? ` · ≈ ${num(Math.abs(r.money))} đ` : ''}</strong>}
                </div>
                {r.baseline && <span className="small" style={{ marginTop: 8 }}>Kho đã được đặt về 0 trước lần cân này, nên app lấy số cân làm số khởi đầu. Phần thừa không tính là lệch.</span>}
                {r.expected < 0 && !r.baseline && <span className="small" style={{ marginTop: 8 }}>Sổ âm: đã bán nhiều hơn số ghi vào kho, tức là có hàng nhận hoặc mua mà chưa ghi. Phần thừa này chưa chắc là thừa thật.</span>}
                {(r.reason || r.note) && !r.baseline && <span className="small" style={{ marginTop: 8 }}>{r.by} ghi lý do: {[r.reason, r.note].filter(Boolean).join(' · ')}</span>}
                {r.prev == null && <span className="xs muted" style={{ marginTop: 8 }}>Ngày này app chưa lưu lần cân trước nên chỉ xem được phần bán trong ngày.</span>}
              </section>
            )}
            {r && after && (
              <section className="card" style={{ gap: 0 }}>
                <span className="strong" style={{ marginBottom: 6 }}>Mang sang ngày mai</span>
                <Row a={r.estimated ? 'App tự tính' : 'Cân được'} b={q(r.net)} />
                <Row s={line} a={`Bán sau khi cân${after.orders ? ` (${after.orders} đơn)` : ''}`} b={q(-after.sold)} />
                {!!after.other && <Row s={line} a="Nhận, hủy, kiểm kho sau khi lưu" b={sq(after.other)} />}
                <Row s={total} a={<b>Còn lại cuối ngày {ddmm(date)}</b>} b={<b>{q(r.net - after.sold + after.other)}</b>} />
              </section>
            )}
            {data.history.length > 0 && (
              <section className="card" style={{ gap: 0 }}>
                <span className="strong" style={{ marginBottom: 6 }}>Các ngày trước</span>
                <div className="row xs muted"><span style={{ width: 44 }}>Ngày</span><span style={{ width: 58, textAlign: 'right' }}>Lẽ ra</span><span style={{ width: 56, textAlign: 'right' }}>Cân</span></div>
                {data.history.map((h) => { const b = dayBadge(h); return (
                  <Link key={h.date} to={link(h.date)} onClick={() => setOpen(false)} className="row small" style={{ ...line, padding: '10px 0', color: 'inherit', textDecoration: 'none' }}>
                    <span style={{ width: 44 }}>{ddmm(h.date)}</span>
                    <span className="num" style={{ width: 58, textAlign: 'right' }}>{num(h.expected, 1).replace('-', '−')}</span><span className="num" style={{ width: 56, textAlign: 'right' }}>{num(h.net, 1)}</span>
                    <span className="grow" style={{ textAlign: 'right' }}><span className={`badge ${b.tone}`}>{b.text}</span></span>
                  </Link>); })}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
