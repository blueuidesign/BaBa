import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchFlow, fetchFlowOn, flowOnCached, pieceG, toUnit, type Flow, type FlowItem, type Work } from '../lib/flow';
import { Bottle, Header, Icon, Loading } from './ui';
import { MiniStep } from './WeighParts';

/** Mảnh dùng chung của Kế hoạch nấu-giao, Chế biến, Phiếu giao kiểu mới (0224; thiết kế CT, KG, KN, LH). */
export const line = '1px solid var(--border)', nw: CSSProperties = { whiteSpace: 'nowrap' };
export const warnC: CSSProperties = { color: 'var(--warn)' }, green: CSSProperties = { color: 'var(--ink-brand)' }, red: CSSProperties = { color: 'var(--danger)' };
export const plain: CSSProperties = { border: 0, background: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' };
export const g1 = (n: number) => `${n < 0 ? '−' : ''}${(Math.round(Math.abs(n) * 10) / 10).toLocaleString('vi-VN')}`;
/** Số lượng gốc: bắp ghi theo trái, loại khác theo gam. up: phần phải lấy, làm tròn lên cả trái. */
export const rawText = (i: FlowItem, g: number, up = false) => `${g1(toUnit(i, g, up))} ${pieceG(i) ? 'trái' : 'g'}`;
/** Đọc số người dùng gõ: trống là null, sai hoặc âm là NaN. */
export const numOf = (v: string | undefined): number | null => { const t = (v || '').trim(); if (!t) return null; const n = Number(t.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : NaN; };
export const hm = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(11, 16);
export const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const dayOfIso = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);
export const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const dayWord = (d: string, today: string) => (d === today ? 'hôm nay' : d === addDay(today, 1) ? 'ngày mai' : `ngày ${dm(d)}`);

export const Col = ({ children }: { children: ReactNode }) => <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>{children}</span>;
export const Card = ({ t, r, sub, children }: { t?: ReactNode; r?: ReactNode; sub?: ReactNode; children?: ReactNode }) => (
  <section className="card" style={{ gap: 0, paddingBottom: 6 }}>{t && <div className="row between" style={{ gap: 8 }}><span className="strong">{t}</span>{r}</div>}{sub && <span className="xs muted">{sub}</span>}{t && <div style={{ height: 8 }} />}{children}</section>);
export const LinkBtn = ({ children, onClick, style, label }: { children: ReactNode; onClick: () => void; style?: CSSProperties; label?: string }) => <button type="button" aria-label={label} className="small strong" onClick={onClick} style={{ ...plain, ...green, ...nw, minHeight: 32, fontSize: 14, fontWeight: 600, ...style }}>{children}</button>;
export const Kp = ({ t, s, b, onClick }: { t: ReactNode; s?: ReactNode; b?: string; onClick?: () => void }) => (
  <div className="row between" style={{ background: 'var(--bg-200)', borderRadius: 12, padding: '10px 14px', gap: 8 }}><Col><b className="small">{t}</b>{s && <span className="xs muted">{s}</span>}</Col>{b && <LinkBtn onClick={onClick!}>{b}</LinkBtn>}</div>);
export const Seg = ({ l, on, set, w }: { l: ReactNode[]; on: number; set: (i: number) => void; w?: number }) => (
  <div className="seg" style={{ width: w, flexShrink: 0 }}>{l.map((t, i) => <button key={i} type="button" className={i === on ? 'on' : ''} aria-pressed={i === on} onClick={() => set(i)} style={{ fontSize: 13.5, padding: '0 4px', ...nw }}>{t}</button>)}</div>);
export function Sheet({ t, children, onClose }: { t: string; children: ReactNode; onClose: () => void }) {
  return <><div className="sheet-back" onClick={onClose} /><div className="sheet" role="dialog" aria-modal="true" aria-label={t} style={{ maxHeight: '88dvh', overflowY: 'auto' }}><div className="row between" style={{ gap: 8 }}><h2 style={{ fontSize: 18 }}>{t}</h2><button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}><Icon name="x" size={20} /></button></div>{children}</div></>;
}
export const Choice = ({ on, t, s, onClick }: { on: boolean; t: string; s?: string; onClick: () => void }) => (
  <button type="button" className="row" aria-pressed={on} onClick={onClick} style={{ ...plain, display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${on ? 'var(--brand)' : 'var(--border)'}` }}>
    <span style={{ width: 20, height: 20, boxSizing: 'border-box', borderRadius: 10, border: `2px solid ${on ? 'var(--brand)' : 'var(--border-strong)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{on && <span style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--brand)' }} />}</span>
    <Col><span className="small strong">{t}</span>{s && <span className="xs muted">{s}</span>}</Col></button>);
