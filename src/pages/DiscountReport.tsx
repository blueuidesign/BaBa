import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { sumDiscounts } from '../lib/discountReport';
import { ddmm, vnd, vnToday } from '../lib/format';
import { Header, Loading } from '../components/ui';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Giảm giá trong kỳ (thiết kế TC06, TC14; Tùng duyệt 22/12 10:44, 23/12 10:11): card, giảm theo %, giảm theo tiền. Mở từ Báo cáo, ?tu=&den= (gồm cả ngày den). */
export default function DiscountReport() {
  const { outlet } = useApp();
  const [sp] = useSearchParams();
  const day = (k: string) => { const v = sp.get(k) || ''; return DATE.test(v) ? v : vnToday(); };
  const from = day('tu'), to = day('den');
  const { data: s, loading } = useLoad(async (oid) => {
    const rows: any[] = [];
    for (let off = 0; ; off += 1000) {
      const { data, error } = await supabase.from('orders').select('discount_vnd,discount_kind,card_count,card_unit_vnd,card_returned,order_lines(discount_qty)')
        .eq('outlet_id', oid).eq('status', 'active').gt('discount_vnd', 0).gte('business_date', from).lte('business_date', to).order('id').range(off, off + 999);
      if (error) throw error;
      rows.push(...(data || []));
      if ((data || []).length < 1000) break;
    }
    return sumDiscounts(rows.map((o) => ({ ...o, lines_pct: (o.order_lines || []).some((l: any) => l.discount_qty > 0) })));
  }, [from, to]);
  if (!outlet) return null;
  const row = (label: string, sub: string, v: number, brand = false) => (
    <div className="row between" style={{ minHeight: 48, padding: '8px 0', gap: 12, borderBottom: '1px solid var(--border)' }}>
      <span><span className="small strong" style={{ display: 'block' }}>{label}</span><span className="xs muted">{sub}</span></span>
      <span className="num strong" style={{ whiteSpace: 'nowrap', color: brand ? 'var(--ink-brand)' : undefined }}>{vnd(v)}</span>
    </div>
  );
  return (
    <div className="screen">
      <Header title="Giảm giá trong kỳ" sub={`${outlet.name} · ${from === to ? ddmm(from) : `${ddmm(from)} – ${ddmm(to)}`}`} back />
      <main className="main">
        {!s ? (loading ? <Loading /> : <section className="card"><strong>Chưa đọc được số liệu</strong><span className="small muted">Kiểm tra mạng rồi quay lại mở màn này lần nữa.</span></section>) : (
          <>
            <section className="card" style={{ gap: 2 }}>
              <span className="small strong muted">Tổng đã giảm</span>
              <span className="num" style={{ fontSize: 28, fontWeight: 700 }}>{vnd(s.total)}</span>
              <span className="small muted">{s.total ? 'Đã trừ trong doanh thu' : 'Kỳ này không có đơn nào giảm giá'}</span>
            </section>
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Theo loại</div>
              {row('Khách đưa card', `${s.cards} card · ${s.cardOrders} đơn`, s.card, true)}
              {row('Giảm theo %', `${s.pctOrders} đơn`, s.pct)}
              {row('Giảm theo tiền', `${s.moneyOrders} đơn`, s.money)}
              <span className="xs muted" style={{ padding: '10px 0' }}>Đơn vừa có card vừa giảm cách khác thì tính ở cả hai dòng, mỗi dòng đúng phần tiền của nó. Đơn ghi trước 22/12/2026 không có số card.</span>
            </section>
            {s.cards > 0 && (
              <section className="card tight">
                <div className="h2" style={{ padding: '12px 0 2px' }}>Card thu lại</div>
                <div className="list-row"><span className="grow small strong">Khách đưa</span><span className="num strong">{s.cards} card</span></div>
                <div className="list-row"><span className="grow small strong">Cộng vào kho</span><span className="num strong" style={{ color: 'var(--ink-brand)' }}>{s.back} card</span></div>
                <div className="list-row"><span className="grow small strong">Rách, hỏng, không cộng</span><span className="num strong" style={{ color: s.cards > s.back ? 'var(--warn)' : undefined }}>{s.cards - s.back} card</span></div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
