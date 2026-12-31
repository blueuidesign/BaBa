import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { fetchCustomerList, groupByCustomer } from '../lib/customers';
import { Icon } from '../components/ui';

/** Lấy hết đơn theo trang 1.000 dòng (giới hạn mặc định của API), tối đa 10 trang. */
async function fetchAll(build: (from: number, to: number) => any) {
  const out: any[] = [];
  for (let p = 0; p < 10; p++) {
    const { data } = await build(p * 1000, p * 1000 + 999);
    out.push(...((data || []) as any[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/**
 * Khách mua nhiều đơn nhất (Tùng 17/11). Từ 0217 gom theo hồ sơ khách: khách đã gộp hiện một dòng, chỉ đếm đơn của chi nhánh đang xem (K8).
 * Không tính "Khách lẻ", đơn không tên và đơn tặng.
 * - Kỳ là một ngày: liệt kê khách mua trong ngày, xếp theo tổng số đơn từ trước đến giờ.
 * - Kỳ là tuần, tháng, khoảng ngày: xếp theo số đơn trong kỳ.
 * Chạm một dòng thì mở các đơn của khách đúng kỳ, đúng chi nhánh đang xem (KQ18, Tùng 31/12).
 */
export default function TopCustomers({ from, to, whole }: { from: string; to: string; /** đang xem Toàn bộ */ whole?: boolean }) {
  const { canManage, outlet } = useApp();
  const [all, setAll] = useState(false);
  const single = new Date(from + 'T00:00:00Z').getTime() + 86400000 === new Date(to + 'T00:00:00Z').getTime();
  const { data } = useLoad(async (oid) => {
    const [inPeriod, list] = await Promise.all([
      fetchAll((a, b) => supabase.from('orders').select('customer_id,customer_name,order_lines(qty)')
        .eq('outlet_id', oid).eq('status', 'active').eq('is_gift', false).gte('business_date', from).lt('business_date', to).order('placed_at').range(a, b)),
      fetchCustomerList(oid, canManage).catch(() => null)
    ]);
    const customers = list?.rows || [];
    const { rows: m, walkOrders, walkParts } = groupByCustomer(
      inPeriod.map((o) => ({ ...o, parts: ((o.order_lines || []) as any[]).reduce((t, l) => t + (l.qty || 0), 0) })), customers);
    if (single && m.size) {
      // Tổng số đơn từ trước đến giờ của các khách có mua trong ngày
      const ever = await fetchAll((a, b) => supabase.from('orders').select('customer_id,customer_name')
        .eq('outlet_id', oid).eq('status', 'active').eq('is_gift', false).not('customer_name', 'is', null).lt('business_date', to).order('placed_at').range(a, b));
      for (const [k, g] of groupByCustomer(ever.map((o) => ({ ...o, parts: 0 })), customers).rows) { const r = m.get(k); if (r) r.ever = g.orders; }
    }
    const rows = [...m.values()].sort((x, y) => (single ? y.ever - x.ever : 0) || y.orders - x.orders || y.parts - x.parts || x.name.localeCompare(y.name, 'vi'));
    return { rows, walkOrders, walkParts, on: !!list?.on };
  }, [from, to, canManage]);

  if (!data) return null;
  const rows = all ? data.rows : data.rows.slice(0, 10);
  const cols = single ? '1fr 36px 40px 62px 18px' : '1fr 44px 44px 18px';
  const q = new URLSearchParams({ ...(whole ? {} : { from, to }), ...(outlet ? { cn: outlet.id } : {}) });
  const cell = { textAlign: 'right' as const };
  return (
    <section className="card">
      <div className="h2">Khách mua nhiều đơn nhất</div>
      {data.rows.length === 0 ? (
        <span className="small muted">Kỳ này chưa có đơn nào ghi tên khách. Ghi tên khách lúc lưu đơn thì bảng này mới có số.</span>
      ) : (
        <div role="table" aria-label="Khách mua nhiều đơn nhất" style={{ fontVariantNumeric: 'tabular-nums' }}>
          <div role="row" className="xs muted strong" style={{ display: 'grid', gridTemplateColumns: cols, gap: 8, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
            <span role="columnheader">Khách</span>
            <span role="columnheader" style={cell}>Đơn</span>
            <span role="columnheader" style={cell}>Phần</span>
            {single && <span role="columnheader" style={cell}>Tổng đơn</span>}
            <span />
          </div>
          {rows.map((r) => {
            const open = data.on && !!r.id;
            const style = { display: 'grid', gridTemplateColumns: cols, gap: 8, alignItems: 'center', minHeight: 48, padding: '6px 0', borderBottom: '1px solid var(--border)', color: 'inherit', textDecoration: 'none' } as const;
            const body = (
              <>
              <span role="cell" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span className="strong" style={open ? { color: 'var(--ink-brand)' } : undefined}>{r.name}</span>
                  {r.shared && <span className="badge ok">Khách chung</span>}
                </span>
                {r.merged.length > 0 && <span className="xs muted">Gộp từ {r.merged.join(', ')}</span>}
              </span>
              <strong role="cell" style={cell}>{r.orders}</strong>
              <span role="cell" style={cell}>{r.parts}</span>
              {single && <span role="cell" className="muted" style={cell}>{r.ever}</span>}
              {open ? <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} /> : <span />}
              </>
            );
            return open
              ? <Link role="row" key={r.key} to={`/khach-hang/${r.id}?${q}`} className="small" style={style}>{body}</Link>
              : <div role="row" key={r.key} className="small" style={style}>{body}</div>;
          })}
        </div>
      )}
      {data.rows.length > 10 && (
        <button type="button" className="small strong" style={{ border: 0, background: 'transparent', padding: '4px 0', color: 'var(--ink-brand)', cursor: 'pointer', textAlign: 'left' }} onClick={() => setAll((v) => !v)}>
          {all ? 'Thu gọn' : `Xem cả ${data.rows.length} khách`}
        </button>
      )}
      <p className="xs muted">
        {data.on && data.rows.some((r) => r.id) ? 'Chạm một khách để xem đã mua những đơn nào. ' : ''}{single ? 'Khách mua trong ngày, xếp theo tổng số đơn từ trước đến giờ (cột Tổng đơn).' : 'Xếp theo số đơn trong kỳ.'} Chỉ tính đơn ở {outlet?.name}, không tính đơn tặng.{data.rows.some((r) => r.shared) ? ' Khách chung còn mua ở chi nhánh khác.' : ''}
        {data.walkOrders > 0 ? ` Khách lẻ, không ghi tên: ${data.walkOrders} đơn, ${data.walkParts} phần.` : ''}
      </p>
    </section>
  );
}
