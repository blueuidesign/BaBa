import { supabase } from '../lib/supabase';
import { fetchGiftProgram } from '../lib/giftPack';
import { useLoad } from '../lib/data';
import { ddmm, num, vnd } from '../lib/format';

/** Ảnh nhỏ túi quà của chương trình tặng quà mỗi đơn (0208). */
export function GiftThumb({ size = 44, off }: { size?: number; off?: boolean }) {
  return <img src="/qua-tang.jpg" alt="Túi quà" width={size} height={size} style={{ width: size, height: size, borderRadius: 10, objectFit: 'cover', flexShrink: 0, display: 'block', opacity: off ? 0.4 : 1 }} />;
}

/** Ô nhỏ ở Rà soát đơn và Sửa đơn (thiết kế TQ01, TQ02): bật sẵn, gạt tắt khi hết quà hoặc khách không lấy. */
export function GiftPackBox({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <section className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '8px 14px 8px 8px' }}>
      <GiftThumb off={!on} />
      <span className="grow">
        <span className="strong" style={{ display: 'block', color: on ? undefined : 'var(--ink-muted)' }}>{on ? 'Tặng 1 phần quà' : 'Không tặng quà'}</span>
        <span className="xs muted">{on ? 'Nhớ đưa quà cho khách' : 'Đơn này không tính vào số quà'}</span>
      </span>
      <button type="button" role="switch" aria-checked={on} aria-label="Tặng quà đơn này" className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />
    </section>
  );
}

/** Báo cáo ngày (Tùng 24/12 09:41) và báo cáo tháng (thiết kế TQ04): số phần quà đã tặng trong kỳ. to là ngày sau ngày cuối kỳ. */
export function GiftPackReport({ from, to }: { from: string; to: string }) {
  const { data } = useLoad(async (oid) => {
    const count = (n: 0 | 1) => supabase.from('orders').select('id', { count: 'exact', head: true }).eq('outlet_id', oid).eq('status', 'active')
      .eq('gift_packs', n).gte('business_date', from).lt('business_date', to);
    const [given, skipped, program] = await Promise.all([count(1), count(0), fetchGiftProgram(oid)]);
    if (given.error || skipped.error) return null;
    return { given: given.count || 0, skipped: skipped.count || 0, program };
  }, [from, to]);
  const p = data?.program;
  // Không có phần quà nào thì ẩn, không để 0 phần (Tùng 28/12 10:59)
  if (!data?.given) return null;
  const note = [p?.from && p.from >= from && p.from < to ? `Từ ${ddmm(p.from)}` : '', data.skipped ? `${num(data.skipped)} đơn không tặng` : ''].filter(Boolean).join(' · ');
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
