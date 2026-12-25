import { diffText, fetchCashLive, fixVerb, snapDiff, withLive } from '../lib/dayReport';
import { loadExpenseCats, type ExpCat } from '../lib/expenses';
import ExpenseSheet from '../components/ExpenseSheet';
import { TopupBack } from '../components/CashFix';
import { fetchAfterCount } from '../lib/afterCount';
import { fetchTillExpenses, tillExpenseName } from '../lib/moveExpense';
import CashTopup, { TopupRows } from '../components/CashTopup';
import { CASH_REASONS, laterTopupFor, laterTopups, topupProblem, topupState, topupTail, type TopupWay } from '../lib/topup';
import { cashOnSaleDay, fetchOldCash, oldCashSum, type OldCash } from '../lib/backdate';
import { OLD_CASH, OldCashRows } from '../components/OldCash';
import { cashEntries, entryChanges, fetchCashExpected, type CashSeen } from '../lib/cashCount';
import { CountAsk, MarkOrdersSheet, RecountCard } from '../components/CountAsk';
import HandoverShort from '../components/HandoverShort';
import { AfterCountPart, UnpaidAtCount } from '../components/CashAtCount';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchOrgSettings } from '../lib/settings';
import { fetchCashGives, givenSplit, type CashGive } from '../lib/cashGive';
import { fetchCashHandovers, takenOf, type CashHandover } from '../lib/cash';
import ShiftHandovers from '../components/ShiftHandovers';
import { fetchAttSettings, fetchAttendance, fetchPendingDay } from '../lib/attendance';
import { LINES, useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad, fetchStock } from '../lib/data';
import { ddmm, num, timeHM, unitLabel, uuid, vnd, vnToday, vnDay } from '../lib/format';
import { Bottle, Header, Icon, Loading, MoneyInput, Nav, confirmDialog, useToast } from '../components/ui';
import DamageStep, { isTwin, damageCount, damageKey, damageReasonLabel, parseDamageKey, partFromDb, partsText, type Damage } from '../components/DamageStep';
import WhoFields from '../components/WhoFields';
import WeighStep, { checkTotals } from '../components/WeighStep';
import { AfterEdit, AfterWeigh, EditChoice, EditNote } from '../components/EditDayEnd';
import DayEndView, { weighRows, weighTotals, type SavedCup } from '../components/DayEndView';
import { PART_LABEL, cupTotal, fetchWeighItems, fetchWeighSchedule, itemNet, prefillWeighs, returnSummary, weighSig, type CupCheck, type CupCount, type WeighCheck, type WeighInput } from '../lib/weigh';
import PotsSheet from '../components/PotsSheet';
import { fetchStockOverview, type Pot } from '../lib/stockOverview';
import { cupDamage, damageLines, damageSig, damageTotal, defaultWho, usePeople, useWasteCosts } from '../lib/waste';
import { DayEndParts, DraftLine } from '../components/DayEndDraft';
import { PART_NAME, changeText, clearDraft, draftFits, draftKey, hasInput, lastMove, missingParts, partOrder, purgeDrafts, readDraft, snapChanges, writeDraft, type DayChange, type DayDraftForm, type DayEndStep, type DaySnap, type StockMove } from '../lib/dayDraft';
import { holdReload } from '../lib/appUpdate';
import { fetchLeftoverPrev, leftoverLines, LeftoverPrevCard, LeftoverTodayCard, unhandled, type LeftoverUse } from '../components/MilkLeftover';

/** KHỚP · THIẾU 199.300 đ · THỪA … ; lệch không quá mức bỏ qua thì ghi rõ bỏ qua */
function diffWord(d: number, ignore: number) {
  if (!d) return 'KHỚP';
  return `${d < 0 ? 'THIẾU' : 'THỪA'} ${vnd(Math.abs(d))}${Math.abs(d) <= ignore ? ' · bỏ qua' : ''}`;
}
// Lý do lệch tiền mặt (thiết kế KT01, Tùng 10/12 19:59: lệch quá mức bỏ qua thì bắt buộc chọn)
type Step = DayEndStep; // 6: Cân nguyên liệu và Đối chiếu (0099), chỉ ở chi nhánh dùng bếp, nằm giữa Hủy hàng hỏng và Xác nhận
type Saved = { id: string; waste: number; left: number; diff: number | null; topup: number; at: string; damage: number };

/**
 * Ghi cuối ngày (bản 17/11, thiết kế Z06–Z11). Không bắt buộc và không khóa ngày.
 * 5 bước: Kiểm tiền → CHAI TỒN → CHAI HỦY → Hủy hàng hỏng → (Kiểm nguyên liệu tồn) → Xác nhận rồi mới lưu (thứ tự Tùng 24/12 09:58, 0210).
 * Số tiền đếm không lưu tạm: thoát màn này là phải đếm lại.
 * Chai hủy trừ nguyên liệu, bao bì trong kho; chai tồn chỉ để thống kê (ngày mai bán mới trừ).
 * Ngày đã ghi thì hiện bản đã lưu, có Hoàn tác.
 */
const cupSig = (c: Record<string, CupCount>) => JSON.stringify(Object.entries(c).map(([id, x]) => [id, x.fresh, x.frozen]));

