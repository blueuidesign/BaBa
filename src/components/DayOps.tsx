import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { ddmm, vnd } from '../lib/format';
import { cashDiff, fetchDayReport, handoverLine, localDate, localHM, moneyBlock } from '../lib/dayReport';
import { handoverHM } from '../lib/afterCount';

const ok = { color: 'var(--ink-brand)', fontWeight: 700 } as const;
const bad = { color: 'var(--danger)', fontWeight: 700 } as const;
const hmm = (m: number) => `${Math.floor(m / 60)} giờ ${String(m % 60).padStart(2, '0')} phút`;

/**
 * Phần vận hành trong ngày ở tab Báo cáo của chi nhánh (thiết kế BK11, bản mới của Z19): báo cáo gửi chủ, chấm công, ghi cuối ngày,
 * tiền và két, đối chiếu nguyên liệu. Việc bất thường trong ca là DayOdd, đặt dưới thẻ Lãi gộp (BV01). Theo món, hàng hỏng, hóa đơn giữ như cũ ở phần dưới.
 */
export function DayOps({ outletId, date, part }: { outletId: string; date: string; part: 'top' | 'body' }) {
  const { data } = useLoad(async () => {
    const r = await fetchDayReport(outletId, date);
    const [weighs, ret, cups] = await Promise.all([
      // 0181: mỗi nguyên liệu một dòng tổng quy gốc, kèm lượng đã cân và lệch (C7: hiện ở Báo cáo cuối ngày)
      r.end ? supabase.rpc('fn_day_end_weigh_detail', { p_day_end: r.end.id }) : Promise.resolve({ data: [] }),
      r.end ? supabase.from('stock_transfers').select('stock_transfer_lines(qty)').eq('day_end_id', r.end.id).eq('hidden', false) : Promise.resolve({ data: [] }),
      r.end ? supabase.rpc('fn_day_end_cup_detail', { p_day_end: r.end.id }) : Promise.resolve({ data: [] }) // 0218, HB05
    ]);
    return { r, weighs: (weighs.data || []) as any[], cups: (cups.data || []) as { product_id: string; name: string; net: number; short: number; extra: number; money: number }[], returned: ((ret.data || []) as any[]).flatMap((t) => t.stock_transfer_lines || []).reduce((a: number, l: { qty: number }) => a + Number(l.qty), 0) };
  }, [outletId, date]);
  if (!data) return null;
  const { r, cups } = data;
  const e = r.end;
  const link = `/bao-cao-ngay?o=${outletId}&d=${date}`;
  if (part === 'top') return (
    <Link to={link} className="card list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
        <span className="small strong">Báo cáo gửi chủ</span>
        <span className="xs muted">{e ? `Ghi cuối ngày ${localHM(e.created_at)}${localDate(e.created_at) !== date ? ` ngày ${ddmm(localDate(e.created_at))}` : ''} · số liệu luôn mới nhất` : 'Chưa ghi cuối ngày · số liệu luôn mới nhất'}</span>
      </span>
      <span className="small strong" style={{ color: 'var(--ink-brand)' }}>{e ? 'Xem, sao chép ›' : 'Mở ›'}</span>
    </Link>
  );
  const row = (a: React.ReactNode, b: React.ReactNode, style?: React.CSSProperties) => (
    <div className="row between small" style={{ padding: '3px 0' }}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap', paddingLeft: 8, ...style }}>{b}</span></div>
  );
  const cd = e ? cashDiff(e) : null;
  const over = data.weighs.filter((w) => w.over);
  const g = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('vi-VN')} g`;
  return (
    <>
      <section className="card">
        <div className="row between"><span className="strong">Chấm công</span><Link to="/bang-cong" className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem ›</Link></div>
        {r.att.length ? r.att.map((a) => row(`${a.name} · vào ${a.in_time || '–'} · ra ${a.out_time || (a.out_missing ? 'chưa chấm' : '–')}`, hmm(a.work_minutes), a.in_late || a.out_missing ? bad : undefined)) : <span className="small muted">Chưa ai chấm công ngày này.</span>}
        <div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>{row('Ghi cuối ngày', e ? `${localHM(e.created_at)} ✓` : 'chưa ghi', e ? ok : bad)}</div>
      </section>
      {e && (
        <section className="card">
          <div className="strong" style={{ marginBottom: 2 }}>Tiền và két</div>
          {/* 0162 (BL04, Tùng 11/12 14:28): lẽ ra trong hộp tính lại từ dữ liệu mới nhất, dạng phép tính */}
          {(() => { const m = moneyBlock(r); const ind = { paddingLeft: 12 }; return (<>
            {row('Két đầu ca', m.open == null ? 'chưa ghi' : vnd(m.open))}
            {m.givenShift > 0 && row(<span style={ind}>+ Chủ giao trong ca</span>, vnd(m.givenShift))}
            {m.spent > 0 && row(<span style={ind}>− Chi từ két</span>, vnd(m.spent))}
            {row(<span style={ind}>+ Bán tiền mặt</span>, vnd(m.cash - m.cashOld))}
            {m.cashOld > 0 && row(<span style={ind}>+ Thu tiền đơn ngày trước</span>, vnd(m.cashOld))}
            {m.taken > 0 && row(<span style={ind}>− Giao chủ trong ca</span>, vnd(m.taken))}
            {row(<span style={{ ...ind, fontWeight: 700 }}>= Lẽ ra trong hộp</span>, <b>{vnd(m.total)}</b>)}
          </>); })()}
          <div style={{ borderTop: '1px solid var(--border)', marginTop: 4 }}>{row('Đếm được', e.cash_counted_vnd != null ? <>{vnd(e.cash_counted_vnd)} <span style={cd ? bad : ok}>{cd ? `(${cd > 0 ? '+' : '−'}${vnd(Math.abs(cd))})` : '✓'}</span></> : 'chưa đếm')}{!!e.cash_topup_vnd && row('Nhân viên bù', `+${vnd(e.cash_topup_vnd)}`)}{(r.laterBu || []).map((h) => <div key={h.id}>{row(`Nhân viên bù lúc bàn giao ${localHM(h.created_at)}`, `+${vnd(h.topup_vnd || 0)}`)}</div>)}</div>
          {/* 0171: số trên là lúc đếm; tiền mặt đổi sau khi đếm ghi một dòng */}
          {!!r.after?.delta_vnd && <span className="xs muted" style={{ display: 'block' }}>Sau khi đếm {localHM(e.created_at)}: tiền mặt {r.after.delta_vnd > 0 ? '+' : '−'}{vnd(Math.abs(r.after.delta_vnd))} · {r.after.pending_vnd === 0 && handoverHM(r.after) ? `đã gộp vào bàn giao ${handoverHM(r.after)}` : 'chưa đếm'}</span>}
          {r.transfer > 0 && row('Chuyển khoản (chỉ ghi ra)', vnd(r.transfer))}
          {/* 0168, đổi tên ở 0177 (Tùng 14/12 10:48): khoản không lấy từ két, không trừ két */}
          {(r.offShiftExpenses || []).length > 0 && row('Chi không lấy từ két (chỉ ghi ra)', vnd(r.offShiftExpenses!.reduce((a, x) => a + x.amount, 0)))}
          <span className="xs muted">{handoverLine(r.handover)}</span>
        </section>
      )}
      {!data.weighs.length && e?.weigh_skipped && <section className="card" style={{ gap: 2 }}><div className="row between"><span className="strong">Đối chiếu nguyên liệu</span><span className="small strong">Không kiểm</span></div><span className="xs muted">Ngày này không bắt buộc kiểm. Lệch, nếu có, hiện ở ngày kiểm kế tiếp.</span></section>}
      {(data.weighs.length > 0 || cups.length > 0) && (() => {
        const th = (a: string, b: string) => <div className="row xs muted" style={{ borderBottom: '1px solid var(--border)', padding: '4px 0' }}><span className="grow">{a}</span><span style={{ width: 72, textAlign: 'right' }}>{b}</span><span style={{ width: 72, textAlign: 'right' }}>Lệch</span></div>;
        const base = data.weighs.filter((w) => w.baseline).length;
        const money = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(n).toLocaleString('vi-VN')} đ`;
        const ing = data.weighs.reduce((a, w) => a + Number(w.money || 0), 0), cup = cups.reduce((a, c) => a + Number(c.money || 0), 0), lack = cups.reduce((a, c) => a + c.short, 0);
        return (
        <section className="card">
          <div className="row between"><span className="strong">Đối chiếu nguyên liệu</span><Link to={`/bao-cao/doi-chieu-kho?d=${date}`} className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem hết ›</Link></div>
          {data.weighs.length > 0 && row('Đã cân', `${data.weighs.length} loại · ${over.length ? `${over.length} vượt mức` : base === data.weighs.length ? 'số khởi đầu' : 'trong mức'}`, over.length ? bad : undefined)}
          {/* HB05 (Tùng 24/12 16:23): ly chia sẵn đếm theo ly, hiện riêng */}
          {cups.length > 0 && row('Ly chia sẵn đã đếm', `${cups.length} món · ${lack ? `thiếu ${lack} ly` : 'không thiếu'}`, lack ? bad : undefined)}
          {data.weighs.length > 0 && th(`Nguyên liệu${data.weighs.some((w) => w.basis === 'raw') ? ' (quy gốc)' : ''}`, 'Đã cân')}
          {data.weighs.map((w) => (
            <div key={w.ingredient_id} className="row small" style={{ padding: '2px 0' }}>
              <span className="grow">{w.name}{w.estimated ? <span className="xs muted"> chưa cân</span> : null}</span>
              <span className="num" style={{ width: 72, textAlign: 'right' }}>{Math.round(Number(w.net_qty)).toLocaleString('vi-VN')} {w.unit === 'ml' ? 'ml' : 'g'}</span>
              <span className={w.baseline ? 'xs muted' : 'num'} style={{ width: 72, textAlign: 'right', ...(w.over ? bad : {}) }}>{w.baseline ? 'khởi đầu' : Number(w.diff_qty) ? g(Number(w.diff_qty)).replace(' g', '') : '0'}</span>
            </div>
          ))}
          {base > 0 && <span className="xs muted">Khởi đầu: kho vừa đặt về 0 nên app lấy số cân làm tồn, chưa tính lệch.</span>}
          {cups.length > 0 && <div style={{ marginTop: 6 }}>{th('Ly chia sẵn', 'Đếm được')}</div>}
          {cups.map((c) => (
            <div key={c.product_id} className="row small" style={{ padding: '2px 0' }}>
              <span className="grow">{c.name}</span>
              <span className="num" style={{ width: 72, textAlign: 'right' }}>{c.net} ly</span>
              <span className="num" style={{ width: 72, textAlign: 'right', ...(c.short ? bad : {}) }}>{c.short ? `−${c.short}` : c.extra ? `dư ${c.extra}` : '0'}</span>
            </div>
          ))}
          {(ing !== 0 || cup !== 0) && <div style={{ borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 2 }}>
            {ing !== 0 && cup !== 0 && <>{row('Nguyên liệu lệch', money(ing))}{row('Ly thiếu', money(cup))}</>}
            {row('Ước tính tiền lệch', <b>{money(ing + cup)}</b>)}
          </div>}
          {data.returned > 0 && row('Trả về bếp', `${Math.round(data.returned).toLocaleString('vi-VN')} g`)}
        </section>);
      })()}
    </>
  );
}

