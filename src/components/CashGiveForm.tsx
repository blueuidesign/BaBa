import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd } from '../lib/format';
import { afterLabel, boxNow, type AfterItem } from '../lib/afterCount';
import { MoneyInput, confirmDialog, useToast } from './ui';

/** counted: số đếm lúc ghi cuối ngày hôm nay (null = chưa ghi); after: đã giao sau lúc ghi cuối ngày; delta, items: tiền mặt thay đổi sau lúc đếm (0171) */
export type BoxInfo = { counted: number | null; at: string | null; after: number; /** 0201: tiền nhân viên bù lúc kiểm tiền */ topup: number; by?: string | null; delta: number; items: AfterItem[] };

/**
 * Bàn giao tiền (thiết kế BG02, BG03, GH04; Tùng 11/12 10:35, 10:42).
 * Mặc định nhân viên đưa chủ toàn bộ tiền mặt, chủ đưa lại 200.000 (cash_keep_default) làm két ngày mai; app tự tính chủ giữ lại.
 * Đã ghi cuối ngày: điền sẵn số đếm được, cộng tiền mặt thu sau lúc đếm (Tùng 22/12 13:47), trừ các lần đã giao sau đó, sửa được; nhiều hơn số đó thì cảnh báo, vẫn ghi, hiện ở Cần xử lý (Tùng 10:44). Chưa ghi: nhân viên tự đếm, gõ số; phần chủ giữ được trừ khi kiểm tiền.
 * Chủ đứng bán tự bàn giao: ghi đã nhận ngay, không cần xác nhận.
 */
