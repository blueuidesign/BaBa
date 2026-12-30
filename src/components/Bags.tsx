import type { ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { num, vnd } from '../lib/format';
import { BAG_MAX } from '../lib/bags';
import { Stepper } from './ui';

export type BagKey = 'one' | 'two' | 'cool';

const ART: Record<BagKey, ReactNode> = {
  one: <><rect width="44" height="44" fill="#F1ECE1"/><path d="M12.5 17.5V9.5a2 2 0 0 1 2-2h1.5a2 2 0 0 1 2 2v4.5h8.0V9.5a2 2 0 0 1 2-2h1.5a2 2 0 0 1 2 2v25a2.5 2.5 0 0 1-2.5 2.5H15.0a2.5 2.5 0 0 1-2.5-2.5Z" fill="#fff" stroke="#A89F8C" strokeWidth="1.4" strokeLinejoin="round"/><path d="M18.4 22.5h7.2l-.8 9.3a1.2 1.2 0 0 1-1.2 1.1h-3.2a1.2 1.2 0 0 1-1.2-1.1Z" fill="#fff" stroke="#296241" strokeWidth="1.3" strokeLinejoin="round"/><path d="M17.6 22.3h8.8" stroke="#296241" strokeWidth="2" strokeLinecap="round"/><path d="M19.1 27h5.8" stroke="#B98A3C" strokeWidth="2"/></>,
  two: <><rect width="44" height="44" fill="#F1ECE1"/><path d="M8.5 17.5V9.5a2 2 0 0 1 2-2h1.5a2 2 0 0 1 2 2v4.5h16.0V9.5a2 2 0 0 1 2-2h1.5a2 2 0 0 1 2 2v25a2.5 2.5 0 0 1-2.5 2.5H11.0a2.5 2.5 0 0 1-2.5-2.5Z" fill="#fff" stroke="#A89F8C" strokeWidth="1.4" strokeLinejoin="round"/><path d="M13.000000000000002 22.5h7.2l-.8 9.3a1.2 1.2 0 0 1-1.2 1.1h-3.2a1.2 1.2 0 0 1-1.2-1.1Z" fill="#fff" stroke="#296241" strokeWidth="1.3" strokeLinejoin="round"/><path d="M12.200000000000001 22.3h8.8" stroke="#296241" strokeWidth="2" strokeLinecap="round"/><path d="M13.700000000000001 27h5.8" stroke="#B98A3C" strokeWidth="2"/><path d="M23.799999999999997 22.5h7.2l-.8 9.3a1.2 1.2 0 0 1-1.2 1.1h-3.2a1.2 1.2 0 0 1-1.2-1.1Z" fill="#fff" stroke="#296241" strokeWidth="1.3" strokeLinejoin="round"/><path d="M23.0 22.3h8.8" stroke="#296241" strokeWidth="2" strokeLinecap="round"/><path d="M24.5 27h5.8" stroke="#B98A3C" strokeWidth="2"/></>,
  cool: <><rect width="44" height="44" fill="#E3ECE7"/><path d="M15.5 15v-2.5a6.5 6.5 0 0 1 13 0V15" stroke="#296241" strokeWidth="2.2" strokeLinecap="round"/><path d="M10.6 15h22.8l1.9 19.3a2.6 2.6 0 0 1-2.6 2.9H11.3a2.6 2.6 0 0 1-2.6-2.9Z" fill="#C9D3D8"/><path d="M10.2 19.5 21 37.2M15 15l13.6 22.2M22.5 15l11.9 19.5M33.8 19.5 23 37.2M29 15 15.4 37.2M21.5 15 9.6 34.5" stroke="#fff" strokeWidth="1.1" opacity=".85"/><path d="M10.6 15h22.8l1.9 19.3a2.6 2.6 0 0 1-2.6 2.9H11.3a2.6 2.6 0 0 1-2.6-2.9Z" stroke="#7F9099" strokeWidth="1.3" strokeLinejoin="round"/><path d="M10 15h24" stroke="#296241" strokeWidth="3" strokeLinecap="round"/><circle cx="22" cy="27" r="7" fill="#fff"/><path d="M22 22.3v9.4M17.93 24.65l8.14 4.7M26.07 24.65l-8.14 4.7M20.7 23.1l1.3 1.2 1.3-1.2M20.7 30.9l1.3-1.2 1.3 1.2" stroke="#296241" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round"/></>
};

/** Biểu tượng túi 1 ly, túi 2 ly, túi giữ nhiệt (thiết kế GN01–GN08). */
export function BagIcon({ kind, size = 24, off }: { kind: BagKey; size?: number; off?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" style={{ flexShrink: 0, display: 'block', borderRadius: (size * 10) / 44, opacity: off ? 0.45 : 1 }}>{ART[kind]}</svg>;
}

/** Ba loại túi trên một hàng ở Rà soát đơn và Sửa đơn (0235, Tùng 30/12). Đơn 1 ly không có túi 2 ly. */
export function BagBox({ parts, one, two, cool, onChange }: { parts: number; one: number; two: number; cool: number; onChange: (k: BagKey, v: number) => void }) {
  const cols = ([['two', 'Túi 2 ly', two], ['one', 'Túi 1 ly', one], ['cool', 'Giữ nhiệt', cool]] as [BagKey, string, number][]).filter(([k]) => k !== 'two' || parts > 1);
  return (
    <section className="card bag-box" aria-label="Túi đựng">
      {cols.map(([k, label, n]) => (
        <div key={k} role="group" aria-label={label} className={n ? undefined : 'off'}>
          <span className="bag-name"><BagIcon kind={k} off={!n} />{label}</span>
          <Stepper value={n} onChange={(v) => onChange(k, Math.min(BAG_MAX, v))} label={k === 'cool' ? 'túi giữ nhiệt' : label.toLowerCase()} />
        </div>
      ))}
    </section>
  );
}

/** Báo cáo tháng (GN05): số túi giữ nhiệt đã dùng trong kỳ, gồm cả đơn Tặng. to là ngày sau ngày cuối kỳ. Không có thì ẩn. */
export function CoolBagReport({ from, to }: { from: string; to: string }) {
  const { data } = useLoad(async (oid) => {
    const inRange = (q: any) => q.eq('outlet_id', oid).eq('status', 'active').gte('business_date', from).lt('business_date', to);
    const [some, many] = await Promise.all([inRange(supabase.from('orders').select('id', { count: 'exact', head: true })).gt('bag_cool', 0),
      inRange(supabase.from('orders').select('bag_cool')).gt('bag_cool', 1)]);
    if (some.error || many.error) return null;
    const orders = some.count || 0;
    return { orders, used: (many.data || []).reduce((s: number, o: { bag_cool: number }) => s + o.bag_cool - 1, orders) as number };
  }, [from, to]);
  if (!data?.used) return null;
  return (
    <section className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '10px 16px 10px 10px' }}>
      <BagIcon kind="cool" size={44} />
      <span className="grow"><span className="strong" style={{ display: 'block' }}>Túi giữ nhiệt đã dùng</span><span className="xs muted">{num(data.orders)} đơn có dùng túi</span></span>
      <span style={{ whiteSpace: 'nowrap' }}><span className="num" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink-brand)' }}>{num(data.used)}</span> <span className="small muted">túi</span></span>
    </section>
  );
}

/** Dòng con dưới Giá vốn hàng đã bán (GN05): phần túi giữ nhiệt đã nằm trong giá vốn. */
export function CoolBagLine({ qty, cost }: { qty?: number; cost?: number }) {
  const n = Number(qty) || 0;
  if (!n || !cost) return null;
  const unit = cost / n;
  return <div className="pl-line sub"><span>Gồm túi giữ nhiệt · {num(n)} túi{Number.isInteger(unit) ? ` × ${vnd(unit)}` : ''}</span><span>{vnd(cost)}</span></div>;
}