/** Ô gõ số gam, có nhãn nhỏ ở trên khi cần. */
export function Num({ l, v, set, ph, u = 'g', w, whole, label }: { l?: string; v: string; set: (v: string) => void; ph?: string; u?: string; w?: number; whole?: boolean; label: string }) {
  const bad = Number.isNaN(numOf(v));
  return (
    <span style={{ ...(w ? { width: w, flexShrink: 0 } : { flex: 1, minWidth: 0 }), display: 'flex', flexDirection: 'column', gap: 3 }}>{l && <span className="xs muted" style={nw}>{l}</span>}
      <span className="row" style={{ border: `1px solid ${bad ? 'var(--danger)' : 'var(--border-strong)'}`, borderRadius: 10, height: 40, padding: '0 9px', background: '#fff', boxSizing: 'border-box', gap: 4 }}>
        <input className="num ghost-ph" aria-label={label} inputMode={whole ? 'numeric' : 'decimal'} value={v} placeholder={ph} onChange={(e) => set(e.target.value.replace(whole ? /[^0-9]/g : /[^0-9.,]/g, ''))}
          style={{ border: 0, outline: 0, background: 'none', width: '100%', minWidth: 0, fontSize: 16, fontWeight: 700, fontFamily: 'inherit', color: 'var(--ink)', padding: 0 }} />
        <span className="xs muted">{u === 'cai' ? 'cái' : u}</span></span></span>
  );
}
/** Thanh màu theo tỷ lệ và chú thích có số. */
export type Part = { t: string; g: number; c: string; txt?: string };
export function Bar({ l, legend = true }: { l: Part[]; legend?: boolean }) {
  const on = l.filter((x) => x.g > 0.05), t = on.reduce((a, x) => a + x.g, 0);
  if (!t) return null;
  return <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span aria-hidden style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 }}>{on.map((x) => <span key={x.t} style={{ flex: `${x.g} 0 6px`, background: x.c }} />)}</span>
    {legend && <span className="row xs" style={{ gap: '2px 12px', flexWrap: 'wrap' }}>{on.map((x) => <span key={x.t} className="row" style={{ gap: 5, ...nw }}><span style={{ width: 9, height: 9, borderRadius: 3, background: x.c }} />{x.t} <b className="num">{x.txt ?? `${g1(x.g)} g`}</b></span>)}</span>}</span>;
}
/** Cần bao nhiêu, đã có sẵn, đang ngâm hoặc đang nấu, phải làm thêm. */
export function Need({ w }: { w: Work }) {
  const mid = w.cooking + w.soaked, t = w.ready + mid + w.more;
  if (t <= 0) return <span className="xs muted">Cần {g1(w.total)} g sẵn dùng · đã đủ</span>;
  return <><span className="xs muted">Cần <b style={{ color: 'var(--ink)' }}>{g1(t)} g</b> sẵn dùng{t < w.total - 0.5 ? ' nữa' : ''} · đã có {g1(w.ready + mid)} · làm thêm {g1(w.more)}</span>
    <span style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: '#EBD3A8', marginTop: 5 }}><span style={{ width: `${(w.ready / t) * 100}%`, background: 'var(--brand)' }} /><span style={{ width: `${(mid / t) * 100}%`, background: '#9CC3AC' }} /></span></>;
}
export function CupRow({ id, s, v, set, name, g }: { id: string; s?: ReactNode; v: number; set: (n: number) => void; name: string; g?: ReactNode }) {
  const { catalog } = useApp();
  const color = catalog?.allProducts.find((p) => p.id === id)?.color || null;
  return <div style={{ padding: '9px 0', borderTop: line }}><div className="row" style={{ gap: 10 }}><Bottle color={color} size={26} /><Col><span className="strong small">{name}</span>{s && <span className="xs muted">{s}</span>}</Col><MiniStep v={v} set={set} /></div>{g && <div className="xs muted" style={{ paddingLeft: 36, marginTop: 1 }}>{g}</div>}</div>;
}
export const Tick = () => <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden><path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Mở màn kiểu mới khi bếp đã bật, còn không thì màn cũ (old). */
export function FlowGate({ title, old, children }: { title: string; old: ReactNode; children: (f: Flow, reload: () => Promise<void>) => ReactNode }) {
  const { data, loading, error, reload } = useLoad(async (oid) => ({ oid, f: await fetchFlow(oid) }), []);
  const { outlet } = useApp();
  if (!data || data.oid !== outlet?.id) return <div className="screen"><Header title={title} sub={outlet?.name} back="/" /><main className="main no-nav">{loading ? <Loading /> : <div className="alert error small" role="alert">Chưa tải được: {error}. <LinkBtn onClick={() => reload()}>Tải lại</LinkBtn></div>}</main></div>;
  return <>{data.f ? children(data.f, reload) : old}</>;
}
/** Cờ của cơ sở đang chọn, hoặc của `of` nếu truyền vào; undefined là chưa biết. */
export function useFlowOn(of?: string | null): boolean | undefined {
  const { outlet, dataVersion } = useApp();
  const id = of === undefined ? outlet?.id : of || undefined;
  const [on, setOn] = useState(() => flowOnCached(id));
  useEffect(() => { if (!id) return setOn(undefined); let live = true; setOn(flowOnCached(id)); fetchFlowOn(id).then((v) => { if (live) setOn(v); }).catch(() => {}); return () => { live = false; }; }, [id, dataVersion]);
  return on;
}
