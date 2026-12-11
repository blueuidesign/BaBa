import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { vnd, vnToday, weekdayLabel } from '../lib/format';
import { fetchKet } from '../lib/ket';
import { Header, Loading } from '../components/ui';

/** Trong két còn · cách tính (thiết kế TM29, TM30; Tùng 11/12 11:29): đánh số từng khoản như Kiểm tiền cuối ngày */
export default function CashKet() {
  const { outlet, outlets } = useApp();
  const [sp] = useSearchParams();
  const today = vnToday();
  const oid = sp.get('cn') || outlet?.id || '';
  const { data, loading } = useLoad(() => fetchKet(oid, today), [oid]);
  if (!outlet) return null;
  const name = outlets.find((o) => o.id === oid)?.name || outlet.name;
  const now = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' });
  return (
    <div className="screen">
      <Header title="Trong két còn" sub={`${name} · ${weekdayLabel(today)} · ${now}`} back="/tien-mat" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? null : (
          <>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {data.lines.map((l, i) => (
                <div key={i}>
                  <div className="row between"><span>{i + 1} {l.label}</span><span className="num">{l.sign ? `${l.sign} ` : ''}{vnd(l.vnd)}</span></div>
                  {l.sub && <span className="xs muted" style={{ display: 'block', paddingLeft: 14 }}>{l.sub}</span>}
                </div>
              ))}
              <div className="row between strong" style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 6 }}>
                <span>{data.ended ? 'Trong két còn' : 'Trong két lẽ ra còn'}</span><span className="num">{vnd(data.total)}</span>
              </div>
            </section>
            {!data.ended && (
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div className="xs strong muted" style={{ letterSpacing: 0.3 }}>SAU KHI GHI CUỐI NGÀY</div>
                <span className="xs muted">Két lấy theo số đếm được lúc Kiểm tiền. Sau bước Bàn giao tiền, két là số chủ đưa lại.</span>
              </section>
            )}
            <div className="small" style={{ background: '#eef4f0', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px' }}>{data.note}</div>
          </>
        )}
      </main>
    </div>
  );
}
