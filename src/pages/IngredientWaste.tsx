import { useMemo, useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad, fetchStock } from '../lib/data';
import { ddmm, num, unitLabel, vnd, vnToday } from '../lib/format';
import { addDays } from '../lib/period';
import { Empty, Header, Icon, Loading, Nav, useToast } from '../components/ui';
import { ING_REASONS, damageReasonLabel, reasonLabel, useNote } from '../components/DamageStep';

const GRPS: [string, string][] = [['all', 'Tất cả'], ['main', 'Nguyên liệu chính'], ['additive', 'Phụ liệu'], ['made', 'Bán thành phẩm']];
type Pick = { id: string; cooked: boolean; val: string; mode: 'base' | 'big' | 'piece'; reason: string | null; note: string };
type Rec = { id: string; business_date: string; reason_code: string; note: string | null; total_vnd: number; status: string; reversal_reason: string | null;
  day_end_id: string | null; waste_record_lines: { ingredient_id: string; qty: number; amount_vnd: number; reason_code: string | null; cooked: boolean; note: string | null }[] };

/** Lý do và ô chi tiết của một nguyên liệu đang chọn (Z16 bản 2: lý do theo dòng, chi tiết tùy chọn) */
function PickReason({ p, name, onChange }: { p: Pick; name: string; onChange: (p: Pick) => void }) {
  const [btn, body] = useNote(p.note, (v) => onChange({ ...p, note: v }), name);
  return (
    <>
      <div className="dm-chips" role="radiogroup" aria-label={`Lý do hủy ${name}`}>
        {ING_REASONS.map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={p.reason === k} className={p.reason === k ? 'on' : ''}
            onClick={() => onChange({ ...p, reason: k })}>{l}</button>
        ))}
        {btn}
      </div>
      {body}
    </>
  );
}

/**
 * Hủy nguyên liệu (Tùng 06/12; chia Đã nấu · Gốc theo Z16 bản 2, 07/12). Mọi thành viên cơ sở ghi được.
 * Mỗi nguyên liệu chọn lý do riêng (Quá hạn, Hỏng, Đổ/rơi), ghi chú tùy chọn.
 * Gốc: nhập theo g (ml), kg (lít) hoặc quả. Đã nấu: nhập gam đã nấu, kho trừ tạm 1 g nấu = 1 g gốc (0077).
 * Tiền hủy theo giá chuẩn ngày hủy, tính vào mục Hao hụt của báo cáo lãi ròng.
 */
