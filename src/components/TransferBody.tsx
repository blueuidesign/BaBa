import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Product } from '../lib/app';
import { ddmm } from '../lib/format';
import { pairCups, cupCount, drawRows, groupLines, qtyLabel, takeText, unitLabel, type DrawRow, type GroupKey, type LineState, type Transfer, type TransferLine } from '../lib/transfers';
import { Bottle, Icon } from './ui';

/** Phần ruột của phiếu giao, phiếu trả: bốn nhóm, dùng chung cho Xem lại, chi tiết và nhận hàng (0207, thiết kế PG07–PG10, PG18). */
export const line = '1px solid var(--border)';
export const col: CSSProperties = { display: 'flex', flexDirection: 'column', minWidth: 0 };
export const muted: CSSProperties = { color: 'var(--ink-muted)' };
export const brand: CSSProperties = { color: 'var(--ink-brand)' };
export const warnC: CSSProperties = { color: 'var(--warn)' };
export const linkBtn: CSSProperties = { border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0, font: 'inherit', fontWeight: 600 };
const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const madeText = (cooked: string, sellDays: number) => `làm ${ddmm(cooked)} · bán đến hết ${ddmm(addDays(cooked, sellDays))}`;

export function Sec({ t, s, right, children }: { t: string; s?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card" style={{ gap: 0, paddingBottom: 6 }}>
      <div className="row between" style={{ paddingBottom: 8, alignItems: 'flex-start' }}><span style={col}><span className="strong">{t}</span>{s && <span className="xs muted">{s}</span>}</span>{right}</div>
      {children}
    </section>
  );
}
/** Công thức một ly: "100 g bắp · 60 g bí đỏ" */
export const recipeText = (p: Product | undefined, nameOf: (id: string) => string) => (p?.recipe || []).filter((r) => nameOf(r.ingredient_id)).map((r) => `${f1(r.qty)} g ${nameOf(r.ingredient_id).toLowerCase()}`).join(' · ');

export function LyHead({ w = 62, center, chev }: { w?: number; center?: boolean; chev?: boolean }) {
  const s: CSSProperties = { width: w, textAlign: center ? 'center' : 'right', whiteSpace: 'nowrap' };
  return <div className="row xs muted strong" style={{ gap: 8, paddingBottom: 6 }}><span className="grow">Món</span><span style={s}>Sẵn dùng</span><span style={s}>Cấp đông</span>{chev && <span style={{ width: 16 }} />}</div>;
}
/** Bảng "Kho bếp trừ": gam nằm trong ly và đã trừ ở kho nào. */
export function DrawTable({ rows, need = 'Trong ly' }: { rows: DrawRow[]; need?: string }) {
  const right: CSSProperties = { textAlign: 'right', whiteSpace: 'nowrap' };
  return (
    <div className="num" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', columnGap: 12, rowGap: 6, paddingTop: 8, fontSize: 13 }}>
      <span className="xs muted strong">Nguyên liệu</span><span className="xs muted strong" style={right}>{need}</span><span className="xs muted strong" style={right}>Kho bếp trừ</span>
      {rows.map((r) => [
        <span key={r.key}>{r.name}</span>,
        <span key={`${r.key}n`} style={{ ...right, ...muted }}>{f1(r.need)} {unitLabel(r.unit)}</span>,
        <span key={`${r.key}t`} style={{ ...right, fontWeight: 700 }}>{r.takes.map((t) => <span key={t.from} style={{ display: 'block' }}>{takeText(t, r.unit)}</span>)}</span>
      ])}
    </div>
  );
}

const STATE_NOTE: Record<LineState, string> = { san: 'sẵn dùng', dong: 'cấp đông', ngam: 'sơ chế', goc: '' };
/** Một dòng hàng: tên đậm hoặc thường, cạnh tên là đã được làm gì. */
export const noteOf = (l: TransferLine) => (l.product_id || l.state === 'goc' ? '' : l.state === 'dong' ? `${l.label || ''} cấp đông`.trim() : l.label || STATE_NOTE[l.state]);

export type BodyProps = {
  t: Pick<Transfer, 'from_name' | 'to_name' | 'kind' | 'state' | 'to_model' | 'from_model'>; lines: TransferLine[]; products: Product[]; nameOf: (id: string) => string; sellDays: number;
  /** Đang nhận hàng: bấm dòng để đếm, cân lại; checks là số đã đếm lại */
  onLine?: (l: TransferLine) => void; checks?: Record<string, number>;
  /** Xem lại trước khi gửi: nút Sửa của từng nhóm, câu nhắc sổ âm */
  onEdit?: (g: GroupKey) => void; warnOf?: (l: TransferLine) => string | null;
  /** Bếp nhận hàng trả: chọn kho cất */
  dest?: Record<string, 'ready' | 'frozen'>; onDest?: (id: string, d: 'ready' | 'frozen') => void;
  /** Câu dưới bảng trừ kho: đang xem trước hay đã trừ */ before?: boolean;
};

