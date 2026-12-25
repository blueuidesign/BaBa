import { MoneyInput } from './ui';
import { vnd } from '../lib/format';
import type { topupState, TopupWay } from '../lib/topup';

/** Hai dòng dưới Đếm được: tiền bù và tổng trong hộp sau khi bù (BU03, BU05, BU06). Không bù thì không hiện. */
export function TopupRows({ counted, topup, label = 'Nhân viên bù', small }: { counted: number; topup: number | null | undefined; label?: string; small?: boolean }) {
  if (!topup) return null;
  return (
    <>
      <div className={`row between ${small ? 'small' : ''}`}><span className={small ? '' : 'strong'}>{label}</span><span className={`num ${small ? '' : 'strong'}`}>+ {vnd(topup)}</span></div>
      <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><strong>Trong hộp sau khi bù</strong><strong className="num">{vnd(counted + topup)}</strong></div>
    </>
  );
}

const box = (on: boolean) => ({ border: on ? '1.5px solid var(--brand)' : '1px solid var(--border)', borderRadius: 12, background: on ? '#f3f8f5' : 'transparent', display: 'flex', flexDirection: 'column' as const });

/** Bước 3 khi thiếu tiền: bù vào hộp hoặc không bù và ghi lý do (BU02–BU04). Dù bù vẫn có hàng chọn nhanh lý do (Tùng 23/12 10:13). */
export default function CashTopup({ s, way, raw, onWay, onRaw, reasons, reason, onReason, note, onNote, hand, fix }: {
  /** 0222: đang sửa số đã ghi, không phải làm lần lượt các bước đếm */ fix?: boolean;
  /** 0205: dùng ở màn Bàn giao (BU09–BU11): chữ khác, Không bù chỉ hỏi lý do khi bắt buộc */ hand?: { shift: boolean; whyHint: string };
  s: ReturnType<typeof topupState>; way: TopupWay; raw: string | null; onWay: (w: TopupWay) => void; onRaw: (v: string) => void;
  reasons: string[]; reason: string; onReason: (v: string) => void; note: string; onNote: (v: string) => void;
}) {
  const option = (k: 'bu' | 'khong', t: string, sub: string, children?: React.ReactNode) => (
    <div style={box(way === k)}>
      <button type="button" role="radio" aria-checked={way === k} onClick={() => onWay(k)}
        style={{ border: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'flex-start', padding: '11px 12px' }}>
        <span aria-hidden style={{ width: 20, height: 20, borderRadius: 10, marginTop: 1, flexShrink: 0, border: way === k ? '6px solid var(--brand)' : '1.5px solid var(--ink-muted)', background: '#fff' }} />
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="strong">{t}</span><span className="xs muted">{sub}</span></span>
      </button>
      {way === k && children && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 12px 12px' }}>{children}</div>}
    </div>
  );
  const why = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {s.topup > 0 && s.needReason && !s.over ? <span className="small"><b style={{ color: 'var(--danger)' }}>Còn thiếu {vnd(-s.left)}.</b> Chọn lý do.</span>
        : <span className="small strong">Lý do thiếu <span className="muted" style={{ fontWeight: 400 }}>{s.needReason ? '(bắt buộc)' : hand ? hand.whyHint : '(chọn nhanh, bỏ trống cũng được)'}</span></span>}
      <div className="chips wrap">
        {reasons.map((x) => <button type="button" key={x} className={`chip ${reason === x ? 'on' : ''}`} aria-pressed={reason === x} onClick={() => onReason(reason === x ? '' : x)}>{x}</button>)}
      </div>
      <label className="input-wrap"><input value={note} onChange={(e) => onNote(e.target.value)} placeholder="Ghi chú thêm, vd: thối nhầm 10k cho khách" aria-label="Ghi chú kiểm tiền" maxLength={120} /></label>
    </div>
  );
  return (
    <div role="radiogroup" aria-label="Xử lý tiền thiếu" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="small strong">{hand ? 'Đếm lại, vẫn thiếu thì chọn một cách' : fix ? 'Phần còn thiếu thì chọn một cách' : '4. Vẫn thiếu thì chọn một cách'}</div>
      {option('bu', hand ? 'Bù tiền cho đủ' : 'Bù tiền vào hộp', 'Bạn bỏ tiền của mình vào cho đủ. Chủ vẫn thấy số thiếu và số đã bù.', (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="small strong">Số tiền bù</span>
            <MoneyInput label="Số tiền bù" value={raw == null ? String(s.lack) : raw} onChange={onRaw} placeholder="Gõ số tiền bù" />
            {s.over ? <span className="xs" style={{ color: 'var(--danger)' }}>Nhiều hơn số đang thiếu ({vnd(s.lack)}). Sửa lại số bù.</span>
              : <span className="xs muted">{hand ? 'Bỏ đúng số này vào chung tiền đưa chủ.' : 'Bỏ đúng số này vào hộp.'} Ô đếm ở trên giữ nguyên, app tự cộng.</span>}
          </div>
          {why}
        </>
      ))}
      {hand
        ? option('khong', hand.shift ? 'Không bù bây giờ' : 'Không bù', hand.shift ? 'Khoản thiếu hiện lại ở bước Kiểm tiền, lúc đó vẫn bù được.' : 'Bàn giao đúng số đếm được. Chủ vẫn thấy khoản thiếu.', s.needReason ? why : undefined)
        : option('khong', 'Không bù, ghi lý do', 'Chủ nhận thông báo và thấy ở Cần xử lý.', why)}
    </div>
  );
}
