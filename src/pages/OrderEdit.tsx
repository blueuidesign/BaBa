import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { fetchCustomerList } from '../lib/customers';
import CustomerPicker, { NO_CUSTOMER, pickPayload, type CustomerPick } from '../components/CustomerPicker';
import { ddmm, timeHM, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Header, Icon, Loading, Nav, SugarLess, useToast } from '../components/ui';
import { allocate, cardBack, cardLabel, cardOff, discChip, discShort, discFromOrder, discLabel, discPayload, discTotal, lineLabel, otherDisc, totalDiscError, unitsOf, type Disc } from '../lib/discount';
import { useCardOff } from '../lib/cardOff';
import { giftOn, useGiftProgram } from '../lib/giftPack';
import { GiftPackBox } from '../components/GiftPack';
import { bagsOf, type BagPick } from '../lib/bags';
import { BagBox } from '../components/Bags';
import { CashTimingCard, useCashTiming } from '../components/CashTiming';
import { PaidWhenField, useSaleTiming } from '../components/PaidWhen';
import { paidPayload, saleTime, useSaleDays, type PaidWhen } from '../lib/backdate';
import { markCashTiming } from '../lib/cashTiming';
import DiscountPicker from '../components/DiscountPicker';
import MoveDateSheet from '../components/MoveDateSheet';
import BuffetSheet, { BUFFET_PRICE, BuffetTag, buffetSummary, type BuffetPick } from '../components/BuffetSheet';

/** was: giá lúc bán của dòng cũ, dùng cho món đã ngừng bán (0185 đóng bảng giá của món đó) */
type Line = { pid: string; container: 'chai' | 'coc'; qty: number; less: boolean; custom?: BuffetPick; was?: number };