export default function CashGiveForm({ outletId, box, keepDefault, canManage, onDone, back }: {
  back: string; outletId: string; box: BoxInfo; keepDefault: number; canManage: boolean; onDone: () => void;
}) {
  const nav = useNavigate();
  const toast = useToast();
  const shift = box.counted == null;
  const inBox = shift ? 0 : boxNow((box.counted || 0) + box.topup, box.delta, box.after);
  const [give, setGive] = useState<string>(shift || !inBox ? '' : String(inBox));
  const [keep, setKeep] = useState<string>(String(keepDefault));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const g = give === '' ? null : Number(give);
  const k = keep === '' ? 0 : Number(keep);
  const net = g == null ? null : g - k;
  const tooBig = !shift && g != null && g > inBox;
  const keepBad = g != null && k >= g;

  async function send() {
    if (!g || keepBad) return;
    // Tùng 11/12 10:44: đưa nhiều hơn tiền trong két vẫn cho ghi, nhưng cảnh báo và đưa vào Cần xử lý của chủ và nhân viên
    if (tooBig && !(await confirmDialog({ title: 'Nhiều hơn tiền trong két', text: `Két lẽ ra còn ${vnd(inBox)}, bạn đang bàn giao ${vnd(g)} (nhiều hơn ${vnd(g - inBox)}). Vẫn ghi thì việc này hiện ở Cần xử lý cho chủ và nhân viên xem lại.`, ok: 'Vẫn bàn giao', cancel: 'Sửa lại' }))) return;
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc('fn_declare_cash_handover', { p: { outlet_id: outletId, client_id: uuid(), give_vnd: g, keep_vnd: k } });
    setBusy(false);
    if (error) { setErr(errorText(error)); return; }
    toast.show(canManage ? `Đã ghi bàn giao, chủ giữ ${vnd(net)}, không cần xác nhận` : `Đã bàn giao ${vnd(g)}, chờ chủ nhận`);
    onDone();
    nav(back);
  }

  const sec = (t: string) => <div className="xs strong muted" style={{ letterSpacing: 0.3 }}>{t}</div>;
  return (
    <>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {shift ? (
          <div className="xs" style={{ background: '#fff4e0', color: '#7a4a12', borderRadius: 10, padding: '8px 10px' }}>Hôm nay chưa ghi cuối ngày nên app chưa biết trong hộp có bao nhiêu. Đếm tiền rồi gõ số đưa chủ. Lúc ghi cuối ngày, lần bàn giao này tự hiện ở bước Kiểm tiền.</div>
        ) : (
          <>
            <div className="row between"><span className="strong">Tiền mặt đang có trong két</span><span className="num strong">{vnd(inBox)}</span></div>
            <div className="row between small"><span className="muted">Đếm được lúc ghi cuối ngày{box.at ? ` ${timeHM(box.at)}` : ''}{box.by ? ` · ${box.by}` : ''}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{vnd(box.counted)}</span></div>
            {box.topup > 0 && <div className="row between small"><span className="muted">Nhân viên bù tiền thiếu</span><span className="num" style={{ whiteSpace: 'nowrap' }}>+{vnd(box.topup)}</span></div>}
            {box.items.map((x, i) => (
              <div key={i} className="row between small"><span className="muted">{afterLabel(x)}{x.at ? ` · ${timeHM(x.at)}` : ''}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{x.amount_vnd > 0 ? '+' : '−'}{vnd(Math.abs(x.amount_vnd))}</span></div>
            ))}
            {box.after > 0 && <div className="row between small"><span className="muted">Đã giao sau lúc ghi cuối ngày</span><span className="num" style={{ whiteSpace: 'nowrap' }}>−{vnd(box.after)}</span></div>}
            {box.items.length > 0 && <span className="xs muted">Tiền mặt ghi sau lúc đếm được cộng vào đây. Đếm lại trước khi đưa chủ.</span>}
          </>
        )}
        {/* GH04 (Tùng 11/12 09:46): chủ tự giao cho chính mình thì không cần xác nhận */}
        {canManage && <div className="xs" style={{ background: '#eef4f0', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px', marginTop: 4 }}><strong>Bạn là chủ chi nhánh này.</strong> Tiền giao cho chính mình nên app ghi là đã nhận ngay, không cần ai xác nhận.</div>}
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sec('1. NHÂN VIÊN ĐƯA CHỦ')}
        <span className="small strong">Toàn bộ tiền mặt đưa chủ</span>
        <MoneyInput value={give} onChange={(v) => { setGive(v); setErr(null); }} label="Toàn bộ tiền mặt đưa chủ" placeholder="Gõ số tiền" big />
        <span className="xs muted">{shift ? 'Đếm toàn bộ tiền mặt trong hộp rồi gõ vào đây.' : 'Mặc định là toàn bộ tiền mặt trong hộp. Sửa nếu đưa khác số này.'}</span>
        {tooBig && <span className="xs" style={{ color: 'var(--danger)' }}>Nhiều hơn tiền lẽ ra còn trong két ({vnd(inBox)}) là {vnd((g || 0) - inBox)}. Vẫn bàn giao được, nhưng việc này sẽ hiện ở Cần xử lý của chủ và nhân viên.</span>}
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sec('2. CHỦ ĐƯA LẠI NHÂN VIÊN')}
        <span className="small strong">Làm két ngày mai</span>
        <MoneyInput value={keep} onChange={(v) => { setKeep(v); setErr(null); }} label="Chủ đưa lại làm két ngày mai" placeholder="0" big />
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className={`chip ${k === keepDefault ? 'on' : ''}`} onClick={() => setKeep(String(keepDefault))}>{vnd(keepDefault)}</button>
          <button type="button" className={`chip ${k === 0 ? 'on' : ''}`} onClick={() => setKeep('0')}>Không đưa lại</button>
        </div>
        <span className="xs muted">Số này là tiền két đầu ca ngày mai.</span>
        {keepBad && <span className="xs" style={{ color: 'var(--danger)' }}>Số chủ đưa lại phải nhỏ hơn số nhân viên đưa chủ.</span>}
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div className="row between"><strong>Chủ giữ lại</strong><strong className="num">{net == null || net < 0 ? '–' : vnd(net)}</strong></div>
        <span className="xs muted">= tiền nhân viên đưa − tiền chủ đưa lại. App tự tính, không cần cộng trừ.</span>
        {!canManage && <span className="xs muted">Chủ nhận được thông báo và bấm nhận. Lần bàn giao nằm ở Chờ nhận tới khi chủ nhận.</span>}
        {err && <span className="err">{err}</span>}
      </section>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn secondary" style={{ flex: 1 }} onClick={() => nav(back)}>Hủy</button>
        <button className="btn" style={{ flex: 1 }} disabled={busy || !g || keepBad} onClick={send}>Bàn giao</button>
      </div>
    </>
  );
}
