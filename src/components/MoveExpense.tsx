import { useState, type ReactNode } from 'react';
import { errorText, supabase } from '../lib/supabase';
import type { ExpenseRow } from '../lib/expenses';
import { needTill, qtyText, stockRows, type MoveInfo } from '../lib/moveExpense';
import { ddmm, uuid, vnd } from '../lib/format';
import { Icon } from './ui';

const REASONS = ['Mua hộ', 'Ghi nhầm cơ sở', 'Khác'];

/** Một dòng trước → sau */
function Change({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="row between small" style={{ gap: 12, padding: '9px 0', borderTop: '1px solid var(--border)' }}>
      <span>{label}</span>
      <span className="num" style={{ textAlign: 'right' }}><span className="muted">{before}</span> → <strong>{after}</strong></span>
    </div>
  );
}

function Pick({ name, sub, on, disabled, onClick }: { name: string; sub: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className="row"
      style={{ gap: 12, minHeight: 58, padding: '8px 14px', textAlign: 'left', color: 'var(--ink)', opacity: disabled ? 0.55 : 1,
        background: on ? 'var(--bg-brand-soft)' : 'var(--bg-100)', border: `1.5px solid ${on ? 'var(--ink-brand)' : 'var(--border-strong)'}`, borderRadius: 14 }}>
      <span className="grow" style={{ display: 'grid' }}><strong>{name}</strong><span className="xs muted">{sub}</span></span>
      {on ? <Icon name="check" size={20} sw={2} style={{ color: 'var(--ink-brand)', flexShrink: 0 }} />
        : <span aria-hidden style={{ width: 18, height: 18, borderRadius: 9, border: '1.5px solid var(--border-strong)', flexShrink: 0, margin: 1 }} />}
    </button>
  );
}

