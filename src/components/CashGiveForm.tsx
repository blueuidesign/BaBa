import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorText, supabase } from '../lib/supabase';
import { timeHM, uuid, vnd, vnToday } from '../lib/format';
import { afterLabel, boxNow, type AfterItem } from '../lib/afterCount';
import { CASH_REASONS, handTopup, handTopupProblem, type TopupWay } from '../lib/topup';
import type { KetLine } from '../lib/ket';
import CashTopup from './CashTopup';
import { MoneyInput, confirmDialog, useToast } from './ui';

/** counted: số đếm lúc ghi cuối ngày hôm nay (null = chưa ghi); after: đã giao sau lúc ghi cuối ngày; delta, items: tiền mặt thay đổi sau lúc đếm (0171) */
export type BoxInfo = { counted: number | null; at: string | null; after: number; /** 0201: tiền nhân viên bù lúc kiểm tiền */ topup: number; by?: string | null; delta: number; items: AfterItem[];
  /** 0205: thiếu lúc kiểm tiền; đã bù ở lần bàn giao trước; phần chưa bù; lý do đã ghi; mức lệch bỏ qua */ lack: number; laterTopup: number; known: number; reason: string | null; ignore: number;
  /** Cuối ngày không đếm tiền: không có căn cứ đủ hay thiếu */ noCount: boolean;
  /** Chưa ghi cuối ngày: lẽ ra trong két và từng dòng tính; null khi chưa ghi két đầu ca */ ket: { total: number; lines: KetLine[] } | null };

/**
 * Bàn giao tiền (thiết kế BG02, BG03, GH04; Tùng 11/12 10:35, 10:42).
 * Mặc định nhân viên đưa chủ toàn bộ tiền mặt, chủ đưa lại 200.000 (cash_keep_default) làm két ngày mai; app tự tính chủ giữ lại.
 * Đã ghi cuối ngày: điền sẵn số đếm được, cộng tiền mặt thu sau lúc đếm (Tùng 22/12 13:47), trừ các lần đã giao sau đó, sửa được; nhiều hơn số đó thì cảnh báo, vẫn ghi, hiện ở Cần xử lý (Tùng 10:44). Chưa ghi: nhân viên tự đếm, gõ số; phần chủ giữ được trừ khi kiểm tiền.
 * Từ 0205 (Tùng 23/12 11:28, 14:11; BU08–BU13, G1–G6): gõ số đếm được, app so với lẽ ra trong két; thiếu thì bù tại đây hoặc bàn giao đúng số đếm được.
 * Đã bù lúc kiểm tiền thì chỉ hiện lại. Tiền bù cộng vào tiền đưa chủ, lưu cùng lần bàn giao.
 * Chủ đứng bán tự bàn giao: ghi đã nhận ngay, không cần xác nhận.
 */
