import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { supabase } from '../lib/supabase';
import { vnd } from '../lib/format';
import { rangeOf } from '../lib/period';
import { offOf } from '../lib/invoicePeriod';
import { Icon } from './ui';

type Row = { id: string; business_date: string; total_vnd: number; customer_name: string | null; order_lines: { qty: number; product_id: string }[] };

/**
 * Thẻ Đơn chưa thanh toán ở Báo cáo tháng (việc 10 Hà nhắn; Tùng duyệt 22/12 10:54; thiết kế BT01, BT02).
 * Chưa thanh toán = đơn còn hiệu lực, không phải đơn tặng, lớn hơn 0 đ, chưa đánh dấu tiền mặt hay chuyển khoản; xếp theo ngày bán.
 */
export default function UnpaidOrders({ from, to, off, onOpen }: { from: string; to: string; off: number; onOpen?: () => void }) {
  const { catalog } = useApp();
  const { data, error } = useLoad(async (oid) => {
    const all: Row[] = [];
    for (let i = 0; ; i += 1000) {
      const { data: got, error: e } = await supabase.from('orders').select('id,business_date,total_vnd,customer_name,order_lines(qty,product_id)')
        .eq('outlet_id', oid).eq('status', 'active').eq('is_gift', false).is('payment_method', null).gt('total_vnd', 0)
        .gte('business_date', from).lt('business_date', to)
        .order('business_date', { ascending: false }).order('placed_at', { ascending: false }).order('id').range(i, i + 999);
      if (e) throw e;
      all.push(...((got || []) as unknown as Row[]));
      if ((got || []).length < 1000) break;
    }
    return { key: from, rows: all };
  }, [from, to]);
  if (error) return <section className="card"><span className="small muted">Chưa tải được đơn chưa thanh toán. Kéo xuống phần Tiền mặt và chuyển khoản để xem tổng, hoặc mở lại màn này.</span></section>;
  if (!data || data.key !== from) return null;
  const rows = data.rows;
  if (!rows.length) return (
    <section className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: '12px 16px' }}>
      <Icon name="check" size={20} style={{ color: 'var(--ink-brand)' }} /><span className="small strong">Mọi đơn trong tháng đã nhận tiền</span>
    </section>
  );
  const what = (o: Row) => {
    const kinds = new Set(o.order_lines.map((l) => l.product_id));
    if (kinds.size === 1 && o.order_lines.reduce((a, l) => a + l.qty, 0) === 1) return catalog?.allProducts.find((p) => p.id === o.order_lines[0].product_id)?.name || 'Món đã bỏ';
    return `${o.order_lines.reduce((a, l) => a + l.qty, 0)} phần`;
  };
  return (
    <section className="card" style={{ gap: 0, paddingBottom: 4 }}>
      <div className="row between" style={{ alignItems: 'flex-start', paddingBottom: 8 }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="h2">Đơn chưa thanh toán</span>
          <span className="xs muted">{rows.length} đơn · đã tính trong doanh thu</span>
        </span>
        <span className="num" style={{ fontSize: 20, fontWeight: 700, color: 'var(--warn)', whiteSpace: 'nowrap' }}>{vnd(rows.reduce((a, o) => a + o.total_vnd, 0))}</span>
      </div>
      {rows.slice(0, 3).map((o) => (
        <Link key={o.id} to={`/bao-cao/don/${o.id}?from=ds`} onClick={onOpen} className="row" style={{ gap: 10, minHeight: 52, borderTop: '1px solid var(--border)', textDecoration: 'none', color: 'inherit' }}>
          <span className="small muted num" style={{ width: 66, flexShrink: 0 }}>{dayLabel(o.business_date)}</span>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <span className="strong" style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.customer_name || 'Khách lẻ'}</span>
            <span className="xs muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{what(o)}</span>
          </span>
          <span className="num strong" style={{ whiteSpace: 'nowrap' }}>{vnd(o.total_vnd)}</span>
          <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
        </Link>
      ))}
      <Link to={`/bao-cao/don?ky=month&off=${off}&chua-nhan=1`} onClick={onOpen} className="row strong small" style={{ color: 'var(--ink-brand)', justifyContent: 'center', minHeight: 48, borderTop: '1px solid var(--border)', gap: 4, textDecoration: 'none' }}>
        {rows.length > 1 ? `Xem cả ${rows.length} đơn và đánh dấu đã nhận` : 'Xem và đánh dấu đã nhận'} <Icon name="chev" size={15} sw={2.4} />
      </Link>
    </section>
  );
}
/** "T7 19/12", cả khi là hôm nay */
const dayLabel = (d: string) => { const l = rangeOf('day', offOf('day', d), d)[4]; return l.startsWith('Hôm nay') ? l.split(' · ')[1] : l; };
