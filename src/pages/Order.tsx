import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { OUT_REASONS, fetchSaleStock, forSale, logStockOutSale, mustAskReason, pendingSize, stockMark, toAsk, type ProductStock } from '../lib/saleStock';
import { TruckBox } from '../components/ReceiveFirst';
import { LINES, useApp } from '../lib/app';
import { fetchBottles, fetchDaySales, useLoad } from '../lib/data';
import { fetchCustomerList, missingInfo, sameName } from '../lib/customers';
import CustomerSheet, { type Info } from '../components/CustomerSheet';
import SavedCustomer from '../components/SavedCustomer';
import CustomerPicker, { NO_CUSTOMER, pickPayload, type CustomerPick } from '../components/CustomerPicker';
import { callOrQueue, enqueue, type QueuedCall } from '../lib/queue';
import { errorText } from '../lib/supabase';
import { ddmm, timeHM, uuid, vnd, vnToday, weekdayLabel } from '../lib/format';
import { Bottle, Cup, Header, Icon, Loading, Nav, SugarLess, confirmDialog } from '../components/ui';
import { allocate, cardBack, cardLabel, cardOff, discChip, discShort, discLabel, discPayload, discTotal, lineLabel, totalDiscError, unitsOf, type Disc } from '../lib/discount';
import { useCardOff } from '../lib/cardOff';
import { giftOn, useGiftProgram } from '../lib/giftPack';
import { GiftPackBox } from '../components/GiftPack';
import { bagsOf, type BagPick } from '../lib/bags';
import { BagBox } from '../components/Bags';
import DiscountPicker from '../components/DiscountPicker';
import { PaidWhenField, SaleDaySheet, useSaleTiming } from '../components/PaidWhen';
import { Pair, col } from '../components/FundBits';
import { fetchPricesOn, ketWord, paidPayload, useSaleDays, type PaidWhen } from '../lib/backdate';
import BuffetSheet, { BUFFET_PRICE, BuffetTag, buffetSummary, type BuffetPick } from '../components/BuffetSheet';

