import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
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
 * Lấy tiền khỏi két là nút chữ nhỏ ở góc trên, mở màn riêng TM11 (/tien-mat/lay); đang chọn bếp hoặc Cả chuỗi thì hỏi chi nhánh trước (Tùng 09:04).
 * Nhân viên mở /tien-mat (link cũ, thông báo) thì chuyển sang màn Giao tiền cho chủ.
 */
export default function CashHandover() {
  const { outlet, canManage, bump, viewIds, chain, scopeOutlets } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [ver, setVer] = useState(0);
  const [tab, setTab] = useState<'wait' | 'hist'>('wait');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState(false);

  const { data, loading } = useLoad(async () => (await fetchCashHandovers(null, vnToday(-60))).filter((r) => viewIds.includes(r.outlet_id)), [ver, viewIds.join(',')]);
  if (!outlet) return null;
  if (!canManage) return <Navigate to="/giao-tien-chu" replace />;

  const reload = () => { setVer((v) => v + 1); bump(); };
  const waiting = (data || []).filter((r) => isWaiting(r));
  const shops = scopeOutlets.filter((o) => o.model !== 'KITCHEN');
  const many = chain || outlet.model === 'KITCHEN';
  const take = () => { if (!many) nav(`/tien-mat/lay?cn=${outlet.id}`); else if (shops.length === 1) nav(`/tien-mat/lay?cn=${shops[0].id}`); else setPick(true); };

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
      <Header title="Tiền mặt" sub={`Nhận tiền nhân viên giao · ${chain ? 'Cả chuỗi' : outlet.name}`} back="/"
        right={shops.length > 0 ? <button type="button" className="small strong" onClick={take} style={{ background: 'none', border: 0, color: 'var(--ink-brand)', cursor: 'pointer', whiteSpace: 'nowrap', padding: 0 }}>Lấy tiền khỏi két ›</button> : undefined} />
      <main className="main no-nav">
        {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className={`chip ${tab === 'wait' ? 'on' : ''}`} onClick={() => setTab('wait')}>Chờ nhận {waiting.length || ''}</button>
          <button type="button" className={`chip ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Lịch sử</button>
          {tab === 'wait' && waiting.length > 0 && <span className="small muted num" style={{ marginLeft: 'auto' }}>{vnd(waiting.reduce((a, r) => a + r.declared_vnd, 0))}</span>}
        </div>
        {tab === 'wait' && (loading && !data ? <Loading /> : waiting.length === 0 ? (
          <Empty icon="coin" title="Không có tiền chờ nhận" text="Khi nhân viên báo giao tiền, phiếu hiện ở đây để bạn bấm nhận. Tự lấy tiền thì bấm Lấy tiền khỏi két ở góc trên." />
        ) : (
          <>
            <CashWaiting rows={waiting} variant="page" onDone={reload} />
            <span className="xs muted">Chỉ hiện phiếu nhân viên báo giao. Chủ tự lấy tiền khỏi két thì bấm Lấy tiền khỏi két ở góc trên.</span>
          </>
        ))}
        {tab === 'hist' && <OwnerCashHistory outletIds={viewIds} ver={ver} busy={busy} onUnreceive={unreceive} />}
      </main>

      {pick && (
        <>
          <div className="sheet-back" onClick={() => setPick(false)} />
          <div className="sheet" role="dialog" aria-label="Lấy tiền ở chi nhánh nào">
            <strong style={{ fontSize: 17 }}>Lấy tiền ở chi nhánh nào?</strong>
            <span className="small muted">Mỗi lần chỉ lấy ở một két.</span>
            {shops.map((o) => <button key={o.id} type="button" className="btn secondary block" onClick={() => nav(`/tien-mat/lay?cn=${o.id}`)}>{o.name}</button>)}
            <button type="button" className="btn secondary block" onClick={() => setPick(false)}>Hủy</button>
          </div>
        </>
      )}
    </div>
  );
}
