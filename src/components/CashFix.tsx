import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ddmm, timeHM, vnd } from '../lib/format';
import { fetchOrgSettings } from '../lib/settings';
import { recordPath, saveCashFixNote } from '../lib/cashRecord';
import { diffText, snapDiff, type CashFix, type CashSnap } from '../lib/dayReport';
import { reasonDialog } from './ui';

const KIND: Record<CashFix['edits'][number]['kind'], string> = { handover: 'giao chủ', give: 'chủ giao', open: 'két đầu ngày' };

/** Số đã sửa trong bảng Kiểm tiền: số cũ gạch, số mới đậm (thiết kế ST08). */
export function FixedVnd({ now, before }: { now: number; before: number | null | undefined }) {
  if (before == null || before === now) return <>{vnd(now)}</>;
  return <><s className="muted" style={{ fontWeight: 500, marginRight: 6 }}>{vnd(before).replace(' đ', '')}</s>{vnd(now)}</>;
}

/**
 * Phần "đã sửa" dưới kết quả Kiểm tiền (0173; Tùng 13/12 20:35, S8; thiết kế ST08, ST09): từng lần sửa, hủy sau giờ đếm
 * (bấm mở chi tiết), kết quả trước khi sửa, và lý do lệch mới. Lệch mới vượt mức bỏ qua mà chưa có lý do thì chủ, admin ghi ở đây.
 */
export function CashFixPart({ e, outletId, date, canManage, onSaved }: {
  e: { cash_counted_vnd: number | null; cash_topup_vnd?: number | null; snap?: CashSnap; fix?: CashFix | null; created_at: string } & CashSnap;
  outletId: string; date: string; canManage: boolean; onSaved: () => void;
}) {
  const [ignore, setIgnore] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { fetchOrgSettings(outletId).then((x) => setIgnore(Number(x.cash.diff_ignore_vnd ?? 1000))).catch(() => {}); }, [outletId]);
  const fix = e.fix;
  if (!fix || !fix.edits.length) return null;
  const d0 = snapDiff(e);
  const counted = e.cash_counted_vnd;
  const d = counted == null ? null : counted - ((e.cash_open_vnd || 0) + (e.cash_given_vnd || 0) + (e.expected_cash_vnd || 0) - (e.shift_expense_vnd || 0) - (e.cash_taken_vnd || 0));
  const needNote = d != null && d0 != null && d !== d0 && (Math.abs(d + (e.cash_topup_vnd || 0)) > ignore || Math.abs(d - d0) > ignore) && !fix.note;

  async function addNote() {
    const reason = await reasonDialog({ title: 'Ghi lý do lệch mới', text: `Két ${ddmm(date)} lúc đếm ${timeHM(e.created_at)}: trước khi sửa ${diffText(d0 ?? 0)}, bây giờ ${diffText(d ?? 0)}. Nhân viên không phải ghi lại báo cáo.`,
      ok: 'Lưu lý do', cancel: 'Thôi', reason: { label: 'Lý do (bắt buộc)', placeholder: 'Ví dụ: chủ đã lấy tiền chưa ghi', required: true } });
    if (!reason) return;
    setBusy(true); setErr(null);
    const x = await saveCashFixNote(outletId, date, reason);
    setBusy(false);
    if (x) { setErr(x); return; }
    onSaved();
  }

  return (
    <div style={{ marginTop: 6, padding: '8px 10px', borderRadius: 8, background: 'var(--bg-200, #f1f1f1)', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {d0 != null && d0 !== d && <span className="small"><b>Trước khi sửa: {diffText(d0).toUpperCase()}</b></span>}
      {fix.edits.map((x) => (
        <Link key={x.id} to={recordPath(x.kind, x.record_id)} className="xs" style={{ color: 'inherit', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
          <span>{x.cancel ? 'Đã hủy' : 'Đã sửa'} {KIND[x.kind]} {timeHM(x.orig_at)}: {x.cancel ? vnd(x.old_vnd) : `${vnd(x.old_vnd).replace(' đ', '')} → ${vnd(x.new_vnd)}`} · {ddmm(x.at.slice(0, 10))} {timeHM(x.at)}{x.by ? ` · ${x.by}` : ''} · {x.reason}</span>
          <span className="muted">›</span>
        </Link>
      ))}
      {fix.note && <span className="xs">Lý do lệch sau khi sửa: {fix.note.reason}{fix.note.by ? ` · ${fix.note.by}` : ''}</span>}
      {needNote && (canManage
        ? <button type="button" className="chip" style={{ alignSelf: 'flex-start', color: 'var(--danger)' }} disabled={busy} onClick={addNote}>Ghi lý do lệch mới</button>
        : <span className="xs" style={{ color: 'var(--danger)' }}>Lệch mới chưa có lý do: chủ ghi ở Cần xử lý.</span>)}
      {err && <span className="err">{err}</span>}
    </div>
  );
}
