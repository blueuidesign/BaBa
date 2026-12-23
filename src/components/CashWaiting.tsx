import { useState } from 'react';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd } from '../lib/format';
import type { CashHandover } from '../lib/cash';
import { handShortText } from '../lib/topup';
import { useNavigate } from 'react-router-dom';
import { Icon, useToast } from './ui';

/**
 * Phiếu nhân viên báo giao tiền đang chờ chủ nhận (thiết kế CH01, TM10; Tùng 11/12 08:51, 08:54).
 * Mỗi phiếu có 2 nút: Nhận đủ (bấm là xong) và Số khác (gõ số thực nhận kèm ghi chú).
 * home = thẻ viền cam trên Trang chủ của chủ, ngay dưới Cần xử lý; page = danh sách ở tab Chờ nhận của màn Tiền mặt.
 */
export default function CashWaiting({ rows, variant, onDone }: { rows: CashHandover[]; variant: 'home' | 'page'; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNavigate();

  async function confirm(h: CashHandover) {
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc('fn_confirm_cash_handover', { p: { handover_id: h.id, client_id: uuid(), } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return false; }
    toast.show(`Đã nhận đủ ${vnd(h.declared_vnd)}`);
    onDone();
    return true;
  }
  const who = (h: CashHandover) => h.created_by_name || 'Nhân viên';
  const buttons = (h: CashHandover) => (
    <div className="row" style={{ gap: 8, marginTop: 6 }}>
      <button className="btn secondary" style={{ flex: 1, minHeight: 38 }} disabled={busy} onClick={() => nav(`/tien-mat/nhan/bg/${h.id}`)}>Nhận số khác</button>
      <button className="btn" style={{ flex: 1, minHeight: 38 }} disabled={busy} onClick={() => confirm(h)}>Đã nhận đủ</button>
    </div>
  );
  const total = rows.reduce((a, h) => a + h.declared_vnd, 0);

  return (
    <>
      {variant === 'home' ? (
        <section className="card" style={{ border: '1.5px solid var(--warn)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <span className="ico-box" style={{ background: '#fff1e0', color: 'var(--warn)', flexShrink: 0 }}><Icon name="coin" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="strong">Nhân viên giao tiền · chờ bạn nhận</span>
              <span className="small muted">{rows.length} phiếu · {vnd(total)}</span>
            </span>
          </div>
          {err && <span className="err">{err}</span>}
          {rows.map((h) => (
            <div key={h.id} style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div className="row between"><span className="num strong" style={{ fontSize: 17 }}>{vnd(h.declared_vnd)}</span></div>
              <span className="small muted">{who(h)}{h.handback ? ' bàn giao' : ''} · {h.outlet_name} · {timeHM(h.created_at)}</span>
              {h.handback && <HandbackRows h={h} />}
              {h.state === 'unreceived' && <span className="xs" style={{ display: 'block', color: 'var(--warn)' }}>Đã đổi thành chưa nhận: {h.events[h.events.length - 1]?.note}</span>}
              {buttons(h)}
            </div>
          ))}
        </section>
      ) : (
        <>
          {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
          {rows.map((h) => (
            <section key={h.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="row between">
                <span className="strong">{h.outlet_name} · {timeHM(h.created_at)}</span>
                <span className="num strong" style={{ fontSize: 18 }}>{vnd(h.declared_vnd)}</span>
              </div>
              {h.handback ? <><span className="small muted">{who(h)} bàn giao</span>{h.handback && <HandbackRows h={h} />}</>
                : <span className="small muted">{who(h)} báo giao{h.in_shift ? ' giữa ca' : `, để lại ${vnd(h.keep_vnd)} trong két`}</span>}
              {h.state === 'unreceived' && <span className="xs" style={{ color: 'var(--warn)' }}>Đã đổi thành chưa nhận: {h.events[h.events.length - 1]?.note}</span>}
              {buttons(h)}
            </section>
          ))}
        </>
      )}

    </>
  );
}

/** BG04 (Tùng 11/12 10:35): nhân viên đưa, chủ đưa lại làm két, chủ giữ; bấm Đã nhận đủ khi đã cầm đủ và đã đưa lại */
function HandbackRows({ h }: { h: CashHandover }) {
  const over = h.box_avail_vnd != null && h.box_vnd > h.box_avail_vnd;
  return (
    <div className="small" style={{ display: 'flex', flexDirection: 'column', marginTop: 4 }}>
      {/* BU13 (0205): đếm được và phần nhân viên bù */}
      {!!h.topup_vnd && <>
        <div className="row between"><span className="muted">Nhân viên đếm được</span><span className="num">{vnd(h.counted_vnd)}</span></div>
        <div className="row between"><span className="muted">Nhân viên bù tiền thiếu</span><span className="num">+ {vnd(h.topup_vnd)}</span></div>
      </>}
      <div className="row between"><span>Nhân viên đưa bạn</span><span className="num">{vnd(h.box_vnd)}</span></div>
      <div className="row between"><span>Bạn đưa lại làm két</span><span className="num">− {vnd(h.keep_vnd)}</span></div>
      <div className="row between strong" style={{ borderTop: '1px solid var(--border)', marginTop: 2, paddingTop: 2 }}><span>Bạn giữ lại</span><span className="num">{vnd(h.declared_vnd)}</span></div>
      {handShortText(h) && <span className="xs muted">Két {handShortText(h)}</span>}
      {over && <span className="xs" style={{ color: 'var(--danger)' }}>Nhiều hơn tiền lẽ ra còn trong két ({vnd(h.box_avail_vnd)}) là {vnd(h.box_vnd - (h.box_avail_vnd || 0))}.</span>}
    </div>
  );
}
