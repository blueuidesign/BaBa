import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { markSeen, unseen } from '../lib/seenNotice';
import type { Notice } from '../lib/transfers';
import { Icon } from './ui';
import { col, line, muted } from './TransferBody';

/** Báo nơi nhận đã nhận đủ hàng: popup hiện một lần, tắt là không hiện lại (Tùng 25/12/2026 16:28). */
export default function ReceivedPopup({ rows }: { rows: Notice[] }) {
  const { session } = useApp();
  const user = session?.user.id || '';
  const [, tick] = useState(0);
  const list = unseen(rows, user);
  if (!list.length) return null;
  const close = () => { markSeen(list.map((x) => x.key), user); tick((n) => n + 1); };
  return (
    <div className="dialog-back" onClick={close}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Đã nhận đủ hàng" onClick={(e) => e.stopPropagation()}>
        <span className="dialog-ico" style={{ background: '#e3efe7', color: 'var(--brand)' }}><Icon name="check" size={26} /></span>
        <h2 className="dialog-title">{list.length === 1 ? list[0].title : `${list.length} phiếu đã nhận đủ`}</h2>
        <div style={{ ...col, alignSelf: 'stretch' }}>
          {list.map((x, i) => <Link key={x.key} to={x.to} onClick={close} className="row" style={{ borderTop: i ? line : 0, padding: '10px 0', gap: 8, color: 'inherit', textDecoration: 'none' }}>
            <span className="grow" style={col}>{list.length > 1 && <span className="strong">{x.title}</span>}<span className="small muted">{x.sub}</span></span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem phiếu</span><Icon name="chev" size={16} style={muted} /></Link>)}
        </div>
        <button type="button" className="btn lg block" autoFocus onClick={close}>Đã hiểu</button>
      </div>
    </div>
  );
}
