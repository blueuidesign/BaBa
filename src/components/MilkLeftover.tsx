import { useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Product } from '../lib/app';
import { ddmm } from '../lib/format';

/**
 * Sữa lẻ (thiết kế CN07, CN08; migration 0125): sữa đã xay không đủ một chai, đếm theo ml (Tùng 09/12 17:47).
 * Ghi ở bước Chai tồn (Tùng 09/12 16:36). Hôm sau, ở bước Chai hủy, mỗi phần ghi là đã đổ thêm để bán hoặc hủy.
 * Phần hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml (0126, Tùng 09/12 17:57); đổ thêm để bán thì không trừ thêm. Cái chai đựng sữa lẻ không ghi (Tùng 08/12 13:49).
 */
export type LeftoverPrev = { from_day_end_id: string; date: string; product_id: string; ml: number };
export type LeftoverUse = 'topup' | 'discard';

export async function fetchLeftoverPrev(outletId: string, date: string): Promise<LeftoverPrev[]> {
  const { data, error } = await supabase.rpc('fn_leftover_prev', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return ((data || []) as LeftoverPrev[]).map((x) => ({ ...x, ml: Number(x.ml) }));
}
/** Phần sữa lẻ hôm trước chưa chọn đổ thêm hay hủy */
export const unhandled = (prev: LeftoverPrev[], uses: Record<string, LeftoverUse>) => prev.filter((p) => !uses[p.product_id]);
/** Gom số ml theo món; bỏ dòng 0 */
export const leftoverLines = (milk: Record<string, number>) => Object.entries(milk).filter(([, ml]) => ml > 0).map(([product_id, ml]) => ({ product_id, ml }));

/** Bước Chai hủy: sữa lẻ hôm trước, mỗi phần chọn Đã đổ thêm để bán hoặc Hủy */
export function LeftoverPrevCard({ prev, uses, setUses, nameOf }: { prev: LeftoverPrev[]; uses: Record<string, LeftoverUse>; setUses: (u: Record<string, LeftoverUse>) => void; nameOf: (pid: string) => string }) {
  if (!prev.length) return null;
  return (
    <section className="card tight">
      <div className="h2" style={{ padding: '12px 0 2px' }}>Sữa lẻ ngày {ddmm(prev[0].date)}</div>
      {prev.map((p) => (
        <div key={p.product_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
          <div className="row between small"><span className="strong">{nameOf(p.product_id)}</span><span className="num strong">{p.ml.toLocaleString('vi-VN')} ml</span></div>
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
            <button type="button" className={`btn sm ${uses[p.product_id] === 'topup' ? '' : 'secondary'}`} style={{ flex: 1 }} onClick={() => setUses({ ...uses, [p.product_id]: 'topup' })}>Đã đổ thêm để bán</button>
            <button type="button" className={`btn sm ${uses[p.product_id] === 'discard' ? '' : 'secondary'}`} style={{ flex: 1, ...(uses[p.product_id] === 'discard' ? { background: 'var(--danger)', borderColor: 'var(--danger)' } : { color: 'var(--danger)', borderColor: 'var(--danger)' }) }}
              onClick={() => setUses({ ...uses, [p.product_id]: 'discard' })}>Hủy</button>
          </div>
        </div>
      ))}
      <span className="xs muted" style={{ display: 'block', padding: '8px 0' }}>Ghi từng phần sữa lẻ còn từ hôm trước: đã đổ thêm cho đầy chai để bán, hay đã hủy. Hủy thì kho trừ nguyên liệu theo số ml (so với chai 330 ml). Chai đổ đầy bán ra thì app trừ như mọi chai.</span>
    </section>
  );
}

const QUICK_ML = [50, 100, 150, 200, 250];
/** Bước Chai tồn: sữa lẻ hôm nay, theo món, bằng ml */
export function LeftoverTodayCard({ products, milk, setMilk, nameOf }: { products: Product[]; milk: Record<string, number>; setMilk: (m: Record<string, number>) => void; nameOf: (pid: string) => string }) {
  const [pid, setPid] = useState('');
  const [ml, setMl] = useState('');
  const lines = leftoverLines(milk);
  const add = () => {
    const n = Math.round(Number(ml));
    if (!pid || !Number.isFinite(n) || n <= 0) return;
    setMilk({ ...milk, [pid]: Math.min(5000, n) });
    setPid(''); setMl('');
  };
  return (
    <section className="card tight">
      <div className="h2" style={{ padding: '12px 0 2px' }}>Sữa lẻ hôm nay</div>
      <span className="xs muted" style={{ display: 'block' }}>Sữa đã xay còn lại không đủ một chai, cất tủ lạnh để mai dùng. Chỉ ghi lượng sữa (ml), cái chai đang đựng không cần ghi.</span>
      {lines.map((l) => (
        <div key={l.product_id} className="row between small" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
          <span>{nameOf(l.product_id)}</span>
          <span className="row" style={{ gap: 10 }}><strong className="num">{l.ml.toLocaleString('vi-VN')} ml</strong>
            <button type="button" className="small strong" style={{ border: 0, background: 'transparent', color: 'var(--danger)', cursor: 'pointer' }} onClick={() => { const m = { ...milk }; delete m[l.product_id]; setMilk(m); }}>Bỏ</button></span>
        </div>
      ))}
      <div style={{ display: 'grid', gap: 6, padding: '8px 0' }}>
        <select className="input sm" aria-label="Món có sữa lẻ" value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">Chọn món có sữa lẻ</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="chips">{QUICK_ML.map((q) => <button key={q} type="button" className={`chip ${ml === String(q) ? 'on' : ''}`} onClick={() => setMl(String(q))}>{q}</button>)}</div>
        <div className="row" style={{ gap: 8 }}>
          <input className="input sm num" inputMode="numeric" placeholder="Số ml" aria-label="Số ml sữa lẻ" style={{ flex: 1 }} value={ml} onChange={(e) => setMl(e.target.value.replace(/\D/g, ''))} />
          <button type="button" className="btn sm" disabled={!pid || !Number(ml)} onClick={add}>Thêm</button>
        </div>
      </div>
    </section>
  );
}