export default function DayEnd() {
  const { outlet, catalog, bump, canManage, session } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const today = vnToday();
  const [sp, setSp] = useSearchParams();
  // Nhân viên chỉ ghi và sửa trong ngày; chủ cơ sở mở được mọi ngày (DB cũng chặn như vậy)
  const q = sp.get('ngay') || '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q) && q <= today ? q : today;
  // Mở từ Lịch sử bản ghi (Tùng 21/12 10:43, L5): xem đúng bản ghi đó, kể cả bản đã sửa, hoàn tác; quay lại giữ tab lọc
  const histId = /^[0-9a-f-]{36}$/i.test(sp.get('id') || '') ? sp.get('id') : null;
  const fromHist = sp.get('from') === 'lich-su';
  // Ngày làm gần nhất còn thiếu ghi cuối ngày: nhân viên được ghi bù đúng ngày đó (0090), vì thiếu thì chưa chấm công hôm nay được
  const [pendingDay, setPendingDay] = useState<string | null>(null);
  useEffect(() => {
    if (!outlet) return;
    let live = true;
    fetchPendingDay(outlet.id).then((d) => { if (live) setPendingDay(d); }).catch(() => {});
    return () => { live = false; };
  }, [outlet?.id]);
  const canFill = canManage || (!!pendingDay && date === pendingDay);
  // Báo cáo chỉ sinh một lần (0091): nhân viên sửa, hoàn tác được khi chủ đã bấm Cho sửa báo cáo cho ngày này
  const [grant, setGrant] = useState<{ reason: string | null } | null>(null);
  useEffect(() => {
    if (!outlet) return;
    let live = true;
    supabase.from('day_end_edit_grants').select('reason').eq('outlet_id', outlet.id).eq('business_date', date).is('used_at', null).limit(1)
      .then(({ data }) => { if (live) setGrant(((data || [])[0] as { reason: string | null }) || null); });
    return () => { live = false; };
  }, [outlet?.id, date]);
  const canEditBase = canManage || !!grant;
  const canEditEx = canEditBase;
  const canWrite = canFill || date === today; // nhân viên chỉ ghi, sửa trong ngày; ngày cũ chỉ xem
  const [fillPast, setFillPast] = useState(false); // chủ cơ sở bấm ghi bù cho ngày cũ
  const [editId, setEditId] = useState<string | null>(null);
  // 0222 (SB01–SB05, Tùng 25/12 10:12, 10:25): sửa số đã ghi thì giữ giờ đếm, giờ đong cũ; đếm lại tiền thì tính theo lúc này
  const [editEx, setEditEx] = useState<any>(null); // bản đang sửa, số như lúc bấm Sửa
  const [recountMode, setRecountMode] = useState(false);
  const [editAsk, setEditAsk] = useState(false);
  const [step, setStep] = useState<Step>(4);
  const [waste, setWaste] = useState<Record<string, number>>({});
  const [left, setLeft] = useState<Record<string, number>>({});
  const [damage, setDamage] = useState<Damage>({});
  const [who, setWho] = useState<{ by: string | null; resp: string | null } | null>(null);
  const [rm, setRm] = useState(false); // chạm món để bớt 1
  const [typing, setTyping] = useState(false); // gõ thẳng số
  const [cash, setCash] = useState('');
  const [cashMode, setCashMode] = useState<'collected' | 'box' | null>(null);
  const [cashReason, setCashReason] = useState('');
  // 0201: thiếu tiền thì nhân viên bù vào hộp hoặc không bù; topupRaw null là bù đúng số đang thiếu
  const [way, setWay] = useState<TopupWay>(null);
  const [topupRaw, setTopupRaw] = useState<string | null>(null);
  const [addGive, setAddGive] = useState(false);
  // 0206 (SD01, SD02): ghi khoản chi còn sót ngay ở bước Kiểm tiền, số đang nhập giữ nguyên
  const [addExp, setAddExp] = useState<ExpCat[] | null>(null);
  const [expMsg, setExpMsg] = useState<string | null>(null);
  const [countDone, setCountDone] = useState(false); // gõ xong số tiền mới hiện khớp hay lệch (Tùng 10/12 19:54)
  const [ignoreVnd, setIgnoreVnd] = useState(1000);
  const [note, setNote] = useState('');
  // 0210 (Tùng 24/12): số đã thấy lúc đếm xong; máy khác ghi vào két sau đó thì máy chủ không cho lưu, phải đếm lại
  const seenCash = useRef<CashSeen | null>(null);
  const [blocked, setBlocked] = useState<CashSeen | null>(null);
  const [recount, setRecount] = useState(false); // vừa thoát ra vào lại, hoặc số liệu két đã đổi: tiền phải đếm lại
  const [markOpen, setMarkOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [ver, setVer] = useState(0);
  const [weighIn, setWeighIn] = useState<Record<string, WeighInput>>({});
  const [cups, setCups] = useState<Record<string, CupCount>>({}); // phần đong sẵn theo ly (0181)
  const [weighCheck, setWeighCheck] = useState<WeighCheck[] | null>(null);
  const [cupCheck, setCupCheck] = useState<CupCheck[]>([]); // so ly với ly lúc bấm Đối chiếu (0207)
  const [weighSend, setWeighSend] = useState<unknown[] | null>(null);
  const [view, setView] = useState<number | null>(null); // xem lại từng bước bản đã lưu, chỉ xem (Tùng 18/12 09:01)
  const [diffOpen, setDiffOpen] = useState(false); // thẻ chênh lệch ở màn Xác nhận mặc định thu gọn (Tùng 17/12 10:15)
  const [milk, setMilk] = useState<Record<string, number>>({}); // sữa lẻ hôm nay, ml theo món (0125)
  const [uses, setUses] = useState<Record<string, LeftoverUse>>({}); // sữa lẻ hôm trước: đổ thêm hay hủy
  // Lưu tạm trên máy (LT01–LT04; Tùng 22/12 14:47, 20:51): giữ mọi bước, xem src/lib/dayDraft.ts
  const [done, setDone] = useState<Step[]>([]); // phần đã bấm Tiếp
  const [parts, setParts] = useState(false); // đang mở danh sách các phần
  const [draftAt, setDraftAt] = useState<string | null>(null);
  const [draftFail, setDraftFail] = useState(false);
  const [readyKey, setReadyKey] = useState<string | null>(null); // đã đọc bản tạm của khóa này, từ đây mới được ghi
  const [saveFailed, setSaveFailed] = useState(false);
  const [pots, setPots] = useState<Pot[] | null>(null); // 0224: nồi đang nấu chưa cân
  const editBase = useRef<string | null>(null); // số ban đầu của bản đang sửa: chưa đổi gì thì chưa giữ bản tạm
  const wrote = useRef(false);
  // Có gì đổi từ lúc nhập dở (LT05–LT06, Tùng 22/12 21:43): so số liệu đã thấy lúc nhập với số liệu mới tải
  const base = useRef<DaySnap | null>(null);
  const compare = useRef(false); // lần tải tới là lúc mở lại, phải so; các lần tải khác do chính người nhập gây ra
  const [snapVer, setSnapVer] = useState(0);
  const [changes, setChanges] = useState<DayChange[]>([]);
  const [since, setSince] = useState<string | null>(null);
  const [review, setReview] = useState<Step[]>([]); // phần cần xem lại vì số liệu đã đổi
  const [dropped, setDropped] = useState(false); // số nhập dở bị bỏ vì ngày này đã có bản lưu khác
  // Mặt hàng đã nấu phải cân hôm nay; rỗng thì không có bước cân. Lỗi tải thì để rỗng, máy chủ vẫn chặn khi lưu thiếu số cân.
  const weighLoad = useLoad(async (oid) => ({ key: `${oid}|${date}`, v: ver, ...(await Promise.all([fetchWeighItems(oid, date).catch(() => []), fetchStockOverview(oid).then((o) => o.cups).catch(() => [])]).then(([items, cupBook]) => ({ items, cupBook }))) }), [date, ver]);
  const weighItems = weighLoad.data?.items || [];
  const cupBook = weighLoad.data?.cupBook || []; // ly đang có trên sổ (0207)
  const prevLoad = useLoad((oid) => fetchLeftoverPrev(oid, date).catch(() => []), [date, ver]);
  const prevMilk = prevLoad.data || [];
  // 0194 (Tùng 22/12 20:46, 21:07): ít nhất 2 ngày kiểm một lần. Ngày không bắt buộc thì bỏ bước này, trừ khi bấm Kiểm luôn hôm nay.
  const sched = useLoad((oid) => fetchWeighSchedule(oid, date).catch(() => null), [date, ver]).data ?? null;
  const [weighOpt, setWeighOpt] = useState(false);
  const [weighAt, setWeighAt] = useState<string | null>(null); // 0196: giờ đong
  const canWeigh = weighItems.length > 0;
  const needWeigh = canWeigh && (sched?.due !== false || weighOpt);

  const { data, loading } = useLoad(async (oid) => {
    const [ex, sold, pays, open, dmg, shift, gives, hands, live, after, att, exps, tills, moves, expected, old] = await Promise.all([
      (async () => { const sel = 'id,status,reversed_at,reversed_by,created_at,created_by,stock_at,edited_by,edited_at,left_total,waste_total,weigh_skipped,weighed_at,cash_old_vnd,cash_topup_vnd,cash_counted_vnd,transfer_counted_vnd,cash_open_vnd,expected_cash_vnd,expected_transfer_vnd,shift_expense_vnd,cash_given_vnd,cash_taken_vnd,cash_given_open_vnd,money_note,cash_diff_reason,day_end_lines(product_id,left_qty,waste_qty),day_end_leftovers(product_id,ml),day_end_leftover_uses!day_end_leftover_uses_day_end_id_fkey(product_id,action),' +
        // Xem lại từng bước (Tùng 18/12, XL05–XL06): số cân, đối chiếu đúng như lúc lưu
        'day_end_weighs(ingredient_id,gross_qty,tare_qty,net_qty,expected_qty,diff_qty,used_qty,limit_qty,over,baseline,reason,note,estimated,since_date,ingredients(name,unit,grp,sort_order)),' +
        'day_end_weigh_parts(ingredient_id,state,box_id,box_label,tare_each,box_count,gross_qty,net_qty,raw_qty,product_id,cups),day_end_cups(product_id,fresh,frozen,left_qty,expected_qty,extra_qty,short_qty,reason)';
        const byId = histId ? await supabase.from('day_ends').select(sel).eq('outlet_id', oid).eq('id', histId).maybeSingle() : null;
        return byId?.data ? byId : supabase.from('day_ends').select(sel).eq('outlet_id', oid).eq('business_date', date).eq('status', 'active').maybeSingle(); })(),
      supabase.from('v_sales_by_product').select('product_id,qty').eq('outlet_id', oid).eq('business_date', date),
      supabase.from('orders').select('id,seq_in_day,placed_at,total_vnd,payment_method,paid_on,backdated').eq('outlet_id', oid).eq('business_date', date).eq('status', 'active').eq('is_gift', false),
      supabase.from('cash_opens').select('amount_vnd,created_at').eq('outlet_id', oid).eq('business_date', date).order('created_at', { ascending: false }).limit(1),
      supabase.from('waste_records').select('day_end_id,total_vnd,destroyed_by,responsible_id,waste_record_lines(ingredient_id,qty,reason_code,cooked,note),' +
        // 0188: từng lần cân theo hộp, để Xác nhận, xem lại và Sửa hiện đúng hộp
        'waste_record_parts(ingredient_id,cooked,seq,box_id,box_label,tare_each,box_count,gross_qty)')
        .eq('outlet_id', oid).eq('business_date', date).not('day_end_id', 'is', null),
      // Chi từ két (0141; 0177: khoản chọn Tiền két, khoản cũ theo cách cũ), trừ khỏi tiền mặt
      supabase.rpc('fn_shift_expense', { p_outlet: oid, p_date: date }),
      fetchCashGives(oid, date, date).catch(() => [] as CashGive[]),
      fetchCashHandovers(oid, date, date).catch(() => [] as CashHandover[]),
      fetchCashLive([oid], date, date),
      // 0171: tiền mặt đổi sau lúc đếm (BL05–BL09)
      fetchAfterCount(oid, date),
      fetchAttendance(oid, date, date).catch(() => []),
      // 0177 (NT07): tên từng khoản từ két và không lấy từ két, để người đếm biết vì sao ra số đó
      supabase.from('expenses').select('item_name,amount_vnd,in_till,till_outlet_id').eq('outlet_id', oid).eq('spent_on', date).eq('status', 'active').order('created_at'),
      // 0191 (CX07): khoản lấy từ két này, gồm khoản đã chuyển chi phí sang cơ sở khác
      fetchTillExpenses(oid, date),
      // Phát sinh kho trong ngày ngoài bán hàng, để biết có gì đổi từ lúc nhập dở
      supabase.from('stock_movements').select('created_at,ref_table,ingredient_id,qty_delta').eq('outlet_id', oid).eq('business_date', date).not('ref_table', 'in', '(orders,day_ends)').order('created_at', { ascending: false }).limit(300),
      // 0210: số lẽ ra trong hộp do máy chủ tính, gửi lại lúc lưu để máy chủ biết két có đổi sau khi đếm không
      fetchCashExpected(oid, date).catch(() => null),
      // 0219 (NB08): đơn bán ngày trước, khách trả tiền mặt hôm nay
      fetchOldCash(oid, date).catch(() => [] as OldCash[])
    ]);
    const ps = (pays.data || []) as any[];
    const sum = (m: string | null) => ps.filter((o) => (o.payment_method || null) === m).reduce((a, o) => a + o.total_vnd, 0);
    const soldMap = new Map<string, number>();
    ((sold.data || []) as any[]).forEach((r) => soldMap.set(r.product_id, (soldMap.get(r.product_id) || 0) + (r.qty || 0)));
    const openAt = ((open.data || [])[0]?.created_at as string | undefined) || null;
    const taken = takenOf(hands, oid, date, openAt);
    const nPay = (m: string | null) => ps.filter((o) => (o.payment_method || null) === m && o.total_vnd > 0).length;
    return {
      expected, nCash: nPay('cash'), nTransfer: nPay('transfer'),
      entries: cashEntries({ open: ((open.data || [])[0]?.amount_vnd as number | undefined) || 0, orders: ps, old, tills: tills.map((x) => ({ name: tillExpenseName(x), amount_vnd: x.amount_vnd })), gives: gives.filter((g) => g.outlet_id === oid && g.business_date === date), openAt, taken: taken.rows }),
      v: ver, key: `${oid}|${date}`, // dữ liệu của cơ sở, ngày nào: đổi ngày thì dữ liệu cũ còn nằm lại một lúc
      // 0171: bản ghi đã lưu hiện kết quả lúc đếm; thay đổi sau khi đếm ở `after`
      after, outAt: att.map((a) => a.out_at).filter((x): x is string => !!x).sort()[0] || null,
      existing: ex.data ? (withLive(ex.data as any, live.get(`${oid}|${date}`)) as any) : null, sold: soldMap,
      damage: ((dmg.data || []) as any[]).filter((w) => w.day_end_id === (ex.data as any)?.id)
        .flatMap((w) => (w.waste_record_lines || []).map((l: any) => ({ ingredient_id: l.ingredient_id as string, qty: Number(l.qty), reason: l.reason_code as string | null,
          cooked: !!l.cooked, note: (l.note as string | null) || '',
          parts: ((w.waste_record_parts || []) as any[]).filter((x) => x.ingredient_id === l.ingredient_id && !!x.cooked === !!l.cooked).sort((a, b) => a.seq - b.seq).map(partFromDb) }))),
      damageVnd: ((dmg.data || []) as any[]).filter((w) => w.day_end_id === (ex.data as any)?.id).reduce((a, w) => a + (w.total_vnd || 0), 0),
      moves: (moves.data || []) as StockMove[],
      damageWho: ((dmg.data || []) as any[]).find((w) => w.day_end_id === (ex.data as any)?.id) as { destroyed_by: string | null; responsible_id: string | null } | undefined,
      eCash: cashOnSaleDay(ps) + oldCashSum(old), old, eTransfer: sum('transfer'), unpaid: sum(null), nUnpaid: nPay(null),
      open: ((open.data || [])[0]?.amount_vnd as number | undefined) || 0,
      shift: Number(shift.data) || 0,
      exps: [
        ...tills.map((x) => ({ item_name: tillExpenseName(x), amount_vnd: x.amount_vnd, in_till: true })),
        ...((exps.data || []) as { item_name: string | null; amount_vnd: number; in_till: boolean; till_outlet_id: string | null }[])
          .filter((x) => !x.in_till || !!x.till_outlet_id).map((x) => ({ item_name: x.item_name, amount_vnd: x.amount_vnd, in_till: false }))
      ],
      // 0148: tiền chủ giao, phần nằm trong két đầu ca và phần trong ca
      given: givenSplit(gives, oid, date, openAt),
      // 0154: giao chủ trong ca (sau lúc đếm két đầu ca, trước khi ghi cuối ngày)
      taken,
      // 0205: bù ở lần bàn giao sau khi ghi cuối ngày
      laterBu: laterTopups(hands, oid, date),
      // 0222: các lần bàn giao sau lúc đếm, để biết còn đếm lại được không và tính lại thừa thiếu của lần đó
      handsAfter: hands.filter((h) => h.outlet_id === oid && h.business_date === date && !h.in_shift && h.state !== 'cancelled' && !h.cancel_topup && !!ex.data && h.created_at > (ex.data as any).created_at)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
    };
  }, [ver, date]);
  // Tồn kho hiện tại để bước Hàng hỏng hiện "tồn … g"
  const { data: stockRows } = useLoad((oid) => fetchStock(oid), [ver]);
  const onHand = useMemo(() => Object.fromEntries((stockRows || []).map((r) => [r.ingredient_id, Number(r.qty_on_hand)])), [stockRows]);
  // Hủy hàng hỏng (0082): người hủy mặc định người đang dùng máy, người phụ trách mặc định chủ cơ sở; tiền ước tính
  const people = usePeople(outlet?.id);
  const costs = useWasteCosts(outlet?.id, date);
  const me = session?.user.id;
  const whoNow = who ?? defaultWho(people, me);
  const pName = (id: string | null | undefined) => (id && people.find((p) => p.user_id === id)?.name) || null;

  // ===== Lưu tạm trên máy =====
  const dKey = me && outlet ? draftKey(me, outlet.id, date) : null;
  const form: DayDraftForm = { waste, left, milk, uses, damage, who, weighIn, cups, cupCheck, weighCheck, weighSend, weighOpt, weighAt };
  const sig = JSON.stringify(form);
  // Đổi cơ sở, hoặc qua 0 giờ khi đang mở màn: số của ngày cũ không được dính sang ngày mới
  const lastKey = useRef(dKey);
  useEffect(() => { if (lastKey.current && lastKey.current !== dKey) { reset(); setSaved(null); } lastKey.current = dKey; }, [dKey]);
  const freshId = data && outlet && data.key === `${outlet.id}|${date}` ? ((data.existing?.id as string | undefined) || null) : undefined;
  useEffect(() => {
    if (!dKey || freshId === undefined || readyKey === dKey) return;
    purgeDrafts(today);
    const d = histId ? null : readDraft(dKey, today);
    if (d && draftFits(d, freshId)) {
      const f = d.form;
      setWaste(f.waste); setLeft(f.left); setMilk(f.milk); setUses(f.uses); setDamage(f.damage); setWho(f.who);
      setWeighIn(f.weighIn); setCups(f.cups); setCupCheck(f.cupCheck || []); setWeighCheck(f.weighCheck); setWeighSend(f.weighSend); setWeighOpt(!!f.weighOpt); setWeighAt(f.weighAt || (date === today && (Object.keys(f.weighIn).length || Object.keys(f.cups).length) ? d.at : null)); // bản tạm cũ chưa có giờ đong: lấy giờ lưu tạm
      // Tiền không nằm trong bản tạm (Tùng 24/12 09:58). Đang sửa bản đã lưu thì hiện lại số đã lưu, vẫn phải qua bước Kiểm tiền
      clearCount(); setRecountMode(!!d.recount); setEditEx(d.editId ? data?.existing : null);
      if (d.editId && data?.existing && !d.recount) loadMoney(data.existing);
      setRecount(!d.editId || !!d.recount);
      base.current = d.snap || null; compare.current = true; setSince(d.at);
      setStep(d.step); setDone(d.done); setEditId(d.editId); setFillPast(true); setDraftAt(d.at); setParts(true);
      editBase.current = ''; wrote.current = true;
    } else if (d) { // ngày này đã có người lưu, hoặc bản đang sửa đã bị thay: bỏ bản tạm và nói rõ (LT06)
      clearDraft(dKey);
      if (freshId) setDropped(true); else setErr('Bản bạn đang sửa dở đã được hoàn tác, nên số sửa dở không dùng nữa. Ghi lại từ đầu cho ngày này.');
    }
    setReadyKey(dKey);
  }, [dKey, freshId, readyKey]);
  const snapNow = useMemo<DaySnap | null>(() => (data && outlet && data.key === `${outlet.id}|${date}` && weighLoad.data?.key === data.key && weighLoad.data.v === data.v ? {
    sold: Object.fromEntries(data.sold), cash: data.eCash, transfer: data.eTransfer, unpaid: data.unpaid, open: data.open, expense: data.shift,
    given: data.given.shift, taken: data.taken.total, mv: lastMove(data.moves), items: weighLoad.data.items.map((i) => i.ingredient_id)
  } : null), [data, weighLoad.data, outlet?.id, date]);
  useEffect(() => {
    if (!snapNow || !data || readyKey !== dKey || saved) return;
    if (base.current && (compare.current || changes.length)) {
      // Đang sửa: số giữ theo lúc đếm, lúc đong cũ nên phát sinh sau đó không ảnh hưởng; chỉ lần đếm lại mới phải so tiền
      const ch = snapChanges(base.current, snapNow, data.moves).filter((c) => !editId || (recountMode && c.parts.includes(4)));
      compare.current = false;
      if (ch.length) {
        const hit = new Set(ch.flatMap((c) => c.parts));
        setChanges(ch); setParts(true);
        // Chỉ nhắc xem lại phần đã có số; số cân phải Đối chiếu lại, tiền thì đếm lại
        const has: Partial<Record<Step, boolean>> = { 2: done.includes(2) || Object.keys(left).length > 0, 6: Object.keys(weighIn).length > 0 || Object.keys(cups).length > 0 };
        setReview(editId ? [] : ([2, 6] as Step[]).filter((k) => hit.has(k) && has[k]));
        if (hit.has(6) && !editId) setWeighSend(null);
        // Két đổi từ máy khác sau khi đếm: số cũ không dùng nữa
        if (hit.has(4) && cash !== '') { clearCount(); setRecount(true); }
        return; // giữ số liệu cũ tới khi người nhập bấm Đã xem: đóng app lúc này thì mở lại vẫn báo
      }
      setChanges([]);
    }
    compare.current = false;
    base.current = snapNow; setSnapVer((v) => v + 1);
  }, [snapNow, readyKey]);
  const seen = () => { if (changes.length && snapNow) { base.current = snapNow; setChanges([]); setSnapVer((v) => v + 1); } };
  // Rời app một lúc rồi quay lại mà màn vẫn mở: tải lại để so như lúc mở từ bản lưu tạm
  const typed = !saved && (hasInput(form, done) || cash !== '' || !!editId);
  useEffect(() => {
    if (!typed) return;
    let hid = 0;
    const f = () => {
      if (document.visibilityState === 'hidden') { hid = Date.now(); return; }
      if (hid && Date.now() - hid >= 30_000) { compare.current = true; setSince(new Date(hid).toISOString()); setVer((v) => v + 1); }
      hid = 0;
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [typed]);
  // Đang nhập mà ngày này đã được lưu ở máy khác: bỏ số nhập dở, hiện bản đã lưu kèm lời báo
  useEffect(() => {
    if (!dKey || readyKey !== dKey || !typed || busy || !freshId || freshId === editId) return;
    clearDraft(dKey); wrote.current = false; setDraftAt(null); reset(); setDropped(true);
  }, [freshId]);
  useEffect(() => {
    if (!dKey || readyKey !== dKey || saved) return;
    if (editId && editBase.current == null) { editBase.current = sig; return; }
    if (editId ? editBase.current !== sig : hasInput(form, done)) {
      const at = new Date().toISOString();
      const ok = writeDraft(dKey, { v: 1, day: today, at, editId, step, done, form, snap: base.current, ...(recountMode ? { recount: true } : {}) });
      wrote.current = ok; setDraftAt(ok ? at : null); setDraftFail(!ok);
    } else if (wrote.current) { clearDraft(dKey); wrote.current = false; setDraftAt(null); }
  }, [sig, step, done, editId, recountMode, readyKey, dKey, saved, snapVer]);
  // Đang nhập thì chưa tải bản app mới, rời màn này mới tải
  useEffect(() => holdReload(), []);

  // 0137 (Tùng 10/12 10:36): ghi cuối ngày hôm nay mở từ day_end_open (10:40)
  const { data: attSt } = useLoad((oid) => fetchAttSettings(oid).catch(() => null), []);
  if (!outlet) return null;
  const products = catalog?.products || [];
  const nameOf = (pid: string) => catalog?.allProducts.find((p) => p.id === pid)?.name || 'Món đã bỏ';
  const colorOf = (pid: string) => catalog?.allProducts.find((p) => p.id === pid)?.color || null;
  const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
  const nWaste = total(waste);
  const nLeft = total(left);
  const ingById = catalog?.ingredientById || {};
  const dc = damageCount(damage);
  const nDamage = dc.total;
  const damageLabel = `${nDamage} mục hỏng`;
  // Tên dòng hàng hỏng: nguyên liệu đã nấu ghi rõ "đã nấu"
  const damageName = (id: string, cooked: boolean) => `${ingById[id]?.name || 'Nguyên liệu đã bỏ'}${cooked && !isTwin(ingById[id]) ? ' (sẵn dùng)' : ''}`;
  const qtyText = (id: string, q: number) => `${num(q)} ${unitLabel(ingById[id]?.unit || '')}`;
  const hasMoney = cash !== '';
  // Kiểm tiền chỉ đối chiếu tiền mặt (Tùng 10/12 19:47; 0145). Hai cách nhập: tổng trong hộp, hoặc số thu được (app cộng két đầu ca).
  // DB luôn lưu TỔNG tiền mặt trong hộp, để hôm sau ước lượng két đầu ngày.
  // Sửa số đã ghi (0222): lẽ ra trong hộp là của lúc đếm cũ, khoản ghi sau đó tính riêng
  const keep = !!editEx && !recountMode && editEx.cash_counted_vnd != null;
  const m = keep ? { open: editEx.cash_open_vnd || 0, given: editEx.cash_given_vnd || 0, givenOpen: editEx.cash_given_open_vnd || 0, shift: editEx.shift_expense_vnd || 0, taken: editEx.cash_taken_vnd || 0,
    cash: editEx.expected_cash_vnd || 0, old: editEx.cash_old_vnd || 0, transfer: editEx.expected_transfer_vnd || 0 }
    : { open: data?.open || 0, given: data?.given.shift || 0, givenOpen: data?.given.open || 0, shift: data?.shift || 0, taken: data?.taken.total || 0,
      cash: data?.eCash || 0, old: oldCashSum(data?.old || []), transfer: data?.eTransfer || 0 };
  const open = m.open;
  // Tùng 11/12 10:56: bỏ tab Số tiền thu được, chỉ còn Tổng tiền mặt trong hộp
  const mode = cashMode ?? 'box';
  const cashBox = mode === 'box' ? Number(cash) || 0 : (Number(cash) || 0) + open;
  // Lẽ ra trong hộp = két đầu ca − chi trong ca + bán tiền mặt theo đơn; chuyển khoản chỉ ghi ra
  const givenShift = m.given, givenOpen = m.givenOpen, taken = m.taken;
  const expectedBox = open + givenShift - m.shift + m.cash - taken;
  const diff = hasMoney ? cashBox - expectedBox : null;
  // 0205: sửa bản đã ghi mà lần bàn giao sau đó đã bù thì chỉ hỏi phần chưa bù
  const bgBu = laterTopupFor(diff, keep ? editEx.cash_topup_vnd : 0, data?.laterBu || []);
  const bigDiff = diff != null && Math.abs(diff + bgBu) > ignoreVnd;
  const tu = topupState(diff == null ? null : diff + bgBu, ignoreVnd, way, topupRaw);
  const money = (v: number) => (v < 0 ? `− ${vnd(-v)}` : v > 0 ? `+ ${vnd(v)}` : vnd(0));

  function clearCount() {
    setCash(''); setCashReason(''); setWay(null); setTopupRaw(null); setCountDone(false); setNote('');
    seenCash.current = null; setDone((d) => d.filter((k) => k !== 4));
  }
  function loadMoney(ex: any) {
    setCash(ex.cash_counted_vnd != null ? String(ex.cash_counted_vnd) : '');
    setCashMode('box'); // số đã lưu là tổng trong hộp
    setCashReason(ex.cash_diff_reason || ''); setCountDone(ex.cash_counted_vnd != null);
    setWay(ex.cash_topup_vnd ? 'bu' : ex.cash_diff_reason ? 'khong' : null); setTopupRaw(ex.cash_topup_vnd ? String(ex.cash_topup_vnd) : null);
    setNote(ex.money_note || '');
  }

  async function quit() {
    if (editId) { if (await confirmDialog({ title: 'Bỏ sửa?', text: 'Số vừa đổi sẽ không được lưu, bản cũ giữ nguyên.', ok: 'Bỏ sửa', cancel: 'Sửa tiếp', danger: true })) reset(); return; }
    // Số đã nằm trong bản tạm nên thoát không mất (LT03); chỉ hỏi khi máy không cho lưu tạm
    if (!draftFail) {
      if (hasMoney && !(await confirmDialog({ title: 'Thoát thì phải đếm lại tiền', text: 'Số tiền vừa đếm không lưu tạm. Các phần khác đã nhập vẫn còn trên máy này.', ok: 'Thoát', cancel: 'Ở lại' }))) return;
      return nav('/');
    }
    if (await confirmDialog({ title: 'Thoát, không lưu?', text: 'Máy này không cho lưu tạm nên mọi số vừa nhập sẽ mất.', ok: 'Thoát', cancel: 'Ở lại', danger: true })) nav('/');
  }

  function reset() {
    seenCash.current = null; setBlocked(null); setRecount(false); setMarkOpen(false); setEditEx(null); setRecountMode(false); setEditAsk(false);
    setDone([]); setParts(false); setSaveFailed(false); editBase.current = null;
    setChanges([]); setReview([]); setDropped(false);
    setWeighIn({}); setCups({}); setCupCheck([]); setWeighCheck(null); setWeighSend(null); setWeighOpt(false); setWeighAt(null); setDiffOpen(false); setStep(4); setWaste({}); setLeft({}); setDamage({}); setWho(null); setCash(''); setCashMode(null); setCashReason(''); setWay(null); setTopupRaw(null); setCountDone(false); setNote(''); setEditId(null); setErr(null); setRm(false); setTyping(false); setFillPast(false); setMilk({}); setUses({});
  }
  function go(d: string) {
    setReadyKey(null); // đọc lại bản tạm của ngày mới; bản tạm của ngày đang rời vẫn giữ
    wrote.current = false; setDraftAt(null); base.current = null; compare.current = false;
    reset();
    setSaved(null);
    setView(null);
    setSp(d === today ? {} : { ngay: d }, { replace: true });
  }
  const shift = (n: number) => {
    const t = new Date(date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  };
  // Chủ cơ sở lùi, tiến ngày để ghi hoặc sửa ngày cũ
  const dateNav = (
    <div className="row between">
      <button type="button" className="icon-btn" aria-label="Ngày trước" onClick={() => go(shift(-1))}><Icon name="back" size={20} sw={2} /></button>
      <strong>{date === today ? `Hôm nay · ${ddmm(date)}` : `Ngày ${ddmm(date)}`}</strong>
      <button type="button" className="icon-btn" aria-label="Ngày sau" disabled={date >= today} style={date >= today ? { opacity: 0.3 } : undefined} onClick={() => go(shift(1))}><Icon name="chev" size={20} sw={2} /></button>
    </div>
  );
  // Sửa: nạp bản đã lưu vào form; lưu thì DB đảo bản cũ và ghi bản mới
  function askEdit(ex: any) { // SB01: ngày đã qua hoặc bản chưa đếm tiền thì không có gì để đếm lại
    if (date === today && ex.cash_counted_vnd != null) return setEditAsk(true);
    startEdit(ex);
  }
  function startEdit(ex: any, rec = false) {
    setEditAsk(false); setEditEx(ex); setRecountMode(rec);
    // 0194: bản cũ có số cân thì khi sửa vẫn hiện bước kiểm, để không lặng lẽ bỏ mất số cân
    if ((ex.day_end_weighs || []).length) { // giữ giờ đong cũ, đổi được ở màn Đối chiếu; điền sẵn số cân, không sửa thì không phải Đối chiếu lại (SB05)
      const p = prefillWeighs(ex, weighItems);
      setWeighOpt(true); setWeighAt(ex.weighed_at || ex.stock_at || ex.created_at);
      setWeighIn(p.input); setCups(p.cups); setWeighSend(p.weighs);
    }
    const w: Record<string, number> = {}; const l: Record<string, number> = {};
    ((ex.day_end_lines || []) as any[]).forEach((x) => { if (x.waste_qty > 0) w[x.product_id] = x.waste_qty; if (x.left_qty > 0) l[x.product_id] = x.left_qty; });
    setWaste(w); setLeft(l);
    setMilk(Object.fromEntries(((ex.day_end_leftovers || []) as any[]).map((x) => [x.product_id, Number(x.ml)])));
    setUses(Object.fromEntries(((ex.day_end_leftover_uses || []) as any[]).map((x) => [x.product_id, x.action])));
    const d: Damage = {};
    (data?.damage || []).forEach((x) => {
      const k = damageKey(x.cooked ? 'cooked' : ingById[x.ingredient_id]?.cup_of ? 'cup' : ingById[x.ingredient_id]?.grp === 'packaging' ? 'pack' : 'raw', x.ingredient_id);
      d[k] = d[k] ? { ...d[k], qty: d[k].qty + x.qty } : { qty: x.qty, reason: x.reason, note: x.note, ...(x.parts.length ? { parts: x.parts } : {}) };
    });
    setDamage(d);
    if (data?.damageWho) setWho({ by: data.damageWho.destroyed_by, resp: data.damageWho.responsible_id });
    if (rec) clearCount(); else loadMoney(ex);
    const counted = !rec && ex.cash_counted_vnd != null;
    setErr(null); setRecount(rec); setStep(counted ? 5 : 4); setParts(counted); setDone(counted ? [1, 2, 3, 4] : [1, 2, 3]); editBase.current = null; setEditId(ex.id);
    window.scrollTo(0, 0);
  }

  useEffect(() => { if (outlet) fetchOrgSettings(outlet.id).then((x) => setIgnoreVnd(Number(x.cash.diff_ignore_vnd ?? 1000))).catch(() => {}); }, [outlet?.id]);

  async function save(counted = false, out?: string[]) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    const miss = missingParts(done, !!weighSend, needWeigh).filter((k) => !(counted && k === 4));
    if (miss.length) { setBusy(false); return setErr(`Chưa lưu được: còn ${miss.map((k) => PART_NAME[k]).join(', ')}. Mở phần đó, bấm Tiếp${miss.includes(6) ? ' (phần Kiểm nguyên liệu tồn thì bấm Đối chiếu)' : ''} rồi quay lại lưu.`); }
    const cashBad = hasMoney ? topupProblem(tu, way, cashReason) : null;
    if (cashBad) { setBusy(false); return setErr(`Chưa lưu được: ${cashBad.replace(' rồi bấm Tiếp theo', '')} Mở lại phần Kiểm tiền.`); }
    const ids = new Set([...Object.keys(waste), ...Object.keys(left)]);
    const { data: r, error } = await supabase.rpc(editId ? 'fn_edit_day_end' : 'fn_post_day_end', {
      ...(editId ? { p_id: editId } : {}),
      p: {
        ...(recountMode ? { recount: true } : {}),
        outlet_id: outlet!.id, client_id: uuid(), business_date: date, ...(out ? { pots_out: out } : {}),
        lines: [...ids].map((pid) => ({ product_id: pid, waste_qty: waste[pid] || 0, left_qty: left[pid] || 0 })),
        ...(cash !== '' ? { cash_counted_vnd: cashBox, cash_topup_vnd: tu.topup, ...(seenCash.current ? { cash_expected_seen: seenCash.current.expected } : {}) } : {}), cash_diff_reason: bigDiff || bgBu ? cashReason : '',
        money_note: note,
        damage: damageLines(damage), damage_by: whoNow.by, damage_resp: whoNow.resp,
        weighs: needWeigh ? weighSend || [] : [], ...(needWeigh && weighAt ? { weighed_at: weighAt } : {}),
        leftovers: leftoverLines(milk),
        leftover_uses: Object.entries(uses).map(([product_id, action]) => ({ product_id, action }))
      }
    });
    setBusy(false);
    if ((error as { hint?: string } | null)?.hint === 'RECOUNT') { // két đổi sau khi đếm: bỏ số đã đếm, giữ các phần khác
      setBlocked(seenCash.current); clearCount(); setRecount(true); setVer((v) => v + 1); window.scrollTo(0, 0);
      return;
    }
    if ((error as { hint?: string } | null)?.hint === 'POTS') return setPots((await fetchStockOverview(outlet!.id).catch(() => null))?.cooking || []);
    if (error) { setSaveFailed(true); return setErr(`${errorText(error)}${draftFail ? '' : ' Số bạn nhập vẫn còn trên máy này, không cần nhập lại.'}`); }
    if (dKey) clearDraft(dKey);
    wrote.current = false; setDraftAt(null);
    bump();
    setEditId(null); setStep(5);
    setSaved({ id: (r as any).id, waste: nWaste, left: nLeft, diff, topup: tu.topup, at: new Date().toISOString(), damage: nDamage });
  }

  async function undo(id: string) {
    const ok = await confirmDialog({
      title: `Hoàn tác ghi cuối ngày ${ddmm(date)}?`,
      text: 'Số hủy, số tồn, kiểm tiền và hàng hỏng vừa lưu sẽ bị bỏ. Nguyên liệu, vật tư đã trừ vì chai hủy và hàng hỏng được cộng lại vào kho. Sau đó có thể ghi cuối ngày lại từ đầu.',
      ok: 'Hoàn tác', cancel: 'Giữ nguyên', danger: true
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.rpc('fn_reverse_day_end', { p_id: id });
    setBusy(false);
    if (error) return setErr(errorText(error));
    bump();
    setSaved(null);
    reset();
    setVer((v) => v + 1);
    toast.show('Đã hoàn tác ghi cuối ngày');
  }

  const stepsBar = (n: number) => (
    <div className="row" style={{ gap: 6 }} aria-hidden>
      {[1, 2, 3, 4, 5].map((k) => <span key={k} style={{ flex: 1, height: 4, borderRadius: 2, background: k <= n ? 'var(--brand)' : 'var(--border)' }} />)}
    </div>
  );
  const editNote = !editId ? null : editEx && (keep || recountMode) ? <EditNote at={editEx.created_at} date={date} recount={recountMode} />
    : <div className="alert warn small" role="status"><Icon name="warn" size={18} sw={2} /><span>Đang sửa bản ghi cuối ngày {ddmm(date)}. Lưu xong, số cũ được thay bằng số mới.</span></div>;
  const subOf = (n: string) => `${editId ? 'Sửa ghi cuối ngày' : 'Ghi cuối ngày'} · ${n} · ${ddmm(date)}`;
  const xBtn = <button type="button" className="icon-btn" aria-label={editId ? 'Bỏ sửa' : 'Thoát, số tiền phải đếm lại, các phần khác vẫn giữ trên máy'} onClick={quit}><Icon name="x" size={24} sw={2} /></button>;

  if (loading && !data) return <div className="screen"><Header title="Ghi cuối ngày" back="/" sub={outlet.name} /><Loading /><Nav /></div>;

  // Ngày này đã ghi: xem lại và hoàn tác
  const ex = data?.existing;
  if (ex && !saved && !editId && view != null)
    return (
      <>
        <DayEndView step={view} setStep={setView} onClose={() => { setView(null); window.scrollTo(0, 0); }} date={date} at={ex.created_at} by={pName(ex.created_by)}
          ex={ex} products={products} nameOf={nameOf} colorOf={colorOf} sold={data?.sold || new Map()} prevMilk={prevMilk}
          damage={data?.damage || []} damageVnd={data?.damageVnd || 0}
          damageWho={data?.damageWho ? `Hủy: ${pName(data.damageWho.destroyed_by) || '—'} · Phụ trách: ${pName(data.damageWho.responsible_id) || '—'}` : null}
          damageName={damageName} qtyText={qtyText} reasonLabel={damageReasonLabel} ignoreVnd={ignoreVnd} after={data?.after || null} outAt={data?.outAt || null} />
        {toast.node}
      </>
    );
  if (ex && !saved && !editId) {
    const exDiff = ex.cash_counted_vnd == null ? null
      : ex.cash_counted_vnd - ((ex.cash_open_vnd || 0) + (ex.cash_given_vnd || 0) - (ex.cash_taken_vnd || 0) - (ex.shift_expense_vnd || 0) + (ex.expected_cash_vnd || 0));
    const ls = (ex.day_end_lines || []) as any[];
    // Mỗi thẻ có chữ "Bước N ›" mở đúng bước để xem như lúc ghi (XL01)
    const stepLink = (k: number, label: string) => (
      <button type="button" className="small strong" style={{ border: 0, background: 'transparent', padding: '4px 0 4px 8px', color: 'var(--ink-brand)', cursor: 'pointer', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}
        onClick={() => { setView(k); window.scrollTo(0, 0); }}>{label}<Icon name="chev" size={16} /></button>
    );
    const wr = weighRows(ex.day_end_weighs || [], ex.day_end_weigh_parts || []);
    const wt = weighTotals(wr);
    const nCupsSaved = ((ex.day_end_weigh_parts || []) as any[]).filter((x) => String(x.state).startsWith('ly_'))
      .reduce((m: Map<string, number>, x: any) => m.set(`${x.product_id}|${x.state}`, Math.max(m.get(`${x.product_id}|${x.state}`) || 0, Number(x.cups) || 0)), new Map<string, number>());
    const cupsNew = (ex.day_end_cups || []) as SavedCup[]; // từ 0207; bản cũ hơn thì ly nằm ở day_end_weigh_parts
    const cupsSaved = cupsNew.length ? cupsNew.reduce((a, c) => a + c.fresh + c.frozen, 0) : [...nCupsSaved.values()].reduce((a, b) => a + b, 0);
    const cupsShort = cupsNew.filter((c) => c.short_qty > 0);
    const milkSaved = ((ex.day_end_leftovers || []) as any[]).filter((x) => Number(x.ml) > 0);
    const usesSaved = (ex.day_end_leftover_uses || []) as any[];
    const byName = pName(ex.created_by);
    // L5 (Tùng 21/12 11:05): mở được bản đã sửa, hoàn tác từ Lịch sử bản ghi, chỉ xem
    const gone = ex.status && ex.status !== 'active';
    const canEditEx = canEditBase && !gone;
    return (
      <div className="screen">
        <Header title="Báo cáo cuối ngày" back={fromHist ? true : '/'} sub={`${outlet.name} · ${ddmm(date)}`} />
        <main className="main">
          {gone ? (
            <div className="alert warn small" role="status"><Icon name="warn" size={18} sw={2} /><span><b>Bản ghi này không còn hiệu lực.</b> Đã được sửa (thay bằng bản mới) hoặc hoàn tác{ex.reversed_at ? ` lúc ${timeHM(ex.reversed_at)} ${ddmm(vnDay(ex.reversed_at))}` : ''}{ex.reversed_by ? ` bởi ${pName(ex.reversed_by) || '—'}` : ''}. Chỉ xem, số như lúc lưu.</span></div>
          ) : !fromHist && dateNav}
          {dropped && <div className="alert warn small" role="alert"><Icon name="warn" size={18} sw={2} /><span><b>Ngày này đã được lưu trong lúc bạn nhập dở.</b> {byName || 'Người khác'} lưu lúc {timeHM(ex.created_at)}. Số nhập dở trên máy này không dùng nữa, dưới đây là bản đã lưu.</span></div>}
          <span className="xs muted">{byName ? `${byName} ghi` : 'Ghi'} lúc {timeHM(ex.created_at)}{vnDay(ex.created_at) !== date ? ` ngày ${ddmm(vnDay(ex.created_at))}` : ''}.{ex.edited_at ? (Math.abs(Date.parse(ex.edited_at) - Date.parse(ex.created_at)) < 5000 ? ` Giờ này là lần đếm lại${pName(ex.edited_by) ? ` của ${pName(ex.edited_by)}` : ''}.` : ` Đã sửa lúc ${timeHM(ex.edited_at)}${vnDay(ex.edited_at) !== date ? ` ngày ${ddmm(vnDay(ex.edited_at))}` : ''}${pName(ex.edited_by) ? ` bởi ${pName(ex.edited_by)}` : ''}, giờ đếm giữ nguyên.`) : ''}{canEditEx ? ' Bấm Sửa để đổi số; bản cũ được giữ trong lịch sử.' : ''}</span>
          <button type="button" className="btn secondary block" style={{ gap: 8 }} onClick={() => { setView(0); window.scrollTo(0, 0); }}><Icon name="history" size={18} sw={2} /> Xem từng bước như lúc ghi</button>
          {/* 0171 (Tùng 12/12 19:37–20:38, BL05–BL09): kết quả là phép so lúc đếm; thay đổi sau khi đếm tách riêng, không tính thiếu thừa */}
          <section className="card">
            <div className="row" style={{ gap: 8 }}><span className="h2 grow">Kiểm tiền{exDiff != null ? ` · lúc đếm ${timeHM(ex.created_at)}` : ''}</span>{stepLink(0, 'Bước 1')}</div>
            {exDiff == null ? <span className="small muted">Không kiểm tiền.</span> : (
              <>
                <div className="row between small"><span>Lẽ ra trong hộp</span><span className="num">{vnd((ex.cash_open_vnd || 0) + (ex.cash_given_vnd || 0) - (ex.cash_taken_vnd || 0) - (ex.shift_expense_vnd || 0) + (ex.expected_cash_vnd || 0))}</span></div>
                <span className="xs muted">Két đầu {vnd(ex.cash_open_vnd || 0).replace(' đ', '')}{ex.cash_given_vnd ? ` + chủ giao ${vnd(ex.cash_given_vnd).replace(' đ', '')}` : ''} + bán tiền mặt {vnd((ex.expected_cash_vnd || 0) - (ex.cash_old_vnd || 0)).replace(' đ', '')}{ex.cash_old_vnd ? ` + thu tiền đơn ngày trước ${vnd(ex.cash_old_vnd).replace(' đ', '')}` : ''}{ex.shift_expense_vnd ? ` − chi từ két ${vnd(ex.shift_expense_vnd).replace(' đ', '')}` : ''}{ex.cash_taken_vnd ? ` − giao chủ ${vnd(ex.cash_taken_vnd).replace(' đ', '')}` : ''}</span>
                <div className="row between small"><span>Đếm được</span><span className="num">{vnd(ex.cash_counted_vnd || 0)}</span></div>
                <div className="row between small"><b>Kết quả lúc đếm</b><strong className="num" style={{ color: Math.abs(exDiff) > ignoreVnd ? 'var(--danger)' : exDiff ? 'var(--warn)' : 'var(--ink-brand)' }}>{diffWord(exDiff, ignoreVnd)}</strong></div>
                <TopupRows small counted={ex.cash_counted_vnd || 0} topup={ex.cash_topup_vnd} />
                <HandoverShort rows={[...(data?.taken.rows || []), ...(data?.laterBu || [])]} />
                {ex.cash_diff_reason && <span className="xs muted">Lý do lệch: {ex.cash_diff_reason}</span>}
                {/* 0173: chủ đã sửa lịch sử tiền mặt sau lúc đếm, số trên đã thay */}
                {ex.fix && (() => { const d0 = snapDiff(ex); return d0 != null && d0 !== exDiff ? <span className="xs muted">{ex.fix!.late?.length ? `Đã ghi bù khoản chi trước khi đếm: ${ex.fix!.late.map((x) => `${x.name} ${vnd(x.vnd)}`).join(', ')}` : ex.fix!.marks?.length ? 'Chủ đã đổi khoản ghi sau thành trước khi kiểm' : 'Chủ đã sửa lịch sử tiền mặt sau lúc đếm'} · trước khi {fixVerb(ex.fix!)} {diffText(d0)}</span> : null; })()}
                {ex.fix && <TopupBack e={ex} later={data?.laterBu || []} outletId={outlet.id} date={date} canManage={canManage} />}
                {data?.after && <UnpaidAtCount a={data.after} date={date} />}
                {data?.after && <AfterCountPart a={data.after} date={date} outAt={data.outAt} onRecount={canEditEx && date === today && !data.handsAfter.length ? () => startEdit(ex, true) : undefined} />}
                <div className="row between small" style={{ borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 6 }}><span>Chuyển khoản theo đơn (chỉ ghi ra)</span><span className="num">{vnd(ex.expected_transfer_vnd || 0)}</span></div>
                {ex.money_note && <span className="xs muted">Ghi chú: {ex.money_note}</span>}
              </>
            )}
          </section>
          <section className="card">
            <div className="row" style={{ gap: 8 }}><span className="h2 grow">Tồn sang ngày mai</span><strong>{ex.left_total} chai</strong>{stepLink(1, 'Bước 2')}</div>
            {ls.filter((l) => l.left_qty > 0).map((l) => <div key={l.product_id} className="row between small"><span>{nameOf(l.product_id)}</span><span className="num">{l.left_qty} chai</span></div>)}
            {/* Sữa lẻ (0125, 0156): hôm nay ghi bao nhiêu ml, sữa lẻ hôm trước xử lý thế nào */}
            {milkSaved.map((x) => <div key={x.product_id} className="row between small"><span>Sữa lẻ · {nameOf(x.product_id)}</span><span className="num">{Number(x.ml).toLocaleString('vi-VN')} ml</span></div>)}
            {usesSaved.map((x) => <div key={x.product_id} className="row between small"><span>Sữa lẻ hôm trước · {nameOf(x.product_id)}</span><span style={x.action === 'discard' ? { color: 'var(--danger)' } : undefined}>{x.action === 'discard' ? 'Hủy' : x.action === 'carry' ? 'Tồn sang ngày mai' : 'Đổ thêm để bán'}</span></div>)}
            {!ex.left_total && !milkSaved.length && !usesSaved.length && <span className="small muted">Không còn chai nào. Không có sữa lẻ.</span>}
          </section>
          <section className="card">
            <div className="row" style={{ gap: 8 }}><span className="h2 grow">Chai hủy (có sữa)</span><strong style={{ color: ex.waste_total ? 'var(--danger)' : undefined }}>{ex.waste_total} chai</strong>{stepLink(2, 'Bước 3')}</div>
            {ls.filter((l) => l.waste_qty > 0).map((l) => <div key={l.product_id} className="row between small"><span>{nameOf(l.product_id)}</span><span className="num">{l.waste_qty} chai</span></div>)}
            {ex.waste_total > 0 && <span className="xs muted">Đã trừ kho nguyên liệu và bao bì của {ex.waste_total} chai hủy.</span>}
          </section>
          <section className="card">
            <div className="row" style={{ gap: 8 }}><span className="h2 grow">Hủy hàng hỏng</span>{(data?.damage || []).length > 0 && <strong style={{ color: 'var(--danger)' }}>{vnd(data?.damageVnd || 0)}</strong>}{stepLink(3, 'Bước 4')}</div>
            {(data?.damage || []).length === 0 ? <span className="small muted">Không có.</span> : (data?.damage || []).map((x, k) => (
              <div key={k} className="row between small">
                <span>{damageName(x.ingredient_id, x.cooked)} <span className="xs muted">· {damageReasonLabel(x.reason)}{x.note ? ` · ${x.note}` : ''}</span>
                  {x.parts.length > 0 && <span className="xs muted" style={{ display: 'block' }}>{partsText(x.parts)}</span>}</span>
                <span className="num">{qtyText(x.ingredient_id, x.qty)}</span>
              </div>
            ))}
            {(data?.damage || []).length > 0 && data?.damageWho && (
              <span className="xs muted">Hủy: {pName(data.damageWho.destroyed_by) || '—'} · Phụ trách: {pName(data.damageWho.responsible_id) || '—'}</span>
            )}
          </section>
          {/* Nguyên liệu đã cân (0181): tóm tắt số cân và lệch như lúc lưu, bấm Cân hoặc Đối chiếu xem đủ (XL01) */}
          {ex.weigh_skipped && (
            <section className="card" style={{ gap: 2 }}>
              <div className="row between" style={{ gap: 8 }}><span className="h2">Nguyên liệu tồn</span><span className="small strong" style={{ whiteSpace: 'nowrap' }}>Không kiểm</span></div>
              <span className="small muted">Ngày này không bắt buộc kiểm. App vẫn trừ nguyên liệu theo đơn bán.</span>
            </section>
          )}
          {wr.length > 0 && (
            <section className="card" style={wt.over || cupsShort.length ? { border: '1.5px solid var(--danger)' } : undefined}>
              <div className="row" style={{ gap: 8 }}><span className="h2 grow">Nguyên liệu đã cân</span>{stepLink(4, 'Cân')}</div>
              <span className="small">{wt.withQty} loại có số, {wr.length - wt.withQty} loại đã hết{cupsSaved ? ` · ${cupsSaved} ly chia sẵn` : ''}{wr.some((r) => r.estimated) ? ` · ${wr.filter((r) => r.estimated).length} loại chưa cân` : ''}</span>
              {cupsShort.map((c) => <span key={c.product_id} className="small" style={{ color: 'var(--danger)' }}>{nameOf(c.product_id)}: thiếu {c.short_qty} ly{c.reason ? ` · ${c.reason}` : ''}</span>)}
              <div className="row" style={{ gap: 8 }}>
                <div className="kpi" style={{ flex: 1 }}><span className="xs muted">Vượt mức</span><strong className="num" style={{ color: wt.over ? 'var(--danger)' : undefined }}>{wt.over} loại</strong></div>
                <div className="kpi" style={{ flex: 1 }}><span className="xs muted">Thiếu</span><strong className="num" style={{ color: wt.lack ? 'var(--danger)' : undefined }}>{wt.lack ? '−' : ''}{(Math.round(Math.abs(wt.lack) * 10) / 10).toLocaleString('vi-VN')} g</strong></div>
                <div className="kpi" style={{ flex: 1.35 }}><span className="xs muted">Thừa</span><strong className="num">+{(Math.round(wt.extra * 10) / 10).toLocaleString('vi-VN')} g</strong></div>
              </div>
              {(() => {
                const top = wr.filter((r) => r.over && r.unit === 'g').sort((a, b) => Math.abs(Number(b.diff_qty)) - Math.abs(Number(a.diff_qty))).slice(0, 4);
                const f = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
                return top.length > 0 && (
                  <>
                    <div className="row xs muted" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}><span className="grow">Lệch nhiều nhất</span><span style={{ width: 58, textAlign: 'right' }}>Cân</span><span style={{ width: 62, textAlign: 'right' }}>Lẽ ra</span><span style={{ width: 66, textAlign: 'right' }}>Lệch</span></div>
                    {top.map((r) => (
                      <div key={r.ingredient_id} className="row small" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
                        <span className="grow">{r.name}</span>
                        <span className="num" style={{ width: 58, textAlign: 'right' }}>{f(Number(r.net_qty))}</span>
                        <span className="num muted" style={{ width: 62, textAlign: 'right' }}>{f(Number(r.expected_qty))}</span>
                        <strong className="num" style={{ width: 66, textAlign: 'right', color: 'var(--danger)' }}>{Number(r.diff_qty) > 0 ? '+' : '−'}{f(Math.abs(Number(r.diff_qty)))}</strong>
                      </div>
                    ))}
                  </>
                );
              })()}
              <button type="button" className="small strong" style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => { setView(5); window.scrollTo(0, 0); }}>Xem đối chiếu đủ {wr.length} loại ›</button>
              <span className="xs muted">Thiếu, thừa tính bằng g gốc; nguyên liệu tính ml (syrup) xem ở Đối chiếu.</span>
            </section>
          )}
          {err && <span className="err">{err}</span>}
          {!canManage && grant && <div className="alert warn small" role="status"><Icon name="warn" size={18} sw={2} /><span><b>Chủ cho ghi lại cuối ngày {ddmm(date)}.</b>{grant.reason ? ` Lý do: "${grant.reason}".` : ''} Bấm Sửa, đi lại đủ các bước rồi lưu. Quyền này dùng được một lần.</span></div>}
          {canEditEx ? (
            <div className="row" style={{ gap: 8 }}>
              <button className="btn secondary" disabled={busy} style={{ flex: 1, color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => undo(ex.id)}>Hoàn tác</button>
              <button className="btn" disabled={busy} style={{ flex: 1 }} onClick={() => askEdit(ex)}>Sửa</button>
            </div>
          ) : gone ? null : <span className="xs muted">Báo cáo cuối ngày đã gửi chủ nên không sửa được. Cần sửa thì nhờ chủ cơ sở bấm "Cho sửa báo cáo" ở màn Báo cáo cuối ngày.</span>}
        </main>
        <Nav />
        {editAsk && <EditChoice at={ex.created_at} noRecount={data?.handsAfter.length ? `Đã bàn giao tiền lúc ${timeHM(data.handsAfter[0].created_at)}, tiền ca này không còn trong két nên không đếm lại được. Số lúc bàn giao sai thì sửa ở Tiền mặt, Lịch sử.` : null}
          onFix={() => startEdit(ex)} onRecount={() => startEdit(ex, true)} onClose={() => setEditAsk(false)} />}
        {toast.node}
      </div>
    );
  }

  // Ngày đã qua mà chưa ghi: màn trống, không nhảy thẳng vào form
  const openAt = attSt?.day_end_open;
  if (date === today && !saved && !editId && openAt && new Date(Date.now() + 7 * 3600000).toISOString().slice(11, 16) < openAt)
    return (
      <div className="screen">
        <Header title="Ghi cuối ngày" back="/" sub={outlet.name} />
        <main className="main">
          <section className="card" style={{ display: 'grid', gap: 8 }}>
            <span className="strong">Ghi cuối ngày mở từ {openAt}</span>
            <span className="small muted">Bây giờ {new Date(Date.now() + 7 * 3600000).toISOString().slice(11, 16)}. Bán tiếp, chấm công cuối ngày (mở từ {attSt?.checkout_open || '10:00'}), tới {openAt} thì quay lại ghi cuối ngày.</span>
            <button className="btn secondary block" onClick={() => nav('/')}>Về Trang chủ</button>
          </section>
        </main>
        <Nav />
      </div>
    );

  if (date !== today && !saved && !editId && !fillPast)
    return (
      <div className="screen">
        <Header title="Báo cáo cuối ngày" back="/" sub={`${outlet.name} · ${ddmm(date)}`} />
        <main className="main">
          {dateNav}
          <section className="card">
            <div className="empty" style={{ padding: '8px 0 4px' }}>
              <span className="circle"><Icon name="scale" size={26} /></span>
              <strong>Ngày {ddmm(date)} chưa ghi cuối ngày</strong>
              <span className="small muted">{canFill ? 'Có thể ghi bù số hủy, số tồn và tiền của ngày này.' : 'Bấm mũi tên để xem ngày khác.'}</span>
            </div>
            {canFill
              ? <button className="btn block" onClick={() => setFillPast(true)}>Ghi cuối ngày cho {ddmm(date)}</button>
              : <button className="btn secondary block" onClick={() => go(today)}>Về hôm nay</button>}
          </section>
        </main>
        <Nav />
        {toast.node}
      </div>
    );

  const finish = (k: Step, next: Step) => { setErr(null); setDone((d) => (d.includes(k) ? d : [...d, k])); setReview((r) => r.filter((x) => x !== k)); setStep(next); };
  // Phần kế tiếp sau k: đang đếm lại tiền mà các phần sau đã xong thì đi thẳng tới phần còn thiếu
  const after = (k: Step): Step => { const xs = partOrder(needWeigh); const left_ = missingParts(done, !!weighSend, needWeigh).filter((x) => x !== k); return k === 4 ? left_[0] ?? 5 : xs[xs.indexOf(k) + 1] ?? 5; };
  const draftLine = <DraftLine at={draftAt} failed={draftFail} onParts={() => { setErr(null); setParts(true); }} />;

  // Danh sách các phần (LT01): mở lại khi nhập dở, hoặc bấm "Các phần" ở mỗi bước
  if (parts && !saved) {
    const nWeighed = weighItems.filter((i) => itemNet(i, weighIn[i.ingredient_id]) != null).length;
    const lack = missingParts(done, !!weighSend, needWeigh);
    const now = step === 5 ? null : lack.includes(4) ? 4 as Step : step;
    const text = (k: Step, ok: boolean) => {
      if (k === 6) return ok ? `Đã kiểm xong ${weighItems.length} loại` : !nWeighed ? 'Chưa kiểm' : nWeighed < weighItems.length ? `Đã kiểm ${nWeighed}/${weighItems.length} loại` : 'Đã kiểm đủ, còn bấm Đối chiếu';
      const v = k === 1 ? (nWaste ? `${nWaste} chai` : '') : k === 2 ? (nLeft ? `${nLeft} chai` : '') : k === 3 ? (nDamage ? damageLabel : '') : '';
      if (k === 4) return ok ? vnd(cashBox) : recount ? 'Đếm lại từ đầu' : hasMoney ? `${vnd(cashBox)}, chưa xong` : 'Chưa đếm';
      return ok ? v || (k === 2 ? 'Không còn chai nào' : 'Không có') : v ? `${v}, chưa xong` : 'Chưa nhập';
    };
    const rows = partOrder(needWeigh).map((k) => { const ok = !lack.includes(k); return { step: k, state: ok ? 'done' as const : k === now ? 'now' as const : 'todo' as const, text: text(k, ok), review: review.includes(k) }; });
    if (canWeigh && !needWeigh) rows.push( { step: 6, state: 'done', text: `Hôm nay không bắt buộc${sched ? `, lần tới ${ddmm(sched.next_date)}` : ''}. Bấm để kiểm luôn`, review: false });
    const open = (k: Step) => { setErr(null); seen(); if (k === 6) setWeighOpt(true); setStep(k); setParts(false); };
    const ingName = (id: string) => weighItems.find((i) => i.ingredient_id === id)?.name || ingById[id]?.name || 'mặt hàng khác';
    return (
      <>
        <DayEndParts outletName={outlet.name} back={editId && !draftAt ? reset : hasMoney && !editId ? quit : '/'} date={date} at={draftAt} editing={!!editId} note={editNote} ready={!lack.length} rows={rows} recount={recount && lack.includes(4)} changes={changes.map((c) => changeText(c, nameOf, ingName))} since={since} onOpen={open}
          onContinue={() => open(now && lack.includes(now) ? now : lack[0] ?? review[0] ?? 5)}
          onRestart={async () => {
            if (editId) return quit();
            if (await confirmDialog({ title: 'Nhập lại từ đầu?', text: 'Mọi số đang lưu tạm trên máy này sẽ bị xóa.', ok: 'Xóa, nhập lại', cancel: 'Giữ lại', danger: true })) { reset(); setFillPast(true); }
          }} />
        {toast.node}
      </>
    );
  }

  // Bước 2 (CHAI TỒN) và bước 3 (CHAI HỦY): lưới ô món như màn Ghi đơn
  if (step === 1 || step === 2) {
    const isWaste = step === 1;
    const map = isWaste ? waste : left;
    const setMap = isWaste ? setWaste : setLeft;
    const tone = isWaste ? 'var(--danger)' : 'var(--brand)';
    const word = isWaste ? 'Hủy' : 'Tồn';
    const n = isWaste ? nWaste : nLeft;
    const put = (pid: string, v: number) => { setWeighSend(null); setMap((m) => { // số chai đổi thì lẽ ra còn của nguyên liệu đổi theo, phải Đối chiếu lại
      const next = { ...m };
      const x = Math.max(0, Math.min(999, Math.floor(v) || 0));
      if (x <= 0) delete next[pid];
      else next[pid] = x;
      return next;
    }); };
    return (
      <div className="screen fit" key={step}>
        <Header title={isWaste ? 'CHAI HỦY' : 'CHAI TỒN'} sub={subOf(`bước ${isWaste ? 3 : 2}/5`)} back={() => setStep(isWaste ? 2 : 4)} right={xBtn} />
        <main className="main with-bar">
          {editNote}
          {stepsBar(isWaste ? 3 : 2)}
          {draftLine}
          <div className="row" style={{ gap: 12, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: isWaste ? 'var(--danger-bg)' : 'var(--bg-brand-soft)' }}>
            <span style={{ width: 40, height: 40, borderRadius: 20, background: tone, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name={isWaste ? 'trash' : 'bottle'} size={20} sw={2} />
            </span>
            <span style={{ display: 'flex', flexDirection: 'column' }}>
              <strong style={{ fontSize: 18, color: isWaste ? 'var(--danger)' : 'var(--ink-brand)' }}>{isWaste ? 'CHAI HỦY' : 'CHAI TỒN'}</strong>
              <span className="small">{isWaste ? 'Chai phải đổ bỏ hôm nay' : 'Chai còn bán được vào ngày mai'}</span>
            </span>
          </div>
          {!catalog ? <Loading /> : LINES.map((line) => {
            const items = products.filter((p) => p.line === line.id);
            if (!items.length) return null;
            return (
              <section key={line.id} className="line-group">
                <h2 className="h2">{line.name}</h2>
                <div className="tiles">
                  {items.map((p) => {
                    const v = map[p.id] || 0;
                    return (
                      <div key={p.id} className={`tile ${v ? 'on' : ''} ${rm && !v ? 'dim' : ''}`} style={v ? { borderColor: tone } : undefined}>
                        <button type="button" className="tile-hit" aria-label={`${p.name}, ${word.toLowerCase()} ${v} chai`} disabled={rm && !v}
                          onClick={() => { if (!typing) put(p.id, v + (rm ? -1 : 1)); }}>
                          {v > 0 && <span className="count" style={{ background: tone, whiteSpace: 'nowrap' }}>{word} {v}</span>}
                          <Bottle color={p.color} size={40} />
                          <span className="name">{p.short_name}</span>
                          {p.recipe_label && <span className="recipe-line">{p.recipe_label}</span>}
                          {!typing && <span className="meta">bán {data?.sold.get(p.id) || 0}</span>}
                        </button>
                        {typing && (
                          <span className="qty">
                            <button type="button" aria-label={`Bớt một ${p.short_name}`} disabled={v === 0} onClick={() => put(p.id, v - 1)}><Icon name="minus" size={14} sw={2.6} /></button>
                            <input inputMode="numeric" pattern="[0-9]*" aria-label={`Số chai ${word.toLowerCase()} ${p.short_name}`} value={v || ''} placeholder="0" maxLength={3}
                              onFocus={(e) => e.currentTarget.select()} onChange={(e) => put(p.id, Number(e.target.value.replace(/\D/g, '')))} />
                            <button type="button" aria-label={`Thêm một ${p.short_name}`} onClick={() => put(p.id, v + 1)}><Icon name="plus" size={14} sw={2.6} /></button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {catalog && !isWaste && (
            <><LeftoverPrevCard prev={prevMilk} uses={uses} setUses={(u) => {
                // SL02 (0156): chọn Tồn sang ngày mai thì phần đó hiện sẵn ở Sữa lẻ hôm nay; bỏ chọn thì gỡ phần điền sẵn
                const m = { ...milk };
                for (const p of prevMilk) {
                  if (u[p.product_id] === 'carry' && uses[p.product_id] !== 'carry' && !m[p.product_id]) m[p.product_id] = p.ml;
                  if (u[p.product_id] !== 'carry' && uses[p.product_id] === 'carry' && m[p.product_id] === p.ml) delete m[p.product_id];
                }
                setMilk(m); setUses(u); setErr(null);
              }} nameOf={nameOf} />
            <LeftoverTodayCard products={products} milk={milk} setMilk={setMilk} nameOf={nameOf}
                carried={Object.fromEntries(prevMilk.filter((p) => uses[p.product_id] === 'carry').map((p) => [p.product_id, p.made_date || p.date]))} /></>)}
        </main>
        <div className="bar">
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className={`chip ${rm ? 'on' : ''}`} style={{ minHeight: 34, fontSize: 13, ...(rm ? { background: 'var(--danger)', borderColor: 'var(--danger)' } : {}) }} disabled={!n && !rm}
              onClick={() => { setRm((x) => !x); setTyping(false); }}><Icon name="minus" size={15} /> Bớt</button>
            <button type="button" className={`chip ${typing ? 'on' : ''}`} style={{ minHeight: 34, fontSize: 13 }} onClick={() => { setTyping((x) => !x); setRm(false); }}><Icon name="plus" size={15} /> Nhập số</button>
          </div>
          <span className="xs muted">
            {rm ? 'Đang bớt: chạm món để bớt 1. Bấm lại nút Bớt để thôi.'
              : isWaste ? 'Chạm món để thêm 1 chai phải đổ bỏ. Không hủy chai nào thì bấm Tiếp theo.' : 'Chạm món để thêm 1 chai còn bán được vào ngày mai. Không còn chai nào thì bấm Tiếp theo.'}
          </span>
          {err && <span className="err">{err}</span>}
          <div className="bar-row">
            <div className="bar-total">
              <span className="label">{isWaste ? 'Chai hủy' : 'Chai tồn sang ngày mai'}</span>
              <span className="value" style={{ color: isWaste && n ? 'var(--danger)' : undefined }}>{n} chai</span>
            </div>
            <button className="btn lg" style={{ minWidth: 150 }} onClick={() => {
              const miss = isWaste ? [] : unhandled(prevMilk, uses);
              if (miss.length) return setErr(`Chưa sang bước sau: sữa lẻ ${miss.map((m) => nameOf(m.product_id)).join(', ')} chưa chọn đổ thêm, tồn sang mai hay hủy.`);
              setRm(false); setTyping(false); finish(step, after(step)); }}>Tiếp theo <Icon name="chev" size={20} sw={2.4} /></button>
          </div>
        </div>
      </div>
    );
  }

  // Sửa số cân cũ: loại chỉ có hàng về sau lần đong đó thì không bắt cân
  const editItems = editEx?.day_end_weighs?.length ? weighItems.map((i) => ({ ...i, required: i.required && (editEx.day_end_weighs as any[]).some((w) => w.ingredient_id === i.ingredient_id) })) : weighItems;
  // 0196: giờ đong = lúc gõ số cân gần nhất. Ghi bù ngày cũ thì không xét giờ; đang sửa bản đã lưu thì giữ giờ cũ.
  const touchWeigh = () => { if (date === today && !(editId && weighAt)) setWeighAt(new Date().toISOString()); };
  if (step === 6 && needWeigh)
    return (
      <WeighStep top={editEx?.day_end_weighs?.length ? <>{draftLine}<AfterWeigh at={weighAt} moves={data?.moves || []} nameOf={(id) => ingById[id]?.name || 'mặt hàng khác'} unitOf={(id) => unitLabel(ingById[id]?.unit || '')} /></> : draftLine} editId={editId} items={editItems} input={weighIn} setInput={(v) => { if (weighSig(weighItems, v) !== weighSig(weighItems, weighIn)) touchWeigh(); setWeighIn(v); setWeighSend(null); }} cups={cups} setCups={(v) => { if (cupSig(v) !== cupSig(cups)) { touchWeigh(); setWeighSend(null); } setCups(v); }} cupBook={editEx?.day_end_weighs?.length ? cupBook.filter((c) => (editEx.day_end_cups || []).some((x: any) => x.product_id === c.product_id)) : cupBook} products={products}
        damaged={cupDamage(damage, data?.damage || [], !!editId, ingById)} damage={damageLines(damage)} leftovers={leftoverLines(milk)} leftoverUses={Object.entries(uses).map(([product_id, action]) => ({ product_id, action }))}
        outletId={outlet!.id} date={date} schedule={sched} weighAt={weighAt} setWeighAt={(v) => { setWeighAt(v); setWeighSend(null); }}
        onSkipAll={() => { setWeighOpt(false); setWeighAt(null); setWeighIn({}); setCups({}); setCupCheck([]); setWeighCheck(null); setWeighSend(null); setErr(null); setStep(missingParts(done, false, false)[0] ?? 5); }}
        lines={[...new Set([...Object.keys(waste), ...Object.keys(left)])].map((pid) => ({ product_id: pid, waste_qty: waste[pid] || 0, left_qty: left[pid] || 0 }))}
        sub={subOf('sau bước 4')} right={xBtn} onBack={() => setStep(3)} onNext={(c, ws, cc) => { setWeighCheck(c); setCupCheck(cc); setWeighSend(ws); finish(6, missingParts(done, true, false)[0] ?? 5); }} />
    );

  async function openExpense() {
    try { setAddExp(await loadExpenseCats()); } catch { setErr('Chưa mở được Thêm khoản chi vì không tải được loại chi. Kiểm tra mạng rồi bấm lại.'); }
  }
  const tuFull = tu.topup > 0 && tu.left === 0;
  // Bấm Tiếp: hỏi lại máy chủ số lẽ ra trong hộp, vì máy khác có thể vừa ghi trong lúc đếm
  async function countedNext(direct = false) {
    if (keep) { // giữ lẽ ra của lúc đếm cũ, không so két bây giờ
      setTopupRaw(tu.topup ? String(tu.topup) : null);
      finish(4, direct ? 4 : after(4));
      return direct ? save(true) : undefined;
    }
    let exp = data?.expected ?? null;
    setBusy(true);
    try { exp = await fetchCashExpected(outlet!.id, date); } catch { /* rớt mạng: lúc lưu máy chủ vẫn kiểm */ }
    setBusy(false);
    if (exp != null && data?.expected != null && exp !== data.expected) {
      setVer((v) => v + 1);
      return setErr('Trong lúc bạn đếm, két vừa có khoản ghi thêm hoặc sửa. App đã tính lại, xem kết quả phía trên rồi bấm Tiếp theo.');
    }
    seenCash.current = exp == null ? null : { expected: exp, entries: data?.entries || [] };
    setBlocked(null); setRecount(false); setSaveFailed(false);
    setTopupRaw(tu.topup ? String(tu.topup) : null);
    finish(4, direct ? 4 : after(4));
    if (direct) await save(true);
  }
  // Đang sửa mà các phần khác đã đủ thì lưu thẳng từ đây (SB02, SB03)
  const direct = !!editId && !missingParts(done, !!weighSend, needWeigh).some((k) => k !== 4);
  const tagBad = bigDiff && (!tu.topup || tu.over || tu.needReason);
  if (step === 4)
    return (
      <div className="screen fit" key={step}>
        <Header title="Kiểm tiền" sub={subOf('bước 1/5')} back={quit} right={xBtn} />
        <main className="main with-bar">
          {!editId && dateNav}
          {editNote}
          {stepsBar(1)}
          <DraftLine at={null} failed={false} text={keep ? 'Số tiền sửa ở đây chưa lưu tạm, bấm Lưu mới giữ.' : 'Số tiền không lưu tạm. Thoát ra thì đếm lại.'} onParts={() => { setErr(null); setParts(true); }} />
          {blocked && <RecountCard items={entryChanges(blocked.entries, data?.entries || [])} />}
          {!keep && <CountAsk nExpenses={data?.exps.length || 0} orders={{ cash: data?.nCash || 0, transfer: data?.nTransfer || 0, unpaid: data?.nUnpaid || 0 }} onExpense={openExpense} onOrders={() => setMarkOpen(true)} />}
          {!keep && <ShiftHandovers outletId={outlet.id} date={date} rows={data?.taken.rows || []} maxVnd={expectedBox} canManage={canManage} me={me} editing={!!editId}
            add={addGive} setAdd={setAddGive} onDone={() => setVer((v) => v + 1)} />}
          {expMsg && <div className="alert ok small" role="status"><Icon name="check" size={18} sw={2.2} /><span><b>{expMsg}.</b> App đã tính lại.</span></div>}
          <section className="card">
            <div className="h2">{keep ? `Tiền mặt trong hộp lúc ${timeHM(editEx.created_at)}` : 'Đếm tiền còn trong hộp'}</div>
            {/* Chỉ đếm tiền mặt; chuyển khoản app tự ghi theo đơn (Tùng 10/12 19:47, thiết kế KT00–KT02) */}
            <span className="small muted">{keep ? `Số đã ghi: ${vnd(editEx.cash_counted_vnd)}. Chỉ đổi khi lúc đó gõ nhầm hoặc đếm thiếu.` : 'Chỉ đếm tiền mặt. Không có đồng nào thì gõ 0. Chuyển khoản app tự ghi theo đơn, không cần kiểm.'}</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }} onFocus={() => setCountDone(false)} onBlur={() => setCountDone(true)}>
              <span className="small strong">{mode === 'box' ? 'Tổng tiền mặt trong hộp' : 'Tiền mặt thu được hôm nay'}</span>
              <MoneyInput label={mode === 'box' ? 'Tổng tiền mặt trong hộp' : 'Tiền mặt thu được hôm nay'} value={cash} onChange={(v) => { setCash(v); setTopupRaw(null); setErr(null); }} placeholder="Đếm rồi gõ số" />
              {mode === 'collected' && open > 0 && <span className="xs muted">App cộng thêm {vnd(open)} két đầu ca. Tổng trong hộp sẽ là {vnd(cashBox)}.</span>}
            </div>
          </section>
          {!hasMoney || !countDone ? (
            <section className="card"><span className="small muted">Gõ xong số tiền đếm được thì app mới hiện khớp hay lệch, để đếm không bị số trên app dẫn dắt.</span></section>
          ) : (
            <section className="card">
              <div style={{ textAlign: 'center', borderRadius: 10, padding: '5px 8px', fontWeight: 800, fontSize: 17,
                background: tagBad ? '#fbe9e7' : diff && !tuFull ? '#fff4e0' : '#e6f2ea',
                color: tagBad ? 'var(--danger)' : diff && !tuFull ? 'var(--warn)' : 'var(--ink-brand)' }}>{tuFull ? `THIẾU ${vnd(tu.lack)} · ĐÃ BÙ ĐỦ` : tu.topup && !tu.over ? `ĐÃ BÙ ${vnd(tu.topup)} · CÒN ${diffWord(tu.left, ignoreVnd)}` : diffWord(diff || 0, ignoreVnd)}</div>
              {!!diff && !bigDiff && <span className="xs" style={{ color: 'var(--warn)' }}>Lệch không quá {vnd(ignoreVnd)} nên bỏ qua, không cần ghi lý do. Đếm lại nếu kịp.</span>}
              {/* 0148 (GT05): chủ giao trước lúc đếm két đầu ca thì nằm trong két đầu ca; giao sau là Chủ giao tiền mặt trong ca */}
              {[['Tiền két đầu ca', vnd(open)], ...(givenShift ? [['Chủ giao tiền mặt trong ca', `+ ${vnd(givenShift)}`]] : []), ['Chi từ két', `− ${vnd(m.shift)}`], ['Bán tiền mặt theo đơn', `+ ${vnd(m.cash - m.old)}`], ...(m.old ? [[OLD_CASH, `+ ${vnd(m.old)}`]] : []), ...(taken ? [['Giao chủ trong ca (ở trên)', `− ${vnd(taken)}`]] : [])].map(([a, b], i) => (
                <div key={a} style={{ display: 'contents' }}>
                  <div className="row between small"><span>{i + 1}. {a}</span><span className="num">{b}</span></div>
                  {i === 0 && givenOpen > 0 && <div className="row between xs muted" style={{ paddingLeft: 14 }}><span>gồm chủ giao</span><span className="num">{vnd(givenOpen)}</span></div>}
                  {a === OLD_CASH && !keep && <OldCashRows rows={data?.old || []} />}
                </div>))}
              <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><strong>{keep ? `Lẽ ra trong hộp lúc ${timeHM(editEx.created_at)}` : 'Lẽ ra trong hộp'}</strong><strong className="num">{vnd(expectedBox)}</strong></div>
              <div className="row between"><strong>Đếm được</strong><strong className="num">{vnd(cashBox)}</strong></div>
              {!tu.over && <TopupRows counted={cashBox} topup={tu.topup} label="Bạn bù vào" />}
              {/* BU12 (0205): thiếu đã bù lúc bàn giao thì chỉ nhắc, không bù lại */}
              <HandoverShort rows={[...(data?.taken.rows || []), ...(data?.laterBu || [])]} tail="Không cần bù lại." />
              {!keep && !!data?.exps.length && (
                <div className="xs muted" style={{ borderTop: '1px solid var(--border)', paddingTop: 6, lineHeight: '17px' }}>
                  {data.exps.some((x) => x.in_till) && <div>Chi từ két: {data.exps.filter((x) => x.in_till).map((x) => `${x.item_name || 'Khoản chi'} ${vnd(x.amount_vnd)}`).join(', ')}</div>}
                  {data.exps.some((x) => !x.in_till) && <div>Không lấy từ két, không trừ: {data.exps.filter((x) => !x.in_till).map((x) => `${x.item_name || 'Khoản chi'} ${vnd(x.amount_vnd)}`).join(', ')}</div>}
                </div>
              )}
            </section>
          )}
          {hasMoney && countDone && bigDiff && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong>{keep ? 'Số sửa vẫn chưa khớp' : 'Không khớp thì làm lần lượt'}</strong>
              {keep && <span className="xs muted">Khoản chi hay đơn còn sót thì ghi ở màn Chi phí, Hóa đơn như bình thường; báo cáo tự tính lại.</span>}
              {/* SD01 (Tùng 23/12 16:52), gộp KT09: thiếu thường do lấy tiền ra mà chưa ghi */}
              {diff! < 0 && !keep && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="small strong">1. Có khoản nào lấy từ két mà chưa ghi không?</div>
                  <span className="xs muted">Ghi ngay tại đây, app tính lại liền. Số đã nhập vẫn giữ.</span>
                  <div className="row" style={{ gap: 8 }}>
                    <button type="button" className="btn secondary" style={{ flex: 1, minHeight: 42 }} onClick={openExpense}>+ Khoản chi</button>
                    {!editId && <button type="button" className="btn secondary" style={{ flex: 1, minHeight: 42 }} onClick={() => setAddGive(true)}>+ Tiền đưa chủ</button>}
                  </div>
                </div>
              )}
              {!keep && <>
              <div>
                <div className="small strong">{diff! < 0 ? 2 : 1}. Xem lại đơn</div>
                <span className="xs muted">Đơn chưa đánh dấu tiền mặt hay chuyển khoản, hoặc đánh dấu nhầm. Đánh dấu ngay tại đây, app tính lại liền.</span>
                <div><button type="button" className="small strong" style={{ border: 0, background: 'none', padding: '6px 0', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => setMarkOpen(true)}>{data?.nUnpaid ? `${data.nUnpaid} đơn chưa đánh dấu (${vnd(data.unpaid)}) ›` : 'Xem đơn tiền mặt, chuyển khoản hôm nay ›'}</button></div>
              </div>
              <div>
                <div className="small strong">{diff! < 0 ? 3 : 2}. Đếm lại tiền trong hộp</div>
                <span className="xs muted">Đếm lại rồi sửa số ở ô trên.</span>
              </div>
              </>}
              {tu.short ? <CashTopup fix={keep} s={tu} way={way} raw={topupRaw} onWay={(w) => { setWay(w); setErr(null); }} onRaw={(v) => { setTopupRaw(v); setErr(null); }}
                reasons={CASH_REASONS} reason={cashReason} onReason={(v) => { setCashReason(v); setErr(null); }} note={note} onNote={setNote} /> : (
                <div>
                  <div className="small strong">{keep ? 'Ghi lý do lệch' : '3. Vẫn lệch thì ghi lý do'}</div>
                  <span className="xs muted">Bắt buộc chọn một lý do mới sang bước sau. Báo cáo ghi rõ số lệch, chủ nhận thông báo và thấy ở Cần xử lý.</span>
                  <div className="chips wrap" style={{ marginTop: 6 }}>
                    {CASH_REASONS.map((x) => <button type="button" key={x} className={`chip ${cashReason === x ? 'on' : ''}`} onClick={() => { setCashReason(x); setErr(null); }}>{x}</button>)}
                  </div>
                  <label className="input-wrap" style={{ marginTop: 6 }}><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú thêm, vd: thối nhầm 10k cho khách" aria-label="Ghi chú kiểm tiền" maxLength={120} /></label>
                </div>)}
            </section>
          )}
          {keep && <AfterEdit after={data?.after || null} hands={data?.handsAfter || []} endAt={editEx.created_at} box={hasMoney ? cashBox + tu.topup : 0} delta={hasMoney ? cashBox + tu.topup - (editEx.cash_counted_vnd || 0) - (editEx.cash_topup_vnd || 0) : 0} />}
          <section className="card">
            <strong>Chuyển khoản (chỉ ghi ra)</strong>
            <div className="row between small"><span>Theo đơn chuyển khoản</span><span className="num">{vnd(m.transfer)}</span></div>
            <span className="xs muted">Không đối chiếu. Số này đi vào báo cáo cuối ca, mục 4.</span>
          </section>
        </main>
        <div className="bar">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            {editId && <button type="button" className="btn secondary lg" style={{ flex: 1 }} disabled={busy} onClick={() => { setErr(null); setParts(true); }}>Quay lại</button>}
            <button className="btn lg" style={{ flex: editId ? 1.3 : 1 }} disabled={busy} onClick={() => (          cash.trim() === '' ? setErr(`Chưa sang bước sau: chưa ghi ${mode === 'box' ? 'tổng tiền mặt trong hộp' : 'tiền mặt thu được'}. Đếm rồi gõ số, không có đồng nào thì gõ 0.`)
            : topupProblem(tu, way, cashReason) ? (setCountDone(true), setErr(topupProblem(tu, way, cashReason))) : countedNext(direct))}>{!direct ? <>Tiếp theo <Icon name="chev" size={20} sw={2.4} /></> : busy ? 'Đang lưu…' : keep ? 'Lưu số đã sửa' : 'Lưu lần đếm mới'}</button>
          </div>
        </div>
        {addExp && <ExpenseSheet cats={addExp} usedNames={[]} existing={null} day={date} onClose={() => setAddExp(null)}
          onDone={(m) => { setAddExp(null); setExpMsg(m); setTopupRaw(null); setErr(null); setVer((v) => v + 1); }} />}
        {markOpen && <MarkOrdersSheet outletId={outlet.id} date={date} nameOf={nameOf} onClose={() => setMarkOpen(false)} onChanged={() => { setTopupRaw(null); setErr(null); }} />}
      </div>
    );

  // Bước 4 Hủy hàng hỏng (Z12, Z13, HH05): không bắt buộc; có người hủy, người phụ trách và tiền ước tính
  if (step === 3)
    return (
      <div className="screen fit" key={step}>
        <Header title="HỦY HÀNG HỎNG" sub={subOf('bước 4/5')} back={() => setStep(1)} right={xBtn} />
        <main className="main with-bar">
          {stepsBar(4)}
          {draftLine}
          {!catalog ? <Loading /> : (
            <>
              <DamageStep ingredients={catalog.ingredients} onHand={onHand} value={damage} costs={costs} outletId={outlet!.id} cups={cupBook} onChange={(d) => { setErr(null); if (damageSig(d) !== damageSig(damage)) setWeighSend(null); /* số hủy đổi thì lẽ ra còn đổi theo, phải Đối chiếu lại */ setDamage(d); }} />
              {nDamage > 0 && <WhoFields people={people} by={whoNow.by} resp={whoNow.resp} onChange={setWho} />}
            </>
          )}
        </main>
        <div className="bar">
          {err && <span className="err">{err}</span>}
          {nDamage > 0 && <div className="row between small"><span className="muted">{damageLabel}</span><strong className="num">≈ {vnd(damageTotal(damage, costs, ingById))}</strong></div>}
          {nDamage === 0
            ? <button className="btn secondary lg block" onClick={() => finish(3, after(3))}>Không có hàng hỏng · Tiếp</button>
            : <button className="btn lg block" onClick={() => {
                if (dc.unweighed.length) return setErr(`Còn ${dc.unweighed.length} dòng chưa cân đúng: ${dc.unweighed.map((k) => damageName(parseDamageKey(k).id, parseDamageKey(k).kind === 'cooked')).join(', ')}. Mở dòng đó, kiểm lại hộp và số cân, hoặc bấm Bỏ dòng này.`);
                if (dc.missing) return setErr(`Còn ${dc.missing} dòng chưa chọn lý do. Chạm một lý do dưới mỗi dòng.`);
                finish(3, after(3));
              }}>Tiếp theo <Icon name="chev" size={20} sw={2.4} /></button>}
        </div>
      </div>
    );

  const list = (m: Record<string, number>, danger: boolean) =>
    Object.entries(m).map(([pid, q]) => (
      <div key={pid} className="row" style={{ gap: 10, minHeight: 30 }}>
        <Bottle color={colorOf(pid)} size={22} />
        <span className="grow">{nameOf(pid)}</span>
        <strong className="num" style={{ color: danger ? 'var(--danger)' : undefined }}>{q} chai</strong>
      </div>
    ));
  const editBtn = (s: Step) => <button type="button" className="small strong" style={{ border: 0, background: 'transparent', padding: '4px 0 4px 8px', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => setStep(s)}>Sửa</button>;
  return (
    <div className="screen fit" key={step}>
      <Header title="Xác nhận" sub={subOf('bước 5/5')} back={() => setStep(needWeigh ? 6 : 3)} right={xBtn} />
      <main className="main with-bar">
        {stepsBar(5)}
        {draftLine}
        {blocked && <RecountCard items={entryChanges(blocked.entries, data?.entries || [])} />}
        <section className="card">
          <div className="row"><span className="h2 grow">Kiểm tiền</span>{editBtn(4)}</div>
          {diff == null ? <span className="small muted">{recount ? 'Phải đếm lại tiền.' : 'Chưa kiểm tiền.'}</span> : (
            <>
              <div className="row between small"><span>Lẽ ra trong hộp</span><span className="num">{vnd(expectedBox)}</span></div>
              <div className="row between small"><span>Đếm được</span><span className="num">{vnd(cashBox)}</span></div>
              <div className="row between small"><span>Tiền mặt</span><strong className="num" style={{ color: bigDiff ? 'var(--danger)' : diff ? 'var(--warn)' : 'var(--ink-brand)' }}>{diffWord(diff, ignoreVnd)}</strong></div>
              <TopupRows small counted={cashBox} topup={tu.topup} />
              {bigDiff && cashReason && <span className="xs muted">Lý do lệch: {cashReason}{note ? ` · ${note}` : ''}</span>}
              <div className="row between small"><span>Chuyển khoản theo đơn (chỉ ghi ra)</span><span className="num">{vnd(m.transfer)}</span></div>
            </>
          )}
        {cash !== '' && <span className="xs muted">{tu.topup ? `${vnd(cashBox + tu.topup)} (đếm được + bù)` : 'Tổng tiền mặt trong hộp'} là số để so với két sáng hôm sau. Bấm Lưu thì mới ghi.</span>}
        </section>
        <section className="card">
          <div className="row"><span className="h2 grow">Tồn sang ngày mai</span><strong>{nLeft} chai</strong>{editBtn(2)}</div>
          {list(left, false)}
          {!nLeft && <span className="xs muted">Không còn chai nào.</span>}
        </section>
        {(prevMilk.length > 0 || leftoverLines(milk).length > 0) && (
          <section className="card">
            <div className="row"><span className="h2 grow">Sữa lẻ</span>{editBtn(2)}</div>
            {prevMilk.map((p) => <div key={p.product_id} className="row between small"><span>{nameOf(p.product_id)} · {ddmm(p.date)}</span><span className="num" style={uses[p.product_id] === 'discard' ? { color: 'var(--danger)' } : undefined}>{uses[p.product_id] === 'discard' ? 'Hủy' : uses[p.product_id] === 'carry' ? 'Tồn sang mai' : 'Đổ thêm'} {p.ml} ml</span></div>)}
            {leftoverLines(milk).map((l) => <div key={l.product_id} className="row between small"><span>{nameOf(l.product_id)} · hôm nay</span><strong className="num">{l.ml} ml</strong></div>)}
            <span className="xs muted">Hủy thì trừ nguyên liệu theo tỷ lệ với một chai 330 ml (hủy 80 ml trừ 80/330 công thức một chai); đổ thêm để bán thì không trừ thêm.</span>
          </section>
        )}
        <section className="card">
          <div className="row"><span className="h2 grow">Chai hủy (có sữa)</span><strong style={{ color: nWaste ? 'var(--danger)' : undefined }}>{nWaste} chai</strong>{editBtn(1)}</div>
          {list(waste, true)}
          <span className="xs muted">{nWaste ? `Lưu xong, kho trừ nguyên liệu và bao bì của ${nWaste} chai này theo công thức.` : 'Không hủy chai nào.'}</span>
        </section>
        <section className="card">
          <div className="row"><span className="h2 grow">Hủy hàng hỏng</span>{nDamage > 0 && <strong style={{ color: 'var(--danger)' }}>≈ {vnd(damageTotal(damage, costs, ingById))}</strong>}{editBtn(3)}</div>
          {nDamage === 0 ? <span className="small muted">Không có.</span> : (
            <>
              {Object.entries(damage).map(([k, x]) => { const { kind, id } = parseDamageKey(k); return (
                <div key={k} className="row" style={{ gap: 10, minHeight: 28 }}>
                  <span className="grow">{damageName(id, kind === 'cooked')} <span className="xs muted">· {damageReasonLabel(x.reason)}{x.note?.trim() ? ` · ${x.note.trim()}` : ''}</span>
                    {!!x.parts?.length && <span className="xs muted" style={{ display: 'block' }}>{partsText(x.parts)}</span>}</span>
                  <strong className="num" style={{ color: 'var(--danger)' }}>{qtyText(id, x.qty)}</strong>
                </div>
              ); })}
              <span className="xs muted">Hủy: {pName(whoNow.by) || 'chưa chọn'} · Phụ trách: {pName(whoNow.resp) || 'chưa chọn'}</span>
              <span className="xs muted">Lưu xong, kho trừ đúng số trên; tiền tính vào Hao hụt của báo cáo lãi.</span>
            </>
          )}
        </section>
        {canWeigh && !needWeigh && (
          <section className="card" style={{ gap: 2 }}>
            <div className="row between" style={{ gap: 8 }}><span className="h2">Nguyên liệu tồn</span><span className="strong small" style={{ whiteSpace: 'nowrap' }}>Hôm nay không kiểm</span></div>
            <span className="small muted">Ít nhất {sched?.every_days || 2} ngày một lần. Lần trước {sched?.last_date ? ddmm(sched.last_date) : 'chưa có'}, lần tới {sched ? ddmm(sched.next_date) : ''}. App vẫn trừ nguyên liệu theo đơn bán.</span>
            <button type="button" className="small strong" style={{ border: 0, background: 'none', padding: '8px 0 0', textAlign: 'left', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => { setWeighOpt(true); setStep(6); }}>Kiểm luôn hôm nay ›</button>
          </section>
        )}
        {needWeigh && (() => {
          const rs = returnSummary(weighItems, weighIn);
          const cs = weighCheck || [];
          const t = checkTotals(cs);
          // dòng cân 0, lẽ ra 0 (bấm Hết loại không có) không hiện cho gọn
          const rows = [...cs.filter((c) => c.over), ...cs.filter((c) => !c.over && (c.net_qty || c.expected_qty))];
          const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN').replace('-', '−');
          const sv = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(n).toLocaleString('vi-VN')} đ`;
          const nc = cupTotal(cups), cShort = cupCheck.filter((c) => c.short), cExtra = cupCheck.filter((c) => c.extra), nShort = cShort.reduce((a, c) => a + c.short, 0);
          // Thẻ đúng thứ tự các bước, mặc định thu gọn chỉ còn "N loại vượt mức" chữ nhỏ (Tùng 17/12 10:15)
          return (
            <section className="card" style={{ gap: 8, border: t.over || nShort ? '1.5px solid var(--danger)' : undefined }}>
              <div className="row" style={{ cursor: 'pointer' }} onClick={() => setDiffOpen(!diffOpen)}>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="h2">Chênh lệch nguyên liệu</span>
                  <span className="xs" style={{ color: t.over || nShort ? 'var(--danger)' : 'var(--ink-muted)', fontWeight: t.over || nShort ? 700 : 400 }}>{weighAt && weighCheck ? `Đong lúc ${timeHM(weighAt)} · ` : ''}{!weighCheck ? (weighSend && weighAt ? `Giữ số cân lúc ${timeHM(weighAt)}, không sửa` : 'Chưa đối chiếu') : `${nShort ? `Thiếu ${nShort} ly · ` : ''}${t.over ? `${t.over} loại vượt mức` : 'Không có loại nào vượt mức'}`}{weighCheck ? ` · ${cs.filter((c) => !c.over && !c.estimated && !c.baseline).length} loại trong mức${cs.some((c) => c.baseline) ? ` · ${cs.filter((c) => c.baseline).length} loại số khởi đầu` : ''}${cs.some((c) => !c.over && c.estimated) ? ` · ${cs.filter((c) => !c.over && c.estimated).length} loại chưa cân` : ''}` : ''}</span>
                </span>
                <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', transform: diffOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
                {editBtn(6)}
              </div>
              {diffOpen && weighCheck && (
                <>
                  <div className="row" style={{ gap: 8 }}>
                    <div style={{ flex: 1, background: 'var(--bg-200)', borderRadius: 10, padding: '8px 10px' }}><div className="xs muted">Thiếu (g gốc)</div><strong className="num" style={{ color: t.lack ? 'var(--danger)' : undefined }}>{t.lack ? '−' : ''}{f1(Math.abs(t.lack))} g</strong></div>
                    <div style={{ flex: 1, background: 'var(--bg-200)', borderRadius: 10, padding: '8px 10px' }}><div className="xs muted">Thừa (g gốc)</div><strong className="num">+{f1(t.extra)} g</strong></div>
                    <div style={{ flex: 1.2, background: 'var(--bg-200)', borderRadius: 10, padding: '8px 10px' }}><div className="xs muted">Ước tính tiền</div><strong className="num" style={{ color: t.money < 0 ? 'var(--danger)' : undefined }}>{sv(t.money)}</strong></div>
                  </div>
                  <div className="row xs muted" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}><span className="grow">Nguyên liệu (quy gốc)</span><span style={{ width: 58, textAlign: 'right' }}>Cân</span><span style={{ width: 58, textAlign: 'right' }}>Lẽ ra</span><span style={{ width: 62, textAlign: 'right' }}>Lệch</span></div>
                  {rows.map((c) => (
                    <div key={c.ingredient_id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
                      <div className="row small"><span className="grow">{c.name}</span><span className="num" style={{ width: 58, textAlign: 'right' }}>{f1(c.net_qty)}</span><span className="num muted" style={{ width: 58, textAlign: 'right' }}>{f1(c.expected_qty)}</span>
                        <strong className="num" style={{ width: 62, textAlign: 'right', color: c.over ? 'var(--danger)' : c.baseline ? undefined : 'var(--ok)' }}>{c.baseline ? 'khởi đầu' : `${c.diff_qty > 0 ? '+' : c.diff_qty < 0 ? '−' : ''}${f1(Math.abs(c.diff_qty))}`}</strong></div>
                      {c.over && <div className="xs" style={{ color: 'var(--danger)' }}>Vượt mức {f1(c.limit_qty)} {c.unit}{c.money ? ` · ≈ ${sv(c.money)}` : ''} · {weighIn[c.ingredient_id]?.reason || c.default_reason || 'chưa có lý do'}</div>}
                      {c.parts.length > 1 && <div className="xs muted">{c.parts.filter((p) => p.state !== 'het').map((p) => `${PART_LABEL[p.state] || p.state} ${f1(p.net)}`).join(' · ')}</div>}
                    </div>
                  ))}
                  <span className="xs muted">Đơn vị g gốc. Tiền tính theo giá chuẩn.</span>
                  {cupCheck.length > 0 && <div style={{ display: 'grid', gap: 4 }}>
                    <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><b>Ly chia sẵn</b><span className="num">{nc} ly còn lại</span></div>
                    {cShort.map((c) => <div key={c.product_id} className="row between small" style={{ gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column' }}><span>{c.name}</span><span className="xs" style={{ color: 'var(--danger)' }}>{c.money ? `≈ ${sv(c.money)} · ` : ''}{cups[c.product_id]?.reason === 'Khác' ? cups[c.product_id]?.note : cups[c.product_id]?.reason || c.default_reason || ''}</span></span><strong className="num" style={{ color: 'var(--danger)', whiteSpace: 'nowrap' }}>thiếu {c.short} ly</strong></div>)}
                    {cExtra.map((c) => <div key={c.product_id} className="row between small" style={{ gap: 8 }}><span>{c.name}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>dư {c.extra} ly, chi nhánh tự chia</span></div>)}
                    {!cShort.length && !cExtra.length && <span className="xs muted">Số ly khớp.</span>}
                  </div>}
                </>
              )}
              {rs.rows.length > 0 && <span className="xs muted">Trả về {rs.kitchen}: {rs.rows.map((r) => `${r.name} ${Math.round(r.qty).toLocaleString('vi-VN')} g`).join(' · ')}. Đã hết hạn bán hôm nay: lưu xong app lập phiếu trả về, kho chi nhánh trừ ngay.</span>}
            </section>
          );
        })()}
      </main>
      <div className="bar">
        {err && <span className="err">{err}</span>}
        {pots && <PotsSheet money pots={pots} onClose={() => setPots(null)} onOut={() => { const ids = pots.map((x) => x.id); setPots(null); save(false, ids); }} />}
        {blocked ? <button className="btn lg block" onClick={() => { setErr(null); setStep(4); }}>Đếm lại tiền</button> : <button className="btn lg block" disabled={busy} onClick={() => save()}><Icon name="check" size={20} sw={2.2} /> {busy ? 'Đang lưu…' : saveFailed ? 'Lưu lại' : editId ? 'Lưu bản sửa' : 'Lưu cuối ngày'}</button>}
      </div>

      {saved && (
        <>
          <div className="pop-back" />
          <div className="pop" role="status" aria-live="polite">
            <span className="pop-ok"><Icon name="check" size={34} sw={2.6} /></span>
            <strong style={{ fontSize: 18 }}>Đã lưu cuối ngày {ddmm(date)}</strong>
            <div style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 2, padding: '10px 12px', background: 'var(--bg-200)', borderRadius: 'var(--radius-md)' }}>
              <div className="row between small"><span className="muted">Hủy{saved.waste ? ' · đã trừ kho' : ''}</span><strong style={{ color: saved.waste ? 'var(--danger)' : undefined }}>{saved.waste} chai</strong></div>
              <div className="row between small"><span className="muted">Tồn sang ngày mai</span><strong>{saved.left} chai</strong></div>
              {saved.damage > 0 && <div className="row between small"><span className="muted">Hủy hàng hỏng · đã trừ kho</span><strong style={{ color: 'var(--danger)' }}>{saved.damage} dòng</strong></div>}
              <div className="row between small"><span className="muted">Kiểm tiền</span><strong className="num" style={{ color: saved.diff ? 'var(--danger)' : undefined }}>{saved.diff == null ? 'không kiểm' : `lệch ${money(saved.diff)}${topupTail(saved.diff, saved.topup)}`}</strong></div>
            </div>
            {/* SD08 (Tùng 23/12 16:52): nói rõ sau giờ này còn bán, chi thì làm gì */}
            {keep && <span className="small muted">App vẫn tính theo lúc đếm {timeHM(editEx.created_at)}. Bán, chi sau giờ đó không đổi.</span>}
            {!keep && <div style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
              <strong className="small">Sau giờ này còn bán hay chi thêm?</strong>
              <span className="small">Chỉ cần ghi đơn hoặc ghi khoản chi như bình thường. <b>Không phải làm lại báo cáo.</b></span>
              <span className="small muted">Chưa bàn giao tiền: số bàn giao tự tính thêm khoản đó.<br />Đã bàn giao rồi: khoản đó tính vào két ngày mai, không phải bàn giao lại.</span>
            </div>}
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ alignSelf: 'stretch', gap: 8, marginTop: 8 }}>
              <button className="btn secondary" style={{ flex: 1, color: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={busy} onClick={() => undo(saved.id)}>Hoàn tác</button>
              <button className="btn" style={{ flex: 1 }} onClick={() => nav('/')}>Đóng</button>
            </div>
          </div>
        </>
      )}
      {toast.node}
    </div>
  );
}
