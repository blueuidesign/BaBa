import { useMemo, useState } from 'react';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { useLoad, fetchStock } from '../lib/data';
import { ddmm, num, unitLabel, vnd, vnToday } from '../lib/format';
import { addDays } from '../lib/period';
import { Empty, Header, Icon, Loading, Nav, useToast } from '../components/ui';
import { damageReasonLabel } from '../components/DamageStep';

/** Lý do hủy nguyên liệu (0071). Mã khớp check constraint của waste_records. */
export const WASTE_REASONS: [string, string][] = [
  ['heo_dap', 'Héo, dập'], ['thoi_hong', 'Thối, hỏng'], ['moc', 'Mốc'], ['mot_sau', 'Mọt, sâu'],
  ['am', 'Ẩm'], ['qua_han', 'Quá hạn'], ['roi_vai', 'Đổ, rơi vãi'], ['khac', 'Khác']
];
export const reasonLabel = (c: string) => WASTE_REASONS.find(([k]) => k === c)?.[1] || c;
const GRPS: [string, string][] = [['all', 'Tất cả'], ['main', 'Nguyên liệu chính'], ['additive', 'Phụ liệu'], ['made', 'Bán thành phẩm']];
type Pick = { id: string; val: string; mode: 'base' | 'big' | 'piece' };
type Rec = { id: string; business_date: string; reason_code: string; note: string | null; total_vnd: number; status: string; reversal_reason: string | null;
  day_end_id: string | null; waste_record_lines: { ingredient_id: string; qty: number; amount_vnd: number; reason_code: string | null }[] };

/**
 * Hủy nguyên liệu (Tùng 06/12): hạt, nguyên liệu tươi, phụ liệu hỏng. Mọi thành viên cơ sở ghi được, bắt buộc lý do.
 * Trừ kho theo lượng hủy; tiền hủy theo giá chuẩn ngày hủy, tính vào mục Hao hụt của báo cáo lãi ròng.
 * Nhập theo g (ml), kg (lít) hoặc quả (nguyên liệu có số gam một quả); lưu theo đơn vị kho.
 */
