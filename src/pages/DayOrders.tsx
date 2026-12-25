import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import type { Range } from '../lib/period';
import { invoicePeriod, offOf } from '../lib/invoicePeriod';
import { PeriodStep } from '../components/PeriodStep';
import { pctOf, savedDiscRows, showLineDisc } from '../lib/discount';
import { PaidWhenSheet, type PayTarget } from '../components/PaidWhen';
import { saleTime, setOrderPay, useSaleDays } from '../lib/backdate';
import MoveDateSheet from '../components/MoveDateSheet';
import { BuffetTag, buffetSummary } from '../components/BuffetSheet';
import { ddmm, timeHM, vnd, vnToday, weekdayLabel } from '../lib/format';
import { DateRange, Empty, Header, Icon, Loading, Nav, confirmDialog, useToast } from '../components/ui';

const PAGE = 40;
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * Hóa đơn: mọi đơn đã ghi của cơ sở, xem theo Ngày · Tuần · Tháng · Tất cả, lùi tới bằng ‹ › hoặc bấm tên kỳ chọn ngày (HD01–HD04, Tùng duyệt 22/12 10:54).
 * Nhân viên chỉ có Ngày, Tuần (Tùng 17/11 08:44).
 * Mỗi đơn một thẻ: nửa trên bấm để mở chi tiết; nửa dưới đánh dấu Đơn tặng, Nhận t.mặt, Nhận c.khoản.
 * Chỉ đơn chưa đánh dấu mới bấm được; đã đánh dấu thì ô đó nền xanh, muốn đổi phải vào Sửa đơn.
 * Mở từ Trang chủ (nút Tất cả ở Đơn gần đây) và từ Báo cáo (?d=ngày, ?ky=month&off=-1&chua-nhan=1).
 */
