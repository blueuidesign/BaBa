import { Link } from 'react-router-dom';
import { dueplan, notSent, planTodo } from '../lib/flowTransfer';
import { livePlans, soakBy, type Flow, type FlowPlan } from '../lib/flow';
import { cupsWord, planCups } from '../lib/flowText';
import { addDay, dayOfIso, dayWord, dm, hm, line, warnC } from './FlowBits';

/** Thẻ Việc của bếp, việc nấu của chi nhánh (CT12): kế hoạch tới lượt giao để riêng, chuẩn bị cho ngày sau để riêng, vì hạt ngâm từ hôm trước. */
type T = { t: string; s: string; st: string; to: string; done?: boolean; hot?: boolean };
export default function FlowTasks({ f, returns }: { f: Flow; returns?: { id: string; from_name: string }[] }) {
  const kit = f.kitchen, plans = livePlans(f), now = plans.find((p) => p.for_date <= f.today) || dueplan(f), next = addDay(f.today, 1), doing = now && now.for_date <= f.today ? now : null, ahead = plans.find((p) => p.for_date > f.today) || null;
  const work = (d: FlowPlan | null): T[] => {
    if (!d) return [];
    const x = planTodo(f, d), by = new Date(soakBy(f, d.for_date)).toISOString(), late = Date.parse(f.now) > Date.parse(by), out: T[] = [];
    if (x.soak.length) out.push({ t: 'Ngâm', s: `${x.soak.length} loại. ${late ? 'Đã qua' : 'Muộn nhất'} ${hm(by)} ${dayWord(dayOfIso(by), f.today)}`, st: 'Mở', to: '/bep/che-bien?buoc=ngam', hot: late });
    else if (d.for_date > f.today) out.push({ t: 'Ngâm', s: 'Đã ngâm đủ', st: '✓', to: '/bep/che-bien?buoc=ngam', done: true });
    if (d.for_date <= f.today || d === now) {
      out.push({ t: 'Nấu rồi cân', s: x.cook ? `Còn ${x.cook} loại${f.cooking.length ? `, ${f.cooking.length} nồi chưa cân` : ''}` : 'Đủ đồ đã nấu', st: x.cook ? 'Mở' : '✓', to: '/bep/che-bien?buoc=nau', done: !x.cook });
      if (x.cupAll) out.push({ t: 'Chia ly', s: x.cups ? `Còn ${x.cups} ly` : 'Đã chia đủ', st: x.cups ? 'Mở' : '✓', to: '/bep/che-bien?buoc=chia', done: !x.cups });
      if (kit) { const l = notSent(f, d); out.push({ t: 'Soạn hàng, giao', s: l.length ? `Còn ${l.map((o) => f.outlets.find((z) => z.id === o)?.name).join(', ')}` : 'Đã giao đủ', st: l.length ? 'Mở' : '✓', to: d.cups.some((c) => c.form === 'cup') ? '/bep/chia-hang' : '/giao-hang/moi', done: !l.length }); }
    }
    return out;
  };
  const rows = (l: T[]) => l.map((x) => <Link key={x.t} to={x.to} className="row" style={{ borderTop: line, padding: '10px 0', gap: 10, textDecoration: 'none', color: 'inherit' }}>
    <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#fff', background: x.done ? 'var(--brand)' : 'none', border: x.done ? 0 : '2px solid var(--border-strong)' }}>{x.done ? '✓' : ''}</span>
    <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="strong">{x.t}</span><span className="small muted" style={x.hot ? warnC : undefined}>{x.s}</span></span>{!x.done && <span className="small strong" style={{ color: 'var(--ink-brand)' }}>{x.st}</span>}</Link>);
  const name = kit ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu', box = (t: string, sub: string, l: T[]) => <section className="card tight"><div className="row between" style={{ padding: '12px 0 8px' }}><span className="h2">{t}</span><span className="xs muted">{sub}</span></div>{rows(l)}</section>;
  const today = work(doing), plan = (d: string, p: FlowPlan | null): T => p ? { t: name, s: cupsWord(p, kit), st: 'Sửa', to: `/bep/ke-hoach?ngay=${d}`, done: true } : { t: `Lập ${name[0].toLowerCase()}${name.slice(1)}`, s: kit ? `Hạt phải ngâm đủ ${f.set.soak_hours} tiếng nên lập từ hôm nay` : 'Chọn số ly, app tính phần phải ngâm, nấu', st: 'Mở', to: `/bep/ke-hoach?ngay=${d}` };
  const back: T[] = (returns || []).length ? [{ t: 'Nhận hàng trả về', s: returns!.map((r) => r.from_name).join(', '), st: 'Nhận', to: returns!.length === 1 ? `/giao-hang/${returns![0].id}` : '/giao-hang' }] : [];
  return <>
    {(doing || back.length > 0) && box(kit ? 'Việc của bếp hôm nay' : 'Việc nấu hôm nay', doing ? `Kế hoạch ${dm(doing.for_date)} · ${planCups(doing)} ly` : '', [...today, ...back])}
    {box(kit ? 'Chuẩn bị cho ngày mai' : 'Nấu cho ngày mai', dm(ahead?.for_date || next), [plan(ahead?.for_date || next, ahead), ...(() => { const w = work(ahead), n = w.find((x) => x.t === 'Ngâm'); return n && !n.done ? [n] : ahead === now ? w : n ? [n] : []; })()])}
  </>;
}