/**
 * Việc bất thường trong ca (thiết kế BV01–BV02, Tùng 11/12 15:57, 16:00): nằm dưới thẻ Lãi gộp, hiện tối đa 2 việc theo giờ, sớm trước;
 * nhiều hơn thì cuối danh sách có "Hiện thêm N việc" mở tại chỗ, mở rồi có "Thu gọn". Đổi ngày thì thu gọn lại (Revenue đặt key theo ngày).
 */
export function DayOdd({ outletId, date }: { outletId: string; date: string }) {
  const [open, setOpen] = useState(false);
  const { data: outs } = useLoad(async () => {
    const { data } = await supabase.from('stock_out_sales').select('kind,reason,note,created_at,ingredients(name),products(short_name)').eq('outlet_id', outletId).eq('business_date', date).order('created_at');
    return (data || []) as any[];
  }, [outletId, date]);
  if (!outs || !outs.length) return null;
  const shown = open ? outs : outs.slice(0, 2);
  return (
    <section className="card tight">
      <div className="strong" style={{ padding: '10px 0 2px' }}>Việc bất thường trong ca</div>
      {shown.map((o, n) => (
        <Link key={n} to="/bao-cao/can-xu-ly" className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="small">{localHM(o.created_at)} · {o.kind === 'out_of_stock' ? `bán ${o.products?.short_name || '1 ly'} khi sổ báo hết ${(o.ingredients?.name || '').toLowerCase()}` : 'bán trước khi nhận hàng của bếp'}</span>
            <span className="xs muted">"{o.reason}"{o.note ? ` · ${o.note}` : ''}</span>
          </span><span className="muted">›</span>
        </Link>
      ))}
      {outs.length > 2 && (
        <button type="button" className="small strong" onClick={() => setOpen(!open)}
          style={{ background: 'none', border: 0, borderTop: '1px solid var(--border)', padding: '10px 0', width: '100%', color: 'var(--ink-brand)', cursor: 'pointer', font: 'inherit', fontWeight: 700 }}>
          {open ? 'Thu gọn ▴' : `Hiện thêm ${outs.length - 2} việc ▾`}
        </button>
      )}
    </section>
  );
}
