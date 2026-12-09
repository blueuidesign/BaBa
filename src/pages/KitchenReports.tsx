import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Empty, Header, Loading, useToast } from '../components/ui';
import { fetchKitchenDay, fetchKitchenPeriod, flowParts, kitchenDayText } from '../lib/kitchenReport';

const plus = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/** Màu ô vuông của từng cơ sở ở hàng chọn cơ sở, theo thứ tự (thiết kế BK13, BK20) */
export const OUTLET_DOT = ['#296241', '#D08A3C', '#6C8FB8', '#8E6BB0', '#B85F3A', '#1F6F9C'];

/** Chọn ngày: mũi tên hai bên, ngày ở giữa (thiết kế BK13, BK20) */
export function DayNav({ date, today, onChange }: { date: string; today: string; onChange: (d: string) => void }) {
  const arrow = (dir: -1 | 1) => (
    <button type="button" aria-label={dir < 0 ? 'Ngày trước' : 'Ngày sau'} disabled={dir > 0 && date >= today} onClick={() => onChange(plus(date, dir))}
      style={{ all: 'unset', cursor: 'pointer', padding: '4px 10px', fontSize: 20, fontWeight: 700, color: 'var(--ink-brand)', opacity: dir > 0 && date >= today ? 0.3 : 1 }}>{dir < 0 ? '‹' : '›'}</button>
  );
  return <div className="row between" style={{ alignItems: 'center' }}>{arrow(-1)}<strong style={{ fontSize: 16 }}>{weekdayLabel(date).replace(',', '')}</strong>{arrow(1)}</div>;
}