/** Chuyển khoản chi sang cơ sở khác (CX08 chọn nơi nhận → CX02, CX05, CX06, CX09 xác nhận). */
export default function MoveExpense({ row, info, fromName, onClose, onDone }: {
  row: ExpenseRow; info: MoveInfo; fromName: string; onClose: () => void; onDone: (msg: string) => void;
}) {
  const open = info.targets.filter((t) => !t.block);
  const [toId, setToId] = useState(open[0]?.id || '');
  const [step, setStep] = useState<1 | 2>(1);
  const [till, setTill] = useState('');
  const [why, setWhy] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientId] = useState(uuid);

  const to = info.targets.find((t) => t.id === toId);
  const askTill = needTill(info, to);
  const rows = to ? stockRows(info, to) : [];
  const short = rows.filter((r) => r.fromAfter < 0);
  const reason = why === 'Khác' ? other.trim() : why;
  const day = ddmm(row.spent_on);

  async function move() {
    if (!to) return;
    if (askTill && !till) return setErr('Chọn tiền đã lấy từ két nào.');
    if (!reason) return setErr(why === 'Khác' ? 'Ghi lý do chuyển.' : 'Chọn lý do chuyển.');
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc('fn_move_expense', { p_id: row.id, p_to: to.id, p_reason: reason, p_client_id: clientId, p_till: askTill ? till : null });
    setBusy(false);
    if (error) return setErr(errorText(error));
    onDone(short.length ? `Đã chuyển sang ${to.name}. Kho ${fromName} đang âm ${short.map((r) => r.name).join(', ')}, nhớ kiểm kho.` : `Đã chuyển khoản chi sang ${to.name}`);
  }

  const note = (tone: 'ok' | 'warn', icon: string, body: ReactNode) => (
    <div className={`alert ${tone} small`} style={{ alignItems: 'flex-start' }}><Icon name={icon} size={20} sw={2} /><span>{body}</span></div>
  );

  return (
    <>
      <div className="sheet-back" style={{ zIndex: 45 }} onClick={busy ? undefined : onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="mv-t" style={{ zIndex: 46, maxHeight: '94%' }}>
        <div>
          <h2 id="mv-t" className="h2" style={{ margin: 0, fontSize: 17, textTransform: 'none', letterSpacing: 0, color: 'var(--ink)' }}>{step === 1 ? 'Chuyển khoản chi sang đâu?' : `Chuyển sang ${to?.name}?`}</h2>
          <span className="small muted">{row.item_name || 'Khoản chi'} · {vnd(row.amount_vnd)} · ngày {day}</span>
        </div>

        {step === 1 && (
          <>
            <div role="radiogroup" aria-label="Cơ sở nhận" style={{ display: 'grid', gap: 8 }}>
              {info.targets.map((t) => (
                <Pick key={t.id} name={t.name} sub={t.block || (t.kitchen ? `Bếp giao hàng cho ${fromName}` : 'Chi nhánh cùng bếp')} on={t.id === toId} disabled={!!t.block} onClick={() => { setToId(t.id); setTill(''); }} />
              ))}
            </div>
            {askTill && <p className="xs muted">{to!.name} có két riêng, nên bước sau app hỏi thêm tiền đã lấy từ két nào.</p>}
          </>
        )}

        {step === 2 && to && (
          <>
            <div>
              <Change label={`Chi phí ${fromName}`} before={vnd(info.day_total || 0)} after={vnd((info.day_total || 0) - row.amount_vnd)} />
              <Change label={`Chi phí ${to.name}`} before={vnd(to.day_total)} after={vnd(to.day_total + row.amount_vnd)} />
              {rows.map((r) => (
                <div key={r.id}>
                  <Change label={`Kho ${fromName}${rows.length > 1 ? ` · ${r.name}` : ''}`} before={qtyText(r.fromBefore, r.unit)} after={qtyText(r.fromAfter, r.unit)} />
                  <Change label={`Kho ${to.name}${rows.length > 1 ? ` · ${r.name}` : ''}`} before={qtyText(r.toBefore, r.unit)} after={qtyText(r.toAfter, r.unit)} />
                </div>
              ))}
              {rows.length > 0 && !short.length && <span className="xs muted">Khoản này đã cộng hàng vào kho, nên hàng đi cùng tiền.</span>}
            </div>
            {short.length > 0 && note('warn', 'warn', <><strong>Kho {fromName} sẽ âm {short.map((r) => `${qtyText(-r.fromAfter, r.unit)}${rows.length > 1 ? ` ${r.name}` : ''}`).join(', ')}.</strong> Vẫn chuyển được. Kiểm kho {fromName} để chỉnh lại số tồn cho đúng.</>)}
            {askTill ? (
              <div role="radiogroup" aria-label="Tiền đã lấy từ két nào" style={{ display: 'grid', gap: 8 }}>
                <span className="small strong">Tiền đã lấy từ két nào? (bắt buộc)</span>
                <Pick name={`Két ${info.till!.name}`} sub="Tiền két hai nơi không đổi" on={till === info.till!.id} onClick={() => { setTill(info.till!.id); setErr(null); }} />
                <Pick name={`Két ${to.name}`} sub={`Két ${to.name} ngày ${day} trừ ${vnd(row.amount_vnd)}, két ${info.till!.name} thôi trừ`} on={till === to.id} onClick={() => { setTill(to.id); setErr(null); }} />
              </div>
            ) : info.src === 'till' && info.till ? note('ok', 'coin', <><strong>Tiền két {info.till.name} không đổi.</strong> Tiền đã lấy từ két này, nên Kiểm tiền ngày {day} vẫn trừ đủ.</>) : null}
            <div style={{ display: 'grid', gap: 8 }}>
              <span className="small strong">Lý do (bắt buộc)</span>
              <div className="chips wrap" style={{ gap: 6 }}>
                {REASONS.map((x) => <button key={x} type="button" className={`chip ${why === x ? 'on' : ''}`} aria-pressed={why === x} style={{ minHeight: 34, fontSize: 13, padding: '0 12px' }} onClick={() => { setWhy(x); setErr(null); }}>{x}</button>)}
              </div>
              {why === 'Khác' && <span className="input-wrap"><input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Ghi lý do chuyển" maxLength={120} aria-label="Lý do chuyển" style={{ textAlign: 'left', fontSize: 16 }} /></span>}
            </div>
          </>
        )}

        {err && <span className="err">{err}</span>}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={step === 1 ? onClose : () => { setStep(1); setErr(null); }}>{step === 1 ? 'Thôi' : 'Quay lại'}</button>
          {step === 1
            ? <button type="button" className="btn" style={{ flex: 1 }} disabled={!to || !!to.block} onClick={() => setStep(2)}>Tiếp</button>
            : <button type="button" className="btn" style={{ flex: 1, whiteSpace: 'nowrap' }} disabled={busy} onClick={move}>{busy ? 'Đang chuyển…' : short.length ? 'Vẫn chuyển' : rows.length ? 'Chuyển cả hàng' : 'Chuyển khoản chi'}</button>}
        </div>
      </div>
    </>
  );
}
