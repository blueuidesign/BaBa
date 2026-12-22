import type { Range } from '../lib/period';
import { vnToday } from '../lib/format';
import { Icon } from './ui';

/** Hàng ‹ kỳ › ở Hóa đơn (HD01–HD04): bấm tên kỳ mở lịch của máy để tới thẳng một ngày; đang xem kỳ cũ thì có nút về kỳ hiện tại. */
export function PeriodStep({ range, off, label, day, onOff, onDay }: {
  range: Range; off: number; label: string; day: string; onOff: (off: number) => void; onDay: (d: string) => void;
}) {
  const home = range === 'week' ? 'Về tuần này' : range === 'month' ? 'Về tháng này' : 'Về hôm nay';
  return (
    <div className="row between" style={{ marginTop: -6, minHeight: 44, alignItems: 'flex-start' }}>
      <button type="button" className="icon-btn" aria-label="Kỳ trước" onClick={() => onOff(off - 1)}><Icon name="back" size={20} sw={2} /></button>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <label className="step-day row strong">
          <Icon name="calendar" size={17} style={{ color: 'var(--ink-brand)' }} />{label}
          <input type="date" value={day} max={vnToday()} aria-label="Chọn ngày để xem" onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* máy cũ tự mở lịch khi chạm */ } }}
            onChange={(e) => e.target.value && onDay(e.target.value)} />
        </label>
        {off < 0 && <button type="button" className="small strong" style={{ border: 0, background: 'transparent', color: 'var(--ink-brand)', minHeight: 32, padding: '0 12px', cursor: 'pointer' }} onClick={() => onOff(0)}>{home}</button>}
      </span>
      <button type="button" className="icon-btn" aria-label="Kỳ sau" disabled={off >= 0} style={off >= 0 ? { opacity: 0.3 } : undefined} onClick={() => onOff(off + 1)}><Icon name="chev" size={20} sw={2} /></button>
    </div>
  );
}
