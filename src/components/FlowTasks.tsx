import { Link } from 'react-router-dom';
import { notSent, planTodo } from '../lib/flowTransfer';
import { openPlan, type Flow } from '../lib/flow';
import { cupsWord } from '../lib/flowText';
import { dm, line } from './FlowBits';

/** Thẻ Việc của bếp, việc nấu của chi nhánh: mỗi lúc một kế hoạch, làm xong hết thì có việc Hoàn thành (Tùng 25/12 17:58, 18:02). */
type T = { t: string; s: string; st: string; to: string; done?: boolean; /** không bắt buộc, không giữ kế hoạch lại */ opt?: boolean };
export default function FlowTasks({ f, returns }: { f: Flow; returns?: { id: string; from_name: string }[] }) {
  const kit = f.kitchen, p = openPlan(f), name = kit ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu', rows: T[] = [];
  if (!p) rows.push({ t: `Lập ${name[0].toLowerCase()}${name.slice(1)}`, s: kit ? 'Nhập số ly từng chi nhánh, app tính phần phải ngâm, chế biến' : 'Chọn số ly, app tính phần phải ngâm, chế biến', st: 'Mở', to: '/bep/ke-hoach' });
  else {
    const x = planTodo(f, p);
    rows.push({ t: name, s: cupsWord(p, kit), st: '', to: '/bep/ke-hoach', done: true });
    rows.push(x.soak.length ? { t: 'Ngâm/Sơ chế', s: `Còn ${x.soak.length} loại`, st: 'Mở', to: '/bep/che-bien?buoc=ngam' } : { t: 'Ngâm/Sơ chế', s: 'Đã đủ', st: '', to: '/bep/che-bien?buoc=ngam', done: true });
    rows.push({ t: 'Chế biến rồi cân', s: x.cook ? `Còn ${x.cook} loại${f.cooking.length ? `, ${f.cooking.length} nồi chưa cân` : ''}` : 'Đủ đồ đã nấu', st: x.cook ? 'Mở' : '', to: `/bep/che-bien?buoc=${f.cooking.length ? 'duoc' : 'nau'}`, done: !x.cook });
    const cut = f.done.splits.filter((s) => s.plan_id === p.id).reduce((a, s) => a + s.cups, 0);
    rows.push({ t: 'Chia ly', s: cut ? `Đã đong sẵn ${cut} ly` : 'Đong sẵn vào lọ nhỏ, không bắt buộc', st: 'Mở', to: '/bep/che-bien?buoc=chia', done: cut > 0, opt: true });
    const l = kit ? notSent(f, p) : [];
    if (kit) rows.push({ t: 'Soạn hàng, giao', s: l.length ? `Còn ${l.map((o) => f.outlets.find((z) => z.id === o)?.name).join(', ')}` : 'Đã giao đủ', st: l.length ? 'Mở' : '', to: '/bep/chia-hang', done: !l.length });
    if (rows.every((r) => r.done || r.opt) || (kit && p.sent.length > 0)) rows.push({ t: 'Hoàn thành kế hoạch', s: 'Xong thì mới lập được kế hoạch mới', st: 'Mở', to: '/bep/ke-hoach/hoan-thanh' });
  }
  if ((returns || []).length) rows.push({ t: 'Nhận hàng trả về', s: returns!.map((r) => r.from_name).join(', '), st: 'Nhận', to: returns!.length === 1 ? `/giao-hang/${returns![0].id}` : '/giao-hang' });
  return <section className="card tight"><div className="row between" style={{ padding: '12px 0 8px' }}><span className="h2">{kit ? 'Việc của bếp' : 'Việc nấu'}</span><span className="xs muted">{p ? `Kế hoạch ${dm(p.for_date)}` : ''}</span></div>
    {rows.map((x) => <Link key={x.t} to={x.to} className="row" style={{ borderTop: line, padding: '10px 0', gap: 10, textDecoration: 'none', color: 'inherit' }}>
      <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#fff', background: x.done ? 'var(--brand)' : 'none', border: x.done ? 0 : '2px solid var(--border-strong)' }}>{x.done ? '✓' : ''}</span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="strong">{x.t}</span><span className="small muted">{x.s}</span></span>{!x.done && <span className="small strong" style={{ color: 'var(--ink-brand)' }}>{x.st}</span>}</Link>)}
  </section>;
}
