import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText, supabase } from '../lib/supabase';
import { uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import { fetchKet } from '../lib/ket';
import { Header, Loading, MoneyInput, confirmDialog, useToast } from '../components/ui';

/**
 * Giao tiền cho chủ, một chiều (thiết kế TM31; Tùng 11/12 11:35, 11:37): nhân viên đưa chủ một phần tiền giữa ca,
 * không có phần chủ đưa lại; chủ xác nhận trên app. Cùng cách ghi với Thêm lần giao ở Kiểm tiền (0154).
 */
export default function CashToOwnerOneWay() {
  const { outlet, canManage, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const today = vnToday();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, loading } = useLoad((oid) => fetchKet(oid, today), []);
  if (!outlet) return null;
  const n = amount === '' ? 0 : Number(amount);
  const left = data ? data.total - n : null;

  async function send() {
    if (!n || !data) return;
    if (n > data.total && !(await confirmDialog({ title: 'Nhiều hơn tiền trong két', text: `Két lẽ ra còn ${vnd(data.total)}, bạn đang giao ${vnd(n)}. Kiểm lại số tiền trước khi giao.`, ok: 'Vẫn giao', cancel: 'Sửa lại' }))) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('fn_declare_cash_handover', { p: { outlet_id: outlet!.id, client_id: uuid(), business_date: today, amount_vnd: n, late: false, note: note.trim() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    toast.show(canManage ? `Đã ghi giao ${vnd(n)}` : `Đã giao ${vnd(n)}, chờ chủ nhận`);
    bump();
    nav('/tien-mat');
  }

  return (
    <div className="screen">
      <Header title="Giao tiền cho chủ" sub={`${outlet.name} · ${weekdayLabel(today)}`} back="/tien-mat" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !data ? null : (
          <>
            <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
              <div className="xs strong muted" style={{ letterSpacing: 0.3 }}>TRONG KÉT CÒN</div>
              <span className="num" style={{ fontSize: 22, fontWeight: 700, lineHeight: '30px' }}>{vnd(data.total)}</span>
            </section>
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="small strong">Số tiền đưa chủ</span>
              <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErr(null); }} label="Số tiền đưa chủ" placeholder="Gõ số tiền" big />
              <span className="xs muted">Chủ nhận được thông báo và bấm xác nhận.{n > 0 && left != null ? ` Trong két còn ${vnd(Math.max(0, left))} sau lần này.` : ''}</span>
              {n > data.total && <span className="xs" style={{ color: 'var(--danger)' }}>Nhiều hơn tiền lẽ ra còn trong két ({vnd(data.total)}).</span>}
              <label className="field"><span className="small strong">Ghi chú (không bắt buộc)</span>
                <textarea rows={2} value={note} placeholder="Ví dụ: chủ ghé lấy bớt tiền" onChange={(e) => setNote(e.target.value)} /></label>
              {err && <span className="err">{err}</span>}
            </section>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => nav('/tien-mat')}>Hủy</button>
              <button className="btn" style={{ flex: 1 }} disabled={busy || !n} onClick={send}>Giao tiền</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
