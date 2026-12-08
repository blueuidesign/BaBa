import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm } from '../lib/format';
import { Header, Loading, Nav } from '../components/ui';
import { fetchKitchenStock, frozenGrams, lotFresh, oldestFrozen, type LotItem } from '../lib/kitchenStock';
import { unitLabel } from '../lib/transfers';
import { supabase } from '../lib/supabase';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
type Tab = 'raw' | 'cooked' | 'frozen' | 'packaging';
const TABS: [Tab, string][] = [['raw', 'Gốc'], ['cooked', 'Đã nấu'], ['frozen', 'Cấp đông'], ['packaging', 'Vật tư']];

/**
 * Kho bếp (thiết kế BC11): bốn nhóm Gốc, Đã nấu, Cấp đông, Vật tư. Đồ đã nấu và cấp đông hiện theo từng lô có ngày.
 * Hàng đang giao đứng riêng một thẻ để không bị coi là mất.
 */
export default function KitchenStock() {
  const { outlet } = useApp();
  const [tab, setTab] = useState<Tab>('cooked');
  const { data, loading } = useLoad(async (oid) => {
    const [k, stock, links] = await Promise.all([fetchKitchenStock(oid), fetchStock(oid), supabase.from('ingredients').select('id,cooked_of,frozen_of')]);
    const derived = new Set(((links.data || []) as { id: string; cooked_of: string | null; frozen_of: string | null }[]).filter((r) => r.cooked_of || r.frozen_of).map((r) => r.id));
    return { k, stock: stock.filter((s) => s.enabled && !derived.has(s.ingredient_id)) };
  }, []);
  if (!outlet) return null;
  const k = data?.k;
  const raw = (data?.stock || []).filter((s) => s.grp !== 'packaging');
  const pack = (data?.stock || []).filter((s) => s.grp === 'packaging');

  const lotBlock = (it: LotItem, frozen: boolean) => (
    <div key={it.ingredient_id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <div className="row between"><span className="strong">{it.name}</span><strong className="num" style={it.qty < 0 ? { color: 'var(--danger)' } : undefined}>{g(it.qty)} {unitLabel(it.unit)}</strong></div>
      {it.lots.map((l) => {
        const fresh = lotFresh(l, k!.today);
        return (
          <div key={l.date} className="row between small" style={{ padding: '3px 0 0 10px' }}>
            <span className="muted">{frozen ? 'Cấp đông' : 'Nấu'} {ddmm(l.date)}</span>
            <span className="row" style={{ gap: 6 }}>
              <span className="num">{g(l.qty)} {unitLabel(it.unit)}</span>
              {!frozen && <span className={`badge ${fresh ? 'ok' : 'danger'}`}>{fresh ? 'Còn hạn' : 'Hết hạn'}</span>}
            </span>
          </div>
        );
      })}
      {it.qty < 0 && <span className="xs" style={{ color: 'var(--danger)', display: 'block', marginTop: 2 }}>Sổ âm: đã giao nhiều hơn số đã ghi nấu xong. Kiểm lại Mẻ nấu.</span>}
    </div>
  );
  const simpleRow = (s: { ingredient_id: string; name: string; unit: string; qty_on_hand: number }) => (
    <Link key={s.ingredient_id} to={`/kho/${s.ingredient_id}`} className="row between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', textDecoration: 'none', color: 'inherit' }}>
      <span>{s.name}</span>
      <strong className="num" style={s.qty_on_hand < 0 ? { color: 'var(--danger)' } : undefined}>{g(s.qty_on_hand)}{s.unit === 'cai' ? '' : ` ${unitLabel(s.unit)}`}</strong>
    </Link>
  );
  const empty = (t: string) => <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>{t}</span>;

  return (
    <div className="screen">
      <Header title="Kho bếp" sub={k ? `${outlet.name} · ${ddmm(k.today)}` : outlet.name}
        right={<Link to="/kho/kiem-ke" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Kiểm kê</Link>} />
      <main className="main">
        {loading && !data ? <Loading /> : !k ? null : (
          <>
            <div className="seg">{TABS.map(([t, label]) => <button key={t} type="button" className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{label}</button>)}</div>
            <section className="card tight">
              {tab === 'cooked' && (k.cooked.length ? k.cooked.map((it) => lotBlock(it, false)) : empty('Chưa có đồ đã nấu. Đồ đã nấu vào kho khi ghi Mẻ nấu xong.'))}
              {tab === 'frozen' && (k.frozen.length ? k.frozen.map((it) => lotBlock(it, true)) : empty('Chưa có đồ cấp đông. Đồ cấp đông vào kho khi bếp nhận phiếu trả về vì hết hạn.'))}
              {tab === 'raw' && (raw.length ? raw.map(simpleRow) : empty('Chưa có hàng gốc. Nhập hàng ở Kho → Nhập hàng.'))}
              {tab === 'packaging' && (pack.length ? pack.map(simpleRow) : empty('Chưa có vật tư nào.'))}
            </section>
            {tab === 'raw' && <Link to="/kho/nhap" className="btn secondary block" style={{ textDecoration: 'none' }}>Nhập hàng</Link>}
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Đang giao</div>
              {k.in_transit.length ? k.in_transit.map((t) => (
                <Link key={t.id} to={`/giao-hang/${t.id}`} className="row between small" style={{ padding: '3px 0', textDecoration: 'none', color: 'inherit' }}>
                  <span>{t.code} → {t.to_name}</span><span className="num">{t.grams ? `${g(t.grams)} g` : `${t.lines} dòng`}</span>
                </Link>
              )) : <span className="small muted">Không có phiếu nào đang giao.</span>}
              <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>Hàng đã rời bếp, nơi nhận chưa xác nhận. Kho bếp đã trừ, kho nơi nhận chưa cộng.</span>
            </section>
            {tab !== 'frozen' && (
              <section className="card">
                <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Cấp đông</span><button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => setTab('frozen')}>Xem ›</button></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Tổng</span><span className="num">{g(frozenGrams(k))} g</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Lô cũ nhất</span><span>{oldestFrozen(k) ? `cấp đông ${ddmm(oldestFrozen(k)!)}` : 'chưa có'}</span></div>
              </section>
            )}
          </>
        )}
      </main>
      <Nav />
    </div>
  );
}
