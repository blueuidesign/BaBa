import { Fragment, useState } from 'react';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { supabase } from '../lib/supabase';
import { ddmm, vnToday } from '../lib/format';
import { Empty, Header, Loading } from '../components/ui';

type BookDay = { date: string; new_ml: number; topup_ml: number; discard_ml: number; by: string;
  items: { product_id: string; name: string; short_name: string; new_ml: number; topup_ml: number; discard_ml: number }[] };
const plus = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const ml = (n: number) => (n ? `${n.toLocaleString('vi-VN')}` : '–');

/** Sổ sữa lẻ (thiết kế CN14, migration 0125): mỗi ngày ghi cuối ngày có dư mới, đổ thêm bán, hủy (ml). Bấm một ngày để xem theo món. */
export default function MilkBook() {
  const { outlet } = useApp();
  const [days, setDays] = useState(30);
  const [open, setOpen] = useState<string | null>(null);
  const to = vnToday();
  const { data, loading, error } = useLoad(async (oid) => {
    const { data: d, error: e } = await supabase.rpc('fn_leftover_book', { p_outlet: oid, p_from: plus(to, -days + 1), p_to: to });
    if (e) throw e;
    return ((d || []) as BookDay[]).map((x) => ({ ...x, new_ml: Number(x.new_ml), topup_ml: Number(x.topup_ml), discard_ml: Number(x.discard_ml) }));
  }, [days]);
  const sum = (k: 'new_ml' | 'topup_ml' | 'discard_ml') => (data || []).reduce((t, x) => t + x[k], 0);
  const th = { textAlign: 'right' as const, fontWeight: 600 };
  return (
    <div className="screen">
      <Header title="Sổ sữa lẻ" sub={`${outlet?.name || ''} · ${days} ngày gần nhất`} back="/kho" />
      <main className="main no-nav">
        <span className="small muted">Sữa đã xay còn lại không đủ một chai, đếm bằng ml. Ghi ở bước Chai tồn; hôm sau ghi đã đổ thêm để bán hay hủy ở bước Chai hủy. Phần hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml.</span>
        {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được sổ sữa lẻ" text={`${error}. Kiểm tra mạng rồi mở lại.`} />
          : !data?.length ? <Empty icon="bottle" title="Chưa có ngày nào ghi cuối ngày" text="Sổ có số sau lần ghi cuối ngày đầu tiên có sữa lẻ." />
          : (
          <section className="card tight">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr className="muted"><th style={{ textAlign: 'left', fontWeight: 600, padding: '8px 0' }}>Ngày</th><th style={th}>Dư mới</th><th style={th}>Đổ thêm</th><th style={th}>Hủy</th></tr></thead>
              <tbody>
                {data.map((d) => (
                  <Fragment key={d.date}>
                    <tr style={{ borderTop: '1px solid var(--border)', cursor: d.items.length ? 'pointer' : undefined }} onClick={() => setOpen(open === d.date ? null : d.date)}>
                      <td style={{ padding: '8px 0' }}>{ddmm(d.date)}{d.items.length ? <span style={{ color: 'var(--ink-brand)' }}> {open === d.date ? '▴' : '▾'}</span> : null}</td>
                      <td className="num" style={{ textAlign: 'right' }}>{ml(d.new_ml)}</td>
                      <td className="num" style={{ textAlign: 'right' }}>{ml(d.topup_ml)}</td>
                      <td className="num" style={{ textAlign: 'right', color: d.discard_ml ? 'var(--danger)' : undefined }}>{ml(d.discard_ml)}</td>
                    </tr>
                    {open === d.date && d.items.map((i) => (
                      <tr key={d.date + i.product_id} className="xs muted">
                        <td style={{ padding: '4px 0 4px 10px' }}>{i.short_name || i.name}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{ml(i.new_ml)}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{ml(i.topup_ml)}</td>
                        <td className="num" style={{ textAlign: 'right' }}>{ml(i.discard_ml)}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
                <tr style={{ borderTop: '1px solid var(--border)', fontWeight: 700 }}>
                  <td style={{ padding: '8px 0' }}>Cộng (ml)</td><td className="num" style={{ textAlign: 'right' }}>{ml(sum('new_ml'))}</td>
                  <td className="num" style={{ textAlign: 'right' }}>{ml(sum('topup_ml'))}</td><td className="num" style={{ textAlign: 'right' }}>{ml(sum('discard_ml'))}</td>
                </tr>
              </tbody>
            </table>
          </section>
        )}
        {days < 90 && <button type="button" className="btn secondary block" onClick={() => setDays(90)}>Xem 90 ngày</button>}
      </main>
    </div>
  );
}
