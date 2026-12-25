import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnDay, vnToday } from '../lib/format';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import { useFlowOn } from '../components/FlowBits';
import { fetchPlanHistory, planState } from '../lib/kitchenStock';
import { deletePlan } from '../lib/deliveryPlan';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const ST: Record<string, string> = { sent: 'Chờ nhận', received: 'Đã nhận', disputed: 'Chờ chốt', cancelled: 'Đã hủy' };

/** Lịch sử kế hoạch nấu-giao (thiết kế BC02, nút "Lịch sử"): mỗi lần chốt, số ly từng chi nhánh, đã nấu bao nhiêu, phiếu giao đã lập. Xem chi tiết mở PlanDetail (Tùng 09/12 19:58). */
export default function PlanHistory() {
  const flowOn = useFlowOn();
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const { data, loading } = useLoad((oid) => fetchPlanHistory(oid), [ver]);
  // Xóa kế hoạch (Tùng 09/12 21:10): bắt buộc lý do; đã có phiếu giao chưa hủy thì máy chủ chặn
  async function remove(id: string, label: string) {
    const why = await reasonDialog({ title: `Xóa kế hoạch ${label}?`, text: 'Mẻ nấu đã ghi vẫn giữ trong kho. Kế hoạch đã có phiếu giao thì phải hủy phiếu trước.', ok: 'Xóa kế hoạch', cancel: 'Thôi', danger: true,
      reason: { label: 'Lý do xóa', placeholder: 'Vd: chốt nhầm số ly', required: true } });
    if (!why?.trim()) return;
    setErr(null);
    try { await deletePlan(id, why.trim()); toast.show('Đã xóa kế hoạch'); setVer((v) => v + 1); bump(); }
    catch (e) { setErr(`Chưa xóa được: ${(e as Error).message}`); }
  }
  if (!outlet) return null;
  return (
    <div className="screen">
      <Header title="Lịch sử kế hoạch" sub={`${outlet.name} · 60 ngày gần nhất`} back="/bep/ke-hoach" />
      <main className="main no-nav">
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        {loading && !data ? <Loading /> : !(data || []).length ? (
          <Empty icon="truck" title="Chưa chốt kế hoạch nào" text="Kế hoạch được lưu khi bấm Chốt, bắt đầu chế biến ở màn Kế hoạch nấu-giao.">
            <Link to="/bep/ke-hoach" className="btn">Lên kế hoạch nấu-giao</Link>
          </Empty>
        ) : (data || []).map((p) => (
          <section key={p.id} className="card" style={{ display: 'grid', gap: 4 }}>
            <div className="row between"><span className="strong">{p.for_date ? 'Lập ngày' : 'Chốt ngày'} {ddmm(p.date)} · {p.cups} ly</span><span className={`badge ${planState(p, !!flowOn).on ? 'info' : 'muted'}`}>{planState(p, !!flowOn).label}</span></div>
            <span className="xs muted">{p.by} chốt {timeHM(p.created_at)}{p.for_date ? ` ${ddmm(vnDay(p.created_at))}` : ''}{p.done_at ? `, hoàn thành ${timeHM(p.done_at)} ${ddmm(vnDay(p.done_at))}${p.done_by ? ` (${p.done_by})` : ''}` : ''}</span>
            <span className="small">{p.outlets.map((o) => `${o.name} ${o.cups} ly`).join(' · ')}</span>
            <div className="row between small"><span>Cần nấu</span><span className="num">{g(p.cook_g)} g</span></div>
            <div className="row between small"><span>Đã nấu xong</span><span className="num">{g(p.cooked_g)} g</span></div>
            <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
              <Link to={`/bep/ke-hoach/lich-su/${p.id}`} className="btn secondary sm">Xem chi tiết ›</Link>
              {planState(p, !!flowOn).edit && <button type="button" className="btn secondary sm" onClick={() => nav(planState(p, !!flowOn).edit!)}>Sửa kế hoạch</button>}
              <button type="button" className="btn quiet sm" onClick={() => remove(p.id, `chốt ${ddmm(p.date)}`)}>Xóa</button>
            </div>
            {p.transfers.length ? p.transfers.map((t) => (
              <Link key={t.id} to={`/giao-hang/${t.id}`} className="row between small" style={{ textDecoration: 'none', color: 'inherit' }}>
                <span>{t.code} → {t.to_name}</span><span className="muted">{ST[t.state] || t.state} ›</span>
              </Link>
            )) : <span className="xs muted">Chưa lập phiếu giao từ kế hoạch này.</span>}
          </section>
        ))}
      </main>
      {toast.node}
    </div>
  );
}
