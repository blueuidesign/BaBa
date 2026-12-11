import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd } from '../lib/format';
import { STATE_LABEL, receivedOf, type CashHandover } from '../lib/cash';
import { MoneyInput, useToast } from './ui';

export type BoxInfo = { counted: number | null; at: string | null };

/**
 * Phần ghi số tiền chung của Giao tiền cho chủ (GH01) và Lấy tiền khỏi két (TM11), Tùng 11/12 08:48, 08:54, 09:04:
 * tiền trong két lấy từ lần ghi cuối ngày hôm nay, một ô số tiền, hai nút nhanh Để lại <mặc định> và Giao hết (Lấy hết),
 * dòng còn lại trong két cho ngày mai; Hủy là thoát màn, không ghi gì. Chưa ghi cuối ngày thì chặn, nhắc ghi cuối ngày trước.
 * Máy chủ vẫn nhận số để lại (keep_vnd = trong két − số giao), nên không đổi nghĩa cột cũ.
 */
export default function CashGiveForm({ outletId, box, keepDefault, today, mode, onDone, back }: {
  back: string; outletId: string; box: BoxInfo; keepDefault: number; today: CashHandover | null; mode: 'give' | 'take'; onDone: () => void;
}) {
  const nav = useNavigate();
  const toast = useToast();
  const [amount, setAmount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const take = mode === 'take';

  async function send(p: Record<string, unknown>, fn: string, done: string) {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc(fn, { p: { ...p, client_id: uuid() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return false; }
    toast.show(done);
    onDone();
    return true;
  }

  if (today) {
    // Hôm nay đã báo giao hoặc đã lấy: xem lại, báo nhầm thì hủy để ghi lại (chỉ khi chưa nhận)
    const r = receivedOf(today);
    return (
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="row between"><span>Tiền trong két (ghi cuối ngày)</span><span className="num">{vnd(today.box_vnd)}</span></div>
        <div className="row between"><span className="strong">{today.self_received ? 'Chủ lấy khỏi két' : 'Giao cho chủ'}</span><span className="num strong" style={{ fontSize: 20 }}>{vnd(today.declared_vnd)}</span></div>
        <div className="row between small"><span>Còn lại trong két cho ngày mai</span><span className="num">{vnd(today.keep_vnd)}</span></div>
        <span className="small strong" style={{ color: today.state === 'short' || today.state === 'over' ? 'var(--danger)' : r != null ? 'var(--ink-brand)' : 'var(--warn)' }}>
          {timeHM(today.created_at)} · {STATE_LABEL[today.state]}{r != null && r !== today.declared_vnd ? ` ${vnd(r)}` : ''}
        </span>
        {err && <span className="err">{err}</span>}
        {(today.state === 'pending' || today.state === 'unreceived' || today.state === 'skipped') && (
          <button className="btn secondary" disabled={busy} onClick={() => send({ handover_id: today.id }, 'fn_cancel_cash_handover', 'Đã hủy lần báo giao, có thể ghi lại')}>Báo nhầm, hủy để ghi lại</button>
        )}
      </section>
    );
  }

  if (box.counted == null) {
    // GH02 thay bằng lời nhắc (Tùng 11/12 09:04): ghi cuối ngày rồi mới giao tiền
    return (
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="strong">Ghi cuối ngày trước rồi {take ? 'lấy' : 'giao'} tiền</span>
        <span className="small muted">Hôm nay chưa ghi cuối ngày nên app chưa biết két còn bao nhiêu. Ghi cuối ngày và đếm tiền xong thì quay lại đây, app điền sẵn tiền trong két.</span>
        {!take && <button className="btn block" onClick={() => nav('/cuoi-ngay')}>Mở Ghi cuối ngày</button>}
        <button className="btn secondary block" onClick={() => nav(back)}>Hủy</button>
      </section>
    );
  }

  const inBox = box.counted;
  const keepQuick = Math.min(keepDefault, inBox);
  const value = amount == null ? inBox - keepQuick : amount === '' ? null : Number(amount);
  const left = value == null ? null : inBox - value;
  const bad = value != null && value > inBox;
  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row between"><span>Tiền trong két <span className="small muted">(ghi cuối ngày{box.at ? ` ${timeHM(box.at)}` : ''})</span></span><span className="num strong">{vnd(inBox)}</span></div>
      <span className="small strong">{take ? 'Số tiền lấy' : 'Số tiền muốn giao'}</span>
      <MoneyInput value={amount == null ? String(value) : amount} onChange={setAmount} label={take ? 'Số tiền lấy' : 'Số tiền muốn giao'} placeholder="Gõ số tiền" big />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className={`chip ${value === inBox - keepQuick ? 'on' : ''}`} onClick={() => setAmount(String(inBox - keepQuick))}>Để lại {vnd(keepDefault)}</button>
        <button type="button" className={`chip ${value === inBox ? 'on' : ''}`} onClick={() => setAmount(String(inBox))}>{take ? 'Lấy hết' : 'Giao hết'}</button>
      </div>
      <div className="row between small"><span>Còn lại trong két cho ngày mai</span><span className="num strong" style={bad ? { color: 'var(--danger)' } : undefined}>{left == null ? '–' : vnd(left)}</span></div>
      {bad && <span className="small" style={{ color: 'var(--danger)' }}>Số {take ? 'lấy' : 'giao'} nhiều hơn tiền trong két ({vnd(inBox)}). Sửa lại số tiền.</span>}
      <span className="xs muted">{take ? 'Bấm Lấy là tiền chuyển từ két sang chủ ngay, không cần ai xác nhận. Lần lấy nằm ở Lịch sử của màn Tiền mặt.' : 'Chủ nhận được thông báo và bấm nhận. Phiếu nằm ở Chờ nhận tới khi chủ nhận.'}</span>
      {err && <span className="err">{err}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn secondary" style={{ flex: 1 }} onClick={() => nav(back)}>Hủy</button>
        <button className="btn" style={{ flex: 1 }} disabled={busy || value == null || value <= 0 || bad}
          onClick={() => send({ outlet_id: outletId, keep_vnd: inBox - (value || 0) }, 'fn_declare_cash_handover', take ? `Đã ghi: chủ lấy ${vnd(value)} khỏi két` : `Đã báo giao ${vnd(value)} cho chủ`)}>
          {take ? 'Lấy' : 'Giao'} {vnd(value)}
        </button>
      </div>
    </section>
  );
}
