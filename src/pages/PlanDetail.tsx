import { Link, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, unitLabel, vnToday } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';
import { useFlowOn } from '../components/FlowBits';
import { fetchPlanDetail, fetchPlanHistory, planState } from '../lib/kitchenStock';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const ST: Record<string, string> = { sent: 'Chờ nhận', received: 'Đã nhận', disputed: 'Chờ chốt', cancelled: 'Đã hủy' };

/**
 * Chi tiết một kế hoạch nấu-giao đã chốt (Tùng 09/12/2026 19:58: "Cần xem lại chi tiết của lịch sử kế hoạch").
 * Số ly từng món từng chi nhánh, cần nấu và đã nấu từng loại, gam giao từng chi nhánh, phiếu giao đã lập.
 */
export default function PlanDetail() {
  const flowOn = useFlowOn();
  const { id = '' } = useParams();
  const { outlet, catalog } = useApp();
  const { data, loading, error } = useLoad(async (oid) => {
    const [hist, d] = await Promise.all([fetchPlanHistory(oid), fetchPlanDetail(id)]);
    return { p: hist.find((h) => h.id === id) || null, d };
  }, [id]);
  if (!outlet) return null;
  const prodName = (pid: string) => catalog?.allProducts.find((p) => p.id === pid)?.name || 'Món';
  const p = data?.p;
  const d = data?.d;
  const outletIds = d ? [...new Set([...d.cups.map((c) => c.outlet_id), ...d.lines.map((l) => l.outlet_id)])].sort((a, b) => (d.outletNames[a] || '').localeCompare(d.outletNames[b] || '')) : [];
  const nm = (iid: string) => d?.names[iid]?.name || 'Nguyên liệu';
  const un = (iid: string) => unitLabel(d?.names[iid]?.unit || 'g');
  const order = (pid: string) => catalog?.allProducts.findIndex((x) => x.id === pid) ?? 0;

  return (
    <div className="screen">
      <Header title="Chi tiết kế hoạch" sub={p ? `${p.for_date ? `Giao ${ddmm(p.date)}, chốt` : `Chốt ${ddmm(p.date)}`} ${timeHM(p.created_at)} · ${p.by}` : outlet.name} back="/bep/ke-hoach/lich-su" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : error || !p || !d ? (
          <Empty icon="truck" title="Không mở được kế hoạch này" text={error || 'Kế hoạch không thuộc bếp đang chọn hoặc đã quá 60 ngày.'}>
            <Link to="/bep/ke-hoach/lich-su" className="btn secondary">Về Lịch sử kế hoạch</Link>
          </Empty>
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 4 }}>
              <div className="row between"><span className="strong">{p.cups} ly</span><span className={`badge ${planState(p, vnToday(), !!flowOn).on ? 'info' : 'muted'}`}>{planState(p, vnToday(), !!flowOn).label}</span></div>
              <div className="row between small"><span>Cần nấu</span><span className="num">{g(p.cook_g)} g</span></div>
              <div className="row between small"><span>Đã nấu xong</span><span className="num">{g(p.cooked_g)} g</span></div>
              <div className="row" style={{ gap: 6, marginTop: 4 }}>
                {planState(p, vnToday(), !!flowOn).edit && <Link to={planState(p, vnToday(), !!flowOn).edit!} className="btn secondary sm">Sửa kế hoạch</Link>}
                <span className="xs muted grow">Xóa ở màn Lịch sử kế hoạch.</span>
              </div>
            </section>

            <section className="card">
              <div className="h2">Số ly từng món</div>
              {outletIds.filter((o) => d.cups.some((c) => c.outlet_id === o)).map((o) => {
                const rows = d.cups.filter((c) => c.outlet_id === o).sort((a, b) => order(a.product_id) - order(b.product_id));
                return (
                  <div key={o} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <div className="row between small strong"><span>{d.outletNames[o]}</span><span className="num">{rows.reduce((a, r) => a + r.cups, 0)} ly</span></div>
                    {rows.map((r) => <div key={r.product_id} className="row between small"><span className="muted">{prodName(r.product_id)}</span><span className="num">{r.cups}</span></div>)}
                  </div>
                );
              })}
            </section>

            <section className="card">
              <div className="h2">Nấu theo kế hoạch</div>
              {!d.cook.length ? <span className="small muted">Kế hoạch này không cần nấu thêm.</span> : (
                <>
                  <div className="row between xs muted"><span>Loại</span><span>Giao · Cần nấu · Đã nấu</span></div>
                  {[...d.cook].sort((a, b) => nm(a.raw_ingredient_id).localeCompare(nm(b.raw_ingredient_id))).map((r) => {
                    const done = r.cooked >= r.need_qty - 0.5;
                    return (
                      <div key={r.raw_ingredient_id} className="row between small" style={{ padding: '4px 0' }}>
                        <span>{nm(r.raw_ingredient_id)}{r.cooking ? <span className="xs muted"> · đang nấu</span> : null}</span>
                        <span className="num">{g(r.deliver_qty)} · {g(r.need_qty)} · <span style={{ color: r.need_qty > 0 ? (done ? 'var(--ink-brand)' : 'var(--danger)') : undefined }}>{g(r.cooked)}</span> g</span>
                      </div>
                    );
                  })}
                  <p className="xs muted">Giao là tổng gam đã nấu các chi nhánh cần. Cần nấu là phần còn thiếu sau khi trừ đồ đã nấu bếp có sẵn lúc chốt. Đã nấu chỉ tính mẻ ghi theo kế hoạch này.</p>
                </>
              )}
            </section>

            <section className="card">
              <div className="h2">Giao từng chi nhánh</div>
              {!d.lines.length ? <span className="small muted">Không có dòng giao nào.</span> : outletIds.filter((o) => d.lines.some((l) => l.outlet_id === o)).map((o) => (
                <div key={o} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <div className="small strong">{d.outletNames[o]}</div>
                  {d.lines.filter((l) => l.outlet_id === o).sort((a, b) => nm(a.ingredient_id).localeCompare(nm(b.ingredient_id))).map((l) => (
                    <div key={l.ingredient_id} className="row between small"><span className="muted">{nm(l.ingredient_id)}</span><span className="num">{g(l.qty)} {un(l.ingredient_id)}</span></div>
                  ))}
                </div>
              ))}
            </section>

            <section className="card">
              <div className="h2">Phiếu giao</div>
              {p.transfers.length ? p.transfers.map((t) => (
                <Link key={t.id} to={`/giao-hang/${t.id}`} className="row between small" style={{ textDecoration: 'none', color: 'inherit', padding: '4px 0' }}>
                  <span>{t.code} → {t.to_name}</span><span className="muted">{ST[t.state] || t.state} ›</span>
                </Link>
              )) : (
                <>
                  <span className="small muted">Chưa lập phiếu giao từ kế hoạch này.</span>
                  {planState(p, vnToday(), !!flowOn).on && <Link to="/bep/chia-hang" className="btn secondary block" style={{ marginTop: 8 }}>Chia hàng</Link>}
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