export default function TransferBody(p: BodyProps) {
  const { t, lines, checks = {}, onLine } = p;
  const [open, setOpen] = useState(false);
  const out = t.from_model === 'KITCHEN' && t.kind === 'deliver';
  const got = (l: TransferLine) => (onLine && checks[l.id] != null ? checks[l.id] : l.chosen ? l.final_qty : l.qty);
  const diffNote = (l: TransferLine): string | null => {
    const from = t.from_model === 'KITCHEN' ? 'Bếp' : t.from_name;
    if (onLine) return checks[l.id] != null && checks[l.id] !== l.qty ? `${from} ghi ${qtyLabel(l.qty, l.unit)}, ${l.unit === 'g' || l.unit === 'ml' ? 'cân' : 'đếm'} được ${qtyLabel(checks[l.id], l.unit)}` : null;
    if (l.reweighed == null || l.reweighed === l.qty) return null;
    return `${from} ghi ${f1(l.qty)}, nơi nhận đếm ${f1(l.reweighed)}${l.chosen ? ` · chủ lấy số ${l.chosen === 'receiver' ? 'nơi nhận' : 'trên phiếu'}` : ' · chờ chủ chốt'}`;
  };
  const wrap = (l: TransferLine, body: ReactNode, st: CSSProperties) => onLine
    ? <button key={l.id} type="button" onClick={() => onLine(l)} style={{ all: 'unset', boxSizing: 'border-box', width: '100%', display: 'flex', alignItems: 'center', cursor: 'pointer', ...st }}>{body}<Icon name="chev" size={16} style={{ ...muted, flexShrink: 0 }} /></button>
    : <div key={l.id} style={{ display: 'flex', alignItems: 'center', ...st }}>{body}</div>;

  const lyRow = (l: TransferLine, other?: TransferLine) => { // other: ly cấp đông cùng món, gộp một dòng khi chỉ xem
    const pr = p.products.find((x) => x.id === l.product_id), d = diffNote(l), q = got(l);
    const c = (v: number) => <span className="num" style={{ width: 62, textAlign: 'right', fontWeight: v ? 700 : 400, ...(v ? (d ? warnC : {}) : muted) }}>{v}</span>;
    return wrap(l, <>
      {!onLine && <Bottle color={pr?.color ?? null} size={26} />}
      <span className="grow" style={col}><span className="strong small">{l.name}</span>{d ? <span className="xs" style={warnC}>{d}</span> : !onLine && <span className="xs muted">{recipeText(pr, p.nameOf)}</span>}</span>
      {c(l.cup_state === 'fresh' ? q : 0)}{c(l.cup_state === 'frozen' ? q : other ? got(other) : 0)}
    </>, { gap: 8, borderTop: line, padding: '8px 0', minHeight: 44 });
  };
  const row = (l: TransferLine, sub?: string | null) => {
    const d = diffNote(l), w = p.warnOf?.(l), note = noteOf(l);
    const draws = out && !l.product_id && l.draws.length && !onLine ? `Kho bếp trừ ${drawRows([l]).flatMap((r) => r.takes.map((x) => takeText(x, r.unit))).join(', ')}` : null;
    return wrap(l, <>
      <span className="grow" style={col}><span>{l.name}{note && <span className="small muted"> {note}</span>}</span>
        {d ? <span className="xs" style={warnC}>{d}</span> : <>{(sub || draws) && <span className="xs muted">{sub || draws}</span>}{w && <span className="xs" style={warnC}>{w}</span>}</>}</span>
      <strong className="num" style={{ whiteSpace: 'nowrap', ...(d ? warnC : {}) }}>{qtyLabel(got(l), l.unit)}</strong>
    </>, { gap: 6, minHeight: 42, borderTop: line, padding: '4px 0' });
  };
  const edit = (g: GroupKey) => p.onEdit && <button type="button" className="small" style={linkBtn} onClick={() => p.onEdit!(g)}>Sửa</button>;

  // Bếp nhận hàng trả (PG18): xếp theo kho sẽ cất
  if (p.onDest) {
    const fresh = lines.filter((l) => l.state === 'san'), cold = lines.filter((l) => l.state === 'dong');
    const pick = (l: TransferLine) => (
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, padding: '2px 0 10px' }}>{(['frozen', 'ready'] as const).map((k) => { const on = (p.dest?.[l.id] || 'frozen') === k; return (
        <button key={k} type="button" onClick={() => p.onDest!(l.id, k)} style={{ minHeight: 42, borderRadius: 'var(--radius-md)', fontFamily: 'inherit', fontSize: 13, cursor: 'pointer', fontWeight: on ? 700 : 500, background: 'var(--bg-100)', border: on ? '2px solid var(--brand)' : '1.5px solid var(--border)', color: on ? 'var(--ink-brand)' : 'var(--ink)' }}>{k === 'frozen' ? 'Kho cấp đông' : 'Kho sẵn dùng'}</button>); })}</div>);
    const parts: [string, string, TransferLine[]][] = [['Hàng cấp đông', 'Vào kho cấp đông', cold], ['Hàng gốc', 'Vào kho gốc', lines.filter((l) => l.state === 'goc' && l.grp !== 'packaging')], ['Hàng sơ chế', 'Vào kho sơ chế', lines.filter((l) => l.state === 'ngam')], ['Vật tư', 'Vào kho vật tư', lines.filter((l) => l.grp === 'packaging' && !l.product_id && l.state === 'goc')]];
    return (
      <>
        {fresh.length > 0 && <Sec t="Hàng tươi sẵn dùng" s="Cất vào kho nào? App chọn sẵn cấp đông.">{fresh.map((l) => <div key={l.id}>{row(l, l.cooked_on ? `Bếp ${madeText(l.cooked_on, p.sellDays)}` : 'Chưa rõ ngày làm')}{pick(l)}</div>)}</Sec>}
        {parts.filter(([, , x]) => x.length).map(([a, b, x]) => <Sec key={a} t={a} s={b}>{x.map((l) => row(l))}</Sec>)}
      </>
    );
  }

  return (
    <>
      {groupLines(lines).map((g) => {
        if (g.key === 'cups') {
          const days = [...new Set(g.lines.filter((l) => l.cup_state === 'fresh' && l.cooked_on).map((l) => l.cooked_on!))].sort();
          const dr = out ? drawRows(g.lines) : [];
          return (
            <Sec key={g.key} t={`${g.title} · ${cupCount(g.lines).toLocaleString('vi-VN')} ly`} s={days.map((d) => `Ly sẵn dùng ${madeText(d, p.sellDays)}`).join('; ') || undefined} right={edit(g.key)}>
              <LyHead chev={!!onLine} />
              {(onLine ? g.lines.map((l) => ({ l, o: undefined })) : pairCups(g.lines)).map((x) => lyRow(x.l, x.o))}
              {dr.length > 0 && !onLine && (
                <div style={{ borderTop: line, padding: '4px 0 6px' }}>
                  <button type="button" className="row between small" style={{ ...linkBtn, width: '100%', minHeight: 40 }} aria-expanded={open} onClick={() => setOpen(!open)}>
                    <span>{p.before ? 'Kho bếp trừ những gì' : `Kho bếp đã trừ cho ${g.lines.reduce((n, l) => n + l.qty, 0)} ly này`}</span><Icon name="chev" size={16} style={{ transform: `rotate(${open ? -90 : 90}deg)` }} /></button>
                  {open && <><DrawTable rows={dr} /><span className="xs muted" style={{ display: 'block', paddingTop: 8 }}>Có hàng sẵn dùng thì trừ trước, thiếu mới tới sơ chế, rồi gốc. Số gốc đã quy đổi theo tỷ lệ sơ chế của từng loại.</span></>}
                </div>
              )}
            </Sec>
          );
        }
        if (g.key === 'done') {
          const by = new Map<string, TransferLine[]>();
          for (const l of g.lines) { const k = l.state === 'dong' ? 'dong' : l.cooked_on || ''; by.set(k, [...(by.get(k) || []), l]); }
          return [...by.entries()].map(([k, x], i) => <Sec key={`done${k}`} t={g.title} s={k === 'dong' ? 'Cấp đông' : k ? `Sẵn dùng · ${madeText(k, p.sellDays)}` : 'Sẵn dùng'} right={i ? undefined : edit(g.key)}>{x.map((l) => row(l))}</Sec>);
        }
        return <Sec key={g.key} t={g.title} right={edit(g.key)}>{g.lines.map((l) => row(l))}</Sec>;
      })}
    </>
  );
}
