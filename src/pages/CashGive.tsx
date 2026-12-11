import { useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchOrgSettings } from '../lib/settings';
import { cancelCashGive, fetchCashGives, GIVE_STATE, postCashGive, type CashGive } from '../lib/cashGive';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { Header, Loading, MoneyInput, confirmDialog, reasonDialog, useToast } from '../components/ui';

const plain: React.CSSProperties = { background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' };
const QUICK = [500000, 200000, 100000, 50000, 20000, 10000];
const tone = (s: CashGive['state']) => (s === 'pending' ? 'var(--warn)' : s === 'short' || s === 'over' ? 'var(--danger)' : s === 'cancelled' ? 'var(--ink-muted)' : 'var(--ink-brand)');

/** Dòng một phiếu giao tiền, dùng ở màn chủ và lịch sử */
export function GiveRow({ g, showOutlet, onCancel }: { g: CashGive; showOutlet?: boolean; onCancel?: (g: CashGive) => void }) {
  const today = vnToday();
  const st = g.state === 'short' || g.state === 'over' ? `${GIVE_STATE[g.state]} ${vnd(Math.abs(g.amount_vnd - (g.received_vnd || 0)))}` : GIVE_STATE[g.state];
  return (
    <div style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
      <div className="row between"><span>{showOutlet ? `${g.outlet} · ` : ''}{g.business_date === today ? timeHM(g.created_at) : ddmm(g.business_date)}{' '}
        <span className="xs strong" style={{ color: tone(g.state) }}>{st}</span></span><strong className="num">{vnd(g.amount_vnd)}</strong></div>
      <span className="xs muted">{g.by || 'Chủ'}{g.note ? ` · ${g.note}` : ''}{g.received_at ? ` · nhận ${timeHM(g.received_at)}` : ''}{g.reason ? ` · lý do: ${g.reason}` : ''}</span>
      {onCancel && g.can_cancel && <button type="button" className="xs strong" style={{ ...plain, color: 'var(--danger)', marginLeft: 8 }} onClick={() => onCancel(g)}>Hủy</button>}
    </div>
  );
}

/**
 * Giao tiền mặt (thiết kế GT01; 0148; Tùng 10/12 20:26): chủ ở bếp chính giao cho các chi nhánh của bếp,
 * chủ chi nhánh giao cho chính chi nhánh đó. Nhân viên xác nhận ở Trang chủ.
 */
export default function CashGivePage() {
  const { outlet, canManage, bump } = useApp();
  const toast = useToast();
  const today = vnToday();
  const [hist, setHist] = useState(false);
  const [to, setTo] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const { data, loading } = useLoad(async (oid) => {
    const [s, gives] = await Promise.all([fetchOrgSettings(oid).catch(() => null), fetchCashGives(oid, hist ? vnToday(-60) : today, today)]);
    const branches = outlet?.model === 'KITCHEN' ? (s?.outlets || []).filter((o) => o.kitchen_id === oid && o.model !== 'KITCHEN') : outlet ? [{ id: outlet.id, name: outlet.name }] : [];
    return { branches, gives };
  }, [ver, hist]);
  if (!outlet) return null;
  const target = to || data?.branches[0]?.id || null;
  const tname = data?.branches.find((b) => b.id === target)?.name || '';

  async function give() {
    if (!target || !Number(amount)) { setErr('Chọn chi nhánh và gõ số tiền giao.'); return; }
    if (!(await confirmDialog({ title: `Giao ${vnd(Number(amount))} cho ${tname}?`, text: 'Nhân viên chi nhánh sẽ nhận thông báo và xác nhận trên app. Số này tính vào két hôm nay của chi nhánh.', ok: 'Giao tiền' }))) return;
    setBusy(true); setErr(null);
    const e = await postCashGive({ outlet_id: target, from_outlet: outlet!.model === 'KITCHEN' ? outlet!.id : null, amount_vnd: Number(amount), note });
    setBusy(false);
    if (e) { setErr(e); return; }
    toast.show(`Đã giao ${vnd(Number(amount))} cho ${tname}. Chờ nhân viên xác nhận.`);
    setAmount(''); setNote(''); setVer((v) => v + 1); bump();
  }
  async function cancel(g: CashGive) {
    const r = await reasonDialog({ title: `Hủy phiếu giao ${vnd(g.amount_vnd)}?`, text: 'Phiếu chưa được nhận nên hủy được. Số này không còn tính vào két.', ok: 'Hủy phiếu', danger: true, reason: { label: 'Lý do hủy', placeholder: 'vd: giao nhầm chi nhánh', required: true } });
    if (!r) return;
    const e = await cancelCashGive({ give_id: g.id, reason: r });
    if (e) { toast.show(e); return; }
    toast.show('Đã hủy phiếu giao tiền.'); setVer((v) => v + 1); bump();
  }

  return (
    <div className="screen">
      <Header title="Giao tiền cho chi nhánh" sub={`${outlet.name} · ${ddmm(today)}`} back="/tien-mat" right={<button type="button" className="small strong" style={{ ...plain, color: 'var(--ink-brand)' }} onClick={() => setHist((h) => !h)}>{hist ? 'Hôm nay' : 'Lịch sử'}</button>} />
      <main className="main with-bar">
        {!canManage ? <p className="muted">Chỉ chủ cơ sở giao tiền cho chi nhánh. Tiền chủ giao cho bạn hiện ở Trang chủ để xác nhận.</p> : loading && !data ? <Loading /> : (
          <>
            {!hist && (
              <>
                <section className="card"><span className="small muted">Chủ đưa tiền cho chi nhánh (tiền lẻ, tiền thối). Nhân viên nhận và xác nhận trên app, số này tính vào két của chi nhánh ngày hôm nay.</span></section>
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong>Giao cho chi nhánh</strong>
                  {data?.branches.length ? (
                    <div className="chips wrap">{data.branches.map((b) => <button key={b.id} type="button" className={`chip ${target === b.id ? 'on' : ''}`} onClick={() => setTo(b.id)}>{b.name}</button>)}</div>
                  ) : <span className="small muted">Bếp này chưa có chi nhánh nào. Admin gắn chi nhánh vào bếp ở Thiết lập.</span>}
                  <span className="small strong">Số tiền giao</span>
                  <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErr(null); }} label="Số tiền giao" big placeholder="Gõ số tiền" />
                  <div className="chips wrap">
                    {QUICK.map((q) => <button type="button" key={q} className="chip action" style={{ minHeight: 34, fontSize: 13, padding: '0 10px' }} onClick={() => setAmount(String(Number(amount || 0) + q))}>+{q / 1000}k</button>)}
                    {amount && <button type="button" className="chip action" style={{ minHeight: 34, fontSize: 13, padding: '0 10px' }} onClick={() => setAmount('')}>Xóa</button>}
                  </div>
                  <label className="input-wrap"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú, vd: tiền lẻ để thối" aria-label="Ghi chú" maxLength={120} /></label>
                </section>
              </>
            )}
            <section className="card">
              <strong>{hist ? 'Lịch sử 60 ngày' : 'Hôm nay'}</strong>
              {data?.gives.length ? data.gives.map((g) => <GiveRow key={g.id} g={g} showOutlet={(data?.branches.length || 0) > 1 || hist} onCancel={cancel} />)
                : <div className="small muted" style={{ paddingTop: 6 }}>{hist ? 'Chưa giao tiền lần nào.' : 'Hôm nay chưa giao tiền cho chi nhánh nào.'}</div>}
              <div className="xs muted" style={{ paddingTop: 6 }}>Chờ nhận thì hủy được, phải ghi lý do. Đã nhận thì không sửa; sai thì giao phiếu mới.</div>
            </section>
          </>
        )}
      </main>
      {canManage && !hist && (
        <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy || !target} onClick={give}>{Number(amount) ? `Giao ${vnd(Number(amount))} cho ${tname}` : 'Giao tiền'}</button>
        </div>
      )}
    </div>
  );
}
