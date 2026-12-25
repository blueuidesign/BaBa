import { Link } from 'react-router-dom';
import { ddmm, vnd } from '../lib/format';
import { oldCashName, type OldCash } from '../lib/backdate';

export const OLD_CASH = 'Thu tiền đơn ngày trước';
/** Từng đơn bán ngày trước mà khách trả tiền mặt hôm nay, kèm nhãn ngày bán (0219, NB08). `link`: mở được đơn; Kiểm tiền thì không, vì thoát màn là phải đếm lại. */
export function OldCashRows({ rows, link }: { rows: OldCash[]; link?: boolean }) {
  return (
    <>
      {rows.map((x) => {
        const body = (<>
          <span className="strong" style={{ background: 'var(--bg-brand-soft, #EAF2EC)', color: 'var(--ink-brand)', borderRadius: 6, padding: '1px 7px', fontSize: 12, whiteSpace: 'nowrap' }}>Bán {ddmm(x.business_date)}</span>
          <span style={{ flex: 1, minWidth: 0 }}>{oldCashName(x)}</span><span className="num">{vnd(x.total_vnd)}</span>
        </>);
        const p = { className: 'row small', style: { gap: 8, minHeight: link ? 44 : 32, paddingLeft: 12, color: 'inherit', textDecoration: 'none' } };
        return link ? <Link key={x.id} to={`/bao-cao/don/${x.id}?from=ds`} {...p}>{body}</Link> : <div key={x.id} {...p}>{body}</div>;
      })}
      {rows.length > 0 && <span className="xs muted" style={{ paddingLeft: 12 }}>Doanh thu ngày này không gồm các đơn này.</span>}
    </>
  );
}
