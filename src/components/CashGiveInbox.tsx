import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchCashGives, receiveCashGive, type CashGive } from '../lib/cashGive';
import { ddmm, timeHM, vnd, vnToday } from '../lib/format';
import { useToast } from './ui';

/**
 * Tiền chủ giao đang chờ nhân viên xác nhận (thiết kế GT02, TM20, TM22; 0148): dòng riêng ở Trang chủ và màn Tiền mặt.
 * Hai nút: Đã nhận đủ (bấm là xong), Nhận số khác mở màn chi tiết, bắt buộc lý do (Tùng 11/12 11:29).
 */
export default function CashGiveInbox({ onDone, rows }: { onDone?: () => void; /** Trang chủ đã có sẵn số liệu (0237) thì đưa vào, khỏi tải lại */ rows?: CashGive[] }) {
  const { outlet, bump } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [ver, setVer] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data } = useLoad(async (oid) => (rows ?? await fetchCashGives(oid, vnToday(-7), vnToday())).filter((g) => g.state === 'pending' && g.outlet_id === oid), [ver, rows]);
  if (!outlet || outlet.model === 'KITCHEN' || !data?.length) return null;

  async function receive(g: CashGive) {
    setBusy(true); setErr(null);
    const e = await receiveCashGive({ give_id: g.id });
    setBusy(false);
    if (e) { setErr(e); return; }
    toast.show(`Đã nhận ${vnd(g.amount_vnd)} tiền chủ giao.`);
    setVer((v) => v + 1); bump(); onDone?.();
  }

  return (
    <>
      {data.map((g) => (
        <section key={g.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="row between"><span className="strong">Chủ giao tiền · chờ bạn xác nhận</span><span className="num strong">{vnd(g.amount_vnd)}</span></div>
          <span className="xs muted">{g.by || 'Chủ'} · {g.business_date === vnToday() ? timeHM(g.created_at) : ddmm(g.business_date)}{g.note ? ` · ${g.note}` : ''}</span>
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
              <button className="btn secondary" style={{ flex: 1, minHeight: 38 }} disabled={busy} onClick={() => nav(`/tien-mat/nhan/cg/${g.id}`)}>Nhận số khác</button>
              <button className="btn" style={{ flex: 1, minHeight: 38 }} disabled={busy} onClick={() => receive(g)}>Đã nhận đủ</button>
          </div>
          {err && <span className="err">{err}</span>}
        </section>
      ))}
    </>
  );
}