export default function CashGiveForm({ outletId, box, keepDefault, canManage, onDone, onStale, back }: {
  /** 0223: két đã đổi ở máy khác từ lúc mở màn; màn cha tải lại số và hiện lời nhắn này */ onStale: (text: string) => void;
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
  const stale = useRef(false); // đã tải lại mà số vẫn vậy thì không chặn nữa, để không kẹt bàn giao
  // Lý do đã ghi lúc kiểm tiền thì chọn sẵn, sửa được
  const [way, setWay] = useState<TopupWay>(null);
  const [raw, setRaw] = useState<string | null>(null);
  const [reason, setReason] = useState(!shift && box.known > 0 && box.reason && CASH_REASONS.includes(box.reason) ? box.reason : '');
  const [note, setNote] = useState('');
  // Chưa ghi cuối ngày: đếm xong (rời ô) mới hiện đủ hay thiếu, để đếm không bị số trên app dẫn dắt (G3)
  const [counted, setCounted] = useState(!shift);
  const cnt = give === '' ? null : Number(give);
  const expected = shift ? (box.ket ? box.ket.total : null) : box.noCount ? null : inBox + box.known;
  const shown = counted && cnt != null && expected != null;
  const s = handTopup({ expected, counted: cnt, known: box.known, shift, ignore: box.ignore, way, raw });
  const g = cnt == null ? null : cnt + (s.over ? 0 : s.topup);
  const k = keep === '' ? 0 : Number(keep);
  const net = g == null ? null : g - k;
  const top = expected ?? inBox;
  const tooBig = !shift && cnt != null && cnt > top;
  const keepBad = g != null && k >= g;

  async function send() {
    if (!g || keepBad) return;
    const bad = handTopupProblem(s, way, reason);
    if (bad) { setCounted(true); setErr(bad); return; }
    // Tùng 11/12 10:44: đưa nhiều hơn tiền trong két vẫn cho ghi, nhưng cảnh báo và đưa vào Cần xử lý của chủ và nhân viên
    if (tooBig && !(await confirmDialog({ title: 'Nhiều hơn tiền trong két', text: `Két lẽ ra còn ${vnd(top)}, bạn đang bàn giao ${vnd(g)} (nhiều hơn ${vnd(g - top)}). Vẫn ghi thì việc này hiện ở Cần xử lý cho chủ và nhân viên xem lại.`, ok: 'Vẫn bàn giao', cancel: 'Sửa lại' }))) return;
    setErr(null); setBusy(true);
    const { error } = await supabase.rpc('fn_declare_cash_handover', { p: { outlet_id: outletId, client_id: uuid(), counted_vnd: cnt, topup_vnd: s.topup, keep_vnd: k, ...(expected != null && !stale.current ? { expected_seen: expected } : {}), ...(s.short ? { short_reason: reason, note: note.trim() } : {}) } });
    setBusy(false);
    if ((error as { hint?: string } | null)?.hint === 'RELOAD') { stale.current = true; onStale(errorText(error)); return; }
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
          <div className="xs" style={{ background: '#fff4e0', color: '#7a4a12', borderRadius: 10, padding: '8px 10px' }}>Hôm nay chưa ghi cuối ngày. Đếm hết tiền mặt trong hộp rồi gõ số{box.ket ? ', gõ xong app mới hiện đủ hay thiếu' : ''}. Lúc ghi cuối ngày, lần bàn giao này tự hiện ở bước Kiểm tiền.</div>
        ) : (
          <>
            <div className="row between"><span className="strong">Tiền mặt đang có trong két</span><span className="num strong">{vnd(inBox)}</span></div>
            <div className="row between small"><span className="muted">Đếm được lúc ghi cuối ngày{box.at ? ` ${timeHM(box.at)}` : ''}{box.by ? ` · ${box.by}` : ''}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{vnd(box.counted)}</span></div>
            {box.topup > 0 && <div className="row between small"><span className="muted">Nhân viên bù lúc kiểm tiền</span><span className="num" style={{ whiteSpace: 'nowrap' }}>+{vnd(box.topup)}</span></div>}
            {box.items.map((x, i) => (
              <div key={i} className="row between small"><span className="muted">{afterLabel(x)}{x.at ? ` · ${timeHM(x.at)}` : ''}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{x.amount_vnd > 0 ? '+' : '−'}{vnd(Math.abs(x.amount_vnd))}</span></div>
            ))}
            {box.after > 0 && <div className="row between small"><span className="muted">Đã giao, thiếu thêm sau lúc ghi cuối ngày</span><span className="num" style={{ whiteSpace: 'nowrap' }}>−{vnd(box.after)}</span></div>}
            {/* 0216: lần bàn giao đã hủy nhưng tiền bù vẫn để trong két */}
            {box.after < 0 && <div className="row between small"><span className="muted">Nhân viên bù lúc bàn giao, còn trong két</span><span className="num" style={{ whiteSpace: 'nowrap' }}>+{vnd(-box.after)}</span></div>}
            {box.lack > box.ignore && box.topup + box.laterTopup > 0 && (
              <div className="xs" style={{ background: '#e6f2ea', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px' }}>
                <b>Kiểm tiền thiếu {vnd(box.lack)}, {box.known ? `đã bù ${vnd(box.lack - box.known)}, còn thiếu ${vnd(box.known)}` : `đã bù đủ${box.at && !box.laterTopup ? ` lúc ${timeHM(box.at)}` : ''}`}.</b>{box.reason ? ` Lý do: ${box.reason}.` : ''}{box.known > box.ignore ? '' : ' Không cần bù thêm.'}
              </div>
            )}
            {box.items.length > 0 && <span className="xs muted">Tiền mặt ghi sau lúc đếm được cộng vào đây. Đếm lại trước khi đưa chủ.</span>}
          </>
        )}
        {/* GH04 (Tùng 11/12 09:46): chủ tự giao cho chính mình thì không cần xác nhận */}
        {canManage && <div className="xs" style={{ background: '#eef4f0', color: 'var(--ink-brand)', borderRadius: 10, padding: '8px 10px', marginTop: 4 }}><strong>Bạn là chủ chi nhánh này.</strong> Tiền giao cho chính mình nên app ghi là đã nhận ngay, không cần ai xác nhận.</div>}
      </section>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sec('1. NHÂN VIÊN ĐƯA CHỦ')}
        <span className="small strong">Toàn bộ tiền mặt đếm được</span>
        <div onFocus={() => { if (shift) setCounted(false); }} onBlur={() => setCounted(true)}>
          <MoneyInput value={give} onChange={(v) => { setGive(v); setRaw(null); setErr(null); }} label="Toàn bộ tiền mặt đếm được" placeholder="Đếm rồi gõ số" big />
        </div>
        <span className="xs muted">{shift ? 'Đếm toàn bộ tiền mặt trong hộp rồi gõ vào đây.' : 'Mặc định là toàn bộ tiền mặt trong hộp. Đếm lại, khác thì sửa.'}</span>
        {tooBig && <span className="xs" style={{ color: 'var(--danger)' }}>Nhiều hơn tiền lẽ ra còn trong két ({vnd(top)}) là {vnd((cnt || 0) - top)}. Vẫn bàn giao được, nhưng việc này sẽ hiện ở Cần xử lý của chủ và nhân viên.</span>}
      </section>
      {shown && (s.short || shift) && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(() => {
            const full = s.short && s.topup > 0 && s.left === 0;
            const bad = s.short && !full;
            const over = !s.short && (s.diff || 0) > box.ignore;
            return (
              <div style={{ textAlign: 'center', borderRadius: 10, padding: '5px 8px', fontWeight: 800, fontSize: 17, background: bad ? '#fbe9e7' : over ? '#fff4e0' : '#e6f2ea', color: bad ? 'var(--danger)' : over ? 'var(--warn)' : 'var(--ink-brand)' }}>
                {full ? `THIẾU ${vnd(s.lack)} · ĐÃ BÙ ĐỦ` : s.short ? (s.topup && !s.over ? `ĐÃ BÙ ${vnd(s.topup)} · CÒN THIẾU ${vnd(-s.left)}` : `THIẾU ${vnd(s.lack)} · CHƯA BÙ`) : over ? `THỪA ${vnd(s.diff)}` : 'ĐỦ TIỀN'}
              </div>
            );
          })()}
          {shift && box.ket!.lines.map((l, i) => (
            <div key={i} className="row between small"><span>{l.label}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{l.sign ? `${l.sign} ` : ''}{vnd(l.vnd)}</span></div>
          ))}
          <div className="row between small" style={shift ? { borderTop: '1px solid var(--border)', paddingTop: 6 } : undefined}><b>Lẽ ra trong két</b><b className="num">{vnd(expected)}</b></div>
          <div className="row between small"><span>Đếm được</span><span className="num">{vnd(cnt)}</span></div>
          {s.topup > 0 && !s.over && (<>
            <div className="row between"><strong>Bạn bù vào</strong><strong className="num">+ {vnd(s.topup)}</strong></div>
            <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><strong>Đưa chủ sau khi bù</strong><strong className="num">{vnd(g)}</strong></div>
          </>)}
          {!shift && box.known > 0 && <span className="xs muted">{s.lack > box.known ? `Trong đó thiếu ${vnd(box.known)}` : 'Thiếu'} từ lúc kiểm tiền{box.at ? ` ${timeHM(box.at)}` : ''}.{box.reason ? ` Lý do đã ghi: ${box.reason}.` : ''}</span>}
          {(s.short || (s.diff || 0) > box.ignore) && <Link className="small strong" style={{ color: 'var(--ink-brand)' }} to={`/hoa-don?d=${vnToday()}`}>Xem lại đơn tiền mặt, chuyển khoản hôm nay ›</Link>}
          {s.short && <CashTopup hand={{ shift, whyHint: !shift && box.known > 0 && box.reason ? '(đã ghi lúc kiểm tiền, sửa được)' : '(chọn nhanh, bỏ trống cũng được)' }} s={s} way={way} raw={raw}
            onWay={(w) => { setWay(w); setErr(null); }} onRaw={(v) => { setRaw(v); setErr(null); }} reasons={CASH_REASONS} reason={reason} onReason={(v) => { setReason(v); setErr(null); }} note={note} onNote={setNote} />}
        </section>
      )}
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
        <span className="xs muted">{s.topup > 0 && !s.over ? `= ${vnd(cnt)} đếm được + ${vnd(s.topup)} bù − ${vnd(k)} chủ đưa lại.` : '= tiền nhân viên đưa − tiền chủ đưa lại. App tự tính, không cần cộng trừ.'}</span>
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
