import { useState } from 'react';
import { Link } from 'react-router-dom';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd } from '../lib/format';
import { STATE_LABEL, handbackText, type CashHandover } from '../lib/cash';
import { MoneyInput, confirmDialog, useToast } from './ui';

/**
 * Đầu bước Kiểm tiền: Tiền đã giao chủ hôm nay (từ 0155 chỉ hiện danh sách khi đã có lần giao; nút thêm luôn có, Tùng 11/12 10:42) (thiết kế KT05–KT09; Tùng 11/12 09:31, 09:37, 09:46, 09:47, 09:51).
 * App hiện sẵn mọi lần đã ghi (giao trong ca, sau lúc đếm két đầu ca), không cần nhập lại.
 * Thêm lần giao: đã đưa rồi mà quên ghi, hoặc giao ngay bây giờ. Số trùng một lần đã ghi thì hỏi lại (KT07);
 * lớn hơn tiền lẽ ra đang có trong hộp thì không cho ghi (KT08). Người ghi hủy được lần của mình khi chủ chưa nhận.
 */
export default function ShiftHandovers({ outletId, date, rows, maxVnd, canManage, me, editing, add, setAdd, onDone }: {
  outletId: string; date: string; rows: CashHandover[]; maxVnd: number; canManage: boolean; me: string | undefined; editing: boolean;
  add: boolean; setAdd: (v: boolean) => void; onDone: () => void;
}) {
  const toast = useToast();
  const [late, setLate] = useState(true);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const total = rows.reduce((a, h) => a + h.declared_vnd, 0);
  const n = Number(amount) || 0;
  const tooBig = amount !== '' && n > maxVnd;

  function close() { setAdd(false); setAmount(''); setNote(''); setLate(true); setErr(null); }

  async function save() {
    if (!n) { setErr('Gõ số tiền giao, lớn hơn 0.'); return; }
    if (tooBig) return;
    const same = rows.find((h) => h.declared_vnd === n);
    if (same && !(await confirmDialog({ title: 'Lần này đã ghi rồi?', text: `Hôm nay đã có lần giao ${vnd(n)} lúc ${timeHM(same.created_at)} (${same.created_by_name || 'không rõ'}). Nếu là cùng một lần thì bỏ qua, vì ghi hai lần sẽ làm két bị báo thừa.`, ok: 'Lần khác, ghi', cancel: 'Cùng lần, bỏ qua' }))) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('fn_declare_cash_handover', { p: { outlet_id: outletId, client_id: uuid(), business_date: date, amount_vnd: n, late, note: note.trim() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    toast.show(canManage ? `Đã ghi chủ tự giao ${vnd(n)}, không cần xác nhận` : `Đã ghi giao chủ ${vnd(n)}, chờ chủ nhận`);
    close(); onDone();
  }

  async function cancel(h: CashHandover) {
    if (!(await confirmDialog({ title: 'Hủy lần giao này?', text: `Lần giao ${vnd(h.declared_vnd)} lúc ${timeHM(h.created_at)} sẽ bị hủy, app tính lại số lẽ ra trong hộp.`, ok: 'Hủy lần giao', cancel: 'Giữ', danger: true }))) return;
    const { error } = await supabase.rpc('fn_cancel_cash_handover', { p: { handover_id: h.id, client_id: uuid(), reason: 'Ghi nhầm ở bước Kiểm tiền' } });
    if (error) { toast.show(errorText(error)); return; }
    toast.show('Đã hủy lần giao'); onDone();
  }

  const status = (h: CashHandover) => (h.self_received ? 'Chủ tự giao cho mình · đã nhận, không cần xác nhận' : STATE_LABEL[h.state]);
  const waiting = (h: CashHandover) => h.state === 'pending' || h.state === 'unreceived';

  return (
    <>
      {/* KT10, KT11 (Tùng 11/12 10:35, 10:42): chưa có lần giao thì không hiện danh sách, chỉ giữ nút thêm phòng khi đã giao mà quên ghi */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {rows.length > 0 && (
          <>
            <div className="h2">Tiền đã giao chủ hôm nay</div>
            <span className="xs muted">App tự hiện mọi lần đã ghi trong ngày, kể cả lần chủ tự giao cho mình. Không cần nhập lại.</span>
            {rows.map((h) => (
              <div key={h.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="row between"><span className="small strong">{timeHM(h.created_at)} · {h.self_received ? `${h.created_by_name || 'Chủ'} (chủ)` : h.created_by_name || 'Nhân viên'} {h.handback ? 'bàn giao' : 'giao'}</span><span className="num strong">{vnd(h.declared_vnd)}</span></div>
                {handbackText(h) && <span className="xs muted" style={{ display: 'block' }}>{handbackText(h)}, chủ giữ {vnd(h.declared_vnd)}</span>}
                <div className="row between">
                  <span className="xs" style={{ color: waiting(h) ? 'var(--warn)' : 'var(--muted)' }}>{status(h)}{h.recorded_late ? ' · ghi lúc kiểm tiền' : ''}{h.note ? ` · ${h.note}` : ''}</span>
                  {waiting(h) && (h.created_by === me || canManage) && <button type="button" className="xs strong" style={{ background: 'none', border: 0, color: 'var(--danger)', cursor: 'pointer' }} onClick={() => cancel(h)}>Ghi nhầm? Hủy</button>}
                </div>
              </div>
            ))}
            <div className="row between" style={{ paddingTop: 4 }}><strong>Tổng chủ giữ</strong><strong className="num">{vnd(total)}</strong></div>
          </>
        )}
        {editing ? (
          <span className="xs muted" style={{ marginTop: rows.length ? 6 : 0 }}>Đang sửa báo cáo nên không thêm lần giao ở đây. Giao thêm thì dùng Bàn giao tiền ở Trang chủ.</span>
        ) : (
          <>
            <span className="small strong" style={{ marginTop: rows.length ? 8 : 0 }}>{rows.length ? 'Còn lần nào chưa có ở trên?' : 'Đã đưa tiền cho chủ mà chưa ghi?'}</span>
            <span className="xs muted">Chỉ bấm khi đã đưa tiền cho chủ mà chưa ghi, hoặc muốn giao ngay bây giờ.{rows.length ? ' Lần nào đã có ở trên thì không nhập lại.' : ''}</span>
            <button type="button" className="btn secondary block" style={{ marginTop: 6 }} onClick={() => setAdd(true)}>+ Thêm lần giao</button>
          </>
        )}
      </section>

      {add && (
        <>
          <div className="sheet-back" onClick={close} />
          <div className="sheet" role="dialog" aria-label="Thêm lần giao tiền cho chủ">
            <strong style={{ fontSize: 17 }}>Thêm lần giao tiền cho chủ</strong>
            {rows.length > 0 && <span className="xs muted">Đã có {rows.length} lần giao hôm nay ({vnd(total)}). Lần đó có trong danh sách thì không cần thêm.</span>}
            {/* Tùng 09:37, 09:47: cho người ghi biết có thể ghi cuối ngày xong rồi mới giao */}
            <div className="xs" style={{ background: '#eef4f0', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px' }}>
              Bạn cũng không nhất thiết phải giao ngay bây giờ. Có thể ghi cuối ngày xong rồi mới giao, bằng bước <strong>Bàn giao tiền</strong> ở <Link to="/" style={{ color: 'var(--ink-brand)' }}>Trang chủ</Link>.
            </div>
            {/* GH04 (Tùng 09:46): chủ tự giao cho mình thì ghi đã nhận ngay */}
            {canManage && <div className="xs" style={{ background: '#eef4f0', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px' }}><strong>Bạn là chủ chi nhánh này.</strong> Tiền giao cho chính mình nên app ghi là đã nhận ngay, không cần ai xác nhận.</div>}
            <span className="small strong">Tiền này đã đưa cho chủ chưa?</span>
            {([[true, 'Đã đưa rồi, giờ mới ghi', 'Tiền đã ra khỏi hộp từ trước, chỉ là quên ghi.'], [false, 'Giao bây giờ', 'Lấy tiền ra đưa chủ trước, rồi mới đếm số còn lại trong hộp.']] as const).map(([v, t, s]) => (
              <button key={t} type="button" onClick={() => setLate(v)} style={{ textAlign: 'left', display: 'flex', gap: 9, padding: '9px 11px', borderRadius: 12, background: '#fff', cursor: 'pointer',
                border: `1.5px solid ${late === v ? 'var(--ink-brand)' : 'var(--border)'}` }}>
                <span aria-hidden style={{ width: 16, height: 16, borderRadius: '50%', flexShrink: 0, marginTop: 2, boxSizing: 'border-box', border: `2px solid ${late === v ? 'var(--ink-brand)' : '#bbb'}`, background: late === v ? 'var(--ink-brand)' : undefined, boxShadow: late === v ? 'inset 0 0 0 3px #fff' : undefined }} />
                <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small strong">{t}</span><span className="xs muted">{s}</span></span>
              </button>
            ))}
            <span className="small strong">Số tiền</span>
            <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErr(null); }} label="Số tiền giao" big />
            {tooBig && <span className="xs" style={{ color: 'var(--danger)' }}>Số này lớn hơn tiền lẽ ra đang có trong hộp ({vnd(Math.max(0, maxVnd))}). Kiểm tra lại số tiền, hoặc ghi lần giao trước đó nếu còn thiếu.</span>}
            <label className="input-wrap"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (không bắt buộc), vd: đưa chị Hà lúc trưa" aria-label="Ghi chú lần giao" maxLength={120} /></label>
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={close}>Hủy</button>
              <button className="btn" style={{ flex: 1 }} disabled={busy || !n || tooBig} onClick={save}>Ghi lần giao</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
