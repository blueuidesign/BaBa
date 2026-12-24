import { useEffect, useState } from 'react';
import { ddmm, timeHM, vnd } from '../lib/format';
import { afterHint, beforeHint, fetchCashTiming, isWorse, itemName, markCashTiming, timingQuestion, timingRows, timingSub, whenText, type CashTiming, type TimingKind } from '../lib/cashTiming';
import { FundOption, Pair, col } from './FundBits';

/** Hỏi máy chủ khoản này có phải tiền mặt ghi sau khi kiểm két không; không phải thì null và không hiện gì. */
export function useCashTiming(kind: TimingKind | null, id: string | undefined, ver: unknown, cashVnd?: number) {
  const [t, setT] = useState<CashTiming | null>(null);
  useEffect(() => {
    if (!kind || !id) { setT(null); return; }
    let live = true;
    // Đang sửa đơn thì chờ ngừng bấm rồi mới tính lại
    const x = setTimeout(() => { fetchCashTiming(kind, id, cashVnd).then((r) => { if (live) setT(r); }); }, cashVnd == null ? 0 : 250);
    return () => { live = false; clearTimeout(x); };
  }, [kind, id, ver, cashVnd]);
  return t;
}

/**
 * Thẻ "Khách trả tiền lúc nào / Đưa tiền lúc nào" ở màn sửa của từng loại (SD27–SD32, SD36). Chủ cơ sở, admin có nút Đổi; nhân viên chỉ xem.
 * `picked`, `onPick`: màn Sửa đơn giữ lựa chọn lại, lưu cùng đơn. Không truyền thì lưu ngay.
 */
export function CashTimingCard({ t, picked, onPick, onSaved }: { t: CashTiming | null; picked?: boolean | null; onPick?: (before: boolean) => void; onSaved?: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!t) return null;
  const before = picked ?? t.before, dirty = picked != null && picked !== t.before;
  return (
    <section className="card" style={{ gap: 4 }}>
      <div className="h2">{timingQuestion(t)}</div>
      <div className="row between" style={{ minHeight: 32 }}>
        <span className="strong">{before ? 'Trước khi kiểm tiền' : 'Sau khi kiểm tiền'}</span>
        {t.can_change && <button type="button" onClick={() => setOpen(true)} aria-label={`Đổi: ${timingQuestion(t)}`} className="small strong" style={{ border: 0, background: 'transparent', color: 'var(--ink-brand)', padding: '8px 0 8px 16px', minHeight: 40, cursor: 'pointer', font: 'inherit', fontWeight: 700 }}>Đổi ›</button>}
      </div>
      <span className="xs muted">
        {t.by && t.marked_at && !dirty ? `${t.by} đổi lúc ${whenText(t.marked_at, t.business_date)}. ` : ''}{timingSub(t)}
        {dirty ? ' Bấm Lưu để áp dụng.' : ''}
        {!t.can_change && !before ? (t.too_old ? ' Đã quá 7 ngày nên không đổi được nữa.' : ` Nếu ${t.kind === 'order' && (t.what === 'new' || t.what === 'marked') ? 'khách đã trả từ trước' : 'việc này xảy ra từ trước'}, nhắn chủ cơ sở sửa lại.`) : ''}
      </span>
      {open && <TimingSheet t={t} start={before} onClose={() => setOpen(false)} onPick={onPick} onSaved={onSaved} />}
    </section>
  );
}

function TimingSheet({ t, start, onClose, onPick, onSaved }: { t: CashTiming; start: boolean; onClose: () => void; onPick?: (before: boolean) => void; onSaved?: (msg: string) => void }) {
  const [before, setBefore] = useState(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { rows, result } = timingRows(t);
  async function save() {
    if (onPick) { onPick(before); onClose(); return; }
    setBusy(true); setErr(null);
    const r = await markCashTiming(t, before);
    setBusy(false);
    if (typeof r === 'string') { setErr(r); return; }
    onClose();
    onSaved?.(r.back_vnd ? `Đã đổi. Nhân viên lấy lại ${vnd(r.back_vnd)} bù dư từ két` : r.due_vnd ? `Đã đổi. Bạn cần trả lại nhân viên ${vnd(r.due_vnd)} bù dư` : `Đã đổi thành ${before ? 'trước' : 'sau'} khi kiểm tiền`);
  }
  const name = itemName(t);
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="timing-t" style={{ ...col(12), maxHeight: '88dvh', overflowY: 'auto' }}>
        <div style={col(3)}>
          <div className="row between" style={{ gap: 10 }}><strong id="timing-t" style={{ fontSize: 17 }}>{timingQuestion(t)}?</strong><strong className="num" style={{ fontSize: 17, whiteSpace: 'nowrap' }}>{vnd(Math.abs(t.amount_vnd))}</strong></div>
          <span className="small muted">{name[0].toUpperCase() + name.slice(1)} · {ddmm(t.business_date)}. {timingSub(t)}</span>
        </div>
        <div role="radiogroup" aria-labelledby="timing-t" style={col(10)}>
          <FundOption on={before} title="Trước khi kiểm tiền" sub={beforeHint(t)} onPick={() => setBefore(true)}>
            <div style={col(5)}>
              {rows.map(([a, b]) => <Pair key={a} a={a} b={b} />)}
              <Pair a={<span style={isWorse(t) ? { color: 'var(--warn)' } : undefined}>{result[0]}</span>} b={<span style={isWorse(t) ? { color: 'var(--warn)' } : undefined}>{result[1]}</span>} strong className="" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }} />
              {isWorse(t)
                ? <span className="xs" style={{ color: 'var(--warn)' }}>Két sẽ lệch nhiều hơn để nguyên. Kiểm tra lại, nếu đúng là trước lúc {timeHM(t.counted_at)} thì cứ lưu.</span>
                : <span className="xs muted">Không {t.amount_vnd > 0 ? 'cộng vào' : 'trừ khỏi'} két thêm lần nữa. Nhân viên không phải làm lại báo cáo.</span>}
            </div>
          </FundOption>
          <FundOption on={!before} title="Sau khi kiểm tiền" sub={start ? afterHint(t) : 'App đang tính như vậy.'} onPick={() => setBefore(false)} />
        </div>
        <span className="xs muted">Đổi lại được trong 7 ngày.</span>
        {err && <span className="err">{err}</span>}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={onClose}>Thôi</button>
          <button type="button" className="btn" style={{ flex: 1 }} disabled={busy || before === start} onClick={save}>{onPick ? 'Chọn' : 'Lưu'}</button>
        </div>
      </div>
    </>
  );
}
