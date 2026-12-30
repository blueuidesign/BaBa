import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { timeHM, vnd, vnToday, vnDay } from '../lib/format';
import { pctOf, savedDiscRows, showLineDisc } from '../lib/discount';
import { BuffetTag, buffetSummary } from '../components/BuffetSheet';
import { CashTimingCard, useCashTiming } from '../components/CashTiming';
import { PaidWhenSheet } from '../components/PaidWhen';
import { saleTime, setOrderPay, useSaleDays } from '../lib/backdate';
import CardReturned from '../components/CardReturned';
import { GiftThumb } from '../components/GiftPack';
import { BagIcon } from '../components/Bags';
import { bagKey, bagsText, bagsVnd, type OrderBag } from '../lib/bags';
import { usePeople } from '../lib/waste';
import { Header, Icon, Loading, Nav, confirmDialog, reasonDialog, useToast } from '../components/ui';

/** Chi tiết một đơn (mở từ Các đơn trong ngày): món, tiền, khách, cách nhận tiền; hủy đơn bằng bản ghi đảo. */
export default function OrderDetail() {
  const { id } = useParams();
  const { outlet, catalog, bump, canManage } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const [whenOpen, setWhenOpen] = useState(false); // đơn bán ngày trước: hỏi khách trả tiền mặt lúc nào (0219)
  const saleDays = useSaleDays(outlet?.id);
  const people = usePeople(outlet?.id);
  const { data: o, loading } = useLoad(
    async () => {
      const { data } = await supabase.from('orders')
        .select('id,outlet_id,seq_in_day,business_date,placed_at,created_at,created_by,reversal_of,reversal_reason,status,total_vnd,discount_vnd,discount_reason,discount_kind,discount_value,card_count,card_unit_vnd,card_returned,gift_packs,is_gift,payment_method,paid_on,backdated,customer_name,customer_id,note,source,channel,order_lines(qty,product_id,container,sugar,unit_price_vnd,discount_qty,discount_unit_vnd,line_total_vnd,unit_cost_vnd,buffet_combo_id,order_line_items(ingredient_id,qty))')
        .eq('id', id).maybeSingle();
      if (!data) return null;
      // Lịch sử bản ghi (Tùng 21/12 10:43, L4): ai ghi, đơn hủy lúc nào, lý do gì
      // Túi đã trừ kho (0235): đọc từ sổ kho nên đơn cũ cũng có
      const [rev, bags] = await Promise.all([
        supabase.from('orders').select('id,placed_at,created_at,created_by,reversal_reason').eq('reversal_of', (data as any).id).limit(1),
        supabase.rpc('fn_order_bags', { p_order: id })
      ]);
      return { ...(data as any), reversedBy: (rev.data || [])[0] || null, bags: (bags.data || []) as OrderBag[], bagsErr: !!bags.error };
    },
    [id, ver]
  );
  // Tiền mặt ghi sau khi kiểm két: chủ đổi được thành trước khi kiểm (0212, SD27, SD30, SD36)
  const timing = useCashTiming(o && o.status !== 'reversal' ? 'order' : null, o?.id, o);
  if (!outlet) return null;
  // Mở từ Trang chủ thì quay lại Trang chủ; mở từ Báo cáo thì về danh sách đơn của ngày đó
  const fromParam = new URLSearchParams(useLocation().search).get('from');
  const fromHome = fromParam === 'home';
  // Mở từ Lịch sử bản ghi thì quay lại đúng chỗ (giữ tab lọc, chỗ cuộn); mở từ danh sách Hóa đơn, thẻ Đơn chưa thanh toán (from=ds) cũng vậy để giữ đúng kỳ đang xem
  const back: string | true = fromParam === 'lich-su' || fromParam === 'ds' ? true : fromHome ? '/' : o ? `/bao-cao/don?d=${o.business_date}` : '/bao-cao/don';
  const person = (uid?: string | null) => (uid ? people.find((p) => p.user_id === uid)?.name || 'Người khác' : '—');
  const name = (pid: string) => catalog?.allProducts.find((p) => p.id === pid)?.name || 'Món đã bỏ';
  const d = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

  /** Đánh dấu giống màn Hóa đơn: Đơn tặng, Nhận t.mặt, Nhận c.khoản. Đã đánh dấu thì chỉ đổi qua Sửa đơn. */
  async function markPay(m: 'cash' | 'transfer' | 'gift') {
    if (busy || o.payment_method || o.is_gift) return;
    setErr(null);
    if (m === 'cash' && saleDays && o.business_date < vnToday() && o.total_vnd > 0) return setWhenOpen(true);
    if (m === 'gift' && !(await confirmDialog({ title: 'Đánh dấu đơn tặng?', text: `Đơn ${vnd(o.total_vnd)} sẽ tính 0 đ, hàng vẫn trừ, số đơn giữ nguyên. Sau khi đánh dấu, muốn đổi lại phải vào Sửa đơn.`, ok: 'Đơn tặng', cancel: 'Thôi' }))) return;
    setBusy(true);
    const { error } = m === 'gift'
      ? await supabase.rpc('fn_set_order_gift', { p_order: o.id, p_gift: true })
      : await setOrderPay(o.id, m);
    setBusy(false);
    if (error) return setErr(errorText(error));
    bump();
    setVer((v) => v + 1);
  }

  async function cancel() {
    setErr(null);
    const why = await reasonDialog({
      title: `Hủy đơn số ${o.seq_in_day}?`,
      text: `Đơn ${vnd(o.total_vnd)} sẽ không còn tính vào doanh thu ngày ${d(o.business_date)}. Đơn không bị xóa: vẫn xem được trong Lịch sử kèm lý do hủy.`,
      ok: 'Hủy đơn',
      reason: { label: 'Lý do hủy', placeholder: 'Ví dụ: ghi nhầm món, khách đổi ý', required: true }
    });
    if (!why) return;
    setBusy(true);
    const { error } = await supabase.rpc('fn_reverse_order', { p_order: o.id, p_reason: why });
    setBusy(false);
    if (error) return setErr(errorText(error));
    bump();
    toast.show(`Đã hủy đơn số ${o.seq_in_day}`);
    if (back === true) nav(-1); else nav(back, { replace: true });
  }

  const subtotal = o ? o.order_lines.reduce((a: number, l: any) => a + l.qty * l.unit_price_vnd, 0) : 0;
  const parts = o ? o.order_lines.reduce((a: number, l: any) => a + l.qty, 0) : 0;
  const active = o?.status === 'active';
  // Nhân viên sửa, hủy được đơn trong 7 ngày gần nhất (0064); chủ cơ sở không giới hạn
  const canFix = canManage || (!!o && o.business_date >= vnToday(-6));
  const discRows = o && o.discount_vnd > 0 ? savedDiscRows(o, o.order_lines) : [];
  const byLine = !!o && showLineDisc(o, o.order_lines);
  const lineDisc = (l: any) => o?.discount_kind === 'per_part' ? `Giảm · ${l.discount_qty} phần × ${vnd(l.discount_unit_vnd)}`
    : `Giảm ${pctOf(l.unit_price_vnd, l.discount_unit_vnd)}% · ${l.discount_qty} phần × ${vnd(l.discount_unit_vnd)}`;

  return (
    <div className="screen">
      <Header title={o ? `Đơn số ${o.seq_in_day}` : 'Chi tiết đơn'} sub={outlet.name} back={back} />
      {toast.node}
      {whenOpen && o && <PaidWhenSheet outletId={o.outlet_id} order={o} onClose={() => setWhenOpen(false)} onDone={() => { setWhenOpen(false); toast.show('Đã đánh dấu tiền mặt'); bump(); setVer((v) => v + 1); }} />}
      <main className="main">
        {loading && !o ? (
          <Loading />
        ) : !o ? (
          <section className="card">
            <strong>Không tìm thấy đơn này</strong>
            <span className="small muted">Đơn có thể thuộc cơ sở khác, hoặc đường dẫn đã cũ. Quay lại danh sách đơn để chọn lại.</span>
          </section>
        ) : (
          <>
            <section className="card" style={{ gap: 2 }}>
              <span className="small strong muted">{saleTime(o)} · {d(o.business_date)} · {parts} phần</span>
              <span style={{ fontSize: 28, fontWeight: 700, textDecoration: active ? undefined : 'line-through' }} className="num">{vnd(o.total_vnd)}</span>
              <span className="small">
                {o.customer_id ? <Link to={`/khach-hang/${o.customer_id}`} className="strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>{o.customer_name}</Link> : o.customer_name || 'Khách lẻ'}
                {o.is_gift ? ' · đơn tặng' : ''}{o.channel === 'aggregate' ? ' · đơn bổ sung cuối ngày' : ''}{o.source === 'import' ? ' · nhập từ Knote' : ''}
              </span>
              {!active && <span className="small strong" style={{ color: 'var(--danger)' }}>{o.status === 'reversal' ? 'Bản hủy của một đơn' : 'Đơn này đã hủy'}</span>}
            </section>
            {(o.reversedBy || o.status === 'reversal') && (
              <section className="card" style={{ display: 'grid', gap: 4, borderLeft: '3px solid var(--warn)' }}>
                <span className="strong" style={{ color: 'var(--warn)' }}>{o.status === 'reversal' ? 'Bản ghi hủy đơn' : 'Đã hủy'}</span>
                {o.reversedBy && <span className="small">{timeHM(o.reversedBy.created_at || o.reversedBy.placed_at)} {d(vnDay(o.reversedBy.created_at || o.reversedBy.placed_at))} · {person(o.reversedBy.created_by)}</span>}
                {(o.reversedBy?.reversal_reason || o.reversal_reason) && <span className="small">Lý do: "{o.reversedBy?.reversal_reason || o.reversal_reason}"</span>}
                {o.reversal_of && <Link to={`/bao-cao/don/${o.reversal_of}?from=lich-su`} className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem đơn bị hủy ›</Link>}
                <span className="xs muted">Đơn hủy không tính doanh thu; hàng đã trừ được cộng lại vào kho. "Sửa đơn" là hủy đơn cũ rồi ghi đơn mới.</span>
              </section>
            )}

            <CashTimingCard t={timing} onSaved={(m) => { toast.show(m); bump(); setVer((v) => v + 1); }} />

            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Món</div>
              {o.order_lines.map((l: any, i: number) => (
                <div key={i} className="list-row" style={{ minHeight: 44 }}>
                  <span className="grow">
                    <span className="strong">{l.qty} × {name(l.product_id)}{l.container === 'coc' ? ' · cốc giấy' : ''}{l.sugar === 'less' && <span className="less-tag" style={{ marginLeft: 6 }}>ít đường</span>}{(l.order_line_items || []).length > 0 && <BuffetTag items={Object.fromEntries(l.order_line_items.map((x: any) => [x.ingredient_id, Number(x.qty)]))} combo={l.buffet_combo_id} tierOf={(id: string) => catalog?.ingredientById[id]?.buffet_tier} />}</span>
                    {(l.order_line_items || []).length > 0 && (
                      <span className="xs muted" style={{ display: 'block' }}>
                        {buffetSummary(Object.fromEntries(l.order_line_items.map((x: any) => [x.ingredient_id, Number(x.qty)])), (id) => catalog?.ingredientById[id])}
                        {l.qty > 1 ? ` mỗi ${l.container === 'coc' ? 'cốc' : 'chai'}` : ''}
                      </span>
                    )}
                    <span className="xs muted" style={{ display: 'block' }}>{vnd(l.unit_price_vnd)} mỗi phần</span>
                    {byLine && l.discount_qty > 0 && <span className="xs strong" style={{ display: 'block', color: 'var(--ink-brand)' }}>{lineDisc(l)}</span>}
                  </span>
                  <span className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <span className="strong" style={{ display: 'block' }}>{vnd(l.qty * l.unit_price_vnd)}</span>
                    {byLine && l.discount_qty > 0 && <span className="xs strong" style={{ color: 'var(--ink-brand)' }}>− {vnd(l.discount_qty * l.discount_unit_vnd)}</span>}
                  </span>
                </div>
              ))}
              {o.discount_vnd > 0 && (
                <>
                  <div className="row between small" style={{ padding: '8px 0 0' }}><span>Tạm tính</span><span className="num">{vnd(subtotal)}</span></div>
                  {discRows.map((r) => <div key={r.label} className="row between small"><span>{r.label}</span><span className="num">− {vnd(r.vnd)}</span></div>)}
                  {o.discount_reason && <span className="xs muted" style={{ display: 'block' }}>Lý do giảm: {o.discount_reason}</span>}
                </>
              )}
              {o.gift_packs > 0 && (
                <div className="row" style={{ gap: 10, minHeight: 52, borderBottom: '1px solid var(--border)' }}>
                  <GiftThumb size={32} /><span className="grow strong">{o.gift_packs} phần quà</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Tặng kèm</span>
                </div>
              )}
              {o.bags.length > 0 && (
                <div className="row" style={{ gap: 10, minHeight: 52, borderBottom: '1px solid var(--border)' }}>
                  <BagIcon kind={bagKey(o.bags[0].code)} size={32} />
                  <span className="grow"><span className="strong" style={{ display: 'block' }}>Túi đựng</span><span className="xs muted">{bagsText(o.bags)}</span></span>
                  <span className="small strong" style={{ color: 'var(--ink-brand)' }}>Không tính tiền</span>
                </div>
              )}
              {o.gift_packs === 0 && <div className="xs muted" style={{ paddingTop: 8 }}>Đơn này không tặng quà</div>}
              <div className="row between" style={{ padding: '10px 0 12px' }}><span className="strong">Tổng tiền</span><span className="num strong">{vnd(o.total_vnd)}</span></div>
            </section>

            {o.card_count > 0 && o.status !== 'reversal' && (
              <CardReturned order={o} active={active} canManage={canManage} person={person} onSaved={() => { bump(); setVer((v) => v + 1); }} />
            )}

            {active && (
              <section className="card">
                <div className="h2">Nhận tiền</div>
                <div className="seg3 seg3-gift" role="group" aria-label="Đánh dấu nhận tiền">
                  {([['gift', 'Đơn tặng'], ['cash', 'Nhận t.mặt'], ['transfer', 'Nhận c.khoản']] as ['cash' | 'transfer' | 'gift', string][]).map(([k, l]) => {
                    const on = o.is_gift ? 'gift' : o.payment_method;
                    return (
                      <button key={k} type="button" aria-pressed={on === k} className={on === k ? 'on' : ''} disabled={busy || (!!on && on !== k)}
                        aria-disabled={!!on} style={on === k ? { cursor: 'default' } : undefined} onClick={() => markPay(k)}>
                        {on === k && <Icon name="check" size={15} sw={2.6} />}{l}
                      </button>
                    );
                  })}
                </div>
                <span className="xs muted">
                  {o.is_gift || o.payment_method
                    ? `Đã đánh dấu. Muốn đổi thì ${canFix ? 'bấm Sửa đơn bên dưới.' : 'nhờ chủ cơ sở sửa đơn.'}`
                    : 'Chưa đánh dấu. Bấm một lần là ghi; sau đó muốn đổi phải vào Sửa đơn.'}
                </span>
              </section>
            )}
            {!active && o.payment_method && <p className="small muted">Cách nhận tiền đã ghi: {o.payment_method === 'cash' ? 'tiền mặt' : 'chuyển khoản'}.</p>}

            {canManage && o.status !== 'reversal' && (() => {
              // L4 (Tùng 21/12 11:05): chủ xem giá vốn, lãi gộp của đơn. Giá vốn lưu ở từng dòng lúc bán.
              const known = o.order_lines.every((l: any) => l.unit_cost_vnd != null);
              const cogs = Math.round(o.order_lines.reduce((a: number, l: any) => a + l.qty * Number(l.unit_cost_vnd || 0), 0));
              const bag = bagsVnd(o.bags);
              const cost = cogs + bag;
              const rev = o.is_gift ? 0 : o.total_vnd;
              return (
                <section className="card" style={{ display: 'grid', gap: 4 }}>
                  <div className="h2">Giá vốn, lãi gộp</div>
                  <div className="row between small"><span>Doanh thu</span><span className="num">{vnd(rev)}</span></div>
                  <div className="row between small"><span>Giá vốn món{known ? '' : ' (thiếu công thức ở vài món)'}</span><span className="num">− {vnd(cogs)}</span></div>
                  {bag > 0 && <div className="row between small"><span>Túi đựng</span><span className="num">− {vnd(bag)}</span></div>}
                  {o.bagsErr && <span className="err">Chưa đọc được tiền túi đựng nên lãi đang cao hơn thật. Mở lại đơn để thử lại.</span>}
                  <div className="row between"><span className="strong">Lãi gộp</span><span className="num strong" style={{ color: rev - cost < 0 ? 'var(--danger)' : 'var(--ink-brand)' }}>{vnd(rev - cost)}</span></div>
                  <span className="xs muted">Giá vốn theo công thức và giá nguyên liệu lúc bán{rev ? `, lãi ${Math.round(((rev - cost) / rev) * 100)}% doanh thu` : ''}.</span>
                </section>
              );
            })()}

            <section className="card" style={{ display: 'grid', gap: 4 }}>
              <div className="h2">Ghi chép</div>
              <div className="row between small"><span className="muted">Người ghi</span><span>{person(o.created_by)}</span></div>
              <div className="row between small"><span className="muted">{o.backdated ? 'Ngày bán' : 'Giờ bán'}</span><span className="num">{o.backdated ? '' : `${timeHM(o.placed_at)} · `}{d(o.business_date)}</span></div>
              {o.payment_method === 'cash' && o.paid_on && <div className="row between small"><span className="muted">Khách trả tiền mặt</span><span className="num">{d(o.paid_on)}</span></div>}
              {o.created_at && (o.backdated || timeHM(o.created_at) !== timeHM(o.placed_at)) && <div className="row between small"><span className="muted">{o.backdated ? 'Ghi vào app' : 'Lưu lên máy chủ'}</span><span className="num">{timeHM(o.created_at)}{o.backdated ? ` · ${d(vnDay(o.created_at))}` : ''}</span></div>}
            </section>

            {o.note && (
              <section className="card">
                <div className="h2">Ghi chú</div>
                <span className="small">{o.note}</span>
              </section>
            )}

            {err && <span className="err">{err}</span>}
            {active && canFix && (
              <div className="grid2">
                <Link to={`/bao-cao/don/${o.id}/sua${fromHome ? '?from=home' : fromParam === 'ds' ? '?from=ds' : ''}`} className="btn secondary" style={{ textDecoration: 'none' }}>
                  <Icon name="history" size={18} sw={2} /> Sửa đơn
                </Link>
                <button className="btn secondary" disabled={busy} style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={cancel}>
                  <Icon name="trash" size={18} sw={2} /> Hủy đơn…
                </button>
              </div>
            )}
            {active && (
              <p className="xs muted">
                {canManage ? 'Bạn là chủ cơ sở nên sửa, hủy được đơn của mọi ngày; số két và kho của ngày đó tính lại theo. Mỗi lần sửa, hủy đều ghi vào Lịch sử sửa, hủy đơn trong Tài khoản.' : canFix ? 'Bạn sửa, hủy được đơn trong 7 ngày gần nhất. Mỗi lần sửa, hủy đều được ghi lại để chủ cơ sở xem.' : 'Đơn đã quá 7 ngày, chỉ chủ cơ sở sửa hoặc hủy được. Cách nhận tiền thì bạn vẫn đánh dấu được.'}
              </p>
            )}
          </>
        )}
      </main>
      <Nav />
    </div>
  );
}
