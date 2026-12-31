import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../lib/app';
import { errorText } from '../lib/supabase';
import type { ExpCat, ExpenseRow } from '../lib/expenses';
import { dayText, expenseChanges, fetchExpenseChain, goneKind, periodText, qtyText, type ExpenseChain, type Names } from '../lib/expenseHistory';
import { ddmm, timeHM, vnd, vnDay, vnToday } from '../lib/format';
import { sourceLabel } from './CashSource';

const when = (ts: string) => `${timeHM(ts)} ${ddmm(vnDay(ts))}`;
const KV = ({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) => (
  <div className="row between small" style={{ gap: 12, alignItems: 'baseline' }}>
    <span className="muted" style={{ flexShrink: 0 }}>{k}</span>
    <span className={strong ? 'num strong' : 'num'} style={{ textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{v}</span>
  </div>
);
const box = (bg: string) => ({ background: bg, borderRadius: 14, padding: '12px 14px', display: 'flex', flexDirection: 'column' as const, gap: 6 });

/** Xem khoản chi đã sửa, đã hủy (thiết kế DS02–DS04). Chỉ xem; "Sửa khoản này" mở bản đang tính. */
export default function ExpenseHistory({ row, cats, nameOf, mayEdit, onClose, onEdit }: {
  row: ExpenseRow;
  cats: Record<string, ExpCat>;
  nameOf: Record<string, string>;
  mayEdit: (r: ExpenseRow) => boolean;
  onClose: () => void;
  onEdit: (r: ExpenseRow) => void;
}) {
  const { outlets, catalog } = useApp();
  const [chain, setChain] = useState<ExpenseChain | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setErr(null);
    fetchExpenseChain(row).then((c) => { if (live) setChain(c); }).catch((e) => { if (live) setErr(errorText(e)); });
    return () => { live = false; };
  }, [row.id, tries]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);

  const names: Names = useMemo(() => ({
    cat: (id) => (id && cats[id]?.name) || 'Loại đã ngừng dùng',
    outlet: (id) => outlets.find((o) => o.id === id)?.name || 'Cơ sở khác',
    source: (r) => {
      const s = sourceLabel(r.cash_source ?? (r.in_till ? 'till' : 'outside'), r.fund_place) || '';
      return r.move?.till ? `${s} ${r.move.till}` : s;
    },
    unit: (id) => { const i = id ? catalog?.ingredientById[id] : undefined; return i ? { unit: i.unit, factor: i.purchase_factor || 1 } : null; }
  }), [cats, outlets, catalog]);

  const by = (id?: string | null) => (id && nameOf[id] ? ` · ${nameOf[id]}` : '');
  const day = (d: string) => dayText(d, d.slice(0, 4) !== vnToday().slice(0, 4));
  const facts = (r: ExpenseRow, strong: boolean) => (
    <>
      {r.outlet_id !== row.outlet_id && <KV k="Cơ sở" v={names.outlet(r.outlet_id)} strong />}
      <KV k="Ngày chi" v={day(r.spent_on)} strong={strong} />
      {strong && <KV k="Số tiền" v={vnd(r.amount_vnd)} strong />}
      <KV k="Loại chi" v={names.cat(r.category_id)} />
      {r.qty != null && <KV k="Số lượng" v={`${qtyText(r, names)}${r.purchase_id ? ', đã cộng kho' : ''}`} />}
      <KV k="Nguồn tiền" v={names.source(r)} />
      {r.period_from && r.period_from !== r.period_to && <KV k="Tính cho tháng" v={periodText(r)} />}
      {r.note?.trim() && <KV k="Ghi chú" v={r.note} />}
    </>
  );

  const vs = chain?.versions || [];
  const last = vs[vs.length - 1];
  const editable = !!last && last.status === 'active' && mayEdit(last);
  const end = last?.status === 'reversed' ? goneKind(last, false) : null;
  const endRev = last ? chain!.revOf[last.id] : undefined;
  const why = endRev?.reversal_reason || last?.reversal_reason;

  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="eh-t" style={{ maxHeight: '88dvh', gap: 16 }}>
        <div>
          <h2 id="eh-t" style={{ fontSize: 18, lineHeight: '26px', margin: 0 }}>{row.item_name || names.cat(row.category_id)} · {vnd(row.amount_vnd)}</h2>
          {vs[0] && <span className="small muted">{vs[0].source === 'import' ? 'Chép từ file cũ' : `Ghi lúc ${when(vs[0].created_at)}${by(vs[0].created_by)}`}</span>}
        </div>
        <div className="sheet-scroll" style={{ gap: 16, flex: '0 1 auto' }}>
          {err ? (
            <div className="alert danger small" role="alert"><span>Chưa tải được lần sửa của khoản này. {err} <button type="button" className="txt-btn" onClick={() => setTries(tries + 1)}>Tải lại</button></span></div>
          ) : !chain ? (
            <p className="small muted" role="status" style={{ margin: 0, padding: '16px 0' }}>Đang tải…</p>
          ) : (
            <>
              {vs.length > 1 && (
                <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {vs.slice(1).map((v, i) => {
                    const prev = vs[i];
                    const rev = chain.revOf[prev.id];
                    const ch = expenseChanges(prev, v, names);
                    const reason = rev?.reversal_reason;
                    return (
                      <li key={v.id} style={{ position: 'relative', paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {i < vs.length - 2 && <span style={{ position: 'absolute', left: 4, top: 18, bottom: -16, width: 2, background: 'var(--border)' }} />}
                        <span style={{ position: 'absolute', left: 0, top: 5, width: 10, height: 10, borderRadius: '50%', background: 'var(--border-strong)' }} />
                        <span className="small"><strong>{prev.outlet_id !== v.outlet_id ? 'Chuyển' : 'Sửa'} lúc {when(rev?.created_at || v.created_at)}</strong>{by(rev?.created_by)}</span>
                        {ch.map((c) => (
                          <div key={c.label} className="row" style={{ gap: 8, alignItems: 'baseline', fontSize: 15 }}>
                            <span className="small muted" style={{ flexShrink: 0 }}>{c.label}</span>
                            <span className="grow num" style={{ textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>
                              <s className="muted">{c.from}</s> <span className="muted" aria-label="thành">→</span> <strong>{c.to}</strong>
                            </span>
                          </div>
                        ))}
                        {ch.length === 0 && <span className="small muted">Lưu lại, không đổi thông tin nào.</span>}
                        {reason && reason !== 'Sửa khoản chi' && <span className="small muted">Lý do: {reason}</span>}
                      </li>
                    );
                  })}
                </ol>
              )}
              {last.status === 'active' ? (
                <div style={box('var(--bg-brand-soft)')}>
                  <strong className="small" style={{ color: 'var(--ink-brand)' }}>KHOẢN ĐANG TÍNH</strong>
                  {facts(last, true)}
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{facts(last, vs.length > 1)}</div>
                  <div className="small" style={{ ...box(end === 'cancelled' ? 'var(--danger-bg)' : 'var(--info-bg)'), gap: 4 }}>
                    <strong style={{ color: end === 'cancelled' ? 'var(--danger)' : 'var(--info)' }}>
                      {end === 'moved' ? `Đã chuyển sang ${last.move?.to || 'cơ sở khác'}` : end === 'edited' ? 'Đã sửa phiếu nhập' : 'Đã hủy'}
                      {endRev ? ` lúc ${when(endRev.created_at)}${by(endRev.created_by)}` : ''}
                    </strong>
                    {why && <span style={{ overflowWrap: 'anywhere' }}>Lý do: {why}</span>}
                    <span>{end === 'moved' ? 'Khoản này giờ tính vào chi phí của cơ sở đó.'
                      : end === 'edited' ? 'Khoản này không còn tính. Số mới nằm ở phiếu nhập đã ghi lại.'
                      : `Không còn tính vào chi phí${last.cash_source === 'till' ? ' và tiền két' : last.fund_place ? ' và quỹ' : ''}.`}</span>
                  </div>
                </>
              )}
            </>
          )}
        </div>
        <div className="row" style={{ gap: 10 }}>
          <button type="button" className="btn secondary grow" onClick={onClose}>Đóng</button>
          {editable && <button type="button" className="btn grow" onClick={() => onEdit(last)}>Sửa khoản này</button>}
        </div>
      </div>
    </>
  );
}
