import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, num, vnd } from '../lib/format';
import { fetchGiftProgram, GIFT_MAX, giftTotal } from '../lib/giftPack';
import { Stepper } from './ui';

/** Ảnh nhỏ túi quà của chương trình tặng quà mỗi đơn (0208). */
export function GiftThumb({ size = 44, off }: { size?: number; off?: boolean }) {
  return <img src="/qua-tang.jpg" alt="Túi quà" width={size} height={size} style={{ width: size, height: size, borderRadius: 10, objectFit: 'cover', flexShrink: 0, display: 'block', opacity: off ? 0.4 : 1 }} />;
}

/** Ô nhỏ ở Rà soát đơn và Sửa đơn (thiết kế TQ14, TQ15; Tùng 29/12 21:20): có sẵn 1 phần, bấm +, − để chọn số; 0 = không tặng. */
export function GiftPackBox({ n, onChange }: { n: number; onChange: (v: number) => void }) {
  const on = n > 0;
  return (
    <section className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '8px 8px' }}>
      <GiftThumb off={!on} />
      <span className="grow">
        <span className="strong" style={{ display: 'block', color: on ? undefined : 'var(--ink-muted)' }}>{on ? `Tặng ${num(n)} phần quà` : 'Không tặng quà'}</span>
        <span className="xs muted">{on ? 'Nhớ đưa quà cho khách' : 'Đơn này không tính vào số quà'}</span>
      </span>
      <Stepper value={n} onChange={(v) => onChange(Math.min(GIFT_MAX, v))} label="phần quà" />
    </section>
  );
}

/** Báo cáo ngày (Tùng 24/12 09:41) và báo cáo tháng (thiết kế TQ04): số phần quà đã tặng trong kỳ. to là ngày sau ngày cuối kỳ. */
export function GiftPackReport({ from, to }: { from: string; to: string }) {
  const { data } = useLoad(async (oid) => {
    const inRange = (q: any) => q.eq('outlet_id', oid).eq('status', 'active').gte('business_date', from).lt('business_date', to);
    const count = () => inRange(supabase.from('orders').select('id', { count: 'exact', head: true }));
    // Đếm đơn có quà, rồi cộng phần dư của đơn tặng nhiều hơn một phần (0234): không phải tải mọi đơn trong kỳ
    const [some, skipped, many, program] = await Promise.all([count().gt('gift_packs', 0), count().eq('gift_packs', 0),
      inRange(supabase.from('orders').select('gift_packs')).gt('gift_packs', 1), fetchGiftProgram(oid)]);
    if (some.error || skipped.error || many.error) return null;
    const orders = some.count || 0;
    return { orders, given: giftTotal(orders, many.data || []), skipped: skipped.count || 0, program };
  }, [from, to]);
  const p = data?.program;
  // Không có phần quà nào thì ẩn, không để 0 phần (Tùng 28/12 10:59)
  if (!data?.given) return null;
  const note = [p?.from && p.from >= from && p.from < to ? `Từ ${ddmm(p.from)}` : '', data.given > data.orders ? `${num(data.orders)} đơn có quà` : '', data.skipped ? `${num(data.skipped)} đơn không tặng` : ''].filter(Boolean).join(' · ');
  return (
    <section className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '10px 16px 10px 10px' }}>
      <GiftThumb />
      <span className="grow"><span className="strong" style={{ display: 'block' }}>Quà đã tặng</span><span className="xs muted">{note || 'Mỗi đơn một phần quà'}</span></span>
      <span style={{ whiteSpace: 'nowrap' }}><span className="num" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink-brand)' }}>{num(data.given)}</span> <span className="small muted">phần</span></span>
    </section>
  );
}

/** Mục Quà tặng riêng, trừ sau Lãi gộp (0228, thiết kế TQ11–TQ13). Kỳ không có quà thì không hiện. */
export function GiftCostLine({ qty, cost }: { qty?: number; cost?: number }) {
  const n = Number(qty) || 0;
  if (!n || !cost) return null;
  const unit = cost / n;
  return (
    <div className="pl-line">
      <span className="row" style={{ gap: 6, alignItems: 'baseline' }}><span className="sw" style={{ width: 8, height: 8, borderRadius: 2, background: '#B98A3A' }} />
        <span>Quà tặng<small>{num(n)} phần{Number.isInteger(unit) ? ` × ${vnd(unit)}` : ''}</small></span></span>
      <span>− {vnd(cost)}</span>
    </div>
  );
}
