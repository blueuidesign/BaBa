import { useState } from 'react';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { useApp } from '../lib/app';
import { uuid } from '../lib/format';
import { useToast } from './ui';

type Frozen = { id: string; name: string; unit: string; qty: number; expires: string | null };

/**
 * Rã đông ở chi nhánh (0128; Tùng 09/12 18:07, 18:1x): chi nhánh nhận đồ cấp đông từ bếp thì giữ cấp đông, hạn bán là ngày nhận.
 * Rã đông thì kho trừ đồ cấp đông, cộng đồ đã nấu cùng loại (hạn bán trong ngày) để màn Bán trừ như thường.
 */
export default function ThawCard() {
  const { outlet, bump } = useApp();
  const [ver, setVer] = useState(0);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const { data } = useLoad(async (oid) => {
    const ings = await supabase.from('ingredients').select('id,name,unit').not('frozen_of', 'is', null);
    const ids = ((ings.data || []) as any[]).map((i) => i.id as string);
    if (!ids.length) return [];
    const mv = await supabase.from('stock_movements').select('ingredient_id,qty_delta,expires_at').eq('outlet_id', oid).in('ingredient_id', ids);
    const frozen = new Map(((ings.data || []) as any[]).map((i) => [i.id as string, i]));
    const m = new Map<string, Frozen>();
    for (const r of (mv.data || []) as any[]) {
      const i = frozen.get(r.ingredient_id);
      if (!i) continue;
      const x = m.get(i.id) || { id: i.id, name: i.name, unit: i.unit, qty: 0, expires: null };
      x.qty += Number(r.qty_delta);
      if (r.expires_at && (!x.expires || r.expires_at > x.expires)) x.expires = r.expires_at;
      m.set(i.id, x);
    }
    return [...m.values()].filter((x) => x.qty > 0.0001);
  }, [ver]);
  if (!outlet || !data?.length) return null;

  async function thaw(f: Frozen) {
    const v = (qty[f.id] ?? '').trim() === '' ? f.qty : Number((qty[f.id] || '').replace(',', '.'));
    if (!Number.isFinite(v) || v <= 0) return setErr(`Chưa rã đông: số gam của ${f.name} phải là số dương.`);
    setBusy(f.id); setErr(null);
    const { error } = await supabase.rpc('fn_thaw', { p: { outlet_id: outlet!.id, ingredient_id: f.id, qty: v, client_id: uuid() } });
    setBusy(null);
    if (error) return setErr(`Chưa rã đông được ${f.name}: ${errorText(error)}. Thử lại.`);
    toast.show(`Đã rã đông ${Math.round(v).toLocaleString('vi-VN')} g. Bán trong hôm nay.`);
    setQty({ ...qty, [f.id]: '' }); setVer((x) => x + 1); bump();
  }
  return (
    <section className="card tight">
      {toast.node}
      <div className="h2" style={{ padding: '12px 0 2px' }}>Cấp đông</div>
      <span className="xs muted" style={{ display: 'block' }}>Bếp giao đồ cấp đông thì chi nhánh giữ cấp đông. Rã đông phần định bán, app chuyển sang đồ đã nấu để màn Bán trừ. Hạn bán trong ngày.</span>
      {data.map((f) => (
        <div key={f.id} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
            <span>{f.name}</span>
            <span className="xs muted">Còn {Math.round(f.qty).toLocaleString('vi-VN')} g{f.expires ? ` · hạn bán ${f.expires.slice(8, 10)}/${f.expires.slice(5, 7)}` : ''}</span>
          </span>
          <input className="input sm num" inputMode="decimal" aria-label={`Số gam rã đông ${f.name}`} style={{ width: 90, textAlign: 'right' }}
            placeholder={String(Math.round(f.qty))} value={qty[f.id] ?? ''} onChange={(e) => { setQty({ ...qty, [f.id]: e.target.value }); setErr(null); }} />
          <button type="button" className="btn sm" disabled={busy === f.id} onClick={() => thaw(f)}>Rã đông</button>
        </div>
      ))}
      {err && <span className="err" style={{ display: 'block', padding: '6px 0' }}>{err}</span>}
    </section>
  );
}
