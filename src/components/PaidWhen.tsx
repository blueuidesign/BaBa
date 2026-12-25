import { useEffect, useState } from 'react';
import { ddmm, timeHM, vnToday, vnd } from '../lib/format';
import { fetchCashTiming, isWorse, timingRows, type CashTiming } from '../lib/cashTiming';
import { dayName, dayState, fetchBackdateTiming, setOrderPay, type PaidWhen, type SaleDays } from '../lib/backdate';
import { errorText } from '../lib/supabase';
import { FundOption, Pair, col } from './FundBits';
import { Icon, Loading } from './ui';

/** Kết quả két của ngày bán: undefined = đang tải, null = ngày đó chưa kiểm két */
export type SaleTiming = CashTiming | null | undefined;
/** `order`: đơn đã có trên máy chủ; không có thì là đơn đang ghi bù. */
export function useSaleTiming(on: boolean, outletId: string | undefined, date: string, cash: number, order?: string, tries = 0): { t: SaleTiming; failed: boolean } {
  const [v, setV] = useState<{ key: string; t: CashTiming | null; failed?: boolean } | null>(null);
  const key = `${outletId}|${date}|${cash}|${order || ''}|${tries}`;
  useEffect(() => {
    if (!on || !outletId) return;
    let live = true;
    (order ? fetchCashTiming('order', order, cash) : fetchBackdateTiming(outletId, date, cash))
      .then((t) => { if (live) setV({ key, t }); }, () => { if (live) setV({ key, t: null, failed: true }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key]);
  const cur = v && v.key === key ? v : null;
  return { t: cur && !cur.failed ? cur.t : undefined, failed: !!cur?.failed };
}

/** "Khách trả tiền mặt lúc nào?" (NB03, NB04; TT01–TT02). App không chọn sẵn; chỉ chủ và admin có lựa chọn trước khi kiểm két. */
export function PaidWhenAsk({ date, cash, t, value, onPick }: { date: string; cash: number; t: CashTiming | null; value: PaidWhen | null; onPick: (w: PaidWhen) => void }) {
  const today = vnToday(), d = ddmm(date), hm = t ? timeHM(t.counted_at) : '';
  const calc = t && timingRows(t), worse = !!t && isWorse(t);
  const tone = { color: worse ? 'var(--warn)' : 'var(--ink-brand)' };
  return (
    <div role="radiogroup" aria-label="Khách trả tiền mặt lúc nào?" style={col(8)}>
      <span className="strong">Khách trả tiền mặt lúc nào?</span>
      {t?.can_change && calc && (
        <FundOption on={value === 'before'} title={`Hôm ${d}, trước khi kiểm két`} sub={`Lúc kiểm ${hm}, tiền này đã nằm trong két.`} onPick={() => onPick('before')}>
          <div style={col(5)}>
            {calc.rows.map(([a, b], i) => <Pair key={a} a={i === calc.rows.length - 1 && !t.excess_vnd ? 'Tính thêm đơn này' : a} b={b} />)}
            <Pair a={<span style={tone}>Két {d} thành</span>} b={<span style={tone}>{t.before_net_vnd === 0 ? 'khớp' : `${t.before_net_vnd < 0 ? 'thiếu' : 'thừa'} ${vnd(Math.abs(t.before_net_vnd))}`}</span>} strong className="" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }} />
            {worse
              ? <span className="xs" style={{ color: 'var(--warn)' }}>Két sẽ lệch nhiều hơn để nguyên. Kiểm tra lại, nếu đúng là trả trước {hm} thì cứ lưu.</span>
              : <span className="xs muted">Bàn giao {d} và két hôm nay giữ nguyên.</span>}
          </div>
        </FundOption>
      )}
      <FundOption on={value === 'after'} title={t ? `Hôm ${d}, sau khi kiểm két` : `Hôm ${d}`} sub={t ? `Lúc kiểm ${hm} chưa có tiền này. Kết quả két ${d} giữ nguyên.` : `Tiền vào két ngày ${d}.`} onPick={() => onPick('after')} />
      <FundOption on={value === 'today'} title={`Hôm nay, ${ddmm(today)}`} sub="Khách mua hôm đó, giờ mới trả." onPick={() => onPick('today')}>
        <div style={col(5)}>
          <Pair a="Két hôm nay" b={`+ ${vnd(cash)}`} strong />
          <Pair a={`Két và bàn giao ${d}`} b="giữ nguyên" />
          <span className="xs muted">Doanh thu vẫn thuộc ngày {d}. Kiểm tiền hôm nay ghi rõ đây là tiền của đơn bán {d}.</span>
        </div>
      </FundOption>
      {t && !t.can_change && <span className="xs muted">{t.too_old ? `Ngày ${d} đã quá 7 ngày nên kết quả két không đổi được nữa.` : 'Nếu khách đã trả từ trước lúc kiểm két, nhắn chủ cơ sở sửa lại.'}</span>}
    </div>
  );
}
/** Khối hỏi kèm trạng thái tải, dùng trong màn ghi và sửa đơn */
export function PaidWhenField({ s, date, cash, value, onPick, onRetry }: { s: ReturnType<typeof useSaleTiming>; date: string; cash: number; value: PaidWhen | null; onPick: (w: PaidWhen) => void; onRetry: () => void }) {
  if (s.failed) return <div className="row between" style={{ gap: 8 }}><span className="err">Chưa xem được két ngày {ddmm(date)}.</span><button type="button" className="btn secondary sm" onClick={onRetry}>Thử lại</button></div>;
  if (s.t === undefined) return <Loading />;
  return <PaidWhenAsk date={date} cash={cash} t={s.t} value={value} onPick={onPick} />;
}

export type PayTarget = { id: string; seq_in_day: number; business_date: string; total_vnd: number };
/** Đánh dấu tiền mặt cho đơn bán ngày trước: hỏi khách trả lúc nào rồi mới ghi (TT01) */
export function PaidWhenSheet({ outletId, order, onClose, onDone }: { outletId: string; order: PayTarget; onClose: () => void; onDone: () => void }) {
  const [when, setWhen] = useState<PaidWhen | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = useSaleTiming(true, outletId, order.business_date, order.total_vnd, order.id, tries);
  async function save() {
    if (!when || busy) return;
    setBusy(true); setErr(null);
    const { error } = await setOrderPay(order.id, 'cash', when);
    setBusy(false);
    if (error) return setErr(errorText(error));
    onDone();
  }
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Đánh dấu tiền mặt đơn số ${order.seq_in_day}`} style={{ ...col(12), maxHeight: '88dvh', overflowY: 'auto' }}>
        <div className="row between"><span className="small muted">Đơn số {order.seq_in_day} · bán {ddmm(order.business_date)}</span><strong className="num" style={{ fontSize: 17 }}>{vnd(order.total_vnd)}</strong></div>
        <PaidWhenField s={s} date={order.business_date} cash={order.total_vnd} value={when} onPick={setWhen} onRetry={() => setTries((n) => n + 1)} />
        {err && <span className="err">{err}</span>}
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={onClose}>Thôi</button>
          <button type="button" className="btn" style={{ flex: 1 }} disabled={!when || busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu tiền mặt'}</button>
        </div>
      </div>
    </>
  );
}

/** "Đơn này bán ngày nào?" (NB02) */
export function SaleDaySheet({ days, value, onPick, onClose }: { days: SaleDays['days']; value: string; onPick: (d: string) => void; onClose: () => void }) {
  const [d, setD] = useState(value);
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sday-t" style={col(10)}>
        <div className="row between"><h2 id="sday-t" style={{ fontSize: 18 }}>Đơn này bán ngày nào?</h2><button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}><Icon name="x" size={24} sw={2} /></button></div>
        <div role="radiogroup" aria-labelledby="sday-t">
          {days.map((x) => (
            <button key={x.date} type="button" role="radio" aria-checked={d === x.date} onClick={() => setD(x.date)} className="row"
              style={{ gap: 12, minHeight: 46, width: '100%', padding: '0 12px', border: 0, borderRadius: 12, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer', background: d === x.date ? 'var(--bg-brand-soft, #EAF2EC)' : 'transparent' }}>
              <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, boxSizing: 'border-box', border: d === x.date ? '6px solid var(--brand)' : '1.5px solid var(--ink-muted)' }} />
              <span className="strong" style={{ whiteSpace: 'nowrap', width: 116 }}>{dayName(x.date)} <span className="num" style={{ fontWeight: 500 }}>{ddmm(x.date)}</span></span>
              <span className="xs muted grow" style={{ textAlign: 'right' }}>{dayState(x)}</span>
            </button>
          ))}
        </div>
        <span className="xs muted">Chỉ chọn được trong 7 ngày gần nhất.</span>
        <button type="button" className="btn lg block" onClick={() => onPick(d)}>Chọn {ddmm(d)}</button>
      </div>
    </>
  );
}
