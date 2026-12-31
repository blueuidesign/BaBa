import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase } from '../lib/supabase';
import { useLoad } from '../lib/data';
import { GROUP_COLOR, GROUP_NAME, GROUP_ORDER } from '../lib/reports';
import { loadExpenseCats, type ExpCat, type ExpenseRow } from '../lib/expenses';
import { addDays, rangeOf, type Range } from '../lib/period';
import { ddmm, vnd, vndShort, vnToday } from '../lib/format';
import { DateRange, Empty, Header, Icon, Loading, Nav, useToast } from '../components/ui';
import ExpenseSheet from '../components/ExpenseSheet';
import ExpenseHistory from '../components/ExpenseHistory';
import { EXPENSE_SELECT, goneKind } from '../lib/expenseHistory';

/** Biểu đồ tròn rỗng giữa, vẽ bằng stroke-dasharray để không cần thư viện. */
function Donut({ parts, total, caption }: { parts: { id: string; value: number; color: string }[]; total: number; caption: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg width={112} height={112} viewBox="0 0 120 120" role="img" aria-label={`${caption} ${vnd(total)}`} style={{ flexShrink: 0 }}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--bg-200)" strokeWidth="16" />
      {total > 0 &&
        parts
          .filter((p) => p.value > 0)
          .map((p) => {
            const len = (p.value / total) * c;
            const el = (
              <circle key={p.id} cx="60" cy="60" r={r} fill="none" stroke={p.color} strokeWidth="16"
                strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />
            );
            offset += len;
            return el;
          })}
      <text x="60" y="56" textAnchor="middle" fontSize="10" fill="var(--ink-muted)">{caption}</text>
      <text x="60" y="72" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--ink)">{vndShort(total)}</text>
    </svg>
  );
}

const SHADES = ['1', '0.78', '0.58', '0.42', '0.3', '0.22', '0.16'];

