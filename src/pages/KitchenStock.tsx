import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm } from '../lib/format';
import { Header, Loading, Nav } from '../components/ui';
import { fetchKitchenStock, frozenGrams, lotFresh, oldestFrozen, type LotItem } from '../lib/kitchenStock';
import { unitLabel } from '../lib/transfers';
import { supabase } from '../lib/supabase';
import StatesTable from '../components/StatesTable';
import { fetchKitchenStates } from '../lib/kitchenStates';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
type Tab = 'overview' | 'raw' | 'soaked' | 'cooked' | 'frozen' | 'packaging';
// Tùng 10/12 09:38, 10:06 (KH10, KH12): tab Tổng quan đứng đầu; "Gốc" đổi thành "Khô"; thêm Đã ngâm
// 0143 (Tùng 10/12 14:46): Gốc · Sơ chế · Sẵn dùng · Cấp đông
const TABS: [Tab, string][] = [['overview', 'Tổng quan'], ['raw', 'Gốc'], ['soaked', 'Sơ chế'], ['cooked', 'Sẵn dùng'], ['frozen', 'Cấp đông'], ['packaging', 'Vật tư']];
/** Nút Nhập hàng mỗi tab mở màn Nhập hàng chọn sẵn loại kho của tab đó (KH12) */
const BUY: Partial<Record<Tab, [string, string]>> = { overview: ['', 'Nhập hàng'], raw: ['kho', 'Nhập hàng khô'], soaked: ['da-ngam', 'Nhập hàng đã ngâm'], cooked: ['da-nau', 'Nhập hàng đã nấu'], frozen: ['cap-dong', 'Nhập hàng cấp đông'], packaging: ['kho', 'Nhập vật tư'] };

/**
 * Kho bếp (thiết kế BC11, KH10, KH12): Tổng quan theo 4 loại, rồi Khô, Đã ngâm, Đã nấu, Cấp đông, Vật tư. Đồ đã nấu và cấp đông hiện theo từng lô có ngày.
 * Hàng đang giao đứng riêng một thẻ để không bị coi là mất.
 */
export default function KitchenStock() {
  const { outlet } = useApp();
  const [tab, setTab] = useState<Tab>('overview');
  const { data, loading } = useLoad(async (oid) => {
    const [k, stock, links, states] = await Promise.all([fetchKitchenStock(oid), fetchStock(oid), supabase.from('ingredients').select('id,cooked_of,frozen_of,soaked_of'), fetchKitchenStates(oid).catch(() => null)]);
    const ls = (links.data || []) as { id: string; cooked_of: string | null; frozen_of: string | null; soaked_of: string | null }[];
    const derived = new Set(ls.filter((r) => r.cooked_of || r.frozen_of || r.soaked_of).map((r) => r.id));
    const soakedIds = new Set(ls.filter((r) => r.soaked_of).map((r) => r.id));
    return { k, states, stock: stock.filter((s) => s.enabled && !derived.has(s.ingredient_id)), soaked: stock.filter((s) => soakedIds.has(s.ingredient_id) && (s.qty_on_hand !== 0)) };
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
      <Header title="Tồn kho" sub={k ? `${outlet.name} · ${ddmm(k.today)}` : outlet.name}
        right={<Link to="/kho/kiem-ke" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Kiểm kê</Link>} />
      <main className="main">
        {loading && !data ? <Loading /> : !k ? null : (
          <>
            <div className="seg">{TABS.map(([t, label]) => <button key={t} type="button" className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{label}</button>)}</div>
            {BUY[tab] && <Link to={`/kho/nhap${BUY[tab]![0] ? `?loai=${BUY[tab]![0]}` : ''}`} className="btn secondary block" style={{ textDecoration: 'none' }}>+ {BUY[tab]![1]}</Link>}
            {tab === 'overview' && (data?.states ? <StatesTable data={data.states} low={(data.stock || []).filter((s) => s.needs_order)} /> : <span className="small muted">Chưa tải được bảng theo loại. Kéo xuống để tải lại.</span>)}
            {tab !== 'overview' && <section className="card tight">
              {tab === 'soaked' && ((data?.soaked || []).length ? data!.soaked.map(simpleRow) : empty('Chưa có hàng đã ngâm. Hàng đã ngâm vào kho khi ghi Mẻ ngâm xong.'))}
              {tab === 'cooked' && (k.cooked.length ? k.cooked.map((it) => lotBlock(it, false)) : empty('Chưa có đồ đã nấu. Đồ đã nấu vào kho khi ghi Mẻ nấu xong.'))}
              {tab === 'frozen' && (k.frozen.length ? k.frozen.map((it) => lotBlock(it, true)) : empty('Chưa có đồ cấp đông. Đồ cấp đông vào kho khi bếp nhận phiếu trả về vì hết hạn.'))}
              {tab === 'raw' && (raw.length ? raw.map(simpleRow) : empty('Chưa có hàng khô. Bấm Nhập hàng khô ở trên.'))}
              {tab === 'packaging' && (pack.length ? pack.map(simpleRow) : empty('Chưa có vật tư nào.'))}
            </section>}
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Đang giao</div>
              {k.in_transit.length ? k.in_transit.map((t) => (
                <Link key={t.id} to={`/giao-hang/${t.id}`} className="row between small" style={{ padding: '3px 0', textDecoration: 'none', color: 'inherit' }}>
                  <span>{t.code} → {t.to_name}</span><span className="num">{t.grams ? `${g(t.grams)} g` : `${t.lines} dòng`}</span>
                </Link>
              )) : <span className="small muted">Không có phiếu nào đang giao.</span>}
              <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>Hàng đã rời bếp, nơi nhận chưa xác nhận. Kho bếp đã trừ, kho nơi nhận chưa cộng.</span>
            </section>
            {tab !== 'frozen' && tab !== 'overview' && (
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
