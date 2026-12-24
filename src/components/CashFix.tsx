import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ddmm, timeHM, vnd, vnDay } from '../lib/format';
import { fetchOrgSettings } from '../lib/settings';
import { markLabel, timingPath, whenText } from '../lib/cashTiming';
import { recordPath, saveCashFixNote } from '../lib/cashRecord';
import { diffText, fixVerb, snapDiff, type CashFix, type CashSnap } from '../lib/dayReport';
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
  if (!fix || (!fix.edits.length && !fix.late?.length && !fix.marks?.length && !fix.returns?.length)) return null;
  const d0 = snapDiff(e);
  const counted = e.cash_counted_vnd;
  const d = counted == null ? null : counted - ((e.cash_open_vnd || 0) + (e.cash_given_vnd || 0) + (e.expected_cash_vnd || 0) - (e.shift_expense_vnd || 0) - (e.cash_taken_vnd || 0));
  // Phần lệch đổi do ghi bù khoản chi (0206) hoặc chủ đổi trước/sau (0212) đã rõ vì sao, không bắt chủ ghi thêm
  const dEdit = d == null ? null : d - (fix.shift_expense_vnd || 0) + (fix.marks || []).reduce((a, m) => a + m.vnd, 0);
  const needNote = fix.edits.length > 0 && dEdit != null && d0 != null && dEdit !== d0 && (Math.abs(d! + (fix.bu_vnd ?? e.cash_topup_vnd ?? 0)) > ignore || Math.abs(dEdit - d0) > ignore) && !fix.note;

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
      {d0 != null && d0 !== d && <span className="small"><b>Trước khi {fixVerb(fix)}: {diffText(d0).toUpperCase()}</b></span>}
      {/* SD06: khoản chi trước khi đếm, ghi bù sau */}
      {(fix.late || []).map((x) => <Link key={x.id} to={`/lich-su/expense/${x.id}`} className="xs" style={{ color: 'inherit', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
        <span>{x.name} {vnd(x.vnd)}: chi trước khi đếm, <b>{x.by || 'nhân viên'} ghi bù lúc {timeHM(x.at)}</b>{vnDay(x.at) !== vnDay(e.created_at) ? ` ngày ${ddmm(vnDay(x.at))}` : ''}{x.reason ? ` · lý do két thừa: ${x.reason}` : ''}</span><span className="muted">›</span>
      </Link>)}
      {/* SD34: khoản ghi sau mà chủ đã đổi thành trước khi kiểm; chạm mở màn sửa của khoản đó */}
      {!!fix.marks?.length && <span className="xs strong muted" style={{ letterSpacing: '.3px', marginTop: 2 }}>GHI SAU, TÍNH LÀ TRƯỚC KHI KIỂM</span>}
      {(fix.marks || []).map((m) => (
        <Link key={m.kind + m.id} to={timingPath(m.kind, m.id)!} className="row small" style={{ gap: 8, minHeight: 44, color: 'inherit', textDecoration: 'none', alignItems: 'center' }}>
          <span className="xs muted" style={{ width: 38, flex: 'none' }}>{timeHM(m.at)}</span>
          <span style={{ flex: 1, minWidth: 0 }}>{markLabel(m)}<br /><span className="xs" style={{ background: '#e6f2ea', color: 'var(--ink-brand)', borderRadius: 6, padding: '1px 6px' }}>{m.by || 'Chủ'} đổi lúc {whenText(m.marked_at, date)}</span></span>
          <b className="num" style={{ whiteSpace: 'nowrap' }}>{m.vnd > 0 ? '+' : '−'}{vnd(Math.abs(m.vnd)).replace(' đ', '')}</b><span className="muted">›</span>
        </Link>
      ))}
      {!!fix.marks?.length && <span className="xs muted">Đã nằm trong số lẽ ra ở trên, không cộng trừ vào két lần nữa.</span>}
      {fix.edits.map((x) => (
        <Link key={x.id} to={recordPath(x.kind, x.record_id)} className="xs" style={{ color: 'inherit', textDecoration: 'none', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
          <span>{x.cancel ? 'Đã hủy' : 'Đã sửa'} {KIND[x.kind]} {timeHM(x.orig_at)}: {x.cancel ? vnd(x.old_vnd) : `${vnd(x.old_vnd).replace(' đ', '')} → ${vnd(x.new_vnd)}`} · {ddmm(vnDay(x.at))} {timeHM(x.at)}{x.by ? ` · ${x.by}` : ''} · {x.reason}</span>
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

/** Tiền bù khi có phần bù dư vì nhớ khoản chi muộn (0206, SD12, SD14): bù lúc nào, đã trả lại chưa, bù thật bao nhiêu. */
export function TopupBack({ e, later, outletId, date, canManage, inBox }: { e: { cash_topup_vnd?: number | null; created_at: string; fix?: CashFix | null }; later: { id: string; created_at: string; topup_vnd?: number }[];
  outletId: string; date: string; canManage: boolean; /** Tiền lẽ ra đang có trong két, chỉ truyền khi chưa bàn giao */ inBox?: number | null }) {
  const f = e.fix;
  if (!f || (!f.due_vnd && !f.returns?.length)) return null;
  const row = (k: string, a: string, b: string) => <div key={k} className="row between small"><span>{a}</span><span className="num">{b}</span></div>;
  return (
    <div style={{ borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="xs strong muted" style={{ letterSpacing: '.3px' }}>TIỀN BÙ</span>
      {!!e.cash_topup_vnd && row('d', `${timeHM(e.created_at)} Nhân viên bù vào két`, `+${vnd(e.cash_topup_vnd)}`)}
      {later.map((h) => row(h.id, `${timeHM(h.created_at)} Nhân viên bù lúc bàn giao`, `+${vnd(h.topup_vnd || 0)}`))}
      {(f.returns || []).map((r) => row(r.at, `${timeHM(r.at)} ${r.source === 'till' ? `${r.by || 'Nhân viên'} lấy lại phần bù dư` : `${r.by || 'Chủ'} trả lại phần bù dư`}`, `−${vnd(r.vnd)}`))}
      {!!f.due_vnd && (canManage
        ? <Link to={`/tien-mat/tra-bu?o=${outletId}&d=${date}`} className="row between small strong" style={{ color: 'var(--warn)', minHeight: 40, textDecoration: 'none' }}><span>Chủ cần trả lại phần bù dư</span><span className="num">{vnd(f.due_vnd)} ›</span></Link>
        : <span className="small strong" style={{ color: 'var(--warn)' }}>Chủ cơ sở cần trả lại {vnd(f.due_vnd)} bù dư</span>)}
      {!f.due_vnd && <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}><b>Nhân viên bù thật</b><b className="num">{vnd((e.cash_topup_vnd || 0) + later.reduce((a, h) => a + (h.topup_vnd || 0), 0) - (f.returns || []).reduce((a, r) => a + r.vnd, 0))}</b></div>}
      {!!f.late?.length && <span className="xs muted">Bù dư vì ghi trễ khoản {f.late.map((x) => `${x.name} ${vnd(x.vnd)}`).join(', ')}</span>}
      {inBox != null && <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}><b>Trong két bây giờ lẽ ra</b><b className="num">{vnd(inBox)}</b></div>}
    </div>
  );
}