const LINK = { border: 0, background: 'transparent', padding: '10px 0 10px 12px', font: 'inherit', fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', cursor: 'pointer', color: 'var(--ink-brand)' } as const;

export default function Order() {
  const { outlet, catalog, queue, bump } = useApp();
  // Số chai và số cốc giấy của từng món, giữ riêng để một món có thể có cả hai
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [cups, setCups] = useState<Record<string, number>>({});
  // Phần ít đường (20 ml syrup) giữ riêng: chai ít đường và cốc ít đường
  const [countsL, setCountsL] = useState<Record<string, number>>({});
  const [cupsL, setCupsL] = useState<Record<string, number>>({});
  // Món tự chọn (Buffet, 0065): mỗi chai, cốc là một dòng riêng với giá và nguyên liệu riêng
  const [buffets, setBuffets] = useState<BuffetPick[]>([]);
  const [bfEdit, setBfEdit] = useState<{ pick: BuffetPick; isNew: boolean } | null>(null);
  const [cupMode, setCupMode] = useState(false);
  const [sugarMode, setSugarMode] = useState(false); // bật: chạm món là thêm phần ít đường
  const [bulkMode, setBulkMode] = useState(false); // bán nhiều: mỗi món có ô nhập số và nút cộng trừ
  const [rmMode, setRmMode] = useState(false); // chế độ bớt món: chạm ô món để bớt 1
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [stuck, setStuck] = useState<QueuedCall | null>(null);
  const [discount, setDiscount] = useState<Disc>(null);
  const [cards, setCardN] = useState(0); // số card khách đưa (0189)
  const [broken, setBroken] = useState(0); // trong đó rách, hỏng, không cộng lại vào kho (0200)
  const setCards = (n: number) => { setCardN(n); setBroken((b) => Math.min(b, n)); };
  const cardCfg = useCardOff(outlet?.id);
  const [reason, setReason] = useState('');
  const giftProgram = useGiftProgram(outlet?.id);
  const [giftPack, setGiftPack] = useState(1); // số phần quà tặng kèm (0208, 0234), có sẵn 1 cho từng đơn
  const [bagPick, setBagPick] = useState<BagPick>(null); // túi 1, 2 ly tự chọn (0235); null = theo số ly
  const [cool, setCool] = useState(0); // túi giữ nhiệt, mặc định 0
  const [discOpen, setDiscOpen] = useState(false);
  // Ghi đơn hai bước: 'pick' chọn món → 'review' rà soát, nhận tiền, tên khách → lưu
  const [step, setStep] = useState<'pick' | 'review'>('pick');
  const [pay, setPay] = useState<'cash' | 'transfer' | 'gift' | null>(null);
  const [cust, setCust] = useState<CustomerPick>(NO_CUSTOMER);
  const [saved, setSaved] = useState<null | { seq?: number; at: string; parts: string; total: number; queued: boolean; cust: string; pay: string | null; disc: number; discText: string; /** hồ sơ khách của đơn */ custId?: string; info?: Info; /** ghi bù (NB05) */ past?: { date: string; when: PaidWhen | null; ket: string | null } }>(null);
  const today = vnToday();
  // Chọn ngày bán (0219, NB01–NB06): chỉ chủ cơ sở và admin; null = hôm nay. Ngày đã quá 7 ngày (để app mở qua đêm) thì về hôm nay.
  const saleDays = useSaleDays(outlet?.id, saved);
  const [pickedDay, setSaleDay] = useState<string | null>(null);
  const past = pickedDay && pickedDay !== today && saleDays?.can_pick && saleDays.days.some((x) => x.date === pickedDay) ? pickedDay : null;
  const day = past || today;
  const [dayOpen, setDayOpen] = useState(false);
  const [when, setWhen] = useState<PaidWhen | null>(null);
  const [tries, setTries] = useState(0);
  const [cashAsk, setCashAsk] = useState(0); // tiền mặt của đơn ghi bù đang rà soát, để xem trước kết quả két
  const saleTiming = useSaleTiming(!!past && cashAsk > 0, outlet?.id, day, cashAsk, undefined, tries);
  const [prices, setPrices] = useState<{ key: string; m: Record<string, number> } | null>(null);
  const priceKey = past ? `${outlet?.price_list_id}|${past}|${tries}` : '';
  const [priceErr, setPriceErr] = useState('');
  useEffect(() => {
    if (!past || !outlet) return;
    let live = true;
    fetchPricesOn(outlet.price_list_id, past).then((m) => { if (live) setPrices({ key: priceKey, m }); }, () => { if (live) setPriceErr(priceKey); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceKey]);
  const dayPrices = past ? (prices?.key === priceKey ? prices.m : null) : undefined; // undefined = hôm nay, null = đang tải
  const nav = useNavigate();
  // Bán khi sổ hết nguyên liệu, khi chưa nhận hàng (thiết kế CN04–CN06)
  const [askOut, setAskOut] = useState<{ pid: string; s: ProductStock; reason: number; note: string } | null>(null);
  const [askedNow, setAskedNow] = useState<string[]>([]);
  const [ackNow, setAckNow] = useState<string[]>([]);

  const { data } = useLoad(async (oid) => {
    // Sổ đồ đã nấu và phiếu giao chưa nhận (0098): chỉ có ở chi nhánh dùng bếp. Lỗi thì màn Bán vẫn chạy như cũ.
    const [bottles, sales, customers, stock] = await Promise.all([fetchBottles(oid, today), fetchDaySales(oid, today), fetchCustomerList(oid).catch(() => null), fetchSaleStock(oid).catch(() => null)]);
    return { bottles, sales, customers, stock };
  });

  // Khách của đơn vừa lưu (KQ13–KQ17). Tên mới thì máy chủ vừa tạo hồ sơ, tải lại danh sách xong mới thấy.
  const [custSheet, setCustSheet] = useState(false);
  const [custSaved, setCustSaved] = useState<Info | null>(null);
  const rows0 = data?.customers?.rows || [];
  const byName = saved && !saved.custId ? sameName(rows0, saved.cust) : [];
  const savedCust: Info | undefined = !saved || saved.queued || !data?.customers?.on ? undefined
    : custSaved || saved.info || (saved.custId ? rows0.find((c) => c.ids.includes(saved.custId!)) : byName.length === 1 ? byName[0] : undefined);
  const askCust = !!savedCust && !custSaved && missingInfo(savedCust).length > 0;
  useEffect(() => { setCustSheet(false); setCustSaved(null); }, [saved]);

  // Popup "đã lưu đơn" tự đóng sau 5 giây; có nút thêm thông tin khách thì 30 giây (Tùng 25/12 09:23), đang điền thì không đóng
  const popSecs = askCust ? 30 : 5;
  useEffect(() => {
    if (!saved || saved.past || custSheet) return;
    const t = window.setTimeout(() => setSaved(null), popSecs * 1000);
    return () => window.clearTimeout(t);
  }, [saved, custSheet, popSecs]);

  // Số chai còn = số sổ trừ các đơn đang chờ gửi trên máy này
  const leftOf = useMemo(() => {
    const m = new Map<string, number>();
    (data?.bottles || []).forEach((b) => m.set(b.product_id, b.left_qty));
    queue
      .filter((q) => q.fn === 'fn_post_order' && q.outletId === outlet?.id && !q.rejected)
      .forEach((q) => (q.payload.lines || []).forEach((l: any) => m.set(l.product_id, (m.get(l.product_id) || 0) - l.qty)));
    return m;
  }, [data, queue, outlet]);

  if (!outlet) return null;
  // Tạm thời (Tùng 12/11): chưa dùng chức năng Nấu nên không chặn khi hết chai và không hiện số chai còn.
  // Bật lại bằng cách đổi SHOW_BOTTLES thành true.
  const SHOW_BOTTLES = false;
  const allowNegative = !SHOW_BOTTLES || !!outlet.settings?.allow_negative_bottles;
  const products = (catalog?.products || []).filter((p) => !dayPrices || p.is_custom || dayPrices[p.id] != null).map((p) => (dayPrices?.[p.id] != null ? { ...p, price: dayPrices[p.id] } : p));
  const nOf = (m: Record<string, number>, pid: string) => m[pid] || 0;
  const allOf = (pid: string) => nOf(counts, pid) + nOf(countsL, pid) + nOf(cups, pid) + nOf(cupsL, pid);
  const picked = products.filter((p) => allOf(p.id) > 0);
  const bfProduct = products.find((p) => p.is_custom);
  type Row = { p: (typeof products)[number]; qty: number; container: 'chai' | 'coc'; less: boolean; key: string; price: number; custom?: BuffetPick };
  // Mỗi món tách thành dòng theo bao bì (chai, cốc) và ghi chú đường (bình thường, ít đường); mỗi lần chọn Buffet là một dòng (có thể nhiều chai giống nhau)
  const rows: Row[] = [
    ...picked.flatMap((p) =>
      ([[counts, 'chai', false], [countsL, 'chai', true], [cups, 'coc', false], [cupsL, 'coc', true]] as [Record<string, number>, 'chai' | 'coc', boolean][])
        .filter(([m]) => m[p.id] > 0)
        .map(([m, container, less]) => ({ p, qty: m[p.id], container, less, key: `${p.id}-${container}-${less ? 'l' : 'n'}`, price: p.price }))
    ),
    ...(bfProduct ? buffets.map((b) => ({ p: bfProduct, qty: b.qty || 1, container: b.container, less: b.less, key: b.key, price: b.price, custom: b })) : [])
  ];
  const nChai = rows.reduce((s, r) => s + (r.container === 'chai' ? r.qty : 0), 0);
  const nCoc = rows.reduce((s, r) => s + (r.container === 'coc' ? r.qty : 0), 0);
  const nLess = rows.reduce((s, r) => s + (r.less ? r.qty : 0), 0);
  const dayInfo = saleDays?.days.find((x) => x.date === day);
  const bottles = nChai + nCoc;
  const partsLabel = [nChai ? `${nChai} chai` : '', nCoc ? `${nCoc} cốc giấy` : '', nLess ? `${nLess} ít đường` : ''].filter(Boolean).join(' · ');
  const gross = rows.reduce((s, r) => s + r.qty * r.price, 0);
  const ingOf = (id: string) => catalog?.ingredientById[id];
  const rowName = (r: { p: { name: string }; container: string }) => `${r.p.name}${r.container === 'coc' ? ' · cốc giấy' : ''}`;
  /** Ô đang ghi theo hai nút ở góc phải: cốc giấy và ít đường. */
  const setterOf = (cup: boolean, less: boolean) => (cup ? (less ? setCupsL : setCups) : less ? setCountsL : setCounts);
  const mapOf = (cup: boolean, less: boolean) => (cup ? (less ? cupsL : cups) : less ? countsL : counts);
  const isGift = pay === 'gift';
  const hasGiftPack = giftOn(giftProgram, day);
  // Giảm giá (5%, 10%, theo tiền mỗi phần hoặc tổng đơn): số phần được giảm và tiền giảm mỗi phần của từng dòng, cùng thứ tự với rows
  const dLines = rows.map((r) => ({ price: r.price, qty: r.qty }));
  const dSel = isGift ? null : discount;
  const ks = allocate(dLines, dSel);
  const us = unitsOf(dLines, dSel);
  const card = { count: isGift || !cardCfg?.enabled ? 0 : cards, unit: cardCfg?.vnd || 0, broken };
  const discErr = totalDiscError(dLines, dSel, card);
  const otherOff = discErr ? 0 : discTotal(dLines, dSel);
  const disc = discErr ? 0 : otherOff + cardOff(card); // tổng giảm: giảm giá khác + card
  const discParts = ks.reduce((a, b) => a + b, 0);
  const bags = bagsOf(bottles, bagPick);
  const discText = discChip(dSel, discParts, bottles, card.count);
  /** Dòng giảm dưới từng món chỉ hiện khi giảm một số phần (Tùng 22/12 10:38) */
  const someOnly = !!dSel && dSel.kind !== 'order' && discParts < bottles;
  const clearDisc = () => { setDiscount(null); setCards(0); setReason(''); };
  const total = isGift ? 0 : Math.max(0, gross - disc);
  // Đơn ghi bù trả tiền mặt: phải biết khách trả lúc nào
  const askWhen = !!past && pay === 'cash' && total > 0;
  const wantAsk = askWhen && step === 'review' ? total : 0;
  if (wantAsk !== cashAsk) setCashAsk(wantAsk);
  // Ghi bù thì không nhắc theo hàng đang có hôm nay
  const stk = data?.stock?.enabled && !past ? data.stock : null;
  const stockOf = (pid: string) => stk?.products.find((x) => x.product_id === pid);
  // Phiếu giao chưa nhận (NH04, NH05; Tùng 24/12 17:07): hỏi ngay khi mở màn, mỗi phiếu một lần; không chặn bán
  const pend = (!past && data?.stock?.pending) || [];
  const pendSale = pend.filter(forSale);
  const ask = toAsk(pend, ackNow);
  const askCups = ask.reduce((a, t) => a + t.cups, 0);
  const pendTo = (l: { id: string }[]) => (l.length === 1 ? `/giao-hang/${l[0].id}` : '/giao-hang');
  const pendingMode = pendSale.length > 0;
  /** Thêm 1 món, có hỏi trước khi cần: sổ không đủ nguyên liệu (mỗi nguyên liệu một lần trong ngày). Không chặn bán. */
  function tryInc(pid: string) {
    const st = stockOf(pid);
    if (stk && st && mustAskReason(st, allOf(pid), [...stk.asked, ...askedNow], pendingMode)) return setAskOut({ pid, s: st, reason: 0, note: '' });
    inc(pid);
  }
  async function confirmOut() {
    if (!askOut || !outlet) return;
    const a = askOut;
    if (a.reason === OUT_REASONS.length - 1 && !a.note.trim()) return setErr('Chọn "Lý do khác" thì ghi rõ lý do rồi bấm Vẫn bán.');
    setAskOut(null);
    setAskedNow((l) => [...l, a.s.ingredient_id]);
    inc(a.pid);
    // Ghi nhận không chặn việc bán: gửi không được thì đơn vẫn ghi bình thường
    logStockOutSale({ outlet_id: outlet.id, kind: 'out_of_stock', ingredient_id: a.s.ingredient_id, product_id: a.pid, on_hand: a.s.on_hand, reason: OUT_REASONS[a.reason], note: a.note.trim(), client_id: uuid() }).catch(() => undefined);
  }
  function sellBeforeReceive() {
    if (!outlet) return;
    setAckNow((l) => [...l, ...ask.map((t) => t.id)]);
    for (const t of ask) logStockOutSale({ outlet_id: outlet.id, kind: 'not_received', transfer_id: t.id, reason: 'Bán trước khi nhận hàng', client_id: uuid() }).catch(() => undefined);
  }

  function inc(pid: string) {
    setErr(null);
    if (pid === bfProduct?.id) {
      setBfEdit({ pick: { key: uuid(), container: cupMode ? 'coc' : 'chai', less: sugarMode, price: BUFFET_PRICE, items: {} }, isNew: true });
      return;
    }
    setterOf(cupMode, sugarMode)((c) => ({ ...c, [pid]: (c[pid] || 0) + 1 }));
  }
  /** Bớt 1 ở món này: ưu tiên đúng loại đang bật ở hai nút góc phải; loại đó không có thì bớt loại nào đang có. */
  function dec(pid: string) {
    if (pid === bfProduct?.id) {
      // Bớt 1 chai ở dòng Buffet thêm sau cùng; dòng còn 1 chai thì bỏ cả dòng
      setBuffets((list) => {
        const last = list[list.length - 1];
        if (!last) return list;
        const q = last.qty || 1;
        return q > 1 ? [...list.slice(0, -1), { ...last, qty: q - 1 }] : list.slice(0, -1);
      });
      if (bottles <= 1) setRmMode(false);
      return;
    }
    const n = allOf(pid);
    if (!n) return;
    const order: [boolean, boolean][] = [[cupMode, sugarMode], [cupMode, !sugarMode], [!cupMode, sugarMode], [!cupMode, !sugarMode]];
    const [cup, less] = order.find(([c, l]) => nOf(mapOf(c, l), pid) > 0)!;
    setterOf(cup, less)((c) => {
      const v = (c[pid] || 0) - 1;
      const next = { ...c };
      if (v <= 0) delete next[pid];
      else next[pid] = v;
      return next;
    });
    if (n <= 1 && bottles <= 1) setRmMode(false); // đơn hết món thì tự thoát
  }

  /** Đặt thẳng số lượng (ô nhập ở chế độ Bán nhiều) cho đúng loại đang bật: chai hay cốc, bình thường hay ít đường. */
  function setQty(pid: string, n: number) {
    setErr(null);
    const v = Math.max(0, Math.min(999, Math.floor(n) || 0));
    setterOf(cupMode, sugarMode)((c) => {
      const next = { ...c };
      if (v <= 0) delete next[pid];
      else next[pid] = v;
      return next;
    });
  }
  const clearItems = () => { setCounts({}); setCups({}); setCountsL({}); setCupsL({}); setBuffets([]); };

  // Giữ ngón tay trên món 0,5 giây thì số tự chạy (bớt nếu đang bật Bớt món); nhả tay hoặc kéo đi là dừng.
  const hold = useRef<{ t?: number; i?: number; x: number; y: number; fired: boolean }>({ x: 0, y: 0, fired: false });
  const tick = useRef<(pid: string) => void>(() => {});
  tick.current = (pid) => (rmMode ? dec(pid) : inc(pid));
  function holdStop() {
    window.clearTimeout(hold.current.t);
    window.clearInterval(hold.current.i);
    hold.current.t = hold.current.i = undefined;
  }
  function holdStart(pid: string, e: React.PointerEvent) {
    holdStop();
    hold.current.fired = false;
    hold.current.x = e.clientX;
    hold.current.y = e.clientY;
    hold.current.t = window.setTimeout(() => {
      hold.current.fired = true;
      const t0 = Date.now();
      const run = (ms: number) => {
        hold.current.i = window.setInterval(() => {
          tick.current(pid);
          if (ms > 60 && Date.now() - t0 > 2000) { window.clearInterval(hold.current.i); run(50); } // sau 2 giây chạy nhanh hơn
        }, ms);
      };
      tick.current(pid);
      run(120);
    }, 500);
  }
  function holdMove(e: React.PointerEvent) {
    if (Math.abs(e.clientX - hold.current.x) > 10 || Math.abs(e.clientY - hold.current.y) > 10) holdStop();
  }
  useEffect(() => holdStop, []);

  function buildCall(): QueuedCall {
    const lines = rows.map((r) => ({
      product_id: r.p.id, qty: r.qty, container: r.container, ...(r.less ? { sugar: 'less' } : {}),
      ...(r.custom ? { price: r.custom.price, ...(r.custom.combo ? { combo: r.custom.combo } : {}), custom: Object.entries(r.custom.items).filter(([, q]) => q > 0).map(([ingredient_id, qty]) => ({ ingredient_id, qty })) } : {})
    }));
    const id = uuid();
    return {
      id,
      fn: 'fn_post_order',
      outletId: outlet!.id,
      createdAt: new Date().toISOString(),
      summary: rows.map((r) => `${r.qty} ${r.p.short_name}${r.container === 'coc' ? ' (cốc)' : ''}${r.less ? ' (ít đường)' : ''}`).join(' · '),
      payload: {
        outlet_id: outlet!.id, client_id: id, business_date: day, placed_at: new Date().toISOString(), lines,
        ...(isGift ? { is_gift: true, note: 'Tặng' } : pay ? { payment_method: pay } : {}),
        ...(askWhen ? paidPayload(when) : {}),
        ...pickPayload(cust, data?.customers?.rows || []),
        ...(hasGiftPack ? { gift_packs: giftPack } : {}),
        bag_1: bags.one, bag_2: bags.two, bag_cool: cool,
        ...(disc > 0 && !isGift ? { ...discPayload(discount, bottles, reason), ...(card.count ? { card_count: card.count, card_returned: cardBack(card), discount_reason: reason.trim() || null } : {}) } : {})
      }
    };
  }

  function reset() {
    clearItems();
    setSugarMode(false);
    setRmMode(false);
    setBulkMode(false);
    setCupMode(false); // lưu xong tự về chai để không ghi nhầm cốc cho đơn sau
    clearDisc();
    setPay(null);
    setWhen(null);
    setGiftPack(1);
    setBagPick(null);
    setCool(0);
    setCust(NO_CUSTOMER);
    setErr(null);
    setStep('pick');
  }

  /** Lưu xong: về ngay lưới món để ghi đơn kế tiếp, hiện popup báo đơn vừa lưu. */
  function done(call: QueuedCall, result: any, queued: boolean) {
    setSaved({
      seq: result?.seq_in_day, at: call.payload.placed_at, parts: partsLabel, total: result?.total_vnd ?? total, queued,
      cust: call.payload.customer_name || '', pay: call.payload.is_gift ? 'gift' : call.payload.payment_method || null,
      disc: result?.discount_vnd ?? disc, discText,
      custId: call.payload.customer_id, info: cust.info && !cust.info.far ? cust.info : undefined,
      past: past && !queued ? { date: past, when: askWhen ? when : null, ket: askWhen && when === 'before' && saleTiming.t ? `${ketWord(saleTiming.t.after_net_vnd)} → ${ketWord(saleTiming.t.before_net_vnd)}` : null } : undefined
    });
    reset();
    bump();
  }

  async function cancelOrder() {
    if (await confirmDialog({ title: 'Bỏ đơn đang ghi?', text: `Đơn ${partsLabel}, ${vnd(total)} chưa được lưu. Bỏ thì các món đã chọn sẽ mất.`, ok: 'Bỏ đơn', cancel: 'Ghi tiếp', danger: true })) reset();
  }

  async function save(call = buildCall()) {
    if (busy || !bottles) return;
    if (call.payload.error) return setErr(call.payload.error); // trùng tên nhiều khách: chọn rồi mới lưu (0217)
    if (askWhen && !when) return setErr('Chọn khách trả tiền mặt lúc nào rồi bấm Lưu.');
    if (discErr) return setErr(discErr); // bớt món sau khi chọn giảm: không lặng lẽ bỏ khoản giảm
    setBusy(true);
    setErr(null);
    try {
      const r = await callOrQueue(call);
      done(call, r.data, !!r.queued);
    } catch (e: any) {
      if (e?.timeout) setStuck(call);
      else setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const bfSheet = bfEdit && outlet && (
    <BuffetSheet outletId={outlet.id} value={bfEdit.pick}
      onClose={() => setBfEdit(null)}
      onSave={(b) => {
        setErr(null);
        setBuffets((list) => (bfEdit.isNew ? [...list, b] : list.map((x) => (x.key === b.key ? b : x))));
        setBfEdit(null);
      }}
      onDelete={bfEdit.isNew ? undefined : () => { setBuffets((list) => list.filter((x) => x.key !== bfEdit.pick.key)); setBfEdit(null); }} />
  );

  const stuckSheet = stuck && (
    <>
      <div className="sheet-back" onClick={() => setStuck(null)} />
      <div className="sheet" role="alertdialog" aria-labelledby="stuck-t">
        <span className="ico-box danger" style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--danger-bg)' }}>
          <Icon name="warn" size={26} sw={2} />
        </span>
        <h2 id="stuck-t" style={{ fontSize: 18 }}>Chưa lưu được đơn</h2>
        <p className="small muted">
          Máy chủ không trả lời sau 10 giây. Đơn {partsLabel} · {vnd(total)} vẫn giữ trên máy này. Thử lại ngay, hoặc để app tự gửi khi mạng ổn.
        </p>
        <button className="btn lg block" onClick={() => { const c = stuck; setStuck(null); save(c); }}>Thử lại</button>
        <button className="btn secondary block" onClick={() => { const c = stuck; enqueue(c); setStuck(null); done(c, null, true); }}>Giữ lại, gửi sau</button>
        <button className="btn quiet block" style={{ color: 'var(--danger)' }}
          onClick={async () => {
            if (await confirmDialog({ title: 'Bỏ đơn này?', text: 'Đơn sẽ không được ghi và không gửi lên máy chủ.', ok: 'Bỏ đơn', cancel: 'Giữ lại', danger: true })) { setStuck(null); reset(); }
          }}>
          Bỏ đơn này
        </button>
      </div>
    </>
  );

  const discSheet = discOpen && bottles > 0 && (
    <>
      <div className="sheet-back" onClick={() => setDiscOpen(false)} />
      {/* Chiều cao cố định (cao tối đa) để sheet không nhảy khi đổi lựa chọn; phần giữa cuộn, nút chính ghim dưới */}
      <div className="sheet sheet-fixed" role="dialog" aria-labelledby="disc-t">
        <div className="row between" style={{ minHeight: 32 }}>
          <h2 id="disc-t" style={{ fontSize: 18 }}>Giảm giá</h2>
          {(discount || card.count > 0) && (
            <button type="button" className="small strong" style={{ border: 0, background: 'transparent', padding: '6px 0 6px 12px', cursor: 'pointer', color: 'var(--danger)' }}
              onClick={() => { clearDisc(); setDiscOpen(false); }}>
              Bỏ giảm giá
            </button>
          )}
        </div>
        <div className="sheet-scroll">
        <p className="small muted" style={{ margin: 0 }}>Đơn {partsLabel} · tạm tính {vnd(gross)}.</p>
        <DiscountPicker
          rows={rows.map((r) => ({ key: r.key, name: `${rowName(r)}${r.less ? ' · ít đường' : ''}`, price: r.p.price, qty: r.qty,
            icon: r.container === 'coc' ? <Cup color={r.p.color} size={24} /> : <Bottle color={r.p.color} size={24} /> }))}
          disc={discount} setDisc={setDiscount} card={cardCfg?.enabled ? card : null} setCards={setCards} setBroken={setBroken} />
        {(discount || card.count > 0) && (
          <label className="input-wrap">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do (không bắt buộc), vd: khách quen" aria-label="Lý do giảm giá" maxLength={80} />
          </label>
        )}
        </div>
        <button className="btn lg block" disabled={!!discErr} onClick={() => setDiscOpen(false)}>
          {disc > 0 ? `Giảm ${vnd(disc)} · thu ${vnd(total)}` : discErr ? 'Giảm giá' : 'Xong'}
        </button>
      </div>
    </>
  );

  if (step === 'review' && bottles > 0) {
    const PAYS: [typeof pay, string][] = [['cash', 'Tiền mặt'], ['transfer', 'C.khoản'], ['gift', 'Tặng']];
    return (
      <div className="screen">
        <Header title="Rà soát đơn" sub={saleDays?.can_pick && !past
            ? <>{outlet.name} · bán hôm nay {ddmm(today)} <button type="button" className="sub-link" aria-label="Đổi ngày bán" onClick={() => setDayOpen(true)}>Đổi ›</button></>
            : `${outlet.name} · chưa lưu`} back={() => { setErr(null); setStep('pick'); }}
          right={<button type="button" className="icon-btn" aria-label="Hủy đơn đang ghi" onClick={cancelOrder}><Icon name="x" size={24} sw={2} /></button>} />
        <main className="main with-bar order-tight" style={{ paddingBottom: 110 }}>
          {saleDays?.can_pick && past && (
            <section className="alert warn" style={{ alignItems: 'center', padding: '8px 14px' }}><Icon name="calendar" size={20} />
              <span style={{ flex: 1, ...col(1) }}><b>Ghi bù cho {weekdayLabel(past)}</b>{dayInfo?.counted_at && <span className="xs">Két đã kiểm {timeHM(dayInfo.counted_at)}</span>}</span>
              <button type="button" style={LINK} onClick={() => setDayOpen(true)}>Đổi ›</button>
            </section>
          )}
          {past && !dayPrices && (priceErr === priceKey
            ? <div className="row between" style={{ gap: 8 }}><span className="err">Chưa tải được giá ngày {ddmm(past)}.</span><button type="button" className="btn secondary sm" onClick={() => setTries((n) => n + 1)}>Thử lại</button></div>
            : <Loading />)}
          <section className="card" style={{ gap: 6, padding: '12px 16px' }}>
            <div className="row" style={{ minHeight: 38 }}>
              <span className="strong muted" style={{ flexShrink: 0, maxWidth: '40%' }}>{partsLabel}</span>
              {!isGift && (
                <button type="button" className={`disc-chip ${discount || card.count ? 'on' : ''}`} onClick={() => { setErr(null); setDiscOpen(true); }}>
                  <Icon name="tag" size={15} />{discShort(discText)}
                </button>
              )}
              <span className="grow num" style={{ fontSize: 'clamp(21px, 6.4vw, 25px)', lineHeight: '34px', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', minWidth: 'max-content' }}>{vnd(total)}</span>
            </div>
            {disc > 0 && !isGift && (
              <>
                <div className="row between xs num"><span className="muted">Tạm tính {vnd(gross)}</span><span className="strong" style={{ color: 'var(--ink-brand)' }}>− {vnd(disc)}</span></div>
                {otherOff > 0 && card.count > 0 && <div className="xs num" style={{ color: 'var(--ink-brand)' }}>{discLabel(dSel, discParts, bottles)} {vnd(otherOff)} · {cardLabel(card.count)} {vnd(cardOff(card))}</div>}
                {card.count > 0 && (
                  <div className="row between xs num"><span className="muted">Cộng vào kho {cardBack(card)} card</span>
                    {cardBack(card) < card.count && <span className="strong" style={{ color: 'var(--warn)' }}>{card.count - cardBack(card)} rách, hỏng</span>}</div>
                )}
              </>
            )}
            <div style={{ height: 1, background: 'var(--border)' }} />
            {rows.map((r, i) => (
              <div key={r.key}>
                <div className="row" style={{ gap: 10, minHeight: 28, cursor: r.custom ? 'pointer' : undefined }}
                  role={r.custom ? 'button' : undefined} tabIndex={r.custom ? 0 : undefined}
                  onClick={r.custom ? () => setBfEdit({ pick: r.custom!, isNew: false }) : undefined}>
                  {r.container === 'coc' ? <Cup color={r.p.color} size={24} /> : <Bottle color={r.p.color} size={24} />}
                  <span className="grow">
                    <span className="strong">{r.qty} × {rowName(r)}{r.less && <span className="less-tag" style={{ marginLeft: 6 }}>ít đường</span>}</span>
                    {r.custom && <BuffetTag items={r.custom.items} combo={r.custom.combo} tierOf={(id: string) => catalog?.ingredientById[id]?.buffet_tier} />}
                    {r.custom && <span className="xs muted" style={{ display: 'block' }}>{buffetSummary(r.custom.items, ingOf)}{r.qty > 1 ? ` mỗi ${r.container === 'coc' ? 'cốc' : 'chai'}` : ''} · chạm để sửa</span>}
                  </span>
                  <span className="num strong">{vnd(isGift ? 0 : r.qty * r.price)}</span>
                </div>
                {someOnly && disc > 0 && ks[i] > 0 && us[i] > 0 && (
                  <div className="row between xs strong num" style={{ paddingLeft: 34, color: 'var(--ink-brand)' }}>
                    <span>{lineLabel(dSel, ks[i], us[i])}</span>
                    <span>− {vnd(ks[i] * us[i])}</span>
                  </div>
                )}
              </div>
            ))}
            {discErr && <span className="err">{discErr}</span>}
          </section>

          {hasGiftPack && <GiftPackBox n={giftPack} onChange={setGiftPack} />}

          <BagBox parts={bottles} {...bags} cool={cool} onChange={(k, v) => (k === 'cool' ? setCool(v) : setBagPick({ ...bags, [k]: v, parts: bottles }))} />

          <section className="card" style={{ gap: 8, padding: '12px 16px' }}>
            <div className="h2">Nhận tiền</div>
            <div className="seg3 low" role="radiogroup" aria-label="Nhận tiền">
              {PAYS.map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={pay === k} className={`${pay === k ? 'on' : ''} ${k === 'gift' ? 'gift' : ''}`} onClick={() => setPay(pay === k ? null : k)}>
                  {pay === k && <Icon name="check" size={16} sw={2.6} />}{l}
                </button>
              ))}
            </div>
            <span className="xs muted">
              {isGift ? 'Đơn tặng: không tính tiền, vẫn trừ hàng.' : past && pay === 'transfer' ? `Tính vào tài khoản ngày ${ddmm(past)}. Bấm lại lần nữa để bỏ chọn.` : pay ? 'Bấm lại lần nữa để bỏ chọn.' : 'Chưa chọn thì đơn lưu là chưa nhận tiền, đánh dấu sau ở màn Hóa đơn.'}
            </span>
            {askWhen && past && <PaidWhenField s={saleTiming} date={past} cash={total} value={when} onPick={(w) => { setErr(null); setWhen(w); }} onRetry={() => setTries((n) => n + 1)} />}
          </section>

          <CustomerPicker outletId={outlet.id} data={data?.customers || null} value={cust} onChange={(c) => { setErr(null); setCust(c); }} />
        </main>
        <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy || dayPrices === null || (askWhen && saleTiming.t === undefined)} onClick={() => save()}>
            <Icon name="check" size={20} sw={2.2} /> {busy ? 'Đang lưu…' : `${past ? `Lưu vào ${ddmm(past)}` : 'Lưu đơn'} · ${vnd(total)}`}
          </button>
        </div>
        {discSheet}
        {bfSheet}
        {stuckSheet}
        {dayOpen && saleDays && <SaleDaySheet days={saleDays.days} value={day} onClose={() => setDayOpen(false)} onPick={(d) => { setDayOpen(false); setErr(null); setWhen(null); setSaleDay(d === today ? null : d); }} />}
      </div>
    );
  }

  return (
    <div className="screen">
      <Header title="Ghi đơn" sub={outlet.name} right={
          <button type="button" role="switch" aria-checked={sugarMode} aria-label="Ghi ít đường" className={`cup-btn sugar-btn ${sugarMode ? 'on' : ''}`} onClick={() => setSugarMode((v) => !v)}>
            <SugarLess on={sugarMode} size={28} />
          </button>
        } />
      <main className="main with-bar">
        {past && (
          <section className="alert warn" style={{ alignItems: 'center', padding: '8px 14px' }}><Icon name="calendar" size={20} />
            <span style={{ flex: 1, ...col(1) }}><b>Đang ghi bù cho {ddmm(past)}</b><span className="xs">Giá và công thức lấy theo ngày {ddmm(past)}.</span></span>
            <button type="button" style={LINK} onClick={() => setSaleDay(null)}>Về hôm nay</button>
          </section>
        )}
        {pend.length > 0 && (
          <div className="row" role="note" style={{ gap: 10, background: '#fff1e0', border: '1.5px solid var(--warn)', borderRadius: 14, padding: '10px 12px' }}>
            <span style={{ color: 'var(--warn)', flexShrink: 0, display: 'flex' }}><Icon name="truck" size={20} /></span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span className="small strong">{pend.length > 1 ? `${pend.length} phiếu giao chưa nhận` : 'Có hàng giao, chưa nhận'}</span>
              <span className="xs">{!pendSale.length ? pendingSize(pend[0]) : Math.max(...pendSale.map((t) => t.sold)) ? `Đã bán ${Math.max(...pendSale.map((t) => t.sold))} ly khi chưa nhận` : 'Nhận rồi hãy bán để kho trừ đúng'}</span>
            </span>
            <Link to={pendTo(pend)} className="btn" style={{ minHeight: 38, padding: '0 14px', whiteSpace: 'nowrap', flexShrink: 0 }}>Nhận hàng</Link>
          </div>
        )}
        {!catalog || (dayPrices === null && priceErr !== priceKey) ? (
          <Loading />
        ) : (
          LINES.map((line) => {
            const items = products.filter((p) => p.line === line.id);
            if (!items.length) return null;
            return (
              <section key={line.id} className="line-group">
                <h2 className="h2">{line.name}</h2>
                <div className="tiles">
                  {items.map((p) => {
                    const isBf = p.id === bfProduct?.id;
                    const nb = isBf ? buffets.reduce((t, b) => t + (b.container === 'chai' ? b.qty || 1 : 0), 0) : nOf(counts, p.id) + nOf(countsL, p.id);
                    const nc = isBf ? buffets.reduce((t, b) => t + (b.container === 'coc' ? b.qty || 1 : 0), 0) : nOf(cups, p.id) + nOf(cupsL, p.id);
                    const nl = isBf ? buffets.reduce((t, b) => t + (b.less ? b.qty || 1 : 0), 0) : nOf(countsL, p.id) + nOf(cupsL, p.id);
                    const n = nb + nc;
                    const left = (leftOf.get(p.id) ?? 0) - n;
                    const out = !allowNegative && left + n <= 0 && n === 0;
                    const off = rmMode ? n === 0 : out || (!allowNegative && left < 0);
                    const cur = nOf(mapOf(cupMode, sugarMode), p.id); // số đang sửa ở ô nhập
                    return (
                      <div key={p.id} className={`tile ${n ? 'on' : ''} ${nc && !nb ? 'cup' : ''} ${rmMode ? (n ? 'rm' : 'dim') : ''} ${off ? 'off' : ''}`}>
                        <button
                          type="button"
                          className="tile-hit"
                          aria-pressed={n > 0}
                          aria-label={`${p.name}, ${vnd(p.price)}${SHOW_BOTTLES ? `, còn ${left}` : ''}${nb ? `, ${nb} chai` : ''}${nc ? `, ${nc} cốc giấy` : ''}${nl ? `, ${nl} ít đường` : ''}${rmMode && n ? ', chạm để bớt 1' : ''}`}
                          disabled={off}
                          onPointerDown={(e) => { if (!isBf) holdStart(p.id, e); }}
                          onPointerMove={holdMove}
                          onPointerUp={holdStop}
                          onPointerLeave={holdStop}
                          onPointerCancel={holdStop}
                          onContextMenu={(e) => e.preventDefault()}
                          onClick={() => {
                            if (hold.current.fired) { hold.current.fired = false; return; } // vừa giữ để chạy số thì không cộng thêm lần chạm
                            if (rmMode) dec(p.id);
                            else if (allowNegative || left > 0) tryInc(p.id);
                            else setErr(`${p.short_name} đã hết chai trên quầy.`);
                          }}
                        >
                          {rmMode && n > 0 && <span className="rm-mark"><Icon name="minus" size={16} sw={3} /></span>}
                          {n > 0 ? <span className={`count ${nc && !nb ? 'cup' : ''}`}>{n}</span> : out ? <span className="out">Hết</span> : null}
                          {nb > 0 && nc > 0 ? (
                            <span className="split">
                              <span><Bottle color={p.color} size={20} /> × {nb}</span>
                              <span><Cup color={p.color} size={20} /> × {nc}</span>
                            </span>
                          ) : nc > 0 ? (
                            <Cup color={p.color} size={40} />
                          ) : (
                            <Bottle color={p.color} size={40} />
                          )}
                          <span className="name">{p.short_name}</span>
                          {p.recipe_label && <span className="recipe-line">{p.recipe_label}</span>}
                          {(() => { const mk = isBf || !stk ? null : stockMark(stockOf(p.id), n, stk.low_cups); return mk ? <span className="xs strong" style={{ color: mk.kind === 'out' ? 'var(--danger)' : 'var(--warn)' }}>{mk.text}</span> : null; })()}
                          {!bulkMode && (
                            nl > 0 ? <span className="less-tag">{nl} ít đường</span> : (
                            <span className="meta price">
                              {isBf ? 'Tự chọn' : vnd(p.price)}{SHOW_BOTTLES && !isBf ? ` · còn ${left}` : ''}
                            </span>)
                          )}
                        </button>
                        {bulkMode && !isBf && (
                          <span className="qty">
                            <button type="button" aria-label={`Bớt một ${p.short_name}`} disabled={cur === 0} onClick={() => setQty(p.id, cur - 1)}><Icon name="minus" size={14} sw={2.6} /></button>
                            <input
                              inputMode="numeric"
                              pattern="[0-9]*"
                              aria-label={`Số ${cupMode ? 'cốc giấy' : 'chai'}${sugarMode ? ' ít đường' : ''} ${p.short_name}`}
                              value={cur || ''}
                              placeholder="0"
                              maxLength={3}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => setQty(p.id, Number(e.target.value.replace(/\D/g, '')))}
                            />
                            <button type="button" aria-label={`Thêm một ${p.short_name}`} onClick={() => setQty(p.id, cur + 1)}><Icon name="plus" size={14} sw={2.6} /></button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </main>

      <div className="bar">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {bottles > 0 && (disc > 0 ? (
              <button type="button" className="chip on" style={{ minHeight: 34, fontSize: 13 }} onClick={() => setDiscOpen(true)} aria-label={`Đang giảm ${vnd(disc)}, bấm để sửa`}>
                <Icon name="tag" size={15} /> {discText} · {vnd(disc)}
              </button>
            ) : (
              <button type="button" className="chip" style={{ minHeight: 34, fontSize: 13 }} onClick={() => setDiscOpen(true)}>
                <Icon name="tag" size={15} /> Giảm giá
              </button>
            ))}
            {bottles > 0 && <button type="button" role="switch" aria-checked={rmMode} className={`chip ${rmMode ? 'rm-on' : ''}`} style={{ minHeight: 34, fontSize: 13 }} onClick={() => { setRmMode((v) => !v); setBulkMode(false); }}>
              <Icon name="minus" size={15} sw={2.4} /> Bớt món
            </button>}
            {!rmMode && (
              <button type="button" role="switch" aria-checked={bulkMode} className={`chip ${bulkMode ? 'bulk-on' : ''}`} style={{ minHeight: 34, fontSize: 13 }} onClick={() => setBulkMode((v) => !v)}>
                <Icon name="plus" size={15} sw={2.4} /> Bán nhiều
              </button>
            )}
            {rmMode ? (
              <button type="button" className="chip" style={{ minHeight: 34, fontSize: 13, marginLeft: 'auto', color: 'var(--danger)', borderColor: 'var(--danger)' }}
                onClick={() => { clearItems(); clearDisc(); setRmMode(false); setErr(null); }}>
                <Icon name="trash" size={15} /> Xóa hết
              </button>
            ) : (
              disc > 0 && <span className="small muted num" style={{ marginLeft: 'auto' }}>Tạm tính <s>{vnd(gross)}</s></span>
            )}
        </div>
        {rmMode && <span className="xs strong" style={{ color: 'var(--danger)' }}>Đang bớt món: chạm vào món để bớt 1, giữ để bớt nhanh. Bấm lại nút Bớt món để thôi.</span>}
        {bulkMode && !rmMode && <span className="xs strong" style={{ color: 'var(--brand)' }}>Đang bán nhiều: gõ số {cupMode ? 'cốc' : 'chai'} vào ô, hoặc bấm cộng trừ. Bấm lại nút Bán nhiều để thôi.</span>}
        {sugarMode && !rmMode && <span className="xs strong" style={{ color: 'var(--sugar)' }}>Đang ghi Ít đường: chạm món là thêm 1 phần ít đường. Bấm lại nút thìa đường để về đường bình thường.</span>}
        {err && <span className="err">{err}</span>}
        <div className="bar-row order-bar">
          <div className="bar-total">
            <span className="label">{bottles ? (disc > 0 ? `${partsLabel} · thu` : partsLabel) : 'Chưa chọn món'}</span>
            <span className="value">{vnd(total)}</span>
          </div>
          {/* Nút ghi cốc giấy nằm giữa tổng tiền và Tiếp theo; nút ít đường vẫn ở góc trên (Tùng 18/12) */}
          <span className="order-modes">
            <button type="button" role="switch" aria-checked={cupMode} aria-label="Ghi bằng cốc giấy" className={`cup-btn ${cupMode ? 'on' : ''}`} onClick={() => setCupMode((v) => !v)}>
              <Cup color={cupMode ? '#fff' : '#C9A27A'} size={28} />
            </button>
          </span>
          <button className="btn lg order-next" disabled={!bottles} onClick={() => { setErr(null); setRmMode(false); setBulkMode(false); setStep('review'); }}>
            Tiếp theo <Icon name="chev" size={20} sw={2.4} />
          </button>
        </div>
      </div>
      <Nav />

      {discSheet}
      {bfSheet}

      {stuckSheet}

      {ask.length > 0 && (
        <>
          <div className="sheet-back" />
          <div className="sheet" role="alertdialog" aria-label="Nhận hàng rồi hãy bán">
            <span className="row" style={{ gap: 10 }}><TruckBox />
              <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><strong style={{ fontSize: 17 }}>Nhận hàng rồi hãy bán</strong>
                {ask.map((t) => <span key={t.id} className="small muted">{t.code} · {t.from_name} gửi {timeHM(t.created_at)} · {pendingSize(t)}</span>)}</span></span>
            <span className="small">{askCups ? `Bán trước khi bấm nhận thì app chưa biết quầy có ${askCups} ly này. App sẽ trừ nhầm vào nguyên liệu, cuối ngày đối chiếu bị lệch.` : 'Bán trước khi bấm nhận thì app chưa biết quầy có số hàng này. Sổ nguyên liệu sẽ bị trừ âm, cuối ngày đối chiếu bị lệch.'}</span>
            <span className="xs muted">Chọn Bán trước thì app ghi lại tên bạn, giờ và báo cho chủ.</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={sellBeforeReceive}>Bán trước</button>
              <button className="btn" style={{ flex: 1 }} onClick={() => nav(pendTo(ask))}>Nhận hàng</button>
            </div>
          </div>
        </>
      )}

      {askOut && (
        <>
          <div className="sheet-back" onClick={() => setAskOut(null)} />
          <div className="sheet" role="alertdialog" aria-label="Sổ không còn đủ nguyên liệu">
            <strong style={{ fontSize: 17 }}>Sổ không còn đủ {askOut.s.name.toLowerCase()}</strong>
            <span className="small">{askOut.s.name.toLowerCase() === 'ly chia sẵn' ? `Món này bán bằng ly bếp chia sẵn. Theo sổ, chi nhánh còn ${Math.round(askOut.s.on_hand).toLocaleString('vi-VN')} ly.` : `Một ly cần ${askOut.s.need.toLocaleString('vi-VN')} g ${askOut.s.name.toLowerCase()} đã nấu. Theo sổ, chi nhánh còn ${Math.round(askOut.s.on_hand).toLocaleString('vi-VN')} g.`}</span>
            <span className="strong">Vẫn bán? Chọn lý do</span>
            {OUT_REASONS.map((r, i) => (
              <label key={r} className="row" style={{ gap: 8, minHeight: 40 }}>
                <input type="radio" name="out-reason" checked={askOut.reason === i} onChange={() => { setErr(null); setAskOut({ ...askOut, reason: i }); }} />
                <span>{r}</span>
              </label>
            ))}
            {askOut.reason === OUT_REASONS.length - 1 && <input className="input sm" autoFocus placeholder="Ghi rõ lý do" maxLength={200} value={askOut.note} onChange={(e) => { setErr(null); setAskOut({ ...askOut, note: e.target.value }); }} />}
            {err && <span className="err">{err}</span>}
            <span className="xs muted">App ghi lại lần bán này kèm tên bạn, giờ và lý do, rồi báo cho chủ. Hôm nay app không hỏi lại nguyên liệu này.</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" style={{ flex: 1 }} onClick={() => { setErr(null); setAskOut(null); }}>Bỏ món này</button>
              <button className="btn" style={{ flex: 1 }} onClick={confirmOut}>Vẫn bán</button>
            </div>
          </div>
        </>
      )}

      {saved?.past && !custSheet && (() => { const x = saved.past; const d = ddmm(x.date); return (
        <>
          <div className="pop-back" />
          <div className="pop" role="dialog" aria-modal="true" aria-label={`Đã lưu đơn vào ngày ${d}`}>
            <span className="pop-ok"><Icon name="check" size={34} sw={2.6} /></span>
            <strong style={{ fontSize: 18 }}>Đã lưu đơn số {saved.seq ?? ''} ngày {d}</strong>
            <span className="num" style={{ fontSize: 28, fontWeight: 700 }}>{vnd(saved.total)}</span>
            <span className="small muted" style={{ textAlign: 'center' }}>{saved.parts}{saved.cust ? ` · ${saved.cust}` : ''} · {saved.pay === 'cash' ? 'tiền mặt' : saved.pay === 'transfer' ? 'chuyển khoản' : saved.pay === 'gift' ? 'đơn tặng' : 'chưa nhận tiền'} · ghi bù</span>
            <div style={{ alignSelf: 'stretch', background: 'var(--bg-000, #F7F7F7)', borderRadius: 12, padding: '10px 12px', ...col(5) }}>
              {saved.pay !== 'gift' && <Pair a={`Doanh thu ${d}`} b={`+ ${vnd(saved.total)}`} />}
              {x.when === 'today'
                ? <><Pair a="Két hôm nay" b={`+ ${vnd(saved.total)}`} /><Pair a={`Két và bàn giao ${d}`} b="không đổi" /></>
                : x.when === 'before' ? <><Pair a={`Két ${d}`} b={<span style={{ color: 'var(--ink-brand)' }}>{x.ket}</span>} /><Pair a={`Bàn giao ${d}, két hôm nay`} b="không đổi" /></>
                  : x.when === 'after' ? <><Pair a={`Tiền mặt trong két ngày ${d}`} b={`+ ${vnd(saved.total)}`} /><Pair a={`Bàn giao ${d}`} b="không đổi" /></>
                    : <Pair a="Tiền trong két" b="không đổi" />}
            </div>
            {savedCust && <SavedCustomer c={savedCust} done={!!custSaved} onAdd={() => setCustSheet(true)} />}
            <button className={`btn ${askCust ? 'secondary ' : ''}block`} style={{ marginTop: 4 }} onClick={() => { setSaved(null); window.scrollTo(0, 0); }}>Ghi tiếp cho {d}</button>
            <button className="btn secondary block" style={{ marginBottom: 20 }} onClick={() => { setSaved(null); setSaleDay(null); }}>Xong, về hôm nay</button>
          </div>
        </>
      ); })()}

      {saved && !saved.past && !custSheet && (
        <>
          <div className="pop-back" onClick={() => setSaved(null)} />
          <div className="pop" role="status" aria-live="polite">
            <span className="pop-ok"><Icon name="check" size={34} sw={2.6} /></span>
            <strong style={{ fontSize: 18 }}>{saved.queued ? 'Đã lưu trên máy' : `Đã lưu đơn số ${saved.seq ?? ''}`}</strong>
            <span className="small muted" style={{ textAlign: 'center' }}>
              {timeHM(saved.at)}{saved.cust ? ` · ${saved.cust}` : ''}{saved.pay === 'cash' ? ' · tiền mặt' : saved.pay === 'transfer' ? ' · chuyển khoản' : saved.pay === 'gift' ? ' · đơn tặng' : ' · chưa nhận tiền'}
              {saved.queued ? '. Đang mất mạng, app sẽ tự gửi khi có mạng.' : ''}
            </span>
            <span className="strong">{saved.parts}</span>
            <span className="num" style={{ fontSize: 30, fontWeight: 700, lineHeight: '36px' }}>{vnd(saved.total)}</span>
            {saved.disc > 0 && <span className="small strong num" style={{ color: 'var(--ink-brand)' }}>{saved.discText} · − {vnd(saved.disc)}</span>}
            {savedCust && <SavedCustomer c={savedCust} done={!!custSaved} onAdd={() => setCustSheet(true)} />}
            <button className="btn secondary block" style={{ marginTop: 8 }} onClick={() => setSaved(null)}>Đóng</button>
            <span className="xs muted">Tự đóng sau {popSecs} giây</span>
            <div className="pop-timer" key={popSecs}><div style={{ animationDuration: `${popSecs}s` }} /></div>
          </div>
        </>
      )}

      {saved && custSheet && savedCust && (
        <CustomerSheet outletId={outlet.id} cur={savedCust} afterSale={`Đơn số ${saved.seq ?? ''} đã lưu xong. Khách cho biết gì thì ghi nấy, còn lại để trống.`}
          onClose={() => setCustSheet(false)} onSaved={(c) => { setCustSaved(c); setCustSheet(false); bump(); }} />
      )}
    </div>
  );
}