export default function IngredientWaste() {
  const { outlet, catalog, canManage, bump } = useApp();
  const toast = useToast();
  const today = vnToday();
  const [date, setDate] = useState(today);
  const [tab, setTab] = useState<'cooked' | 'raw'>('cooked');
  const [picks, setPicks] = useState<Pick[]>([]);
  const [grp, setGrp] = useState('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; why: string } | null>(null);
  const [ver, setVer] = useState(0);

  const { data: stock } = useLoad((oid) => fetchStock(oid), [ver]);
  const { data: recs, loading } = useLoad(async (oid) => {
    const { data, error } = await supabase.from('waste_records')
      .select('id,business_date,reason_code,note,total_vnd,status,reversal_reason,day_end_id,waste_record_lines(ingredient_id,qty,amount_vnd,reason_code,cooked,note)')
      .eq('outlet_id', oid).gte('business_date', addDays(today, -6)).order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as Rec[];
  }, [ver]);

  const ings = useMemo(() => (catalog?.ingredients || []).filter((i) => ['main', 'additive', 'made'].includes(i.grp)), [catalog]);
  const byId = useMemo(() => Object.fromEntries(ings.map((i) => [i.id, i])), [ings]);
  const onHand = useMemo(() => Object.fromEntries((stock || []).map((s) => [s.ingredient_id, Number(s.qty_on_hand)])), [stock]);
  if (!outlet) return null;

  const cooked = tab === 'cooked';
  const big = (u: string) => (u === 'g' ? 'kg' : u === 'ml' ? 'lít' : null);
  const toBase = (p: Pick) => {
    const v = Number(p.val.replace(',', '.'));
    const i = byId[p.id];
    if (!i || !(v > 0)) return 0;
    return p.mode === 'big' ? v * 1000 : p.mode === 'piece' ? v * Number(i.piece_g || 0) : v;
  };
  const same = (a: Pick, b: Pick) => a.id === b.id && a.cooked === b.cooked;
  const upd = (p: Pick) => setPicks(picks.map((x) => (same(x, p) ? p : x)));
  const shown = picks.filter((p) => p.cooked === cooked);
  const nCooked = picks.filter((p) => p.cooked).length;
  const list = ings.filter((i) => (grp === 'all' || i.grp === grp) && !shown.some((p) => p.id === i.id)
    && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase())));
  const why = !picks.length ? 'Chọn nguyên liệu cần hủy' : !picks.every((p) => toBase(p) > 0) ? 'Nhập lượng hủy cho từng nguyên liệu'
    : picks.some((p) => !p.reason) ? `Chọn lý do cho ${picks.filter((p) => !p.reason).length} nguyên liệu` : null;
  const ready = !why;

  async function save() {
    if (!ready || busy) return;
    setErr(null);
    setBusy(true);
    const { data, error } = await supabase.rpc('fn_post_ingredient_waste', {
      p: { outlet_id: outlet!.id, client_id: crypto.randomUUID(), business_date: date,
           lines: picks.map((p) => ({ ingredient_id: p.id, qty: Math.round(toBase(p) * 1000) / 1000, reason_code: p.reason, cooked: p.cooked, note: p.note.trim() || null })) }
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    toast.show(`Đã ghi hủy ${picks.length} nguyên liệu · ${vnd((data as any)?.total_vnd || 0)}, đã trừ kho`);
    setPicks([]); setDate(today);
    setVer((v) => v + 1);
    bump();
  }
  async function reverse() {
    if (!undo || !undo.why.trim()) return;
    setErr(null);
    const { error } = await supabase.rpc('fn_reverse_ingredient_waste', { p_id: undo.id, p_reason: undo.why.trim() });
    if (error) return setErr(errorText(error));
    toast.show('Đã hoàn tác phiếu hủy, kho đã cộng lại');
    setUndo(null);
    setVer((v) => v + 1);
    bump();
  }

  return (
    <div className="screen">
      <Header title="Hủy nguyên liệu" sub={outlet.name} back="/kho" />
      <main className="main">
        {!catalog ? <Loading /> : (
          <>
            <div className="seg dm-tabs" role="tablist" aria-label="Loại nguyên liệu hủy">
              {([['cooked', 'Đã nấu', nCooked], ['raw', 'Gốc', picks.length - nCooked]] as const).map(([k, l, n]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                  {l}{n > 0 && <span className="dm-badge">{n}</span>}
                </button>
              ))}
            </div>
            <section className="card" style={{ gap: 10 }}>
              <span className="h2" style={{ margin: 0 }}>{cooked ? 'Nguyên liệu đã nấu' : 'Nguyên liệu gốc'}</span>
              {shown.length === 0 && <span className="small muted">{cooked
                ? 'Chọn ở danh sách bên dưới rồi nhập số gam đã nấu. Kho trừ theo gam gốc, tạm tính 1 g nấu = 1 g gốc.'
                : 'Chọn ở danh sách bên dưới. Hạt, đậu, trái cây, bột, đường chưa nấu đều ghi ở đây.'}</span>}
              {shown.map((p) => {
                const i = byId[p.id];
                const b = big(i.unit);
                const modes: [Pick['mode'], string][] = [['base', unitLabel(i.unit)], ...(b ? [['big', b] as [Pick['mode'], string]] : []),
                  ...(i.piece_g && !p.cooked ? [['piece', 'quả'] as [Pick['mode'], string]] : [])];
                const base = toBase(p);
                return (
                  <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
                    <div className="row between">
                      <span className="strong">{i.name}{p.cooked ? ' (đã nấu)' : ''}</span>
                      <button type="button" className="icon-btn" aria-label={`Bỏ ${i.name}`} onClick={() => setPicks(picks.filter((x) => !same(x, p)))}><Icon name="x" size={18} /></button>
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      <input className="input" inputMode="decimal" aria-label={`Lượng hủy ${i.name}`} placeholder="0" value={p.val} style={{ width: 110 }}
                        onChange={(e) => upd({ ...p, val: e.target.value.replace(/[^\d.,]/g, '') })} />
                      <div className="seg3 outline" role="radiogroup" aria-label="Đơn vị" style={{ flex: 1 }}>
                        {modes.map(([m, l]) => (
                          <button key={m} type="button" role="radio" aria-checked={p.mode === m} className={p.mode === m ? 'on' : ''} style={{ minHeight: 40 }}
                            onClick={() => upd({ ...p, mode: m })}>{l}</button>
                        ))}
                      </div>
                    </div>
                    <PickReason p={p} name={i.name} onChange={upd} />
                    <span className="xs muted">
                      {base > 0 && p.mode !== 'base' ? `= ${num(base, 1)} ${unitLabel(i.unit)} · ` : ''}{p.cooked ? 'Trừ kho như gam gốc · ' : ''}Kho đang có {num(onHand[p.id] ?? 0, 1)} {unitLabel(i.unit)}
                      {base > (onHand[p.id] ?? 0) ? ' · hủy nhiều hơn số trong kho, kho sẽ âm' : ''}
                    </span>
                  </div>
                );
              })}

              <div className="row between">
                <span className="small strong">Ngày hủy</span>
                <input className="input" type="date" value={date} min={addDays(today, -6)} max={today} style={{ width: 160 }}
                  onChange={(e) => setDate(e.target.value || today)} />
              </div>
              {err && <p role="alert" className="err" style={{ margin: 0 }}>{err}</p>}
              <button className="btn lg block" disabled={!ready || busy} onClick={save}>
                {busy ? 'Đang ghi…' : why || `Ghi hủy ${picks.length} nguyên liệu`}
              </button>
            </section>

            <section className="card tight">
              <div style={{ padding: '12px 0 6px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input className="input" placeholder="Tìm nguyên liệu" value={q} onChange={(e) => setQ(e.target.value)} />
                <div className="chips">
                  {GRPS.map(([k, l]) => <button key={k} type="button" className={`chip ${grp === k ? 'on' : ''}`} aria-pressed={grp === k} onClick={() => setGrp(k)}>{l}</button>)}
                </div>
              </div>
              {list.map((i) => (
                <button key={i.id} type="button" className="list-row" onClick={() => setPicks([...picks, { id: i.id, cooked, val: '', reason: null, note: '',
                  mode: cooked ? 'base' : i.piece_g ? 'piece' : big(i.unit) && i.purchase_factor >= 1000 ? 'big' : 'base' }])}
                  style={{ border: 0, borderTop: '1px solid var(--border)', background: 'transparent', width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span>{i.name}</span>
                    <span className="xs muted">Kho {num(onHand[i.id] ?? 0, 1)} {unitLabel(i.unit)}</span>
                  </span>
                  <span className="small strong" style={{ color: 'var(--ink-brand)' }}>+ Chọn</span>
                </button>
              ))}
              {!list.length && <p className="small muted" style={{ padding: '8px 0 12px' }}>Không có nguyên liệu nào khớp.</p>}
            </section>

            <span className="h2">Phiếu hủy 7 ngày gần nhất</span>
            {loading && !recs ? <Loading /> : !recs?.length ? (
              <Empty icon="trash" title="Chưa có phiếu hủy nào" text="Nguyên liệu hỏng thì ghi ở trên để kho và báo cáo lãi đúng." />
            ) : (
              <section className="card tight">
                {recs.map((r) => {
                  // Phiếu ghi ở bước Hàng hỏng của cuối ngày (0074): hoàn tác bằng Ghi cuối ngày
                  const canUndo = !r.day_end_id && r.status === 'active' && (canManage || r.business_date >= addDays(today, -6));
                  const all = catalog?.ingredientById || {};
                  return (
                    <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: r.status === 'active' ? 1 : 0.55 }}>
                      <div className="row between">
                        <span className="strong">{ddmm(r.business_date)} · {r.day_end_id ? 'Ghi cuối ngày' : r.waste_record_lines.every((l) => l.reason_code) ? 'Hủy nguyên liệu' : reasonLabel(r.reason_code)}{r.status !== 'active' ? ' · đã hoàn tác' : ''}</span>
                        <span className="num strong">{vnd(r.total_vnd)}</span>
                      </div>
                      <span className="xs muted" style={{ display: 'block' }}>
                        {r.waste_record_lines.map((l) => `${all[l.ingredient_id]?.name || 'Nguyên liệu'}${l.cooked ? ' đã nấu' : ''} ${num(Number(l.qty), 1)} ${unitLabel(all[l.ingredient_id]?.unit || 'g')}${l.reason_code ? ` (${damageReasonLabel(l.reason_code).toLowerCase()}${l.note ? `: ${l.note}` : ''})` : ''}`).join(' · ')}
                        {r.note && !r.day_end_id ? ` · ${r.note}` : ''}{r.day_end_id && r.status === 'active' ? ' · sửa, hoàn tác ở Ghi cuối ngày' : ''}{r.reversal_reason ? ` · lý do hoàn tác: ${r.reversal_reason}` : ''}
                      </span>
                      {canUndo && (undo?.id === r.id ? (
                        <div className="row" style={{ gap: 8, marginTop: 8 }}>
                          <input className="input" autoFocus placeholder="Lý do hoàn tác" value={undo.why} onChange={(e) => setUndo({ id: r.id, why: e.target.value })} style={{ flex: 1 }} />
                          <button className="btn sm" disabled={!undo.why.trim()} onClick={reverse}>Hoàn tác</button>
                          <button className="btn quiet sm" onClick={() => setUndo(null)}>Thôi</button>
                        </div>
                      ) : (
                        <button className="btn quiet sm" style={{ marginTop: 4, paddingLeft: 0 }} onClick={() => setUndo({ id: r.id, why: '' })}>Hoàn tác phiếu này</button>
                      ))}
                    </div>
                  );
                })}
              </section>
            )}
            <p className="xs muted">Tiền hủy tính theo giá chuẩn ngày hủy, nằm ở mục Hao hụt của báo cáo lãi ròng. Chai, ly đã pha mà hủy thì ghi ở Ghi cuối ngày.</p>
          </>
        )}
      </main>
      <Nav />
      {toast.node}
    </div>
  );
}
