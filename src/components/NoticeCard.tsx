import { Link } from 'react-router-dom';
import type { Notice } from '../lib/transfers';
import { Icon } from './ui';
import { col, line, muted } from './TransferBody';

/** Thẻ phiếu trên Trang chủ (PG20–PG22): viền cam có nút là việc phải làm, thẻ thường là để biết. */
export default function NoticeCard({ rows, soft }: { rows: (Notice & { icon?: string })[]; soft?: boolean }) {
  if (!rows.length) return null;
  return (
    <section className="card" style={{ border: soft ? undefined : '1.5px solid var(--warn)', gap: 0, padding: '4px 16px' }}>
      {rows.map((x, i) => {
        const head = (
          <span className="row" style={{ gap: 10 }}>
            <span className="ico-box" style={{ flexShrink: 0, ...(soft ? {} : { background: '#fff1e0', color: 'var(--warn)' }) }}><Icon name={x.done ? 'check' : x.icon || 'truck'} size={20} /></span>
            <span className="grow" style={col}><span className="strong">{x.title}</span><span className="small muted">{x.sub}</span>{x.more && <span className="small muted">{x.more}</span>}</span>
            {(soft || !x.action) && <Icon name="chev" size={18} style={muted} />}
          </span>);
        const st = { borderTop: i ? line : 0, padding: '12px 0', ...col, gap: 10, color: 'inherit', textDecoration: 'none' } as const;
        return soft || !x.action ? <Link key={x.key} to={x.to} style={st}>{head}</Link>
          : <div key={x.key} style={st}>{head}<Link to={x.to} className="btn" style={{ minHeight: 42 }}>{x.action}</Link></div>;
      })}
    </section>
  );
}
