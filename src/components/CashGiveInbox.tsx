import { useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchCashGives, receiveCashGive, type CashGive } from '../lib/cashGive';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { MoneyInput, useToast } from './ui';

/**
 * Phiếu chủ giao tiền đang chờ nhận ở chi nhánh (thiết kế GT02, GT03; 0148): hiện ở Trang chủ như phiếu giao hàng.
 * Bấm vào: Đã nhận đủ, hoặc Nhận số khác (số thực nhận + lý do, chủ được báo).
 */
export default function CashGiveInbox() {
  const { outlet, bump } = useApp();
  const toast = useToast();
  const [ver, setVer] = useState(0);
  const [open, setOpen] = useState<CashGive | null>(null);
  const [other, setOther] = useState(false);
  const [got, setGot] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data } = useLoad(async (oid) => (await fetchCashGives(oid, vnToday(-7), vnToday())).filter((g) => g.state === 'pending' && g.outlet_id === oid), [ver]);
  if (!outlet || outlet.model === 'KITCHEN' || !data?.length) return null;

  const close = () => { setOpen(null); setOther(false); setGot(''); setReason(''); setErr(null); };
  async function receive(g: CashGive, amount?: number) {
    setBusy(true); setErr(null);
    const e = await receiveCashGive({ give_id: g.id, ...(amount != null ? { received_vnd: amount, reason } : {}) });
    setBusy(false);
    if (e) { setErr(e); return; }
    toast.show(amount != null && amount !== g.amount_vnd ? `Đã ghi nhận ${vnd(amount)}. Chủ được báo phần lệch.` : `Đã nhận ${vnd(g.amount_vnd)} tiền chủ giao.`);
    close(); setVer((v) => v + 1); bump();
  }
  const diff = got === '' || !open ? 0 : Number(got) - open.amount_vnd;

  return (
    <>
      {data.map((g) => (
        <button key={g.id} type="button" className="card" onClick={() => setOpen(g)}
          style={{ display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left', width: '100%', border: '2px solid var(--warn)', font: 'inherit', color: 'inherit' }}>
          <span style={{ fontSize: 20 }} aria-hidden>💵</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="strong" style={{ display: 'block' }}>Chủ giao {vnd(g.amount_vnd)}</span>
            <span className="xs muted">{g.by || 'Chủ'} · {g.business_date === vnToday() ? timeHM(g.created_at) : ddmm(g.business_date)}{g.note ? ` · ${g.note}` : ''}</span>
          </span>
          <span className="xs strong" style={{ color: 'var(--warn)', whiteSpace: 'nowrap' }}>Chờ nhận</span>
        </button>
      ))}
      {open && (
        <>
          <div className="sheet-back" onClick={close} />
          <div className="sheet" role="dialog" aria-label="Nhận tiền chủ giao">
            <strong style={{ fontSize: 17 }}>{other ? 'Nhận số khác' : 'Nhận tiền chủ giao'}</strong>
            <span className="small muted">{open.by || 'Chủ'} giao lúc {timeHM(open.created_at)}{open.note ? ` · ghi chú: ${open.note}` : ''}</span>
            <div className="row between"><span className="strong">Số tiền chủ ghi</span><span className="num strong">{vnd(open.amount_vnd)}</span></div>
            {!other ? (
              <>
                <span className="small muted">Đếm số tiền vừa nhận. Đủ thì bấm Đã nhận đủ. Khác số thì bấm Nhận số khác, gõ số thực nhận và lý do; chủ được báo.</span>
                <button type="button" className="small strong" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--ink-brand)', textAlign: 'left' }} onClick={() => setOther(true)}>Nhận số khác ›</button>
                <span className="xs muted">Số này tính vào két hôm nay. Nhận trước lúc đếm két đầu ca thì đếm gộp luôn vào két.</span>
              </>
            ) : (
              <>
                <span className="small strong">Số thực nhận</span>
                <MoneyInput value={got} onChange={(v) => { setGot(v); setErr(null); }} label="Số thực nhận" big />
                {got !== '' && diff !== 0 && <div className="row between"><strong>Lệch</strong><strong className="num" style={{ color: 'var(--danger)' }}>{diff < 0 ? 'Thiếu' : 'Thừa'} {vnd(Math.abs(diff))}</strong></div>}
                <label className="field"><span className="small strong">Lý do (bắt buộc)</span>
                  <textarea rows={2} value={reason} placeholder="vd: thiếu 1 tờ 10k" onChange={(e) => setReason(e.target.value)} /></label>
              </>
            )}
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => (other ? setOther(false) : close())}>{other ? 'Quay lại' : 'Để sau'}</button>
              {other
                ? <button className="btn" style={{ flex: 1 }} disabled={busy || got === '' || (diff !== 0 && !reason.trim())} onClick={() => receive(open, Number(got))}>Xác nhận {got !== '' ? vnd(Number(got)) : ''}</button>
                : <button className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => receive(open)}>Đã nhận đủ</button>}
            </div>
          </div>
        </>
      )}
    </>
  );
}