export default function IngredientWaste() {
  const { outlet, catalog, canManage, bump } = useApp();
  const toast = useToast();
  const today = vnToday();
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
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
      .select('id,business_date,reason_code,note,total_vnd,status,reversal_reason,day_end_id,waste_record_lines(ingredient_id,qty,amount_vnd,reason_code)')
      .eq('outlet_id', oid).gte('business_date', addDays(today, -6)).order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as Rec[];
  }, [ver]);

  const ings = useMemo(() => (catalog?.ingredients || []).filter((i) => ['main', 'additive', 'made'].includes(i.grp)), [catalog]);
  const byId = useMemo(() => Object.fromEntries(ings.map((i) => [i.id, i])), [ings]);
  const onHand = useMemo(() => Object.fromEntries((stock || []).map((s) => [s.ingredient_id, Number(s.qty_on_hand)])), [stock]);
  if (!outlet) return null;

  const big = (u: string) => (u === 'g' ? 'kg' : u === 'ml' ? 'lít' : null);
  const toBase = (p: Pick) => {
    const v = Number(p.val.replace(',', '.'));
    const i = byId[p.id];
    if (!i || !(v > 0)) return 0;
    return p.mode === 'big' ? v * 1000 : p.mode === 'piece' ? v * Number(i.piece_g || 0) : v;
  };
  const list = ings.filter((i) => (grp === 'all' || i.grp === grp) && !picks.some((p) => p.id === i.id)
    && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase())));
  const ready = picks.length > 0 && picks.every((p) => toBase(p) > 0) && !!reason && (reason !== 'khac' || note.trim());
  const why = !picks.length ? 'Chọn nguyên liệu cần hủy' : !picks.every((p) => toBase(p) > 0) ? 'Nhập lượng hủy cho từng nguyên liệu'
    : !reason ? 'Chọn lý do hủy' : reason === 'khac' && !note.trim() ? 'Ghi rõ lý do khác' : null;

  async function save() {
    if (!ready || busy) return;
    setErr(null);
    setBusy(true);
    const { data, error } = await supabase.rpc('fn_post_ingredient_waste', {
      p: { outlet_id: outlet!.id, client_id: crypto.randomUUID(), business_date: date, reason_code: reason, note: note.trim() || null,
           lines: picks.map((p) => ({ ingredient_id: p.id, qty: Math.round(toBase(p) * 1000) / 1000 })) }
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    toast.show(`Đã ghi hủy ${picks.length} nguyên liệu · ${vnd((data as any)?.total_vnd || 0)}, đã trừ kho`);
    setPicks([]); setReason(null); setNote(''); setDate(today);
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
            <section className="card" style={{ gap: 10 }}>
              <span className="h2" style={{ margin: 0 }}>Nguyên liệu hủy</span>
              {picks.length === 0 && <span className="small muted">Chọn ở danh sách bên dưới. Hạt, nguyên liệu tươi, phụ liệu đều ghi ở đây.</span>}
              {picks.map((p) => {
                const i = byId[p.id];
                const b = big(i.unit);
                const modes: [Pick['mode'], string][] = [['base', unitLabel(i.unit)], ...(b ? [['big', b] as [Pick['mode'], string]] : []), ...(i.piece_g ? [['piece', 'quả'] as [Pick['mode'], string]] : [])];
                const base = toBase(p);
                return (
                  <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
                    <div className="row between">
                      <span className="strong">{i.name}</span>
                      <button type="button" className="icon-btn" aria-label={`Bỏ ${i.name}`} onClick={() => setPicks(picks.filter((x) => x.id !== p.id))}><Icon name="x" size={18} /></button>
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      <input className="input" inputMode="decimal" aria-label={`Lượng hủy ${i.name}`} placeholder="0" value={p.val} style={{ width: 110 }}
                        onChange={(e) => setPicks(picks.map((x) => (x.id === p.id ? { ...x, val: e.target.value.replace(/[^\d.,]/g, '') } : x)))} />
                      <div className="seg3 outline" role="radiogroup" aria-label="Đơn vị" style={{ flex: 1 }}>
                        {modes.map(([m, l]) => (
                          <button key={m} type="button" role="radio" aria-checked={p.mode === m} className={p.mode === m ? 'on' : ''} style={{ minHeight: 40 }}
                            onClick={() => setPicks(picks.map((x) => (x.id === p.id ? { ...x, mode: m } : x)))}>{l}</button>
                        ))}
                      </div>
                    </div>
                    <span className="xs muted">
                      {base > 0 && p.mode !== 'base' ? `= ${num(base, 1)} ${unitLabel(i.unit)} · ` : ''}Kho đang có {num(onHand[p.id] ?? 0, 1)} {unitLabel(i.unit)}
                      {base > (onHand[p.id] ?? 0) ? ' · hủy nhiều hơn số trong kho, kho sẽ âm' : ''}
                    </span>
                  </div>
                );
              })}

              <span className="small strong">Lý do</span>
              <div className="chips wrap" role="radiogroup" aria-label="Lý do hủy">
                {WASTE_REASONS.map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={reason === k} className={`chip ${reason === k ? 'on' : ''}`} onClick={() => setReason(k)}>{l}</button>
                ))}
              </div>
              <input className="input" placeholder={reason === 'khac' ? 'Ghi rõ lý do (bắt buộc)' : 'Ghi chú (không bắt buộc)'} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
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
                <button key={i.id} type="button" className="list-row" onClick={() => setPicks([...picks, { id: i.id, val: '', mode: i.piece_g ? 'piece' : big(i.unit) && i.purchase_factor >= 1000 ? 'big' : 'base' }])}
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
                        <span className="strong">{ddmm(r.business_date)} · {r.day_end_id ? 'Ghi cuối ngày' : reasonLabel(r.reason_code)}{r.status !== 'active' ? ' · đã hoàn tác' : ''}</span>
                        <span className="num strong">{vnd(r.total_vnd)}</span>
                      </div>
                      <span className="xs muted" style={{ display: 'block' }}>
                        {r.waste_record_lines.map((l) => `${all[l.ingredient_id]?.name || 'Nguyên liệu'} ${num(Number(l.qty), 1)} ${unitLabel(all[l.ingredient_id]?.unit || 'g')}${l.reason_code ? ` (${damageReasonLabel(l.reason_code).toLowerCase()})` : ''}`).join(' · ')}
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
