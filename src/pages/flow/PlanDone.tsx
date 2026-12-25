import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { Header } from '../../components/ui';
import { Card, LinkBtn, dayWord, dm, g1, green, line, nw, warnC } from '../../components/FlowBits';
import { cookVerb, livePlans, type Flow, type Work } from '../../lib/flow';
import { prepLink, prepNext } from '../../lib/flowTransfer';
import { planCups } from '../../lib/flowText';

/** Tạo kế hoạch xong (Tùng 25/12 16:14): báo thành công, chỉ ra loại phải ngâm và loại nấu, rang được ngay, mỗi phần một nút. */
export default function PlanDone({ f }: { f: Flow }) {
  const { outlet } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const day = params.get('ngay'), plan = livePlans(f).find((p) => p.for_date === day) || null;
  const title = f.kitchen ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu';
  if (!plan) return <div className="screen"><Header title={title} sub={outlet?.name} back="/" /><main className="main no-nav"><Card t="Không thấy kế hoạch này" sub="Kế hoạch có thể vừa bị xóa hoặc đã giao xong." /><button type="button" className="btn lg block" onClick={() => nav('/bep/ke-hoach')}>Mở {title}</button></main></div>;
  const x = prepNext(f, plan), item = (id: string) => f.items.find((i) => i.id === id)!, edited = params.get('sua') === '1';
  const rows = (l: Work[], s: (w: Work) => string) => l.map((w) => <div key={w.id} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><span>{item(w.id).name}</span><span className="small muted num" style={nw}>{s(w)}</span></div>);
  const now = (w: Work) => { const i = item(w.id); return w.cooking > 0.5 ? 'đang chế biến, chờ cân' : w.soaked > 0.5 ? `đã ngâm, ${i.soak_only ? 'vớt ra cân' : `đem ${cookVerb(i)}`}` : `${cookVerb(i)} ${g1(w.raw)} g`; };
  const main = x.soak.length ? 'ngam' : x.cook.length ? 'nau' : '';
  const btn = (k: 'ngam' | 'nau', t: string) => <button type="button" className={`btn lg block ${main === k ? '' : 'secondary'}`} onClick={() => nav(prepLink(k, plan), { replace: true })} style={{ margin: '8px 0' }}>{t}</button>;
  return (
    <div className="screen"><Header title={title} sub={outlet?.name} back="/" />
      <main className="main no-nav">
        <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 4, padding: '10px 0 6px' }}>
          <span aria-hidden style={{ width: 52, height: 52, borderRadius: 26, background: 'var(--brand)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}><svg width="28" height="28" viewBox="0 0 16 16" aria-hidden><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
          <h2 style={{ fontSize: 20 }}>{edited ? 'Đã lưu kế hoạch' : 'Tạo kế hoạch thành công'}</h2>
          <span className="small muted">{f.kitchen ? 'Giao' : 'Bán'} {dayWord(plan.for_date, f.today)}, {dm(plan.for_date)} · {planCups(plan)} ly</span>
        </div>
        {x.soak.length > 0 && <Card t="Phải ngâm trước" r={<b className="xs" style={warnC}>{x.soak.length} loại chưa ngâm{x.soak.some((w) => w.soaked > 0.5) ? ' đủ' : ''}</b>}>{rows(x.soak, (w) => `ngâm ${w.soaked > 0.5 ? 'thêm ' : ''}${g1(w.raw)} g`)}{btn('ngam', 'Đi ngâm')}</Card>}
        {x.cook.length > 0 && <Card t="Chế biến được ngay" r={<b className="xs" style={green}>{x.cook.length} loại</b>} sub="Loại không cần ngâm hoặc đã ngâm sẵn">{rows(x.cook, now)}{btn('nau', 'Đi chế biến')}</Card>}
        {!main && <Card t="Không phải ngâm hay chế biến thêm" sub="Hàng sẵn dùng đủ cho kế hoạch này." />}
        <div className="row" style={{ justifyContent: 'center', gap: 28 }}><LinkBtn onClick={() => nav(`/bep/ke-hoach?ngay=${plan.for_date}`)}>Xem lại kế hoạch</LinkBtn><LinkBtn onClick={() => nav('/', { replace: true })}>Về Trang chủ</LinkBtn></div>
      </main></div>
  );
}
