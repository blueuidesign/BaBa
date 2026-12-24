import { useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Product } from '../lib/app';
import { ddmm } from '../lib/format';

/**
 * Sữa lẻ (thiết kế CN07, CN08; migration 0125): sữa đã xay không đủ một chai, đếm theo ml (Tùng 09/12 17:47).
 * Ghi ở bước Chai tồn (Tùng 09/12 16:36). Hôm sau, cũng ở bước Chai tồn (Tùng 24/12), mỗi phần ghi là đã đổ thêm để bán hoặc hủy.
 * Phần hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml (0126, Tùng 09/12 17:57); đổ thêm để bán thì không trừ thêm. Cái chai đựng sữa lẻ không ghi (Tùng 08/12 13:49).
 */
/** made_date: ngày xay; can_carry: còn được tồn sang ngày mai (tồn tối đa 2 ngày, Tùng 11/12 11:00; 0156) */
export type LeftoverPrev = { from_day_end_id: string; date: string; product_id: string; ml: number; made_date?: string; can_carry?: boolean };
export type LeftoverUse = 'topup' | 'discard' | 'carry';

export async function fetchLeftoverPrev(outletId: string, date: string): Promise<LeftoverPrev[]> {
  const { data, error } = await supabase.rpc('fn_leftover_prev', { p_outlet: outletId, p_date: date });
  if (error) throw error;
  return ((data || []) as LeftoverPrev[]).map((x) => ({ ...x, ml: Number(x.ml) }));
}
/** Phần sữa lẻ hôm trước chưa chọn đổ thêm hay hủy */
export const unhandled = (prev: LeftoverPrev[], uses: Record<string, LeftoverUse>) => prev.filter((p) => !uses[p.product_id]);
/** Gom số ml theo món; bỏ dòng 0 */
export const leftoverLines = (milk: Record<string, number>) => Object.entries(milk).filter(([, ml]) => ml > 0).map(([product_id, ml]) => ({ product_id, ml }));

/** Bước Chai tồn: sữa lẻ hôm trước, mỗi phần chọn Đã đổ thêm để bán, Tồn sang ngày mai (SL01, 0156) hoặc Hủy */
export function LeftoverPrevCard({ prev, uses, setUses, nameOf }: { prev: LeftoverPrev[]; uses: Record<string, LeftoverUse>; setUses: (u: Record<string, LeftoverUse>) => void; nameOf: (pid: string) => string }) {
  if (!prev.length) return null;
  return (
    <section className="card tight">
      <div className="h2" style={{ padding: '12px 0 2px' }}>Sữa lẻ ngày {ddmm(prev[0].date)}</div>
      {prev.map((p) => {
        const u = uses[p.product_id];
        const btn = (v: LeftoverUse, t: string, danger = false) => (
          <button type="button" className={`btn sm ${u === v ? '' : 'secondary'}`} style={{ flex: 1, padding: '6px 2px', ...(danger ? (u === v ? { background: 'var(--danger)', borderColor: 'var(--danger)' } : { color: 'var(--danger)', borderColor: 'var(--danger)' }) : {}) }}
            onClick={() => setUses({ ...uses, [p.product_id]: v })}>{t}</button>
        );
        return (
          <div key={p.product_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
            <div className="row between small"><span className="strong">{nameOf(p.product_id)}</span><span className="num strong">{p.ml.toLocaleString('vi-VN')} ml</span></div>
            {p.made_date && p.made_date !== p.date && <span className="xs muted" style={{ display: 'block' }}>Xay ngày {ddmm(p.made_date)}</span>}
            <div className="row" style={{ gap: 6, marginTop: 6 }}>
              {btn('topup', 'Đã đổ thêm để bán')}
              {p.can_carry !== false && btn('carry', 'Tồn sang ngày mai')}
              {btn('discard', 'Hủy', true)}
            </div>
            {p.can_carry === false && <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>Đã để 2 ngày, không tồn thêm được.</span>}
            {u === 'carry' && <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>Còn {p.ml.toLocaleString('vi-VN')} ml chưa bán. Đo lại ở Sữa lẻ hôm nay bên dưới, mai chọn tiếp.</span>}
          </div>
        );
      })}
      <span className="xs muted" style={{ display: 'block', padding: '8px 0' }}>Đổ thêm để bán: không trừ thêm, chai bán ra app trừ như mọi chai. Tồn sang ngày mai: không trừ kho, phần này hiện sẵn ở Sữa lẻ hôm nay bên dưới (sữa lẻ tồn tối đa 2 ngày). Hủy: kho trừ nguyên liệu theo số ml (so với chai 330 ml).</span>
    </section>
  );
}

const QUICK_ML = [50, 100, 150, 200, 250];
/** Bước Chai tồn: sữa lẻ hôm nay, theo món, bằng ml */
export function LeftoverTodayCard({ products, milk, setMilk, nameOf, carried = {} }: { products: Product[]; milk: Record<string, number>; setMilk: (m: Record<string, number>) => void; nameOf: (pid: string) => string; carried?: Record<string, string> }) {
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
          <span style={{ display: 'flex', flexDirection: 'column' }}><span>{nameOf(l.product_id)}</span>{carried[l.product_id] && <span className="xs" style={{ color: 'var(--warn)' }}>Tồn từ {ddmm(carried[l.product_id])}. Đo lại, sửa nếu khác.</span>}</span>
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