export default function Invoices() {
  const { outlet, catalog, canManage, bump, dataVersion } = useApp();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const today = vnToday();
  const { range, off, from, to, label } = invoicePeriod(sp, canManage);
  const cust = range === 'all' && !!from; // Tất cả: lọc Từ ngày – Đến ngày (?tu=&den=), giống Báo cáo và Chi phí (Tùng 02/12)
  const only = sp.get('chua-nhan') === '1'; // đang lọc đơn chưa nhận tiền
  const [firstDay, setFirstDay] = useState<string | null>(null);

  const [rows, setRows] = useState<any[] | null>(null);
  const [more, setMore] = useState(false);
  const [days, setDays] = useState<Record<string, { orders: number; parts: number; gifts: number; revenue: number }>>({});
  const [unpaid, setUnpaid] = useState<{ n: number; vnd: number } | null>(null);
  const [near, setNear] = useState<{ d: string; n: number } | null>(null); // ngày không có đơn: ngày bán gần nhất trước đó (HD03)
  const turn = useRef(0); // bấm ‹ › nhanh: bỏ kết quả của kỳ đã rời đi
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; text: string } | null>(null);
  // Chọn nhiều đơn để đổi ngày bán (chủ cơ sở, quản trị; thiết kế X09)
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [payOld, setPayOld] = useState<PayTarget | null>(null); // đơn ngày trước: hỏi khách trả tiền mặt lúc nào (0219)
  const saleDays = useSaleDays(outlet?.id);
  const [movedFrom, setMovedFrom] = useState<Record<string, string>>({});

  async function load(offset: number) {
    if (!outlet) return;
    const my = offset === 0 ? ++turn.current : turn.current;
    let qy = supabase.from('orders')
      .select('id,seq_in_day,business_date,placed_at,total_vnd,discount_vnd,discount_kind,discount_value,card_count,card_unit_vnd,is_gift,payment_method,paid_on,backdated,customer_name,channel,order_lines(id,qty,product_id,container,unit_price_vnd,discount_qty,discount_unit_vnd,buffet_combo_id,order_line_items(ingredient_id,qty))')
      .eq('outlet_id', outlet.id).eq('status', 'active').lte('business_date', to)
      .order('business_date', { ascending: false }).order('placed_at', { ascending: false }).range(offset, offset + PAGE - 1);
    if (from) qy = qy.gte('business_date', from);
    // Lọc: chỉ đơn chưa đánh dấu nhận tiền và không phải đơn tặng (cùng điều kiện với con số Chưa nhận)
    if (only) qy = qy.eq('is_gift', false).is('payment_method', null).gt('total_vnd', 0);
    const { data } = await qy;
    if (my !== turn.current) return;
    const got = (data || []) as any[];
    setRows((r) => (offset === 0 ? got : [...(r || []), ...got]));
    // Đơn được chuyển ngày: ghi "Chuyển từ dd/mm" (đọc lịch sử sửa đơn; nhân viên không đọc được thì bỏ qua)
    if (canManage && got.length) {
      const { data: mv } = await supabase.from('audit_log').select('row_id,new_row').eq('table_name', 'orders').eq('action', 'move').in('row_id', got.map((x) => x.id));
      if (my !== turn.current) return;
      const m: Record<string, string> = {};
      ((mv || []) as any[]).forEach((x) => { if (x.new_row?.moved_from) m[x.row_id] = x.new_row.moved_from; });
      setMovedFrom((old) => (offset === 0 ? m : { ...old, ...m }));
    }
    setMore(got.length === PAGE);
    if (offset === 0) {
      let dq = supabase.from('v_daily_sales').select('business_date,orders_count,gift_orders_count,bottles,gift_bottles,revenue_vnd').eq('outlet_id', outlet.id).lte('business_date', to);
      if (from) dq = dq.gte('business_date', from);
      const { data: ds } = await dq;
      if (my !== turn.current) return;
      setDays(Object.fromEntries(((ds || []) as any[]).map((x) => [x.business_date, { orders: x.orders_count, parts: x.bottles - x.gift_bottles, gifts: x.gift_orders_count, revenue: x.revenue_vnd }])));
      // Chưa nhận: đơn chưa đánh dấu nhận tiền và không phải đơn tặng, trong cùng khoảng ngày
      let n = 0, v = 0;
      for (let off = 0; ; off += 1000) {
        let uq = supabase.from('orders').select('total_vnd').eq('outlet_id', outlet.id).eq('status', 'active').eq('is_gift', false)
          .is('payment_method', null).gt('total_vnd', 0).lte('business_date', to).order('id').range(off, off + 999);
        if (from) uq = uq.gte('business_date', from);
        const { data: us } = await uq;
        if (my !== turn.current) return;
        const got2 = (us || []) as any[];
        n += got2.length;
        v += got2.reduce((a, x) => a + x.total_vnd, 0);
        if (got2.length < 1000) break;
      }
      setUnpaid({ n, vnd: v });
      if (!got.length && !only && range === 'day' && from) {
        const { data: pv } = await supabase.from('v_daily_sales').select('business_date,orders_count').eq('outlet_id', outlet.id).lt('business_date', from).gt('orders_count', 0).order('business_date', { ascending: false }).limit(1);
        if (my !== turn.current) return;
        const x = (pv as any[] | null)?.[0];
        setNear(x ? { d: x.business_date, n: x.orders_count } : null);
      }
    }
  }
  useEffect(() => {
    setRows(null);
    setErr(null);
    setSel(null);
    setNear(null);
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet?.id, range, dataVersion, from, to, only]);

  // Ngày đầu tiên có đơn: mốc mặc định cho ô Từ ngày
  useEffect(() => {
    if (!outlet || range !== 'all') return;
    supabase.from('orders').select('business_date').eq('outlet_id', outlet.id).eq('status', 'active')
      .order('business_date').limit(1).then(({ data }) => setFirstDay((data as any[])?.[0]?.business_date || null));
  }, [outlet?.id, range]);

  if (!outlet) return null;
  const name = (pid: string) => catalog?.allProducts.find((x) => x.id === pid)?.name || 'Món đã bỏ';
  /** Đổi kỳ: giữ bộ lọc đơn chưa nhận tiền đang bật */
  const go = (r: Range, o = 0, extra: Record<string, string> = {}, flt = only) => {
    const p = new URLSearchParams(extra);
    if (r !== 'day' || o) p.set('ky', r);
    if (o) p.set('off', String(o));
    if (flt) p.set('chua-nhan', '1');
    setSp(p, { replace: true });
  };
  const sum = Object.values(days).reduce((a, x) => ({ orders: a.orders + x.orders, parts: a.parts + x.parts, gifts: a.gifts + x.gifts, revenue: a.revenue + x.revenue }), { orders: 0, parts: 0, gifts: 0, revenue: 0 });

  /** Đánh dấu cho đơn CHƯA đánh dấu. Đơn đã đánh dấu thì muốn đổi phải vào Sửa đơn (chủ cơ sở). */
  async function mark(o: any, k: 'cash' | 'transfer' | 'gift') {
    if (busyId || o.payment_method || o.is_gift) return;
    setErr(null);
    if (k === 'cash' && saleDays && o.business_date < vnToday() && o.total_vnd > 0) return setPayOld(o);
    if (k === 'gift' && !(await confirmDialog({ title: 'Đánh dấu đơn tặng?', text: `Đơn ${vnd(o.total_vnd)} sẽ tính 0 đ, hàng vẫn trừ, số đơn giữ nguyên. Sau khi đánh dấu, muốn đổi lại phải vào Sửa đơn.`, ok: 'Đơn tặng', cancel: 'Thôi' }))) return;
    setBusyId(o.id);
    const { error } = k === 'gift'
      ? await supabase.rpc('fn_set_order_gift', { p_order: o.id, p_gift: true })
      : await setOrderPay(o.id, k);
    setBusyId(null);
    if (error) return setErr({ id: o.id, text: errorText(error) });
    toast.show('Đã đánh dấu');
    bump();
  }

  /** Danh sách đơn không tách ít đường: gộp các dòng cùng món, cùng bao bì (chi tiết đơn mới hiện ít đường). */
  const merged = (ls: any[]) => {
    const m = new Map<string, any>();
    ls.forEach((l) => {
      const k = (l.order_line_items || []).length ? l.id : `${l.product_id}-${l.container}`; // mỗi chai Buffet một dòng
      const x = m.get(k);
      if (x) { x.qty += l.qty; x.discount_qty += l.discount_qty || 0; x.discount_unit_vnd = x.discount_unit_vnd || l.discount_unit_vnd; }
      else m.set(k, { ...l, discount_qty: l.discount_qty || 0 });
    });
    return [...m.values()];
  };
  const minMove = vnToday(-6);
  const movable = (o: any) => o.channel !== 'aggregate' && o.business_date >= minMove;
  const picked = (rows || []).filter((o) => sel?.has(o.id));
  const toggle = (o: any) => {
    if (!sel || !movable(o)) return;
    const n = new Set(sel);
    if (n.has(o.id)) n.delete(o.id); else n.add(o.id);
    setSel(n);
  };
  /** Nhãn giảm của một dòng đã lưu: theo kiểu giảm của đơn (0063); đơn cũ thì suy 5%/10% như trước. */
  const lineDisc = (o: any, l: any) => o.discount_kind === 'per_part' ? `Giảm · ${l.discount_qty} phần × ${vnd(l.discount_unit_vnd)}`
    : `Giảm ${pctOf(l.unit_price_vnd, l.discount_unit_vnd)}% · ${l.discount_qty} phần × ${vnd(l.discount_unit_vnd)}`;
  let lastDay = '';
  return (
    <div className="screen">
      <Header title={sel ? `Đã chọn ${sel.size} đơn` : 'Hóa đơn'} sub={outlet.name} back={sel ? undefined : true}
        right={canManage && rows && rows.length > 0 ? (
          <button type="button" className="small strong" style={{ border: 0, background: 'transparent', color: 'var(--ink-brand)', minHeight: 44, padding: '0 8px', cursor: 'pointer' }}
            onClick={() => setSel(sel ? null : new Set())}>{sel ? 'Xong' : 'Chọn'}</button>
        ) : undefined} />
      <main className={`main${sel ? ' with-bar' : ''}`}>
        {sel && (
          <>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="chip" onClick={() => setSel(new Set((rows || []).filter(movable).map((o) => o.id)))}>Chọn tất cả</button>
              <button type="button" className="chip" disabled={!sel.size} onClick={() => setSel(new Set())}>Bỏ chọn</button>
            </div>
            <span className="xs muted">Chạm vào đơn để chọn, rồi bấm Đổi ngày. Chỉ đổi được đơn trong 7 ngày gần nhất.</span>
          </>
        )}
        <div className="chips fit4" style={canManage ? undefined : { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          {([['day', 'Ngày'], ['week', 'Tuần'], ...(canManage ? [['month', 'Tháng'], ['all', 'Tất cả']] : [])] as [Range, string][]).map(([k, l]) => (
            <button key={k} type="button" className={`chip ${range === k ? 'on' : ''}`} aria-pressed={range === k} onClick={() => go(k)}>{l}</button>
          ))}
        </div>
        {range !== 'all' && <PeriodStep range={range} off={off} label={label} day={to} onOff={(o) => go(range, o)} onDay={(x) => go(range, offOf(range, x, today))} />}
        {canManage && range === 'all' && (
          <>
            <DateRange from={from || firstDay || today} to={to} max={today}
              onChange={(f, t) => go('all', 0, { tu: f, den: t })} />
            {cust && <button className="btn quiet sm" style={{ alignSelf: 'flex-start', marginTop: -6 }} onClick={() => go('all')}>Đặt lại: xem toàn bộ</button>}
          </>
        )}
        {!rows ? (
          <Loading />
        ) : rows.length === 0 && !only ? (
          <Empty icon="cart" title={range === 'day' ? (off === 0 ? 'Hôm nay chưa có đơn nào' : `Ngày ${ddmm(to)} không có đơn nào`) : 'Không có đơn nào trong khoảng này'}
            text={near ? `Ngày bán gần nhất trước đó là ${weekdayLabel(near.d)}, có ${near.n} đơn.` : 'Đơn ghi ở màn Bán sẽ hiện ở đây.'}>
            {near && <button type="button" className={off === 0 ? 'btn secondary' : 'btn'} onClick={() => go('day', offOf('day', near.d, today))}>Xem ngày {ddmm(near.d)}</button>}
            {(off === 0 || !near) && <Link to="/ban" className="btn">Ghi đơn</Link>}
          </Empty>
        ) : (
          <>
            <section className="card" style={{ display: 'flex', flexDirection: 'row', alignItems: 'stretch', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: only ? '0 0 auto' : 1, opacity: only ? 0.45 : 1 }}>
                <span className="small strong muted">{sum.orders} đơn · {sum.parts} phần{sum.gifts ? ` · ${sum.gifts} đơn tặng` : ''}</span>
                <span style={{ fontSize: sum.revenue >= 1000000 ? 20 : 26, lineHeight: '34px', fontWeight: 700, whiteSpace: 'nowrap' }} className="num">{vnd(sum.revenue)}</span>
              </div>
              {unpaid && !only && <span aria-hidden style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)' }} />}
              {unpaid && (
                <div className={only ? 'unpaid-on' : ''} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 2, flex: 1, minWidth: 0,
                  ...(only ? { margin: '-16px -16px -16px 0', padding: '16px 14px 16px 12px', borderRadius: '0 var(--radius-lg) var(--radius-lg) 0' } : {}) }}>
                  <span className="row between" style={{ gap: 6, alignItems: 'baseline' }}>
                    <span className={`small strong ${only ? '' : 'muted'}`} style={{ whiteSpace: 'nowrap', color: only ? 'var(--warn)' : undefined }}>{unpaid.n > 0 ? `Chưa nhận · ${unpaid.n} đơn` : 'Chưa nhận'}</span>
                    {(unpaid.n > 0 || only) && (
                      <button type="button" aria-pressed={only} className="small strong" style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', whiteSpace: 'nowrap', color: only ? 'var(--warn)' : 'var(--ink-brand)' }}
                        onClick={() => go(range, off, cust ? { tu: from!, den: to } : {}, !only)}>{only ? 'Bỏ lọc' : 'Lọc'}</button>
                    )}
                  </span>
                  <span style={{ fontSize: 18, fontWeight: 700, color: unpaid.vnd > 0 ? 'var(--warn)' : 'var(--ink-muted)' }} className="num">{vnd(unpaid.vnd)}</span>
                </div>
              )}
            </section>
            {only && (
              <span className="xs strong" style={{ color: 'var(--warn)' }}>
                {rows.length > 0 ? `Đang chỉ hiện ${unpaid?.n ?? rows.length} đơn chưa nhận tiền. Đánh dấu xong đơn nào thì đơn đó rời khỏi danh sách.` : 'Không còn đơn nào chưa nhận tiền trong khoảng này. Bấm Bỏ lọc để xem lại mọi đơn.'}
              </span>
            )}
            {rows.map((o: any) => {
              const head = o.business_date !== lastDay;
              lastDay = o.business_date;
              const dd = days[o.business_date];
              const busy = busyId === o.id;
              const on = o.is_gift ? 'gift' : o.payment_method;
              return (
                <div key={o.id} style={{ display: 'contents' }}>
                  {head && range !== 'day' && (
                    <div className="row between small strong" style={{ padding: '4px 4px 0' }}>
                      <span>{o.business_date === today ? 'Hôm nay' : weekdayLabel(o.business_date).split(',')[0]}, {dmy(o.business_date)}</span>
                      {dd && <span className="num" style={{ color: 'var(--ink-brand)' }}>{dd.orders} đơn · {vnd(dd.revenue)}</span>}
                    </div>
                  )}
                  <article className="inv" style={sel && !movable(o) ? { opacity: 0.5 } : sel?.has(o.id) ? { outline: '2px solid var(--brand)' } : undefined}>
                    <Link to={`/bao-cao/don/${o.id}?from=ds`} className="inv-top" aria-label={sel ? `${sel.has(o.id) ? 'Bỏ chọn' : 'Chọn'} đơn số ${o.seq_in_day}` : `Đơn số ${o.seq_in_day} ${o.backdated ? 'ghi bù' : `lúc ${timeHM(o.placed_at)}`}, ${vnd(o.total_vnd)}. Mở chi tiết`}
                      aria-pressed={sel ? sel.has(o.id) : undefined}
                      onClick={sel ? (e) => { e.preventDefault(); toggle(o); } : undefined}>
                      <span className="row between">
                        <span className="row" style={{ gap: 8 }}>
                          {sel && <span aria-hidden className={`check-box ${sel.has(o.id) ? 'on' : ''}`}>{sel.has(o.id) && <Icon name="check" size={16} sw={3} />}</span>}
                          <span className="small muted num">{saleTime(o)} · đơn số {o.seq_in_day}{o.payment_method === 'cash' && o.paid_on ? ` · trả ${ddmm(o.paid_on)}` : ''}{o.channel === 'aggregate' ? ' · bổ sung' : ''}</span>
                        </span>
                        {!sel && <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />}
                      </span>
                      {movedFrom[o.id] && <span className="xs strong" style={{ color: 'var(--ink-brand)' }}>Chuyển từ {ddmm(movedFrom[o.id])}</span>}
                      <span className="strong" style={{ fontSize: 16 }}>{o.customer_name || 'Khách lẻ'}</span>
                      {merged(o.order_lines).map((l: any, i: number) => (
                        <span key={i} style={{ display: 'contents' }}>
                          <span className="ln"><span>{name(l.product_id)}{l.container === 'coc' ? ' · cốc giấy' : ''}{(l.order_line_items || []).length > 0 && <BuffetTag items={Object.fromEntries(l.order_line_items.map((x: any) => [x.ingredient_id, Number(x.qty)]))} combo={l.buffet_combo_id} tierOf={(id: string) => catalog?.ingredientById[id]?.buffet_tier} />}</span><span className="num">× {l.qty}</span></span>
                          {(l.order_line_items || []).length > 0 && (
                            <span className="xs muted" style={{ marginTop: -4 }}>
                              {buffetSummary(Object.fromEntries(l.order_line_items.map((x: any) => [x.ingredient_id, Number(x.qty)])), (id) => catalog?.ingredientById[id])} · {vnd(l.unit_price_vnd)}
                            </span>
                          )}
                          {showLineDisc(o, o.order_lines) && l.discount_qty > 0 && (
                            <span className="line-disc" style={{ marginTop: -4 }}><span>{lineDisc(o, l)}</span><span>− {vnd(l.discount_qty * l.discount_unit_vnd)}</span></span>
                          )}
                        </span>
                      ))}
                      {o.discount_vnd > 0 && savedDiscRows(o, o.order_lines).map((r) => (
                        <span key={r.label} className="line-disc"><span>{r.label}</span><span>− {vnd(r.vnd)}</span></span>
                      ))}
                      <span className="row" style={{ justifyContent: 'flex-end', gap: 8, alignItems: 'baseline' }}>
                        <span className="small muted">Tổng cộng</span>
                        <span className="num" style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink-brand)' }}>{vnd(o.total_vnd)}</span>
                      </span>
                    </Link>
                    {!sel && <div className="inv-bot">
                      <div className="seg3" role="group" aria-label="Đánh dấu nhận tiền">
                        {([['gift', 'Đơn tặng'], ['cash', 'Nhận t.mặt'], ['transfer', 'Nhận c.khoản']] as ['cash' | 'transfer' | 'gift', string][]).map(([k, l]) => (
                          <button key={k} type="button" aria-pressed={on === k} className={on === k ? 'on' : ''} disabled={busy || (!!on && on !== k)}
                            aria-disabled={!!on} style={on === k ? { cursor: 'default' } : undefined} onClick={() => mark(o, k)}>
                            {on === k && <Icon name="check" size={15} sw={2.6} />}{l}
                          </button>
                        ))}
                      </div>
                      {err && err.id === o.id && <span className="err" style={{ display: 'block', marginTop: 8 }}>{err.text}</span>}
                    </div>}
                  </article>
                </div>
              );
            })}
            {more && <button className="btn secondary block" onClick={() => load(rows.length)}>Xem thêm</button>}
          </>
        )}
      </main>
      {sel && (
        <div className="bar no-nav">
          <button className="btn lg block" disabled={!picked.length} onClick={() => setMoveOpen(true)}>
            <Icon name="calendar" size={20} /> {picked.length ? `Đổi ngày ${picked.length} đơn · ${vnd(picked.reduce((a, o) => a + o.total_vnd, 0))}` : 'Chọn đơn để đổi ngày'}
          </button>
        </div>
      )}
      {payOld && <PaidWhenSheet outletId={outlet.id} order={payOld} onClose={() => setPayOld(null)} onDone={() => { setPayOld(null); toast.show('Đã đánh dấu tiền mặt'); bump(); }} />}
      {moveOpen && picked.length > 0 && (
        <MoveDateSheet outletId={outlet.id}
          orders={picked.map((o) => ({ id: o.id, seq: o.seq_in_day, date: o.business_date, time: saleTime(o), customer: o.customer_name || 'Khách lẻ',
            total: o.total_vnd, cash: o.payment_method === 'cash', parts: o.order_lines.reduce((a: number, l: any) => a + l.qty, 0) }))}
          onClose={() => setMoveOpen(false)}
          onDone={(r) => {
            setMoveOpen(false);
            setSel(null);
            toast.show(`Đã chuyển ${r.moved.length} đơn sang ${ddmm(r.business_date)}`);
            bump();
          }} />
      )}
      {!sel && <Nav />}
    </div>
  );
}
