import { timeHM } from '../lib/format';
import { handShortText, type HandShort } from '../lib/topup';

/** Dòng nền xanh "Lúc bàn giao 10:55 thiếu 34.000 đ, đã bù đủ…" (BU12): Kiểm tiền và báo cáo, để không bù lại lần hai. */
export default function HandoverShort({ rows, tail }: { rows: (HandShort & { id: string; created_at: string })[]; tail?: string }) {
  return (
    <>
      {rows.map((h) => {
        const t = handShortText(h);
        if (!t) return null;
        const full = (h.topup_vnd || 0) > 0;
        return (
          <div key={h.id} className="xs" style={{ background: full ? '#e6f2ea' : '#fff4e0', color: full ? 'var(--ink-brand)' : '#7a4a12', borderRadius: 10, padding: '8px 10px', marginTop: 4 }}>
            <b>Lúc bàn giao {timeHM(h.created_at)}</b> {t}{full && tail ? ` ${tail}` : ''}
          </div>
        );
      })}
    </>
  );
}
