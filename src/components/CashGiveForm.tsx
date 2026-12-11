import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd } from '../lib/format';
import { MoneyInput, useToast } from './ui';

/** counted: số đếm lúc ghi cuối ngày hôm nay (null = chưa ghi); after: đã giao sau lúc ghi cuối ngày */
export type BoxInfo = { counted: number | null; at: string | null; after: number };

/**
 * Phần ghi số tiền của Giao tiền cho chủ (GH01, GH03, GH04; Tùng 11/12 08:48, 09:16, 09:22, 09:46, 09:51).
 * Chưa ghi cuối ngày: giao giữa ca, chỉ một ô số tiền; số này được trừ khi kiểm tiền cuối ngày. Giao nhiều lần trong ngày được.
 * Đã ghi cuối ngày: tiền trong két = số đếm trừ các lần đã giao sau đó; hai nút nhanh Để lại <mặc định> và Giao hết.
 * Chủ đứng bán tự giao cho mình: ghi đã nhận ngay, không cần xác nhận, màn hình nói rõ điều đó.
 * Hủy là thoát màn, không ghi gì.
 */
export default function CashGiveForm({ outletId, box, keepDefault, canManage, onDone, back }: {
  back: string; outletId: string; box: BoxInfo; keepDefault: number; canManage: boolean; onDone: () => void;
}) {
  const nav = useNavigate();
  const toast = useToast();
  const [amount, setAmount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const shift = box.counted == null;
  const inBox = shift ? 0 : Math.max(0, (box.counted || 0) - box.after);
  const keepQuick = Math.min(keepDefault, inBox);
  const value = amount == null ? (shift ? null : inBox - keepQuick) : amount === '' ? null : Number(amount);
  const left = shift || value == null ? null : inBox - value;
  const bad = !shift && value != null && value > inBox;

  async function send() {
    if (!value) return;
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc('fn_declare_cash_handover', { p: { outlet_id: outletId, client_id: uuid(), amount_vnd: value } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    toast.show(canManage ? `Đã ghi chủ tự giao ${vnd(value)}, không cần xác nhận` : `Đã báo giao ${vnd(value)} cho chủ`);
    setAmount(null);
    onDone();
  }

  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {shift ? <span className="xs muted">Chưa ghi cuối ngày: giao giữa ca. Số này được trừ khi kiểm tiền cuối ngày.</span>
        : <div className="row between"><span>Tiền trong két <span className="small muted">(ghi cuối ngày{box.at ? ` ${timeHM(box.at)}` : ''}{box.after ? `, đã giao ${vnd(box.after)}` : ''})</span></span><span className="num strong">{vnd(inBox)}</span></div>}
      {/* GH04 (Tùng 11/12 09:46): chủ tự giao cho chính mình thì không cần xác nhận */}
      {canManage && <div className="xs" style={{ background: '#eef4f0', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px' }}><strong>Bạn là chủ chi nhánh này.</strong> Tiền giao cho chính mình nên app ghi là đã nhận ngay, không cần ai xác nhận.</div>}
      <span className="small strong">Số tiền muốn giao</span>
      <MoneyInput value={amount == null ? (value == null ? '' : String(value)) : amount} onChange={setAmount} label="Số tiền muốn giao" placeholder="Gõ số tiền" big />
      {!shift && (
        <>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className={`chip ${value === inBox - keepQuick ? 'on' : ''}`} onClick={() => setAmount(String(inBox - keepQuick))}>Để lại {vnd(keepDefault)}</button>
            <button type="button" className={`chip ${value === inBox ? 'on' : ''}`} onClick={() => setAmount(String(inBox))}>Giao hết</button>
          </div>
          <div className="row between small"><span>Còn lại trong két cho ngày mai</span><span className="num strong" style={bad ? { color: 'var(--danger)' } : undefined}>{left == null ? '–' : vnd(left)}</span></div>
          {bad && <span className="small" style={{ color: 'var(--danger)' }}>Số giao nhiều hơn tiền trong két ({vnd(inBox)}). Sửa lại số tiền.</span>}
        </>
      )}
      {!canManage && <span className="xs muted">Chủ nhận được thông báo và bấm nhận. Phiếu nằm ở Chờ nhận tới khi chủ nhận.</span>}
      {err && <span className="err">{err}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn secondary" style={{ flex: 1 }} onClick={() => nav(back)}>Hủy</button>
        <button className="btn" style={{ flex: 1 }} disabled={busy || value == null || value <= 0 || bad} onClick={send}>Giao {value ? vnd(value) : ''}</button>
      </div>
    </section>
  );
}