const tag = (text: string, tone: 'ok' | 'warn') => (
  <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
    background: tone === 'ok' ? 'var(--brand-50, #EAF2EC)' : 'var(--warn-bg)', color: tone === 'ok' ? 'var(--ink-brand)' : 'var(--warn)' }}>{text}</span>
);
const gtxt = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} g`;
const kgtxt = (n: number) => (Math.abs(n) >= 10000 ? `${(Math.round(n / 100) / 10).toLocaleString('vi-VN')} kg` : gtxt(n));

/** Báo cáo ngày của bếp (thiết kế BK20): app tự gom việc đã ghi trong ngày, bếp không bấm chốt ngày (Tùng 08/12 15:56). Nằm trong màn Báo cáo cuối ngày. */
export function KitchenDayPanel({ kitchenId, date, chips, dayNav }: { kitchenId: string; date: string; chips: React.ReactNode; dayNav: React.ReactNode }) {
  const toast = useToast();
  const { data, loading, error } = useLoad(() => fetchKitchenDay(kitchenId, date), [kitchenId, date]);
  async function copy() {
    if (!data) return;
    try { await navigator.clipboard.writeText(kitchenDayText(data)); toast.show('Đã sao chép báo cáo bếp'); } catch { toast.show('Máy không cho sao chép. Bấm giữ vào báo cáo để chọn chữ.'); }
  }
  const head = (t: string) => <div className="strong" style={{ fontSize: 13, marginTop: 12 }}>{t}</div>;
  const line = (a: React.ReactNode, b?: React.ReactNode) => (
    <div className="row between" style={{ fontSize: 13, lineHeight: '24px' }}><span>{a}</span>{b !== undefined && <b className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8 }}>{b}</b>}</div>
  );
  const note = (t: string) => <div style={{ fontSize: 13, lineHeight: '22px' }}>{t}</div>;
  const ST: Record<string, string> = { sent: 'chờ chi nhánh xác nhận', received: 'đã nhận', disputed: 'chờ chốt khối lượng' };
  const waiting = data ? data.deliveries.filter((t) => t.state === 'sent').length : 0;
  return (
    <>
      {toast.node}
      {chips}
      {dayNav}
      {loading && !data ? <Loading /> : error ? <Empty icon="warn" title="Chưa tải được báo cáo bếp" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data ? null : (
        <>
          <section className="card"><div style={{ display: 'flex', flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {tag('App tự tạo cuối ngày', 'ok')}
            {data.cook.batches > 0 && tag(`${data.cook.batches - data.cook.cooking} / ${data.cook.batches} mẻ xong`, data.cook.cooking ? 'warn' : 'ok')}
            {waiting > 0 && tag(`${waiting} phiếu chờ chi nhánh nhận`, 'warn')}
          </div></section>
          <section className="card">
            <div style={{ background: 'var(--bg-200)', borderRadius: 12, padding: '12px 14px' }}>
              <div className="strong" style={{ fontSize: 13 }}>BÁO CÁO NGÀY {ddmm(date)} · {data.name.toUpperCase()}</div>
              {note('App tự tạo, không ai phải bấm')}
              {head('NHẬN TRẢ VỀ')}
              {data.returns.length ? <>{data.returns.map((t) => <div key={t.id}>{line(`${t.from_name} · ${t.code}`, gtxt(t.grams))}</div>)}{note(`Cấp đông ${gtxt(data.frozen_in)}`)}</> : note('Không có')}
              {head('NẤU')}
              {data.cook.batches ? <>{line('Hạt gốc lấy ra', gtxt(data.cook.raw))}{line('Nấu ra, cân sau khi nấu', gtxt(data.cook.cooked))}
                {note(`${data.cook.batches} mẻ, ${data.cook.kinds} loại hạt${data.cook.cooking ? ` · ${data.cook.cooking} mẻ chưa cân sau` : ''} · tỷ lệ đang đặt 1:1`)}</> : note('Không nấu')}
              {head('GIAO')}
              {data.deliveries.length ? data.deliveries.map((t) => <div key={t.id}>{line(`${t.to_name} · ${t.code} · ${t.lines} dòng`, gtxt(t.grams))}</div>) : note('Không giao')}
              {waiting > 0 && note(waiting === data.deliveries.length ? 'Chờ chi nhánh xác nhận' : `${waiting} phiếu ${ST.sent}`)}
              {head('KHO BẾP CUỐI NGÀY')}
              {line('Đã nấu, còn ở bếp', gtxt(data.stock.cooked))}{line('Cấp đông', gtxt(data.stock.frozen))}{line('Hạt gốc', kgtxt(data.stock.raw))}
              {head('MUA HÀNG · HỦY')}
              {note(`Mua: ${data.purchases.count ? `${data.purchases.count} lần, ${data.purchases.total.toLocaleString('vi-VN')} đ` : 'không có'} · Hủy: ${data.waste.length ? data.waste.map((w) => `${w.name} ${Math.round(w.qty).toLocaleString('vi-VN')} ${w.unit === 'cai' ? 'cái' : w.unit}`).join(', ') : 'không có'}`)}
            </div>
          </section>
          <section className="card tight">
            <Link to="/bao-cao/bep" className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Xem số liệu chi tiết của bếp</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Báo cáo bếp ›</span></Link>
            <Link to="/kho" className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Kho bếp</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem ›</span></Link>
          </section>
          <div className="bar no-nav"><button type="button" className="btn lg block" onClick={copy}>Sao chép</button></div>
        </>
      )}
    </>
  );
}

const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const monthEnd = (d: string) => { const t = new Date(`${d.slice(0, 8)}01T00:00:00Z`); t.setUTCMonth(t.getUTCMonth() + 1); t.setUTCDate(0); return t.toISOString().slice(0, 10); };
const weekStart = (d: string) => { const t = new Date(`${d}T00:00:00Z`); const w = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - w); return t.toISOString().slice(0, 10); };
const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const kg = (n: number) => (Math.abs(n) >= 10000 ? `${(Math.round(n / 100) / 10).toLocaleString('vi-VN')} kg` : `${g(n)} g`);

/** Báo cáo bếp theo kỳ (thiết kế BK08): đồ bếp nấu ra đã đi đâu, việc của bếp, chi của bếp, tỷ lệ nấu thật. Chủ bếp và admin xem. */
export function KitchenReport() {
  const { scopeOutlets, outlet } = useApp();
  // Bếp trong phạm vi đang chọn (Tùng 09/12 16:26): đang ở bếp thì chỉ bếp đó; Cả chuỗi thì chọn bếp
  const kitchens = scopeOutlets.filter((o) => o.model === 'KITCHEN');
  const [pick, setPick] = useState('');
  const kid = (kitchens.some((k) => k.id === pick) ? pick : outlet?.model === 'KITCHEN' && kitchens.some((k) => k.id === outlet.id) ? outlet.id : kitchens[0]?.id) || '';
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('month');
  const [date, setDate] = useState(vnToday());
  const from = period === 'day' ? date : period === 'week' ? weekStart(date) : monthStart(date);
  const to = period === 'day' ? date : period === 'week' ? plus(weekStart(date), 6) : monthEnd(date);
  const { data, loading, error } = useLoad(() => (kid ? fetchKitchenPeriod(kid, from, to) : Promise.resolve(null)), [kid, from, to]);
  const label = period === 'day' ? ddmm(date) : period === 'week' ? `Tuần ${ddmm(from)}–${ddmm(to)}` : `Tháng ${date.slice(5, 7)}/${date.slice(0, 4)}`;
  const fp = data ? flowParts(data.flows) : null;
  const ratioGap = data ? data.ratios.reduce((t, r) => t + (r.cooked - r.raw), 0) : 0;
  return (
    <div className="screen">
      <Header title="Báo cáo bếp" sub={`${kitchens.find((k) => k.id === kid)?.name || 'Bếp'} · ${label}`} back="/bao-cao" />
      <main className="main no-nav">
        {kitchens.length > 1 && <div className="chips">{kitchens.map((k) => <button key={k.id} type="button" className={`chip ${k.id === kid ? 'on' : ''}`} onClick={() => setPick(k.id)}>{k.name}</button>)}</div>}
        <div className="seg">{(['day', 'week', 'month'] as const).map((p) => <button key={p} type="button" className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'day' ? 'Ngày' : p === 'week' ? 'Tuần' : 'Tháng'}</button>)}</div>
        <div className="row between">
          <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} onClick={() => setDate(plus(date, period === 'day' ? -1 : period === 'week' ? -7 : -30))} aria-label="Kỳ trước">‹</button>
          <strong className="small">{label}</strong>
          <button type="button" className="btn secondary" style={{ minHeight: 36, padding: '0 12px' }} disabled={to >= vnToday()} onClick={() => setDate(plus(date, period === 'day' ? 1 : period === 'week' ? 7 : 30))} aria-label="Kỳ sau">›</button>
        </div>
        {!kid ? <Empty icon="chart" title="Bạn chưa là chủ bếp nào" text="Báo cáo bếp dành cho chủ bếp chính và admin." /> : loading && !data ? <Loading />
          : error ? <Empty icon="warn" title="Chưa tải được báo cáo bếp" text={`${error}. Kiểm tra mạng rồi mở lại.`} /> : !data || !fp ? null : (
          <>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Đồ bếp nấu ra đã đi đâu</div>
              <div className="row between small"><span>Nấu ra trong kỳ · {kg(data.flows.made_g)}</span><strong className="num">{vnd(data.flows.made_vnd)}</strong></div>
              {data.flows.made_g > 0 ? (
                <>
                  <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', margin: '8px 0', background: 'var(--bg-200)' }}>
                    {fp.parts.map((p) => <i key={p.key} style={{ width: `${p.pct}%`, background: p.color }} />)}
                  </div>
                  {fp.parts.map((p) => (
                    <div key={p.key} className="row between small" style={{ padding: '2px 0' }}>
                      <span><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: p.color, marginRight: 6 }} />{p.label}</span>
                      <b className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8 }}>{p.pct}% · {g(p.vnd)}</b>
                    </div>
                  ))}
                  <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>
                    {fp.over ? `Không khớp: phần đã đi nhiều hơn phần nấu ra trong kỳ ${g(fp.over)} g, vì đồ nấu từ kỳ trước còn được bán, hủy hoặc trả về trong kỳ này. Xem kỳ dài hơn để khớp.`
                      : 'Năm phần cộng lại đúng 100%. Phần còn trong kho và đang giao lấy bằng phép trừ. Tiền tính theo giá hạt gốc, tỷ lệ 1:1.'}
                  </span>
                </>
              ) : <span className="small muted" style={{ display: 'block', marginTop: 4 }}>Kỳ này bếp chưa ghi mẻ nấu xong nào.</span>}
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Việc của bếp trong kỳ</div>
              <div className="row between small"><span>Mua hàng</span><span className="num">{vnd(data.work.purchase_vnd)}</span></div>
              <div className="row between small"><span>Mẻ nấu</span><span>{data.work.batches} mẻ</span></div>
              <div className="row between small"><span>Phiếu giao</span><span>{data.work.deliveries} phiếu</span></div>
              <div className="row between small"><span>Phiếu trả về đã nhận</span><span>{data.work.returns} phiếu</span></div>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Chi của bếp</div>
              <div className="row between small"><span>Hủy ở bếp</span><span className="num">− {g(data.kitchen_loss.waste_vnd)}</span></div>
              <div className="row between small"><span>Chênh lệch của bếp</span><span className="num">{data.kitchen_loss.diff_vnd > 0 ? '− ' : '+ '}{g(Math.abs(data.kitchen_loss.diff_vnd))}</span></div>
              <span className="xs muted">Vận hành và khấu hao của bếp xem ở Chi phí. Bếp không có doanh thu; nấu và giao chỉ chuyển hàng giữa các kho.</span>
            </section>
            <section className="card">
              <div className="strong" style={{ marginBottom: 4 }}>Tỷ lệ nấu thật</div>
              {data.ratios.length ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, whiteSpace: 'nowrap' }}>
                  <thead><tr className="muted"><th style={{ textAlign: 'left', fontWeight: 600 }}>Loại hạt</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Gốc lấy ra</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Nấu ra</th><th style={{ textAlign: 'right', fontWeight: 600 }}>100 g gốc ra</th></tr></thead>
                  <tbody>{data.ratios.map((r) => (
                    <tr key={r.name} style={{ borderTop: '1px solid var(--border)' }}><td style={{ padding: '6px 0' }}>{r.name}</td><td className="num" style={{ textAlign: 'right' }}>{g(r.raw)} g</td><td className="num" style={{ textAlign: 'right' }}>{g(r.cooked)} g</td><td className="num" style={{ textAlign: 'right' }}>{r.raw ? Math.round((r.cooked / r.raw) * 100) : 0} g</td></tr>
                  ))}</tbody>
                </table>
              ) : <span className="small muted">Kỳ này chưa có mẻ cân trước, cân sau.</span>}
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>App đang tính giá vốn theo 1:1. Kỳ này nấu ra {ratioGap >= 0 ? 'nhiều' : 'ít'} hơn hạt gốc {g(Math.abs(ratioGap))} g; chỉ để xem, không cộng vào lãi.</span>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
