import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { Header } from '../../components/ui';
import { useFinishPlan } from '../../components/FinishPlan';
import { Card, LinkBtn, dm, g1, green, line, nw, warnC } from '../../components/FlowBits';
import { openPlan, type Flow } from '../../lib/flow';
import { cupCheck, packLack, unitOf, planOutlets } from '../../lib/flowTransfer';

/** Vừa gửi phiếu theo kế hoạch xong, hoặc mở từ thẻ việc (Tùng 25/12 18:02): kế hoạch đã giao đủ chưa, bấm Hoàn thành ngay tại đây. */
export default function PlanSent({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const plan = openPlan(f), finish = useFinishPlan(f, reload), ids = (params.get('phieu') || '').split(',').filter(Boolean);
  const title = f.kitchen ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu';
  if (!plan) return <div className="screen"><Header title={title} sub={outlet?.name} back="/" /><main className="main no-nav"><Card t="Không có kế hoạch đang chạy" sub="Kế hoạch trước đã hoàn thành." /><button type="button" className="btn lg block" onClick={() => nav('/bep/ke-hoach')}>Lập kế hoạch mới</button></main></div>;
  const os = f.kitchen ? f.outlets.filter((o) => planOutlets(plan).includes(o.id)).map((o) => ({ o, l: [...cupCheck(f, plan, o.id, [], {}).rows.filter((x) => x.diff < 0).map((x) => ({ key: x.id, name: x.name, t: `mới đủ ${x.cup + x.made}/${x.plan} ly` })), ...packLack(f, plan, o.id).map((x) => ({ key: x.key, name: x.name, t: `đã giao ${g1(x.sent)}/${g1(x.plan)} ${unitOf(x.unit)}` }))] })) : [], left = os.filter((x) => x.l.length);
  return <div className="screen"><Header title={`${title} ${dm(plan.for_date)}`} sub={outlet?.name} back="/" /><main className="main no-nav">
    {ids.length > 0 && <Card t={`Đã gửi ${ids.length} phiếu giao`} r={ids.length === 1 ? <LinkBtn onClick={() => nav(`/giao-hang/${ids[0]}/soan`)}>Soạn hàng</LinkBtn> : <LinkBtn onClick={() => nav('/giao-hang')}>Xem phiếu, soạn hàng</LinkBtn>} sub="Kho bếp đã trừ. Chi nhánh nhận xong thì kho bên đó cộng." />}
    {f.kitchen && <Card t={left.length ? 'Còn giao thiếu so với kế hoạch' : 'Đã giao đủ kế hoạch'}>
      {os.map(({ o, l }) => <div key={o.id} style={{ borderTop: line, padding: '9px 0' }}><div className="row between" style={{ gap: 8 }}><span className="strong">{o.name}</span><b className="small" style={l.length ? warnC : green}>{l.length ? 'chưa đủ' : 'đủ'}</b></div>
        {l.map((x) => <div key={x.key} className="row between small" style={{ padding: '3px 0', gap: 8 }}><span className="muted">{x.name}</span><span className="num" style={nw}>{x.t}</span></div>)}</div>)}</Card>}
    <button type="button" className={`btn lg block ${left.length ? 'secondary' : ''}`} onClick={() => finish(plan)}>Hoàn thành kế hoạch</button>
    {left.length > 0 && <button type="button" className="btn lg block" onClick={() => nav('/bep/chia-hang')}>Giao tiếp phần còn thiếu</button>}
    <span className="small muted">Hoàn thành rồi mới lập được kế hoạch mới. Còn định giao thêm thì cứ để kế hoạch chạy.</span>
    <LinkBtn onClick={() => nav('/', { replace: true })} style={{ alignSelf: 'center' }}>Về Trang chủ</LinkBtn></main></div>;
}
