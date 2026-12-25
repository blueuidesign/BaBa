import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ThawCard from '../components/ThawCard';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm, timeHM, vnToday } from '../lib/format';
import { Bottle, Header, Icon, Loading, Nav } from '../components/ui';
import { fetchKitchenStock, lotFresh, type LotItem } from '../lib/kitchenStock';
import { fetchTransfers, waitingToReceive } from '../lib/transfers';
import { dueNotes, type Lot } from '../lib/dueStock';
import { coverText, fetchStockOverview, lowFirst, supplyQty, supplyRows, withLow, type OverviewItem, type Pot, type SupplyRow } from '../lib/stockOverview';

const g = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('vi-VN')}`;
const line = '1px solid var(--border)';
const warn = { color: 'var(--warn)', fontWeight: 600 } as const;
const plain = { textDecoration: 'none', color: 'inherit' } as const;
const TABS = ['Tổng quan', 'Gốc', 'Đã c.biến', 'Theo ly', 'Vật tư'] as const;
const KEYS = ['', 'goc', 'che-bien', 'ly', 'vat-tu'];
/** Danh sách dài hơn 6 dòng thì hiện 5 dòng đầu (Tùng 22/12 14:44). */
const cut = <T,>(l: T[], open: boolean) => (open || l.length <= 6 ? l : l.slice(0, 5));

/** Hạn ghi ngay dưới tên, không chia nhóm (Tùng 23/12 16:39; 0207) */
const Due = ({ lots, unit }: { lots: Lot[]; unit: string }) => <>{dueNotes(lots, unit, vnToday()).map((x) => <span key={x.text} className="xs" style={{ display: 'block', fontWeight: 600, lineHeight: '15px', color: x.color }}>{x.text}</span>)}</>;

function More({ n, w, open, onClick }: { n: number; w: string; open: boolean; onClick: () => void }) {
  if (n <= 6) return null;
  return (
    <button type="button" className="row small strong" onClick={onClick} style={{ color: 'var(--ink-brand)', background: 'none', border: 0, borderTop: line, justifyContent: 'center', gap: 4, minHeight: 44, width: '100%', cursor: 'pointer' }}>
      {open ? 'Thu gọn' : `Hiện thêm ${n - 5} ${w}`}<Icon name="chev" size={16} style={{ transform: `rotate(${open ? -90 : 90}deg)` }} />
    </button>
  );
}
function Row({ to, a, note, b, sub, low, red, bold, due }: { due?: ReactNode; bold?: boolean; to?: string | null; a: string; note?: string | null; b: string; sub?: ReactNode; low?: boolean; red?: boolean }) {
  const body = (
    <>
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={low ? warn : undefined}>{bold ? <strong>{a}</strong> : a}{note && <span className="small muted" style={{ fontWeight: 400 }}> {note}</span>}</span>
        {due}
        {sub && <span className="xs muted">{sub}</span>}
      </span>
      <span className="row" style={{ gap: 4, flexShrink: 0 }}>
        <strong className="num" style={{ whiteSpace: 'nowrap', ...(red ? { color: 'var(--danger)' } : low ? { color: 'var(--warn)' } : {}) }}>{b}</strong>
        {to && <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)' }} />}
      </span>
    </>
  );
  const st = { minHeight: 46, borderTop: line, gap: 8, padding: '5px 0' };
  return to ? <Link to={to} className="row between" style={{ ...plain, ...st }}>{body}</Link> : <div className="row between" style={st}>{body}</div>;
}
/** Hai tab nhỏ bên trong một tab: gạch chân, để không lẫn với hàng tab chính. */
function SubTabs({ l, on, set }: { l: string[]; on: number; set: (i: number) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderBottom: line, margin: '0 -16px -1px', padding: '0 16px' }}>
      {l.map((a, i) => (
        <button key={a} type="button" className="row" onClick={() => set(i)} style={{ justifyContent: 'center', gap: 6, minHeight: 46, border: 0, background: 'none', cursor: 'pointer', padding: 0, borderBottom: `2px solid ${i === on ? 'var(--brand)' : 'transparent'}`,
          color: i === on ? 'var(--ink-brand)' : 'var(--ink-muted)', fontWeight: i === on ? 700 : 500, fontSize: 14 }}>{a}</button>
      ))}
    </div>
  );
}
function Supply({ t, rows, w, all }: { t: string; rows: SupplyRow[]; w?: string; all?: boolean }) {
  const [open, setOpen] = useState(!!all);
  if (!rows.length) return null;
  return (
    <section className="card" style={{ gap: 0, paddingBottom: 6 }}>
      <div className="row between" style={{ paddingBottom: 8 }}><span className="strong">{t}</span>{w && <span className="xs muted">{rows.length} loại</span>}</div>
      {cut(rows, open).map((r) => <Row key={r.ingredient_id} to={`/kho/${r.ingredient_id}`} a={r.name} b={supplyQty(r)} low={r.low} red={!r.unknown && r.qty < -0.05} />)}
      {!all && <More n={rows.length} w={w || 'loại'} open={open} onClick={() => setOpen(!open)} />}
    </section>
  );
}
/** Bảng nguyên liệu 4 cột; chữ nhỏ dưới số ghi loại đó đã được làm gì (Tùng 22/12 21:07). */
function MainTable({ items, foot, kitchen, cooking = [] }: { items: OverviewItem[]; foot: string; kitchen: boolean; cooking?: Pot[] }) {
  const [open, setOpen] = useState(false);
  const all = lowFirst(items);
  const cell = (v: number | null, id: string | null, w?: string | null, base = '/kho') => {
    const t = v == null ? '' : <>{g(v)}{w && <span style={{ display: 'block', fontSize: 10.5, lineHeight: '13px', fontWeight: 400, color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>{w}</span>}</>;
    return <td className="num" style={{ textAlign: 'right', padding: '8px 0 8px 4px', color: v == null || Math.round(v) === 0 ? 'var(--ink-muted)' : v < 0 ? 'var(--danger)' : 'var(--ink)', fontWeight: v ? 600 : 400 }}>{id && v != null ? <Link to={`${base}/${id}`} style={plain}>{t}</Link> : t}</td>;
  };
  return (
    <section className="card" style={{ gap: 0, paddingBottom: 6 }}>
      <div className="row between" style={{ paddingBottom: 8 }}><span className="strong">Nguyên liệu</span><span className="xs muted">gam</span></div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead><tr className="muted">{['', 'Gốc', 'Sơ chế', 'Sẵn dùng', 'Cấp đông'].map((h, i) => <th key={h} style={{ fontWeight: 600, fontSize: 12, textAlign: i ? 'right' : 'left', padding: '0 0 6px 4px' }}>{h}</th>)}</tr></thead>
        <tbody>{cut(all, open).map((i) => (
          <tr key={i.ingredient_id} style={{ borderTop: line }}>
            <td style={{ padding: '8px 0', ...(i.low ? warn : {}) }}><Link to={`/kho/${i.ingredient_id}`} style={plain}>{i.name}</Link><Due lots={i.lots} unit={i.unit} />{cooking.some((p) => p.raw_id === i.ingredient_id) && <span className="xs muted" style={{ display: 'block' }}>đang nấu {g(cooking.reduce((a, p) => a + (p.raw_id === i.ingredient_id ? p.qty : 0), 0))} g</span>}</td>
            {cell(i.dry, i.ingredient_id)}
            {cell(i.prep_label ? i.soaked : null, i.soaked_id, i.prep_label)}
            {cell(i.ready, i.ready_id, i.ready_label, kitchen ? undefined : '/kho/con')}
            {cell(i.has_ready ? i.frozen : null, i.frozen_id)}
          </tr>
        ))}</tbody>
      </table>
      <More n={all.length} w="nguyên liệu" open={open} onClick={() => setOpen(!open)} />
      <span className="xs muted" style={{ borderTop: line, padding: '8px 0 4px' }}>Chữ nhỏ dưới mỗi số: sơ chế, sẵn dùng của loại đó là đã làm gì. Ô trống: loại đó không có bước này. {foot}</span>
    </section>
  );
}

/**
 * Tồn kho (Tùng 22/12 14:20–21:07, thiết kế TK10–TK19): một bố cục 5 tab cho cả chi nhánh và bếp.
 * Tổng quan · Gốc (Chưa chế biến, Sơ chế) · Đã chế biến (Sẵn dùng, Cấp đông) · Theo ly · Vật tư.
 */
export default function Stock() {
  const { outlet, catalog } = useApp();
  const [params, setParams] = useSearchParams();
  const tab = Math.max(0, KEYS.indexOf(params.get('tab') || ''));
  const [raw, setRaw] = useState(0);
  const [done, setDone] = useState(0);
  const kitchen = outlet?.model === 'KITCHEN';
  const { data, loading, error, reload } = useLoad(async (oid) => {
    const [o, stock, k, tr] = await Promise.all([fetchStockOverview(oid), fetchStock(oid), kitchen ? fetchKitchenStock(oid) : null, kitchen ? fetchTransfers(oid).catch(() => []) : []]);
    return { o, stock, k, items: withLow(o, stock), other: supplyRows(stock, o, 'other'), pack: supplyRows(stock, o, 'packaging'), returns: waitingToReceive(tr).filter((t) => t.kind !== 'deliver').length };
  }, [kitchen]);
  if (!outlet) return null;
  const setTab = (i: number) => { const p = new URLSearchParams(params); if (KEYS[i]) p.set('tab', KEYS[i]); else p.delete('tab'); setParams(p, { replace: true }); };
  const Buy = ({ t, loai }: { t: string; loai?: string }) => <Link to={`/kho/nhap${loai ? `?loai=${loai}` : ''}`} className="btn secondary block" style={{ textDecoration: 'none' }}>+ {t}</Link>;

  const body = () => {
    const { o, k, items, other, pack } = data!;
    const lows = [...items, ...other, ...pack].filter((x) => x.low);
    const w = o.weighed ? `${o.weighed.date === vnToday() ? 'hôm nay' : ddmm(o.weighed.date)} lúc ${timeHM(o.weighed.at)}` : null;
    const nCups = o.cups.reduce((t, c) => t + c.fresh + c.frozen, 0);
    const cups = (
      <>
        <div className="row xs muted strong" style={{ gap: 10, paddingBottom: 6 }}><span className="grow">Món</span><span style={{ width: 62, textAlign: 'right', whiteSpace: 'nowrap' }}>Sẵn dùng</span><span style={{ width: 62, textAlign: 'right', whiteSpace: 'nowrap' }}>Cấp đông</span></div>
        {o.cups.map((c) => {
          const p = catalog?.allProducts.find((x) => x.id === c.product_id);
          const n = (v: number) => <span className="num" style={{ width: 62, textAlign: 'right', fontWeight: v ? 700 : 400, color: v < 0 ? 'var(--danger)' : v ? undefined : 'var(--ink-muted)' }}>{v}</span>;
          const to = c.fresh || !c.frozen ? c.fresh_id : c.frozen_id;
          return (
            <Link key={c.product_id} to={`/kho/con/${to || c.frozen_id || c.fresh_id}`} className="row" style={{ ...plain, gap: 10, borderTop: line, padding: '9px 0' }}><Bottle color={p?.color ?? null} size={28} />
              <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="strong small">{c.name}</span><Due lots={c.lots} unit="ly" />
                <span className="xs muted">1 ly = {(p?.recipe || []).map((r) => ({ r, i: items.find((x) => x.ingredient_id === r.ingredient_id) || other.find((x) => x.ingredient_id === r.ingredient_id) })).filter((x) => x.i).map((x) => `${g(x.r.qty)} g ${x.i!.name.toLowerCase()}`).join(' · ')}</span></span>
              {n(c.fresh)}{n(c.frozen)}</Link>
          );
        })}
      </>
    );

    if (tab === 0) return (
      <>
        <Buy t="Nhập hàng" />
        {lows.length > 0 && <section className="card" style={{ gap: 4, background: 'var(--warn-bg)' }}><span style={warn}>{lows.length} loại sắp thiếu</span><span className="small">{lows.map((x) => x.name).join(', ')}</span></section>}
        <MainTable cooking={o.cooking} kitchen={kitchen} items={items} foot={kitchen ? 'Số đỏ: đã giao đi mà chưa ghi mẻ nấu.' : w ? `Theo lần kiểm ${w}, đã trừ phần bán sau đó.` : 'Chi nhánh chưa kiểm lần nào nên số lấy theo sổ.'} />
        <section className="card" style={{ gap: 0, paddingBottom: nCups ? 6 : undefined }}>
          <div className="row between" style={{ paddingBottom: nCups ? 8 : 0 }}><span className="strong">Đã chia theo ly</span>{nCups ? <strong className="num">{nCups} ly</strong> : <span className="small muted">chưa có</span>}</div>
          {nCups > 0 && cups}
        </section>
        <Supply t="Bột, đường, syrup" rows={other} />
        <Supply t="Vật tư" rows={pack} w="loại vật tư" />
        {kitchen ? way() : <section className="card tight"><Link to="/kho/sua-le" className="list-row" style={plain}><span className="ico-box"><Icon name="bottle" size={20} /></span><span className="grow strong">Sổ sữa lẻ</span><Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} /></Link></section>}
        {kitchen && <section className="card tight"><Link to="/bep/kho-theo-loai" className="list-row" style={plain}><span className="ico-box"><Icon name="box" size={20} /></span><span className="grow strong">Hàng nhập thẳng 30 ngày qua</span><Icon name="chev" size={20} style={{ color: 'var(--ink-muted)' }} /></Link></section>}
      </>
    );
    if (tab === 1) {
      const prep = items.filter((i) => i.prep_label), has = (i: OverviewItem) => Math.abs(i.dry) >= 0.5;
      // Hiện đủ mọi loại, loại đang có đứng trước (Tùng 22/12 22:11: ẩn loại đang hết làm tưởng thiếu).
      const all = kitchen ? items : [...items.filter(has), ...items.filter((i) => !has(i))];
      return (
        <>
          <Buy t="Nhập hàng gốc" loai="kho" />
          <section className="card" style={{ gap: 0, paddingTop: 4, paddingBottom: 6 }}>
            <SubTabs l={['Chưa chế biến', 'Sơ chế']} on={raw} set={setRaw} />
            {raw === 0 ? (
              <>
                {all.map((i) => <Row key={i.ingredient_id} to={`/kho/${i.ingredient_id}`} a={i.name} b={Math.abs(i.dry) < 0.5 ? 'hết' : `${g(i.dry)} g`} low={i.low && kitchen} red={i.dry < -0.5} sub={i.raw_label} />)}
                {!kitchen && all.some((i) => i.has_ready && !has(i)) && <span className="xs muted" style={{ borderTop: line, padding: '8px 0 4px' }}>Loại ghi "hết" là không còn hàng gốc ở đây. Phần đã làm xong nằm ở tab Đã chế biến.</span>}
              </>
            ) : (
              <>
                <span className="xs muted" style={{ padding: '10px 0 8px' }}>Mới làm một nửa, phải làm tiếp mới xay được.</span>
                {prep.map((i) => <Row key={i.ingredient_id} to={i.soaked_id ? `/kho/${i.soaked_id}` : null} bold a={i.name} note={i.prep_label} b={Math.abs(i.soaked) < 0.5 ? 'hết' : `${g(i.soaked)} g`} red={i.soaked < -0.5} sub={i.prep_next} />)}
                <span className="xs muted" style={{ borderTop: line, padding: '8px 0 4px' }}>{items.length - prep.length} loại còn lại không có bước sơ chế: làm một lần là sẵn dùng, hoặc dùng ngay.</span>
              </>
            )}
          </section>
          {raw === 0 && <Supply t="Bột, đường, syrup" rows={other} all />}
        </>
      );
    }
    if (tab === 2) {
      const rows = items.filter((i) => i.has_ready);
      const label = (id: string) => items.find((i) => i.ready_id === id || i.frozen_id === id);
      const lots = (l: LotItem[], frozen: boolean) => l.map((it) => { const i = label(it.ingredient_id); return (
        <Link key={it.ingredient_id} to={`/kho/${it.ingredient_id}`} style={{ ...plain, borderTop: line, padding: '8px 0', display: 'block' }}>
          <span className="row between"><span><strong>{i?.name || it.name}</strong>{!frozen && i?.ready_label && <span className="small muted"> {i.ready_label}</span>}</span><strong className="num" style={it.qty < 0 ? { color: 'var(--danger)' } : undefined}>{g(it.qty)} g</strong></span>
          {it.lots.map((x) => { const ok = lotFresh(x, k!.today); return (
            <span key={x.date} className="row between small" style={{ padding: '3px 0 0 10px' }}><span className="muted">{frozen ? 'Cấp đông' : 'Làm'} {ddmm(x.date)}</span><span className="row" style={{ gap: 6 }}><span className="num">{g(x.qty)} g</span>{!frozen && <span className={`badge ${ok ? 'ok' : 'danger'}`}>{ok ? 'Còn hạn' : 'Hết hạn'}</span>}</span></span>); })}
          {it.qty < 0 && <span className="xs" style={{ color: 'var(--danger)', display: 'block' }}>Đã giao nhiều hơn số đã ghi làm xong. Kiểm lại Mẻ nấu.</span>}
        </Link>); });
      const none = (t: string, s: string, act?: ReactNode) => <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 6, padding: '26px 12px 20px' }}><span className="strong">{t}</span><span className="small muted">{s}</span>{act}</div>;
      const byReady = (a: OverviewItem, b: OverviewItem) => Number(b.ready! > 0.5) - Number(a.ready! > 0.5);
      const onlyFrozen = rows.filter((i) => (i.ready ?? 0) < 0.5 && i.frozen >= 0.5);
      const fr = rows.filter((i) => i.frozen >= 0.5);
      return (
        <>
          {kitchen && <Buy t="Nhập hàng đã chế biến" loai={done ? 'cap-dong' : 'da-nau'} />}
          <section className="card" style={{ gap: 0, paddingTop: 4, paddingBottom: 6 }}>
            <SubTabs l={['Sẵn dùng', 'Cấp đông']} on={done} set={setDone} />
            {done === 0 && (kitchen
              ? (k!.cooked.length ? lots(k!.cooked, false) : none('Chưa có hàng sẵn dùng', 'Hàng vào đây khi ghi xong ở Chế biến.', <Link to="/bep/che-bien" className="btn secondary" style={{ marginTop: 6, textDecoration: 'none' }}>Mở Chế biến</Link>))
              : (
                <>
                  <span className="xs muted" style={{ padding: '10px 0 8px' }}>Xay được ngay, để ngăn mát. Cạnh tên là loại đó đã được làm gì.{w ? ` Kiểm ${w}.` : ''}</span>
                  {rows.filter((i) => !onlyFrozen.includes(i)).sort(byReady).map((i) => <Row key={i.ingredient_id} to={i.ready_id ? `/kho/con/${i.ready_id}` : `/kho/${i.ingredient_id}`} due={<Due lots={i.lots} unit={i.unit} />} bold a={i.name} note={i.ready_label} b={Math.abs(i.ready!) < 0.5 ? 'hết' : `${g(i.ready!)} g`} red={i.ready! < -0.5} low={i.low} sub={coverText(i)} />)}
                  {onlyFrozen.length > 0 && <span className="xs muted" style={{ borderTop: line, padding: '8px 0 4px' }}>Hết phần sẵn dùng nhưng còn cấp đông: {onlyFrozen.map((i) => i.name).join(', ')}.</span>}
                </>
              ))}
            {done === 1 && (kitchen
              ? (k!.frozen.length ? lots(k!.frozen, true) : none('Chưa có hàng cấp đông', `Hàng vào đây khi bếp nhận phiếu trả về vì hết hạn.${data!.returns ? ` Đang có ${data!.returns} phiếu trả về chưa nhận.` : ''}`, data!.returns ? <Link to="/giao-hang" className="btn secondary" style={{ marginTop: 6, textDecoration: 'none' }}>Xem phiếu trả về</Link> : undefined))
              : fr.length ? (
                <>
                  <span className="xs muted" style={{ padding: '10px 0 8px' }}>Để ngăn đá, rã đông rồi mới xay.{w ? ` Kiểm ${w}.` : ''}</span>
                  {fr.map((i) => <Row key={i.ingredient_id} to={i.ready_id ? `/kho/${i.ready_id}` : null} bold a={i.name} note={i.ready_label} b={`${g(i.frozen)} g`} />)}
                </>
              ) : none('Chưa có hàng cấp đông', 'Số cấp đông lấy ở lần Kiểm nguyên liệu tồn gần nhất.'))}
          </section>
          {!kitchen && done === 1 && <ThawCard />}
          {nCups > 0 && <span className="xs muted">Phần đã chia sẵn từng ly nằm ở tab Theo ly, không cộng vào đây.</span>}
        </>
      );
    }
    if (tab === 3) return (
      <>
        <section className="card" style={{ gap: 0, paddingBottom: nCups ? 6 : undefined }}>
          <span style={{ display: 'flex', flexDirection: 'column', paddingBottom: nCups ? 10 : 0 }}><span className="strong">{nCups ? `${nCups} ly chia sẵn` : 'Chưa có ly chia sẵn'}</span>
            <span className="xs muted">{nCups ? (kitchen ? 'Ly chi nhánh trả về' : 'Theo số bếp giao, đã trừ ly bán') : kitchen ? 'Bếp chia ly lúc lập Phiếu giao. Ly chi nhánh trả về thì hiện ở đây.' : 'Bếp giao theo ly, bấm nhận phiếu thì số ly hiện ở đây.'}</span></span>
          {nCups > 0 && cups}
        </section>
        {nCups > 0 && <span className="xs muted">{kitchen ? 'Giao theo ly thì phiếu lấy phần ly này trước.' : 'Bán 1 ly thì trừ 1 ly, sẵn dùng trước, cấp đông sau. Hết ly mới trừ nguyên liệu để chung. Bấm một món để xem còn của ngày giao nào.'}</span>}
      </>
    );
    const unknown = pack.filter((x) => x.unknown).length;
    return (
      <>
        <Buy t="Nhập vật tư" loai="kho" />
        {unknown > 0 && <section className="card" style={{ gap: 8 }}><span className="strong">{unknown === pack.length ? 'Chưa đếm lần nào' : `${unknown} loại chưa đếm lần nào`}</span><span className="small muted">Đếm vật tư đang có một lần. Từ đó app tự trừ khi bán và cộng khi nhập hàng.</span><Link to="/kho/kiem-ke?tab=vat-tu" className="btn secondary block" style={{ minHeight: 42, textDecoration: 'none' }}>Kiểm kho lần đầu</Link></section>}
        <section className="card" style={{ gap: 0, paddingBottom: 6 }}>
          <div className="row between" style={{ paddingBottom: 8 }}><span className="strong">Vật tư</span><span className="xs muted">{pack.length} loại</span></div>
          {pack.map((r) => { const rule = (catalog?.packaging || []).find((x) => x.ingredient_id === r.ingredient_id); return (
            <Row key={r.ingredient_id} to={`/kho/${r.ingredient_id}`} a={r.name} b={supplyQty(r)} low={r.low} red={!r.unknown && r.qty < -0.05}
              sub={r.unit === 'm' && rule ? `Mỗi chai, ly dùng ${Number(rule.qty_per_unit).toLocaleString('vi-VN')} m${r.qty > 0 ? `, đủ khoảng ${Math.floor(r.qty / rule.qty_per_unit).toLocaleString('vi-VN')} phần` : ''}` : undefined} />); })}
        </section>
      </>
    );
  };
  const way = () => (
    <section className="card">
      <div className="strong">Đang giao</div>
      {data!.k!.in_transit.length ? data!.k!.in_transit.map((t) => (
        <Link key={t.id} to={`/giao-hang/${t.id}`} className="row between small" style={{ ...plain, padding: '3px 0' }}><span>{t.code} → {t.to_name}</span><span className="num">{t.grams ? `${g(t.grams)} g` : `${t.lines} dòng`}</span></Link>
      )) : <span className="small muted">Không có phiếu nào đang giao đi.</span>}
      {data!.k!.in_transit.length > 0 && <span className="xs muted">Kho bếp đã trừ, kho nơi nhận chưa cộng vì chưa xác nhận.</span>}
    </section>
  );

  return (
    <div className="screen">
      <Header title="Tồn kho" sub={`${outlet.name} · ${ddmm(vnToday())}`} back="/"
        right={<Link to="/kho/kiem-ke" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', whiteSpace: 'nowrap', padding: '0 8px' }}>Kiểm kho</Link>} />
      <main className="main">
        <div className="seg" style={{ gridAutoColumns: 'auto', gap: 2 }}>{TABS.map((t, i) => <button key={t} type="button" className={tab === i ? 'on' : ''} style={{ fontSize: 13, padding: '0 6px', whiteSpace: 'nowrap' }} onClick={() => setTab(i)}>{t}</button>)}</div>
        {data ? body() : loading ? <Loading /> : <section className="card"><span className="strong">Chưa tải được tồn kho</span><span className="small muted">{error}. Kiểm tra mạng rồi thử lại.</span><button type="button" className="btn secondary" onClick={reload}>Thử lại</button></section>}
      </main>
      <Nav />
    </div>
  );
}