/** Màn Chi phí 1.1 (H01, H05, H06): theo 4 nhóm, bấm nhóm xem theo loại; lịch sử theo ngày; thêm, sửa bằng bottom sheet. */
export default function Expenses({ openNew = false }: { openNew?: boolean }) {
  const { outlet, canManage, bump, dataVersion, session } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  // Nhân viên sửa, hủy khoản chi do chính mình ghi trong 7 ngày (Tùng 11/12 10:06); chủ mọi khoản
  const mayEdit = (r: ExpenseRow) => r.status === 'active' && (canManage || (r.created_by === session?.user.id && r.spent_on >= addDays(vnToday(), -6)));
  // Kỳ đang xem giữ trong phiên để bấm Chi tiết rồi quay lại vẫn đúng kỳ
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('chi-phi-ky') || 'null'); } catch { return null; } })();
  const [range, setRange] = useState<Range>(saved?.range || (canManage ? 'month' : 'week'));
  // Quyền có thể tải xong sau lần vẽ đầu: chủ cơ sở mặc định Tháng, nhân viên mặc định Tuần và không được ở Tháng, Toàn bộ
  useEffect(() => {
    setRange((r) => (canManage ? (r === 'week' ? 'month' : r) : r === 'month' || r === 'all' ? 'week' : r));
  }, [canManage]);
  const [off, setOff] = useState<number>(saved?.off || 0);
  const [group, setGroup] = useState<string | null>(null); // bấm nhóm trên biểu đồ: xem theo loại
  const [listGroup, setListGroup] = useState<string | null>(null); // chip trong Lịch sử chi: chỉ lọc danh sách
  // Bộ lọc (Tùng 08/12): người ghi, nguồn, hiện khoản đã sửa/hủy (mặc định hiện). Áp cho cả biểu đồ và Lịch sử chi.
  // Hàng chip nhóm vẫn nằm trong Lịch sử chi, không chuyển vào bộ lọc (Tùng 08/12 09:22).
  const [flt, setFlt] = useState<Filter>(() => ({ ...NO_FILTER, ...(saved?.flt || {}) }));
  const [fltOpen, setFltOpen] = useState(false);
  const [sheet, setSheet] = useState<{ row: ExpenseRow | null } | null>(openNew ? { row: null } : null);
  // Bấm khoản đã sửa, đã hủy: chỉ xem đã đổi gì (Tùng 31/12, DS01–DS04). Ai thấy dòng đó thì xem được
  const [old, setOld] = useState<ExpenseRow | null>(null);
  const [cats, setCats] = useState<ExpCat[]>([]);
  // ?sua=<id>: mở thẳng bảng sửa khoản đó, vào từ Lịch sử bản ghi, báo cáo ngày (SD34)
  const [sp, setSp] = useSearchParams();
  const editId = sp.get('sua');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    loadExpenseCats().then(setCats).catch(() => setCats([]));
  }, []);

  const thisMonth = vnToday().slice(0, 7) + '-01';
  const { data: firstDay } = useLoad(async (oid) => {
    const { data } = await supabase.from('expenses').select('spent_on').eq('outlet_id', oid).order('spent_on').limit(1);
    return (data?.[0]?.spent_on as string | undefined) || thisMonth;
  }, [dataVersion]);
  const { data: lastDay } = useLoad(async (oid) => {
    const { data } = await supabase.from('expenses').select('spent_on').eq('outlet_id', oid).order('spent_on', { ascending: false }).limit(1);
    return (data?.[0]?.spent_on as string | undefined) || vnToday();
  }, [dataVersion]);
  // Toàn bộ: lọc từ ngày đến ngày (cả hai đầu đều tính)
  const [cust, setCust] = useState<{ f: string; t: string } | null>(saved?.cust || null);
  useEffect(() => {
    try { sessionStorage.setItem('chi-phi-ky', JSON.stringify({ range, off, cust, flt })); } catch { /* bỏ qua */ }
  }, [range, off, cust, flt]);
  const base = rangeOf(range, off, (firstDay || thisMonth).slice(0, 7) + '-01');
  const custOn = range === 'all' && !!cust && cust.f <= cust.t;
  const from = custOn ? cust!.f : base[0];
  const to = custOn ? addDays(cust!.t, 1) : base[1];
  const label = custOn ? `${ddmm(cust!.f)} – ${ddmm(cust!.t)}` : base[4];

  const { data, loading } = useLoad(
    async (oid) => {
      let q = supabase.from('expenses').select(EXPENSE_SELECT).eq('outlet_id', oid).lt('spent_on', to);
      if (range !== 'all' || custOn) q = q.gte('spent_on', from);
      const [rows, used, repl] = await Promise.all([
        q.order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
        supabase.from('expenses').select('item_name').eq('outlet_id', oid).eq('status', 'active').not('item_name', 'is', null).order('created_at', { ascending: false }).limit(300),
        // Bản mới có thể nằm ngoài kỳ đang xem (đổi ngày chi), nên hỏi riêng khoản nào đã có bản thay
        supabase.from('expenses').select('replaces_id').eq('outlet_id', oid).not('replaces_id', 'is', null).order('created_at', { ascending: false }).limit(1000)
      ]);
      if (rows.error) throw rows.error;
      const names = [...new Set(((used.data || []) as any[]).map((r) => r.item_name as string))];
      return { rows: (rows.data || []) as unknown as ExpenseRow[], names, replaced: ((repl.data || []) as { replaces_id: string }[]).map((x) => x.replaces_id) };
    },
    [range, from, to, dataVersion]
  );

  const { data: people } = useLoad(async (oid) => {
    const { data } = await supabase.rpc('fn_expense_people', { p_outlet: oid });
    return ((data || []) as { user_id: string; name: string }[]);
  }, [dataVersion]);
  useEffect(() => {
    if (!editId || !outlet) return;
    let live = true;
    supabase.from('expenses').select(EXPENSE_SELECT).eq('id', editId).eq('outlet_id', outlet.id).eq('status', 'active').maybeSingle().then(({ data: row }) => {
      if (!live) return;
      if (row && mayEdit(row as unknown as ExpenseRow)) setSheet({ row: row as unknown as ExpenseRow });
      else toast.show('Khoản này không sửa được: đã sửa, đã hủy hoặc ghi ở cơ sở khác');
      setSp((x) => { x.delete('sua'); return x; }, { replace: true });
    });
    return () => { live = false; };
  }, [editId, outlet?.id]);
  const nameOf = useMemo(() => Object.fromEntries((people || []).map((p) => [p.user_id, p.name])), [people]);

  const catById = useMemo(() => Object.fromEntries(cats.map((c) => [c.id, c])), [cats]);
  const groupOf = (r: ExpenseRow) => (r.category_id && catById[r.category_id]?.group_code) || 'van_hanh';
  const catLabel = (r: ExpenseRow) => {
    const c = r.category_id ? catById[r.category_id] : undefined;
    return c?.name || '';
  };
  /** Loại để vẽ khi xem một nhóm: Đầu tư gộp theo loại con */
  const typeOf = (r: ExpenseRow) => catLabel(r);

  if (!outlet) return null;

  const loaded = data?.rows || [];
  const replaced = new Set(data?.replaced || []);
  // Khoản đảo (status reversal) đi theo người ghi và nguồn của khoản gốc, để gốc và đảo luôn cùng lọt hoặc cùng bị lọc
  const origOf = new Map(loaded.map((r) => [r.id, r]));
  const pass = (r: ExpenseRow) => {
    const o = (r.status === 'reversal' && r.reversal_of && origOf.get(r.reversal_of)) || r;
    if (flt.by && o.created_by !== flt.by) return false;
    if (flt.src && o.source !== flt.src) return false;
    if (flt.cash && (flt.cash === 'till') !== !!o.in_till) return false;
    return true;
  };
  const fCount = (flt.by ? 1 : 0) + (flt.src ? 1 : 0) + (flt.cash ? 1 : 0) + (flt.gone ? 0 : 1);
  const all = fCount ? loaded.filter(pass) : loaded;
  const viewGroup = group;
  // Tổng theo nhóm: gồm cả bản gốc đã hủy và bản đảo (tự triệt tiêu), như báo cáo
  const sumBy = (keyFn: (r: ExpenseRow) => string, rows: ExpenseRow[]) => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(keyFn(r), (m.get(keyFn(r)) || 0) + r.amount_vnd));
    return m;
  };
  const inGroup = viewGroup ? all.filter((r) => groupOf(r) === viewGroup) : all;
  const parts = viewGroup
    ? [...sumBy(typeOf, inGroup).entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([id, value], i) => ({ id, value, color: GROUP_COLOR[viewGroup], opacity: SHADES[Math.min(i, SHADES.length - 1)] }))
    : GROUP_ORDER.map((g) => ({ id: g, value: sumBy(groupOf, all).get(g) || 0, color: GROUP_COLOR[g], opacity: '1' }));
  const total = parts.reduce((s, p) => s + p.value, 0);
  // Danh sách: chỉ khoản đang có hiệu lực và khoản đã hủy (không hiện dòng đảo)
  // Khoản đã sửa, đã hủy mặc định vẫn hiện (gạch ngang); tắt trong bộ lọc khi muốn gọn
  const list = all.filter((r) => (r.status === 'active' || (flt.gone && r.status === 'reversed')) && (!listGroup || groupOf(r) === listGroup));
  const shown = showAll ? list : list.slice(0, 40);
  const byDay = new Map<string, ExpenseRow[]>();
  shown.forEach((r) => byDay.set(r.spent_on, [...(byDay.get(r.spent_on) || []), r]));
  const today = vnToday();

  const tag = (r: ExpenseRow) => {
    if (r.status === 'reversed') {
      const k = goneKind(r, replaced.has(r.id));
      // 0191: khoản đã chuyển đi vẫn hiện gạch ngang, ghi rõ sang đâu
      return (
        <span className={`badge ${k === 'moved' ? 'info' : 'muted'}`} style={{ paddingRight: 5, gap: 2 }}>
          {k === 'moved' ? (r.move?.to ? `Đã chuyển sang ${r.move.to}` : 'Đã chuyển cơ sở') : k === 'edited' ? 'đã sửa' : 'đã hủy'}
          <Icon name="chev" size={13} sw={2.4} />
        </span>
      );
    }
    if (r.source === 'import') return <span className="badge warn">Từ file cũ</span>;
    if (r.source === 'purchase') return <span className="badge ok">Từ phiếu nhập</span>;
    if (r.purchase_id) return <span className="badge ok">Đã cộng kho</span>;
    const g = groupOf(r);
    if (g === 'nguyen_lieu' || g === 'vat_tu') return <span className="badge info">Chỉ ghi tiền</span>;
    return null;
  };

  function done(msg: string) {
    setSheet(null);
    toast.show(msg);
    bump();
    if (openNew) nav('/chi-phi', { replace: true });
  }

  return (
    <div className="screen">
      <Header
        title="Chi phí"
        sub={outlet.name}
        right={
          <div className="row" style={{ gap: 2 }}>
            <button className="txt-btn" aria-label="Thêm khoản chi" onClick={() => setSheet({ row: null })}>
              <Icon name="plus" size={20} sw={2.2} /> Thêm
            </button>
            <button className={`icon-btn flt-btn ${fCount ? 'on' : ''}`} aria-label={fCount ? `Lọc, đang có ${fCount} điều kiện` : 'Lọc chi phí'} onClick={() => setFltOpen(true)}>
              <Icon name="filter" size={20} sw={2} />
              {fCount > 0 && <em>{fCount}</em>}
            </button>
          </div>
        }
      />
      <main className="main">
        {fCount > 0 && (
          <div className="chips wrap flt-on">
            {flt.by && <button className="chip sm" onClick={() => setFlt({ ...flt, by: null })}>Người ghi: {nameOf[flt.by] || '…'} <Icon name="x" size={14} sw={2.2} /></button>}
            {flt.src && <button className="chip sm" onClick={() => setFlt({ ...flt, src: null })}>{SRC_NAME[flt.src]} <Icon name="x" size={14} sw={2.2} /></button>}
            {flt.cash && <button className="chip sm" onClick={() => setFlt({ ...flt, cash: null })}>{flt.cash === 'till' ? 'Tiền két' : 'Không lấy từ két'} <Icon name="x" size={14} sw={2.2} /></button>}
            {!flt.gone && <button className="chip sm" onClick={() => setFlt({ ...flt, gone: true })}>Ẩn khoản đã sửa, đã hủy <Icon name="x" size={14} sw={2.2} /></button>}
          </div>
        )}
        {/* Nhân viên: Ngày, Tuần (lùi được về các kỳ trước); Tháng và Toàn bộ chỉ chủ cơ sở (Tùng 17/11) */}
        <div className="chips fit4" style={canManage ? undefined : { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          {(
            [
              ['day', 'Ngày'],
              ['week', 'Tuần'],
              ...(canManage ? [['month', 'Tháng'], ['all', 'Toàn bộ']] : [])
            ] as [Range, string][]
          ).map(([k, l]) => (
            <button key={k} className={`chip ${range === k ? 'on' : ''}`} onClick={() => { setRange(k); setCust(null); setOff(0); setShowAll(false); }}>
              {l}
            </button>
          ))}
        </div>
        {range === 'all' && (
          <>
            <DateRange from={custOn ? cust!.f : firstDay || vnToday()} to={custOn ? cust!.t : lastDay || vnToday()} max={vnToday()} onChange={(f, t) => setCust({ f, t })} />
            {custOn && <button className="btn quiet sm" style={{ alignSelf: 'flex-start', marginTop: -6 }} onClick={() => setCust(null)}>Đặt lại: xem toàn bộ</button>}
          </>
        )}
        {range !== 'all' && (
          <div className="row between" style={{ marginTop: -6 }}>
            <button className="icon-btn" aria-label="Kỳ trước" onClick={() => setOff(off - 1)}><Icon name="back" size={20} sw={2} /></button>
            <span className="strong">{label}</span>
            <button className="icon-btn" aria-label="Kỳ sau" disabled={off >= 0} style={off >= 0 ? { opacity: 0.3 } : undefined} onClick={() => setOff(off + 1)}><Icon name="chev" size={20} sw={2} /></button>
          </div>
        )}

        {loading && !data ? (
          <Loading />
        ) : loaded.length > 0 && all.length === 0 ? (
          <Empty icon="filter" title="Không có khoản chi nào khớp bộ lọc" text="Kỳ này có khoản chi, nhưng không khoản nào khớp điều kiện đang lọc.">
            <button className="btn secondary" onClick={() => setFlt(NO_FILTER)}>Bỏ lọc</button>
          </Empty>
        ) : all.length === 0 ? (
          <Empty icon="coin" title={range === 'day' ? 'Ngày này chưa có khoản chi nào' : 'Kỳ này chưa có khoản chi nào'}
            text="Ghi tiền mua nguyên liệu, ly, tiền mặt bằng, lương… để báo cáo tính đúng lãi lỗ. Nhập kho có ghi giá thì app tự thêm vào đây.">
            <button className="btn lg" onClick={() => setSheet({ row: null })}><Icon name="plus" size={22} sw={2} /> Thêm khoản chi</button>
            <Link to="/kho/nhap" className="small strong" style={{ textDecoration: 'none' }}>Hoặc nhập hàng vào kho →</Link>
          </Empty>
        ) : (
          <>
            <section className="card">
              <div className="row between" style={{ gap: 8 }}>
                <span className="h2" style={{ margin: 0 }}>{viewGroup ? `${GROUP_NAME[viewGroup]} · theo loại` : 'Chi theo nhóm'}{flt.by && <span className="xs muted" style={{ fontWeight: 400 }}> · {nameOf[flt.by]} ghi</span>}</span>
                <Link className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', minHeight: 32, display: 'flex', alignItems: 'center', gap: 2 }}
                  to={`/chi-phi/chi-tiet?${new URLSearchParams({
                    ...(range !== 'all' || custOn ? { tu: from, den: addDays(to, -1) } : {}),
                    nhan: range === 'all' && !custOn ? 'Toàn bộ' : label,
                    ...(viewGroup ? { nhom: viewGroup } : {})
                  }).toString()}`}>
                  Chi tiết <Icon name="chev" size={16} sw={2.2} />
                </Link>
              </div>
              <div className="row" style={{ gap: 12, alignItems: 'center' }}>
                <Donut parts={parts.map((p) => ({ ...p, color: p.opacity === '1' ? p.color : `color-mix(in srgb, ${p.color} ${Math.round(Number(p.opacity) * 100)}%, white)` }))} total={total} caption={viewGroup ? GROUP_NAME[viewGroup] : 'Tổng chi'} />
                <div className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  {parts.map((p) => (
                    <button key={p.id} type="button" className="row" disabled={!!viewGroup}
                      style={{ border: 0, background: 'transparent', padding: '6px 0', cursor: viewGroup ? 'default' : 'pointer', fontSize: 14, gap: 8, color: 'var(--ink)' }}
                      onClick={() => !viewGroup && setGroup(p.id)}>
                      <span className="sw" style={{ width: 10, height: 10, borderRadius: 3, flexShrink: 0, background: p.opacity === '1' ? p.color : `color-mix(in srgb, ${p.color} ${Math.round(Number(p.opacity) * 100)}%, white)` }} />
                      <span className="grow" style={{ textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{viewGroup ? p.id : GROUP_NAME[p.id]}</span>
                      <span className="xs muted">{total ? Math.round((p.value / total) * 100) : 0}%</span>
                      <span className="num strong" style={{ minWidth: 48, textAlign: 'right' }}>{vndShort(p.value)}</span>
                    </button>
                  ))}
                </div>
              </div>
              {!viewGroup && <p className="xs muted">Bấm một nhóm để xem chi tiết theo loại. Đầu tư thiết bị không trừ vào lãi tháng, chỉ trừ ở báo cáo Toàn bộ.</p>}
              {group && <button className="btn quiet" style={{ alignSelf: 'flex-start' }} onClick={() => setGroup(null)}><Icon name="back" size={16} sw={2} /> Cả 4 nhóm</button>}
            </section>

            <section className="card tight">
              <div className="row between" style={{ padding: '12px 0 2px' }}>
                <span className="h2">Lịch sử chi</span>
              </div>
              <div className="chips" style={{ gap: 6 }}>
                <button className={`chip ${!listGroup ? 'on' : ''}`} style={{ minHeight: 32, fontSize: 13 }} onClick={() => setListGroup(null)}>Tất cả</button>
                {GROUP_ORDER.map((g) => (
                  <button key={g} className={`chip ${listGroup === g ? 'on' : ''}`} style={{ minHeight: 32, fontSize: 13 }} onClick={() => setListGroup(listGroup === g ? null : g)}>{GROUP_NAME[g]}</button>
                ))}
              </div>
              {list.length === 0 && <p className="small muted" style={{ padding: '12px 0' }}>{listGroup ? 'Nhóm này chưa có khoản chi nào trong kỳ.' : 'Kỳ này chỉ có khoản đã sửa hoặc đã hủy. Bật "Hiện khoản đã sửa, đã hủy" trong bộ lọc để xem.'}</p>}
              {[...byDay.entries()].map(([d, rows]) => (
                <div key={d}>
                  <div className="row between xs muted strong" style={{ padding: '10px 0 2px', textTransform: 'uppercase', letterSpacing: '.04em' }}>
                    <span>{d === today ? `Hôm nay · ${ddmm(d)}` : d === '2026-10-01' && rows.some((r) => r.source === 'import') ? `${ddmm(d)} · từ file Excel` : ddmm(d)}</span>
                    <span className="num">{vnd(rows.filter((r) => r.status === 'active').reduce((s, r) => s + r.amount_vnd, 0))}</span>
                  </div>
                  {rows.map((r) => {
                    const past = r.status === 'reversed';
                    const gone = !past && !mayEdit(r);
                    return (
                      <button key={r.id} type="button" className="list-row" disabled={gone}
                        style={{ border: 0, borderBottom: '1px solid var(--border)', background: 'transparent', width: '100%', textAlign: 'left', cursor: gone ? 'default' : 'pointer', opacity: 1, color: 'var(--ink)' }}
                        onClick={() => (past ? setOld(r) : setSheet({ row: r }))}>
                        <span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: GROUP_COLOR[groupOf(r)], flexShrink: 0 }} />
                        <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, gap: 2 }}>
                          <span className="strong" style={r.status !== 'active' ? { textDecoration: 'line-through', color: 'var(--ink-muted)' } : undefined}>{r.item_name || catLabel(r)}</span>
                          <span className="xs muted row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <span>{catLabel(r)}{r.qty && r.purchase_id ? ` · ${r.qty}` : ''}{r.source !== 'import' && r.created_by && nameOf[r.created_by] ? ` · ${nameOf[r.created_by]}${r.status === 'active' && r.move?.from && r.move.by ? ` ghi, ${r.move.by} chuyển` : ''}` : ''}</span>
                            {r.status === 'active' && r.move?.from && <span className="badge info">Từ {r.move.from}</span>}
                            {tag(r)}
                            {r.status === 'active' && r.in_till && <span className="badge ok">Tiền két{r.move?.till ? ` ${r.move.till}` : ''}</span>}
                            {r.status === 'active' && r.fund_place && <span className="badge">{r.fund_place === 'bank' ? 'Tài khoản quỹ' : 'Tiền mặt quỹ'}{r.fund_skip ? ' · không trừ' : ''}</span>}
                          </span>
                        </span>
                        <strong className="num" style={r.status !== 'active' ? { textDecoration: 'line-through', color: 'var(--ink-muted)' } : undefined}>{vnd(r.amount_vnd)}</strong>
                      </button>
                    );
                  })}
                </div>
              ))}
              {list.length > shown.length && (
                <button className="btn quiet block" onClick={() => setShowAll(true)}>Xem thêm {list.length - shown.length} khoản</button>
              )}
            </section>
            <p className="xs muted">{canManage ? 'Bấm một khoản để sửa hoặc hủy.' : 'Bấm khoản bạn ghi trong 7 ngày gần đây để sửa hoặc hủy. Khoản khác thì nhờ chủ cơ sở.'} Bấm khoản "đã sửa", "đã hủy" để xem đã đổi gì. Khoản "Từ file cũ" chép từ file Excel và Knote trước khi dùng app.</p>
          </>
        )}
      </main>
      <Nav />
      {sheet && cats.length > 0 && (
        <ExpenseSheet cats={cats} usedNames={data?.names || []} existing={sheet.row}
          recorder={sheet.row && sheet.row.source !== 'import' && sheet.row.created_by ? nameOf[sheet.row.created_by] : undefined}
          onClose={() => { setSheet(null); if (openNew) nav('/chi-phi', { replace: true }); }} onDone={done} />
      )}
      {old && (
        <ExpenseHistory row={old} cats={catById} nameOf={nameOf} mayEdit={(r) => r.outlet_id === outlet.id && mayEdit(r)}
          onClose={() => setOld(null)} onEdit={(r) => { setOld(null); setSheet({ row: r }); }} />
      )}
      {fltOpen && <FilterSheet value={flt} people={people || []} onClose={() => setFltOpen(false)} onApply={(v) => { setFlt(v); setGroup(null); setFltOpen(false); setShowAll(false); }} />}
      {toast.node}
    </div>
  );
}