/** Sửa đơn đã ghi (chỉ chủ cơ sở, admin). Lưu = đảo đơn cũ + ghi đơn mới qua fn_edit_order; có ghi vào lịch sử. */
export default function OrderEdit() {
  const { id } = useParams();
  const { outlet, catalog, canManage, bump } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const src = new URLSearchParams(useLocation().search).get('from');
  const from = src === 'home' || src === 'ds' ? `?from=${src}` : ''; // ds: mở từ danh sách Hóa đơn, sửa xong vẫn quay lại đúng kỳ
  const { data: o, loading } = useLoad(async () => {
    const { data } = await supabase.from('orders')
      .select('id,seq_in_day,business_date,placed_at,status,total_vnd,discount_vnd,discount_reason,discount_kind,discount_value,card_count,card_unit_vnd,card_returned,gift_packs,bag_1,bag_2,bag_cool,channel,is_gift,payment_method,paid_on,backdated,customer_name,customer_id,order_lines(id,qty,product_id,container,sugar,unit_price_vnd,discount_qty,discount_unit_vnd,buffet_combo_id,order_line_items(ingredient_id,qty))')
      .eq('id', id).maybeSingle();
    return (data as any) || null;
  }, [id]);
  // Nhân viên sửa được đơn trong 7 ngày gần nhất (0064); chủ cơ sở không giới hạn
  const canFix = canManage || (!!o && o.business_date >= vnToday(-6));
  const [lines, setLines] = useState<Line[]>([]);
  // 'old' = đơn đang giảm một số tiền theo cách cũ (trước 16/11): giữ nguyên số đó cho tới khi chọn lại
  const [disc, setDisc] = useState<Disc | 'old'>(null);
  const [cards, setCardN] = useState(0); // số card khách đưa (0189)
  const [broken, setBroken] = useState(0); // trong đó rách, hỏng, không cộng lại vào kho (0200)
  const setCards = (n: number) => { setCardN(n); setBroken((b) => Math.min(b, n)); };
  const [discOpen, setDiscOpen] = useState(false);
  const cardCfg = useCardOff(outlet?.id);
  const giftProgram = useGiftProgram(outlet?.id);
  const [giftPack, setGiftPack] = useState(0); // số phần quà tặng kèm (0208, 0234)
  const [bagPick, setBagPick] = useState<BagPick>(null); // túi 1, 2 ly (0235); null = theo số ly
  const [cool, setCool] = useState(0);
  const [moveOpen, setMoveOpen] = useState(false);
  // Bảng chọn Buffet: idx = dòng đang sửa, -1 = thêm mới
  const [bf, setBf] = useState<{ pick: BuffetPick; idx: number } | null>(null);
  const [addLess, setAddLess] = useState(false);
  const [discWhy, setDiscWhy] = useState('');
  const [why, setWhy] = useState('');
  const [pay, setPay] = useState<'cash' | 'transfer' | 'gift' | null>(null);
  const [cust, setCust] = useState<CustomerPick>(NO_CUSTOMER);
  const { data: customers, reload: reloadCustomers } = useLoad((oid) => fetchCustomerList(oid).catch(() => null));
  const [addPid, setAddPid] = useState('');
  const [addCup, setAddCup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    base.current = null;
    if (!o) return;
    setLines(o.order_lines.map((l: any) => {
      const container = l.container === 'coc' ? 'coc' : 'chai';
      const items = l.order_line_items || [];
      const custom: BuffetPick | undefined = items.length
        ? { key: l.id, container, less: l.sugar === 'less', price: l.unit_price_vnd, combo: l.buffet_combo_id ?? null, items: Object.fromEntries(items.map((i: any) => [i.ingredient_id, Number(i.qty)])) }
        : undefined;
      return { pid: l.product_id, container, qty: l.qty, less: l.sugar === 'less', custom, was: l.unit_price_vnd };
    }));
    setDisc(discFromOrder(o, o.order_lines));
    setCardN(o.card_count || 0);
    setBroken((o.card_count || 0) - (o.card_returned || 0));
    setDiscWhy(o.discount_reason || '');
    setPay(o.is_gift ? 'gift' : o.payment_method || null);
    setCust({ name: o.customer_name || '', info: null });
    setGiftPack(o.gift_packs || 0);
    setBagPick(o.bag_1 == null ? null : { one: o.bag_1, two: o.bag_2 || 0, parts: o.order_lines.reduce((a: number, l: any) => a + l.qty, 0) });
    setCool(o.bag_cool || 0);
  }, [o]);
  // Danh sách khách tải riêng: có rồi thì hiện hồ sơ của khách đang gắn với đơn, trừ khi người sửa đã đổi tên
  useEffect(() => {
    const c = o?.customer_id && customers?.rows.find((x) => x.ids.includes(o.customer_id));
    if (c) setCust((v) => (!v.info && v.name === (o.customer_name || '') ? { name: v.name, info: c } : v));
  }, [o, customers]);

  // Sửa đơn sau khi kiểm két (0212, SD29): chủ chọn tiền mặt đổi trước hay sau khi kiểm, lưu cùng đơn
  const [before, setBefore] = useState<boolean | null>(null);
  const base = useRef<string | null>(null); // nội dung đơn lúc mở, để biết chủ chỉ đổi trước/sau hay có sửa đơn
  const [cashNew, setCashNew] = useState<number | null>(null);
  // Đơn ngày trước nay mới ghi là tiền mặt: hỏi khách trả lúc nào (0219), thay cho thẻ trước/sau
  const saleDays = useSaleDays(outlet?.id);
  const [when, setWhen] = useState<PaidWhen | null>(null);
  const [tries, setTries] = useState(0);
  const askWhen = !!saleDays && !!o && o.business_date < vnToday() && o.payment_method !== 'cash' && pay === 'cash' && !!cashNew;
  const saleTiming = useSaleTiming(askWhen, outlet?.id, o?.business_date || '', cashNew || 0, id, tries);
  const timing = useCashTiming(canManage && !askWhen && o?.status === 'active' && cashNew != null ? 'order' : null, id, 0, cashNew ?? undefined);

  if (!outlet) return null;
  const prod = (pid: string) => catalog?.allProducts.find((p) => p.id === pid);
  const back = `/bao-cao/don/${id}${from}`;
  /** Giá một phần: Buffet theo giá đã chọn của dòng, món thường theo bảng giá; món đã ngừng bán không còn giá hiện hành thì theo giá lúc bán. */
  const lp = (l: Line) => (l.custom ? l.custom.price : prod(l.pid)?.price || l.was || 0);
  const kept = lines.filter((l) => l.qty > 0);
  const isGift = pay === 'gift';
  // Đơn từng thuộc chương trình vẫn sửa được số quà dù chương trình đã hết
  const hasGiftPack = !!o && o.channel !== 'aggregate' && (o.gift_packs != null || giftOn(giftProgram, o.business_date));
  const hasBags = !!o && o.channel !== 'aggregate'; // đơn bổ sung cuối ngày không chọn túi
  const gross = isGift ? 0 : kept.reduce((s, l) => s + l.qty * lp(l), 0);
  const parts = kept.reduce((s, l) => s + l.qty, 0);
  const bags = bagsOf(parts, bagPick);
  const dSel: Disc = isGift || disc === 'old' ? null : disc;
  const dLines = lines.map((l) => ({ price: lp(l), qty: l.qty }));
  const ks = allocate(dLines, dSel);
  const us = unitsOf(dLines, dSel);
  // Đơn đang có card thì giữ số tiền mỗi card lúc bán (máy chủ cũng vậy); chưa có thì theo Thiết lập, chương trình tắt thì ẩn ô Số card
  const cardUnit = o?.card_count ? o.card_unit_vnd : cardCfg?.enabled ? cardCfg.vnd : 0;
  const card = { count: isGift ? 0 : cards, unit: cardUnit, broken };
  const discErr = totalDiscError(dLines, dSel, card);
  const oldDisc = !isGift && disc === 'old' && o ? otherDisc(o) : 0;
  const otherOff = dSel ? (discErr ? 0 : discTotal(dLines, dSel)) : oldDisc;
  const discN = otherOff + (discErr ? 0 : cardOff(card));
  const discParts = ks.reduce((a, b) => a + b, 0);
  const total = gross - discN;
  const cashVnd = o && lines.length ? (pay === 'cash' ? Math.max(0, total) : 0) : null;
  if (cashVnd !== cashNew) setCashNew(cashVnd);
  // Vẫn là khách cũ của đơn thì coi như không sửa, kể cả khi hồ sơ tải xong muộn
  const sameCust = cust.name === (o?.customer_name || '') && (!cust.info || !!customers?.rows.find((x) => x.id === cust.info!.id)?.ids.includes(o?.customer_id));
  const sig = JSON.stringify([lines, disc, cards, broken, giftPack, bags, cool, discWhy, pay, sameCust ? 0 : [cust.name, cust.info?.id]]);
  if (o && lines.length && base.current == null) base.current = sig;

  function step(i: number, d: number) {
    setErr(null);
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, qty: Math.max(0, Math.min(999, l.qty + d)) } : l)));
  }
  function add() {
    if (!addPid) return;
    const c = addCup ? 'coc' : 'chai';
    setErr(null);
    if (prod(addPid)?.is_custom) {
      setBf({ pick: { key: crypto.randomUUID(), container: c, less: addLess, price: BUFFET_PRICE, items: {} }, idx: -1 });
      setAddPid('');
      return;
    }
    setLines((ls) => (ls.some((l) => l.pid === addPid && l.container === c && l.less === addLess)
      ? ls.map((l) => (l.pid === addPid && l.container === c && l.less === addLess ? { ...l, qty: l.qty + 1 } : l))
      : [...ls, { pid: addPid, container: c, qty: 1, less: addLess }]));
    setAddPid('');
  }
  async function save() {
    setErr(null);
    if (!kept.length) return setErr('Đơn phải còn ít nhất một món. Muốn bỏ cả đơn thì quay lại và bấm Hủy đơn.');
    if (askWhen && !when) return setErr('Chọn khách trả tiền mặt lúc nào rồi bấm Lưu.');
    if (discErr) return setErr(discErr);
    if (discN > gross) return setErr(`Giảm ${vnd(discN)} lớn hơn tiền đơn ${vnd(gross)}. Sửa lại số giảm giá.`);
    const who = pickPayload(cust, customers?.rows || []);
    if ('error' in who) return setErr(who.error);
    setBusy(true);
    // Chỉ đổi trước/sau khi kiểm tiền (Tùng 24/12 10:49): không sinh đơn mới
    if (timing && before != null && before !== timing.before && sig === base.current) {
      const r = await markCashTiming(timing, before);
      setBusy(false);
      if (typeof r === 'string') return setErr(r);
      bump();
      nav(back, { replace: true });
      return;
    }
    const { data, error } = await supabase.rpc('fn_edit_order', {
      p_order: id,
      p: { lines: kept.map((l) => ({ product_id: l.pid, qty: l.qty, container: l.container, ...(l.less ? { sugar: 'less' } : {}),
        ...(l.custom ? { price: l.custom.price, ...(l.custom.combo ? { combo: l.custom.combo } : {}), custom: Object.entries(l.custom.items).filter(([, q]) => q > 0).map(([ingredient_id, qty]) => ({ ingredient_id, qty })) } : {}) })),
           ...(dSel ? { discount_vnd: 0, ...discPayload(dSel, parts, discWhy) } : { discount_vnd: oldDisc, discount_reason: discN > 0 ? discWhy.trim() || null : null }),
           card_count: card.count, card_returned: cardBack(card),
           ...(askWhen ? paidPayload(when) : {}),
           ...(timing ? { before_count: before ?? timing.before } : {}),
           ...(hasGiftPack ? { gift_packs: giftPack } : {}),
           ...(hasBags ? { bag_1: bags.one, bag_2: bags.two, bag_cool: cool } : {}),
           is_gift: isGift, payment_method: isGift ? '' : pay || '', customer_name: who.customer_name || '', ...(who.customer_id ? { customer_id: who.customer_id } : {}) },
      p_reason: why.trim() || null
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    bump();
    toast.show('Đã sửa đơn');
    nav(`/bao-cao/don/${(data as any).id}${from}`, { replace: true });
  }

  return (
    <div className="screen">
      <Header title={o ? `Sửa đơn số ${o.seq_in_day}` : 'Sửa đơn'} sub={o && o.status === 'active' && canFix ? <>{outlet.name} · {o.business_date === vnToday() ? 'bán hôm nay' : `bán ${weekdayLabel(o.business_date)}`} · {saleTime(o)}{canManage && <> <button type="button" className="sub-link" aria-label="Đổi ngày bán" onClick={() => setMoveOpen(true)}>Đổi ›</button></>}</> : outlet.name} back={back} />
      <main className="main with-bar order-tight">
        {loading && !o ? (
          <Loading />
        ) : !o || o.status !== 'active' ? (
          <section className="card"><strong>Đơn này không sửa được</strong><span className="small muted">Đơn đã hủy hoặc không còn. Quay lại danh sách đơn.</span></section>
        ) : !canFix ? (
          <section className="card"><strong>Đơn đã quá 7 ngày</strong><span className="small muted">Nhân viên chỉ sửa được đơn trong 7 ngày gần nhất. Nhờ chủ cơ sở sửa giúp.</span></section>
        ) : (
          <>
            <section className="card" style={{ gap: 6, padding: '12px 16px' }}>
              <div className="row" style={{ minHeight: 38 }}>
                <span className="strong muted" style={{ flexShrink: 0 }}>{parts} phần</span>
                {!isGift && (
                  <button type="button" className={`disc-chip ${disc || cards ? 'on' : ''}`} onClick={() => setDiscOpen(true)}>
                    <Icon name="tag" size={15} />{disc === 'old' ? `Giảm ${vnd(oldDisc)}` : discShort(discChip(dSel, discParts, parts, card.count))}
                  </button>
                )}
                <span className="grow num" style={{ fontSize: 'clamp(21px, 6.4vw, 25px)', lineHeight: '34px', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', minWidth: 'max-content' }}>{vnd(total)}</span>
              </div>
              {discN > 0 && (
                <>
                  <div className="row between xs num"><span className="muted">Tạm tính {vnd(gross)}</span><span className="strong" style={{ color: 'var(--ink-brand)' }}>− {vnd(discN)}</span></div>
                  {otherOff > 0 && card.count > 0 && <div className="xs num" style={{ color: 'var(--ink-brand)' }}>{dSel ? discLabel(dSel, discParts, parts) : 'Giảm theo cách cũ'} {vnd(otherOff)} · {cardLabel(card.count)} {vnd(cardOff(card))}</div>}
                  {card.count > 0 && <div className="row between xs muted"><span>Cộng vào kho {cardBack(card)} card</span>{cardBack(card) < card.count && <span className="strong" style={{ color: 'var(--warn)' }}>{card.count - cardBack(card)} rách, hỏng</span>}</div>}
                </>
              )}
              {discErr && <span className="err">{discErr}</span>}
              <div style={{ height: 1, background: 'var(--border)' }} />
              {lines.map((l, i) => (
                <div key={l.custom?.key || l.pid + l.container + (l.less ? 'l' : '')} className="row" style={{ minHeight: 44, gap: 4, opacity: l.qty ? 1 : 0.45 }}>
                  <span className="grow" role={l.custom ? 'button' : undefined} tabIndex={l.custom ? 0 : undefined} style={{ cursor: l.custom ? 'pointer' : undefined }}
                    onClick={l.custom ? () => setBf({ pick: { ...l.custom!, qty: Math.max(1, l.qty) }, idx: i }) : undefined}>
                    <span className="strong">{prod(l.pid)?.name || 'Món đã bỏ'}{l.container === 'coc' ? ' · cốc giấy' : ''}{l.less && <span className="less-tag" style={{ marginLeft: 6 }}>ít đường</span>}</span>
                    {l.custom && <BuffetTag items={l.custom.items} combo={l.custom.combo} tierOf={(id: string) => catalog?.ingredientById[id]?.buffet_tier} />}
                    {l.custom && <span className="xs muted" style={{ display: 'block' }}>{buffetSummary(l.custom.items, (id) => catalog?.ingredientById[id])}{l.qty > 1 ? ` mỗi ${l.container === 'coc' ? 'cốc' : 'chai'}` : ''} · chạm để sửa</span>}
                    <span className="xs muted" style={{ display: 'block' }}>{l.qty ? `${vnd(lp(l))} mỗi phần` : 'Sẽ bỏ khỏi đơn'}</span>
                    {discN > 0 && dSel?.kind !== 'order' && discParts < parts && ks[i] > 0 && us[i] > 0 && <span className="xs strong" style={{ display: 'block', color: 'var(--ink-brand)' }}>{lineLabel(dSel, ks[i], us[i])}</span>}
                  </span>
                  <button type="button" className="icon-btn" aria-label="Bớt một" disabled={l.qty === 0} onClick={() => step(i, -1)}><Icon name="minus" size={18} sw={2.4} /></button>
                  <span className="num strong" style={{ minWidth: 28, textAlign: 'center' }}>{l.qty}</span>
                  <button type="button" className="icon-btn" aria-label="Thêm một" onClick={() => step(i, 1)}><Icon name="plus" size={18} sw={2.4} /></button>
                </div>
              ))}
              <div className="row" style={{ gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <select className="input grow" aria-label="Thêm món vào đơn" value={addPid} style={{ minWidth: 0, fontSize: 15, minHeight: 44 }} onChange={(e) => setAddPid(e.target.value)}>
                  <option value="">Thêm món…</option>
                  {(catalog?.products || []).map((p) => <option key={p.id} value={p.id}>{p.short_name || p.name} · {vnd(p.price)}</option>)}
                </select>
                <button type="button" role="switch" aria-checked={addCup} className={`chip ${addCup ? 'cup' : ''}`} style={{ minHeight: 44 }} onClick={() => setAddCup((v) => !v)}>{addCup ? 'Cốc' : 'Chai'}</button>
                <button type="button" role="switch" aria-checked={addLess} aria-label="Ít đường" className={`cup-btn sugar-btn ${addLess ? 'on' : ''}`} onClick={() => setAddLess((v) => !v)}><SugarLess on={addLess} size={26} /></button>
                <button type="button" className="btn secondary" style={{ minHeight: 44, padding: '0 12px' }} disabled={!addPid} onClick={add}>Thêm</button>
              </div>
            </section>

            {hasGiftPack && <GiftPackBox n={giftPack} onChange={setGiftPack} />}

            {hasBags && parts > 0 && <BagBox parts={parts} {...bags} cool={cool} onChange={(k, v) => (k === 'cool' ? setCool(v) : setBagPick({ ...bags, [k]: v, parts }))} />}

            <section className="card" style={{ gap: 8, padding: '12px 16px' }}>
              <div className="h2">Nhận tiền</div>
              <div className="seg3 low" role="radiogroup" aria-label="Nhận tiền">
                {([['cash', 'Tiền mặt'], ['transfer', 'C.khoản'], ['gift', 'Tặng']] as ['cash' | 'transfer' | 'gift', string][]).map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={pay === k} className={pay === k ? 'on' : ''} onClick={() => setPay(pay === k ? null : k)}>
                    {pay === k && <Icon name="check" size={16} sw={2.6} />}{l}
                  </button>
                ))}
              </div>
              <span className="xs muted">{isGift ? 'Đơn tặng: tính 0 đ, hàng vẫn trừ.' : pay ? 'Bấm lại lần nữa để bỏ đánh dấu.' : 'Đang để chưa nhận tiền.'}</span>
            </section>
            {askWhen && <section className="card"><PaidWhenField s={saleTiming} date={o.business_date} cash={cashNew || 0} value={when} onPick={(w) => { setErr(null); setWhen(w); }} onRetry={() => setTries((n) => n + 1)} /></section>}
            <CashTimingCard t={timing} picked={before ?? timing?.before} onPick={setBefore} />

            <CustomerPicker outletId={outlet.id} data={customers} value={cust} onChange={(c) => { setErr(null); setCust(c); }} onSaved={reloadCustomers} />

            <section className="card">
              <div className="h2">Lý do sửa</div>
              <label className="input-wrap"><input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Ví dụ: ghi nhầm món, khách đổi thêm 1 chai" aria-label="Lý do sửa đơn" maxLength={120} /></label>
              <span className="xs muted">Không bắt buộc. Lý do, người sửa và đơn trước khi sửa được ghi vào Lịch sử sửa, hủy đơn.</span>
              <span className="xs muted">Khi lưu, đơn cũ được đánh dấu đã sửa và một đơn mới thay thế, cùng giờ bán. Giá tính theo bảng giá của ngày bán. Muốn vừa đổi món vừa đổi ngày thì lưu sửa món trước.</span>
            </section>
          </>
        )}
      </main>
      {o && o.status === 'active' && canFix && (
        <div className="bar">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 12 }}>
            <div className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="xs strong muted">Trước khi sửa {vnd(o.total_vnd)}</span>
              <span className="num" style={{ fontSize: 22, fontWeight: 700 }}>{vnd(total)}</span>
            </div>
            <button className="btn lg" style={{ minWidth: 150 }} disabled={busy || !kept.length} onClick={save}>
              <Icon name="check" size={20} sw={2.2} /> Lưu sửa đổi
            </button>
          </div>
        </div>
      )}
      {bf && outlet && (
        <BuffetSheet outletId={outlet.id} value={bf.pick} onClose={() => setBf(null)}
          onSave={(b) => {
            setErr(null);
            setLines((ls) => (bf.idx < 0 ? [...ls, { pid: catalog?.products.find((p) => p.is_custom)?.id ?? '', container: b.container, qty: b.qty || 1, less: b.less, custom: b }]
              : ls.map((l, k) => (k === bf.idx ? { ...l, container: b.container, less: b.less, qty: b.qty || l.qty, custom: b } : l))));
            setBf(null);
          }}
          onDelete={bf.idx < 0 ? undefined : () => { setLines((ls) => ls.map((l, k) => (k === bf.idx ? { ...l, qty: 0 } : l))); setBf(null); }} />
      )}
      {discOpen && o && (
        <>
          <div className="sheet-back" onClick={() => setDiscOpen(false)} />
          <div className="sheet sheet-fixed" role="dialog" aria-labelledby="disc-e">
            <div className="row between" style={{ minHeight: 32 }}>
              <h2 id="disc-e" style={{ fontSize: 18 }}>Giảm giá</h2>
              {(disc || cards > 0) && <button type="button" className="small strong" style={{ border: 0, background: 'transparent', padding: '6px 0 6px 12px', cursor: 'pointer', color: 'var(--danger)' }}
                onClick={() => { setDisc(null); setCards(0); setDiscWhy(''); setDiscOpen(false); }}>Bỏ giảm giá</button>}
            </div>
            <div className="sheet-scroll">
              <p className="small muted" style={{ margin: 0 }}>Đơn {parts} phần · tạm tính {vnd(gross)}.</p>
              {disc === 'old' && (
                <div className="alert warn small">
                  Đơn này đang giảm {vnd(oldDisc)} theo cách cũ (một số tiền ở tổng đơn, chưa chia vào món). Không chọn gì thì giữ nguyên số đó.
                  <button type="button" className="chip" style={{ marginTop: 8, minHeight: 36 }} onClick={() => setDisc({ kind: 'order', amount: oldDisc })}>Chuyển sang giảm tổng đơn {vnd(oldDisc)}</button>
                </div>
              )}
              <DiscountPicker
                rows={lines.map((l) => ({ key: l.custom?.key || l.pid + l.container + (l.less ? 'l' : ''), name: `${prod(l.pid)?.name || 'Món đã bỏ'}${l.container === 'coc' ? ' · cốc giấy' : ''}${l.less ? ' · ít đường' : ''}`,
                  price: lp(l), qty: l.qty }))}
                disc={dSel} setDisc={setDisc} card={cardUnit > 0 ? card : null} setCards={setCards} setBroken={setBroken} />
              {(disc || cards > 0) && <label className="input-wrap"><input value={discWhy} onChange={(e) => setDiscWhy(e.target.value)} placeholder="Lý do giảm (không bắt buộc)" aria-label="Lý do giảm giá" maxLength={80} style={{ textAlign: 'left' }} /></label>}
            </div>
            <button className="btn lg block" disabled={!!discErr} onClick={() => setDiscOpen(false)}>{discErr ? 'Giảm giá' : discN > 0 ? `Giảm ${vnd(discN)} · thu ${vnd(total)}` : 'Xong'}</button>
          </div>
        </>
      )}
      {moveOpen && o && (
        <MoveDateSheet outletId={outlet.id}
          orders={[{ id: o.id, seq: o.seq_in_day, date: o.business_date, time: saleTime(o), customer: o.customer_name || 'Khách lẻ', total: o.total_vnd,
            cash: o.payment_method === 'cash', parts: o.order_lines.reduce((a: number, l: any) => a + l.qty, 0) }]}
          onClose={() => setMoveOpen(false)}
          onDone={(r) => {
            setMoveOpen(false);
            bump();
            const m = r.moved[0];
            toast.show(`Đã chuyển sang ${ddmm(r.business_date)}, số mới #${m.seq_in_day}`);
            nav(`/bao-cao/don/${m.id}${from}`, { replace: true });
          }} />
      )}
      <Nav />
    </div>
  );
}
