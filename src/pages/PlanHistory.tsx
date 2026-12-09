import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { fetchPlanHistory } from '../lib/kitchenStock';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const ST: Record<string, string> = { sent: 'Chờ nhận', received: 'Đã nhận', disputed: 'Chờ chốt', cancelled: 'Đã hủy' };

/** Lịch sử kế hoạch giao (thiết kế BC02, nút "Lịch sử"): mỗi lần chốt, số ly từng chi nhánh, đã nấu bao nhiêu, phiếu giao đã lập. Xem chi tiết mở PlanDetail (Tùng 09/12 19:58). */
export default function PlanHistory() {
  const { outlet } = useApp();
  const { data, loading } = useLoad((oid) => fetchPlanHistory(oid), []);
  if (!outlet) return null;
  return (
    <div className="screen">
      <Header title="Lịch sử kế hoạch" sub={`${outlet.name} · 60 ngày gần nhất`} back="/bep/ke-hoach" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !(data || []).length ? (
          <Empty icon="truck" title="Chưa chốt kế hoạch nào" text="Kế hoạch được lưu khi bấm Chốt, bắt đầu nấu ở màn Kế hoạch giao.">
            <Link to="/bep/ke-hoach" className="btn">Lên kế hoạch giao</Link>
          </Empty>
        ) : (data || []).map((p) => (
          <section key={p.id} className="card" style={{ display: 'grid', gap: 4 }}>
            <div className="row between"><span className="strong">Chốt ngày {ddmm(p.date)} · {p.cups} ly</span><span className={`badge ${p.status === 'active' ? 'info' : 'muted'}`}>{p.status === 'active' ? 'Đang chạy' : 'Đã thay'}</span></div>
            <span className="xs muted">{p.by} chốt {timeHM(p.created_at)}</span>
            <span className="small">{p.outlets.map((o) => `${o.name} ${o.cups} ly`).join(' · ')}</span>
            <div className="row between small"><span>Cần nấu</span><span className="num">{g(p.cook_g)} g</span></div>
            <div className="row between small"><span>Đã nấu xong</span><span className="num">{g(p.cooked_g)} g</span></div>
            <Link to={`/bep/ke-hoach/lich-su/${p.id}`} className="btn secondary sm" style={{ justifySelf: 'start', marginTop: 4 }}>Xem chi tiết ›</Link>
            {p.transfers.length ? p.transfers.map((t) => (
              <Link key={t.id} to={`/giao-hang/${t.id}`} className="row between small" style={{ textDecoration: 'none', color: 'inherit' }}>
                <span>{t.code} → {t.to_name}</span><span className="muted">{ST[t.state] || t.state} ›</span>
              </Link>
            )) : <span className="xs muted">Chưa lập phiếu giao từ kế hoạch này.</span>}
          </section>
        ))}
      </main>
    </div>
  );
}
