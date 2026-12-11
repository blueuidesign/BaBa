import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, uuid, vnd, vnToday } from '../lib/format';
import CashWaiting from '../components/CashWaiting';
import OwnerCashHistory from '../components/OwnerCashHistory';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import { fetchCashHandovers, isWaiting, type CashHandover as Row } from '../lib/cash';

/**
 * Tiền mặt của chủ (thiết kế TM10, TM12; Tùng 11/12 08:54, 08:58, 08:59): chỉ để nhận tiền nhân viên giao (Chờ nhận, Lịch sử).
 * Không có hàng chip chi nhánh: theo cơ sở đang chọn ở đầu app (bếp thì gồm các chi nhánh của bếp).
 * Bỏ Lấy tiền khỏi két (Tùng 11/12 09:51, 10:08): chủ đứng bán thì dùng Giao tiền cho chủ, không cần xác nhận.
 * Nhân viên mở /tien-mat (link cũ, thông báo) thì chuyển sang màn Giao tiền cho chủ.
 */
export default function CashHandover() {
  const { outlet, canManage, bump, viewIds, chain } = useApp();
  const toast = useToast();
  const [ver, setVer] = useState(0);
  const [tab, setTab] = useState<'wait' | 'hist'>('wait');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data, loading } = useLoad(async () => (await fetchCashHandovers(null, vnToday(-60))).filter((r) => viewIds.includes(r.outlet_id)), [ver, viewIds.join(',')]);
  if (!outlet) return null;
  if (!canManage) return <Navigate to="/giao-tien-chu" replace />;

  const reload = () => { setVer((v) => v + 1); bump(); };
  const waiting = (data || []).filter((r) => isWaiting(r));

  async function unreceive(h: Row) {
    const reason = await reasonDialog({ title: 'Đổi thành chưa nhận?', text: `${h.outlet_name} · ${ddmm(h.business_date)} · ${vnd(h.declared_vnd)}. Lần bấm trước vẫn nằm trong lịch sử.`,
      ok: 'Đổi', cancel: 'Hủy', reason: { label: 'Lý do (bắt buộc)', placeholder: 'Ví dụ: bấm nhầm, đếm lại thấy thiếu', required: true } });
    if (!reason) return;
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc('fn_unreceive_cash_handover', { p: { handover_id: h.id, reason, client_id: uuid() } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    toast.show('Đã đổi thành chưa nhận');
    reload();
  }

  return (
    <div className="screen">
      <Header title="Tiền mặt" sub={`Nhận tiền nhân viên giao · ${chain ? 'Cả chuỗi' : outlet.name}`} back="/" />
      <main className="main no-nav">
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className={`chip ${tab === 'wait' ? 'on' : ''}`} onClick={() => setTab('wait')}>Chờ nhận {waiting.length || ''}</button>
          <button type="button" className={`chip ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Lịch sử</button>
          {tab === 'wait' && waiting.length > 0 && <span className="small muted num" style={{ marginLeft: 'auto' }}>{vnd(waiting.reduce((a, r) => a + r.declared_vnd, 0))}</span>}
        </div>
        {tab === 'wait' && (loading && !data ? <Loading /> : waiting.length === 0 ? (
          <Empty icon="coin" title="Không có tiền chờ nhận" text="Khi nhân viên báo giao tiền, phiếu hiện ở đây để bạn bấm nhận." />
        ) : (
          <CashWaiting rows={waiting} variant="page" onDone={reload} />
        ))}
        {tab === 'hist' && <OwnerCashHistory outletIds={viewIds} ver={ver} busy={busy} onUnreceive={unreceive} />}
      </main>

    </div>
  );
}
