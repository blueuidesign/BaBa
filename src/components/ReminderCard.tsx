import { Link } from 'react-router-dom';
import { dayName, whenLabel, type Reminder } from '../lib/reminders';
import { Icon } from './ui';

/** Nội dung một nhắc việc: lúc nào, các việc, ghi chú */
export function ReminderBody({ r }: { r: Reminder }) {
  return (
    <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span className="small muted">{whenLabel(r)}</span>
      {r.items.map((t, i) => (
        <span key={i} className="row strong" style={{ gap: 8, alignItems: 'flex-start' }}>
          <span style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--ink-brand)', marginTop: 9, flexShrink: 0 }} />
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t}</span>
        </span>
      ))}
      {r.note && <span className="small muted" style={{ paddingLeft: 13 }}>{r.note}</span>}
    </span>
  );
}

/** Thẻ Nhắc việc ở Trang chủ, trên thẻ Hôm nay (HN06, HN07). Chỉ để đọc; hôm nào không có việc nhắc thì không hiện. */
export default function ReminderCard({ list, wd }: { list: Reminder[]; wd: number }) {
  if (list.length === 0) return null;
  return (
    <section className="card tight" style={{ paddingBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '12px 0 6px' }}>
        <div className="h2 grow">Nhắc việc {dayName(wd)}</div>
        <Link to="/lich-nhac" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 2 }}>Lịch tuần<Icon name="chev" size={16} /></Link>
      </div>
      {list.map((r, i) => (
        <div key={r.id} className="row" style={{ gap: 10, alignItems: 'flex-start', ...(i ? { borderTop: '1px solid var(--border)', marginTop: 10, paddingTop: 10 } : {}) }}>
          <span className="ico-box"><Icon name="bell" size={20} /></span>
          <ReminderBody r={r} />
        </div>
      ))}
    </section>
  );
}
