import { useState } from 'react';
import { useApp } from '../lib/app';
import { errorText, supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, uuid, vnd, vnToday } from '../lib/format';
import CashToOwner from './CashToOwner';
import OwnerCashHistory from '../components/OwnerCashHistory';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import { fetchCashHandovers, isWaiting, type CashHandover as Row } from '../lib/cash';

/**
 * Lịch sử tiền mặt của chủ (TM26, Tùng 11/12 11:23; trước đây màn Tiền mặt TM10, TM12; Tùng 11/12 08:54, 08:58, 08:59): chỉ để nhận tiền nhân viên giao (Chờ nhận, Lịch sử).
 * Không có hàng chip chi nhánh: theo cơ sở đang chọn ở đầu app (bếp thì gồm các chi nhánh của bếp).
 * Bỏ Lấy tiền khỏi két (Tùng 11/12 09:51, 10:08): chủ đứng bán thì dùng Giao tiền cho chủ, không cần xác nhận.
 * Nhân viên mở /tien-mat (link cũ, thông báo) thì chuyển sang màn Giao tiền cho chủ.
 */
export default function CashHandover() {
  const { outlet, canManage, bump, viewIds, chain } = useApp();
  const toast = useToast();
  const [ver, setVer] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data, loading } = useLoad(async () => (await fetchCashHandovers(null, vnToday(-60))).filter((r) => viewIds.includes(r.outlet_id)), [ver, viewIds.join(',')]);
  if (!outlet) return null;
  if (!canManage) return <CashToOwner history />;

  const reload = () => { setVer((v) => v + 1); bump(); };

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
      <Header title="Lịch sử tiền mặt" sub={chain ? 'Cả chuỗi' : outlet.name} back="/tien-mat" />
      <main className="main no-nav">
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        {<OwnerCashHistory outletIds={viewIds} ver={ver} busy={busy} onUnreceive={unreceive} />}
      </main>

    </div>
  );
}
