import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { ddmm, timeHM, vnd } from '../lib/format';
import { LATE_REASONS, beforeProblem, needsReason, resultRow, stateRow, type BeforeInfo } from '../lib/beforeCount';
import { FundOption, Pair, col } from './FundBits';

/** Hỏi máy chủ xem két ngày đó đã đếm chưa; chưa đếm, không lấy từ két thì `info` = null và không hiện gì. */
export function useBeforeCount(till: string | null, date: string, vndNow: number, replaces?: string) {
  const [info, setInfo] = useState<BeforeInfo | null>(null);
  const [before, setBefore] = useState<boolean | null>(null);
  const [reason, setReason] = useState('');
  const [day, setDay] = useState('');
  const last = useRef('');
  const key = `${till}|${date}`;
  useEffect(() => {
    if (!till) { setInfo(null); return; }
    let live = true;
    // Gõ số tiền thì chờ ngừng gõ rồi mới tính lại
    const t = setTimeout(() => {
      supabase.rpc('fn_before_count_info', { p_outlet: till, p_date: date, p_amount: Math.round(vndNow) || 0, p_replaces: replaces || null }).then(({ data }) => {
        if (!live) return;
        const i = (data as BeforeInfo | null) || null;
        setInfo(i);
        // Đổi két hoặc đổi ngày thì hỏi lại từ đầu; đang sửa khoản đã trả lời thì điền sẵn câu cũ
        if (last.current !== key) { last.current = key; setDay(key); setBefore(i?.answer ?? null); setReason(i?.reason || ''); }
      });
    }, last.current === key ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, vndNow, replaces]);
  const shown = till && day === key ? info : null;
  return {
    info: shown, before, setBefore, reason, setReason, date,
    payload: shown && before != null ? { before_count: before, before_reason: before && needsReason(shown) ? reason || null : null } : {},
    problem: beforeProblem(shown, before, reason),
    changed: !!shown && shown.answer != null && before !== shown.answer
  };
}
export type BeforeCountState = ReturnType<typeof useBeforeCount>;

const Note = ({ children }: { children: ReactNode }) => <div className="small" style={{ background: '#fff4e0', color: '#7a4a12', borderRadius: 10, padding: '9px 11px', lineHeight: '19px' }}>{children}</div>;
const top = { borderTop: '1px solid var(--border)', paddingTop: 6 };

/** Câu hỏi "Lấy tiền ra trước hay sau khi đếm két?" (SD03–SD05, SD07, SD09, SD11, SD13). App không chọn sẵn. */
export function BeforeCountAsk({ ask, vnd: amount, what }: { ask: BeforeCountState; vnd: number; what: string }) {
  const i = ask.info;
  if (!i) return null;
  const over = needsReason(i), [sa, sb] = stateRow(i.diff_vnd), extra = i.excess_vnd;
  const [ra, rb] = resultRow(i.topup_vnd ? i.after_net_vnd : i.after_diff_vnd, i.ignore_vnd);
  return (
    <div className="field" role="radiogroup" aria-label="Lấy tiền ra trước hay sau khi đếm két?" style={{ gap: 10 }}>
      <div style={col(3)}><strong>Lấy tiền ra trước hay sau khi đếm két?</strong><span className="small muted">Két {i.outlet} {ddmm(ask.date)} đã đếm lúc {timeHM(i.counted_at)}.</span></div>
      <FundOption on={ask.before === true} title="Trước khi đếm" sub="Lúc đếm, tiền này đã không còn trong két." onPick={() => ask.setBefore(true)}>
        {amount > 0 && (<>
          <div style={col(5)}>
            <Pair a={sa} b={sb} />
            {i.topup_vnd > 0 && <Pair a="Đã bù tiền thiếu" b={`+ ${vnd(i.topup_vnd)}`} />}
            <Pair a={`Trừ ${what}`} b={`− ${vnd(amount)}`} />
            {extra > 0 && <Pair a="Bù dư" b={vnd(extra)} strong className="" style={top} />}
            {(!extra || i.after_net_vnd !== 0) && <Pair a={<span style={over ? { color: 'var(--warn)' } : undefined}>{ra}</span>} b={<span style={over ? { color: 'var(--warn)' } : undefined}>{rb}</span>} strong className="" style={top} />}
            {!over && !extra && <span className="xs muted">Không trừ két thêm lần nữa. Không phải làm lại báo cáo.</span>}
          </div>
          {extra > 0 && (i.from_owner
            ? <><Note><b>Chủ cơ sở sẽ trả lại {vnd(extra)}.</b> {i.handover_at ? `Tiền đã bàn giao lúc ${timeHM(i.handover_at)}` : 'Tiền bù đã đưa chủ'}, phần bù dư nằm trong số đã giao. Đừng tự lấy từ két.</Note><span className="xs muted">Bấm Lưu thì app báo cho chủ cơ sở ngay.</span></>
            : <Note><b>Lấy lại {vnd(extra)} từ két.</b> Khoản thiếu là do chưa ghi chi, không phải mất tiền. Bấm Lưu thì app trừ {vnd(extra)} này khỏi két.</Note>)}
          {over && (<>
            <Note><b>Có thể chọn nhầm.</b> Nếu lúc đếm tiền này vẫn còn trong két thì chọn Sau khi đếm.</Note>
            <div style={col(6)}>
              <span className="small strong">Vẫn là trước khi đếm? Chọn lý do két thừa</span>
              <div className="chips wrap">{LATE_REASONS.map((x) => <button key={x} type="button" className={`chip ${ask.reason === x ? 'on' : ''}`} aria-pressed={ask.reason === x} onClick={() => ask.setReason(x)}>{x}</button>)}</div>
              <span className="xs muted">Chủ sẽ thấy lý do này ở Cần xử lý.</span>
            </div>
          </>)}
        </>)}
      </FundOption>
      <FundOption on={ask.before === false} title="Sau khi đếm" sub="Lúc đếm, tiền này vẫn còn trong két." onPick={() => ask.setBefore(false)}>
        {amount > 0 && (
          <div style={col(5)}>
            <Pair a="Trong két đang có" b={vnd(i.box_vnd)} />
            <Pair a={`Trừ ${what}`} b={`− ${vnd(amount)}`} />
            <Pair a="Trong két bây giờ" b={vnd(i.box_vnd - amount)} strong className="" style={top} />
            <span className="xs muted">Kết quả kiểm tiền giữ nguyên. Không phải làm lại báo cáo.</span>
          </div>
        )}
      </FundOption>
    </div>
  );
}