/** cash (0177, NT06): Nguồn tiền, till = khoản đang trừ két, outside = không lấy từ két */
type Filter = { by: string | null; src: 'manual' | 'purchase' | null; cash?: 'till' | 'outside' | null; gone: boolean };
const NO_FILTER: Filter = { by: null, src: null, cash: null, gone: true };
const SRC_NAME: Record<string, string> = { manual: 'Ghi tay', purchase: 'Từ nhập kho' };

/** Bảng lọc chi phí (CP02). Chọn xong bấm Áp dụng; Đặt lại về không lọc. */
function FilterSheet({ value, people, onClose, onApply }: { value: Filter; people: { user_id: string; name: string }[]; onClose: () => void; onApply: (v: Filter) => void }) {
  const [v, setV] = useState<Filter>(value);
  const opt = (on: boolean, label: string, click: () => void, key?: string) => (
    <button key={key ?? label} type="button" className={`chip sm ${on ? 'on' : ''}`} aria-pressed={on} onClick={click}>{label}</button>
  );
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-labelledby="flt-t">
        <div className="row between">
          <h2 id="flt-t" className="h2" style={{ margin: 0 }}>Lọc chi phí</h2>
          <button className="btn quiet" onClick={() => setV(NO_FILTER)}>Đặt lại</button>
        </div>
        <div className="flt-sec">
          <span className="label strong small">Người ghi</span>
          <div className="chips wrap">
            {opt(!v.by, 'Tất cả', () => setV({ ...v, by: null }))}
            {people.map((p) => opt(v.by === p.user_id, p.name, () => setV({ ...v, by: p.user_id }), p.user_id))}
          </div>
        </div>
        <div className="flt-sec">
          <span className="label strong small">Nguồn</span>
          <div className="chips wrap">
            {opt(!v.src, 'Tất cả', () => setV({ ...v, src: null }))}
            {opt(v.src === 'manual', SRC_NAME.manual, () => setV({ ...v, src: 'manual' }))}
            {opt(v.src === 'purchase', SRC_NAME.purchase, () => setV({ ...v, src: 'purchase' }))}
          </div>
        </div>
        <div className="flt-sec">
          <span className="label strong small">Nguồn tiền</span>
          <div className="chips wrap">
            {opt(!v.cash, 'Tất cả', () => setV({ ...v, cash: null }))}
            {opt(v.cash === 'till', 'Tiền két', () => setV({ ...v, cash: 'till' }))}
            {opt(v.cash === 'outside', 'Không lấy từ két', () => setV({ ...v, cash: 'outside' }))}
          </div>
        </div>
        <div className="row between small" style={{ minHeight: 40 }}>
          <span id="flt-gone">Hiện khoản đã sửa, đã hủy</span>
          <button type="button" role="switch" aria-checked={v.gone} aria-labelledby="flt-gone" className={`switch ${v.gone ? 'on' : ''}`} onClick={() => setV({ ...v, gone: !v.gone })} />
        </div>
        <button className="btn block" onClick={() => onApply(v)}>Áp dụng</button>
      </div>
    </>
  );
}
